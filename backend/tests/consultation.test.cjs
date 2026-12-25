const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { Types } = require('mongoose');
const axios = require('axios');
const app = require('../src/app');
const User = require('../src/models/User');
const Project = require('../src/models/Project');
const Consultation = require('../src/modules/consultation/consultation.model');
const { signSessionToken } = require('../src/modules/auth/auth.service');

test('client consultation pipeline', async t => {
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const client = { _id: new Types.ObjectId(), role: 'client' };
  const projectId = new Types.ObjectId().toString();
  let saved;
  t.mock.method(User, 'findById', async () => client);
  t.mock.method(Project, 'findOne', async filter =>
    filter._id === projectId && filter.$or[0].clientId === client._id ? { name: 'Shoe shop', description: 'Sell handmade shoes' } : null);
  t.mock.method(Consultation, 'find', filter => ({
    sort: async () => {
      assert.equal(filter.clientId, client._id);
      assert.equal(filter.projectId, projectId);
      return [Consultation.hydrate(saved)];
    },
  }));
  t.mock.method(Consultation.prototype, 'save', async function () {
    await this.validate();
    saved = this.toObject();
  });
  t.mock.method(Consultation, 'findOne', async filter =>
    saved && saved._id.toString() === filter._id ? Consultation.hydrate(saved) : null);

  const live = process.env.TEST_LOCAL_QWEN === '1';
  if (!live) {
    t.mock.method(axios, 'post', async (path, body) => {
      assert.equal(path, '/ai/consultation/question');
      assert.equal(body.project, 'Shoe shop - Sell handmade shoes');
      assert.equal(body.history.length, saved ? 2 : 0);
      if (saved) assert.equal(body.history[1].content, 'Who will buy your shoes?');
      return { data: { reply: 'Who will buy your shoes?' } };
    });
  }
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api/consultation/message';
  const headers = {
    'Content-Type': 'application/json',
    Cookie: 'specpilot_client_session=' + signSessionToken(client) + '; specpilot_csrf=test',
    'X-SpecPilot-Portal': 'client',
    'X-CSRF-Token': 'test',
  };
  const send = body => fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const first = { projectId, message: 'I want an online store for handmade shoes.' };
  assert.equal((await fetch(url, { method: 'POST' })).status, 401);
  client.role = 'engineer';
  assert.equal((await send(first)).status, 403);
  client.role = 'client';
  assert.equal((await send({ projectId, message: ' ' })).status, 400);
  assert.equal((await send({ ...first, projectId: new Types.ObjectId().toString() })).status, 404);
  assert.equal((await send({ ...first, consultationId: new Types.ObjectId().toString() })).status, 404);
  const one = await (await send(first)).json();
  assert.ok(one.success && one.reply && one.consultationId, JSON.stringify(one));
  const two = await (await send({
    projectId, consultationId: one.consultationId, message: 'My customers are local runners.',
  })).json();
  assert.ok(two.success && two.reply, JSON.stringify(two));
  assert.equal(two.consultationId, one.consultationId);
  const history = url.replace('/message', '?projectId=');
  assert.equal((await fetch(history + new Types.ObjectId(), { headers })).status, 404);
  const reopened = await (await fetch(history + projectId, { headers })).json();
  assert.deepEqual(reopened.sessions, [two.session]);
  assert.equal(saved.messages.length, 4);
  if (live) t.diagnostic(JSON.stringify([one.reply, two.reply]));
  t.mock.method(axios, 'post', async () => { throw new axios.AxiosError('offline'); });
  assert.equal((await send(first)).status, 503);
  assert.equal(saved.messages.length, 4);
});
