import test from 'node:test';
import assert from 'node:assert/strict';
import { clearWorkspaceCache, peekRead, readOnce, setWorkspaceIdentity } from '../src/api/workspaceCache.js';

test.beforeEach(() => {
  clearWorkspaceCache();
  setWorkspaceIdentity({ id: 'a', role: 'engineer' });
});

test('overlapping requests and repeat navigation use one call until expiry', async t => {
  let now = 100;
  t.mock.method(Date, 'now', () => now);
  let calls = 0;
  const read = () => readOnce('projects', async () => ++calls, 30000);
  assert.deepEqual(await Promise.all([read(), read()]), [1, 1]);
  assert.equal(await read(), 1);
  assert.equal(peekRead('projects'), 1);
  now += 30001;
  assert.equal(await read(), 2);
});

test('invalidating a pending request prevents stale cache writes', async () => {
  let finish;
  const old = readOnce('files', () => new Promise(resolve => { finish = resolve; }), 12000);
  await Promise.resolve();
  clearWorkspaceCache();
  await readOnce('files', () => 'new', 12000);
  finish('old');
  await old;
  assert.equal(peekRead('files'), 'new');
});

test('identity changes and logout isolate project data', async () => {
  await readOnce('projects', () => 'first', 30000);
  setWorkspaceIdentity({ id: 'b', role: 'engineer' });
  assert.equal(peekRead('projects'), undefined);
  await readOnce('projects', () => 'second', 30000);
  setWorkspaceIdentity(null);
  assert.equal(peekRead('projects'), undefined);
  await readOnce('projects', () => 'anonymous', 30000);
  assert.equal(peekRead('projects'), undefined);
});

test('errors, active jobs and session responses are never reused after completion', async () => {
  await assert.rejects(readOnce('files', () => Promise.reject(Error('offline')), 12000));
  await readOnce('files', () => 'Queued', 12000, status => status === 'Completed');
  assert.equal(peekRead('files'), undefined);
  await readOnce('session', () => 1);
  assert.equal(peekRead('session'), undefined);
  assert.equal(await readOnce('files', () => 'Completed', 12000), 'Completed');
});
