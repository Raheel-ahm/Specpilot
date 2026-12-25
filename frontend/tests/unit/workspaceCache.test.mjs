import test from 'node:test';
import assert from 'node:assert/strict';
import { readOnce, peekRead, setWorkspaceIdentity } from '../../src/api/workspaceCache.js';

test('simultaneous reads share one request, then refresh with zero TTL', async () => {
  let calls = 0;
  const load = () => ++calls;
  const read = () => readOnce('projects', load);
  assert.deepEqual(await Promise.all([read(), read()]), [1, 1]);
  assert.equal(await read(), 2);
});

test('changing users clears cached projects', async () => {
  setWorkspaceIdentity({ role: 'manager', id: 'a' });
  await readOnce('projects', () => ['private project'], 60000);
  assert.deepEqual(peekRead('projects'), ['private project']);
  setWorkspaceIdentity({ role: 'manager', id: 'b' });
  assert.equal(peekRead('projects'), undefined);
  setWorkspaceIdentity(null);
});

test('a failed request can be retried', async () => {
  await assert.rejects(readOnce('tasks', async () => { throw new Error('offline'); }), /offline/);
  assert.equal(await readOnce('tasks', () => 'online'), 'online');
});
