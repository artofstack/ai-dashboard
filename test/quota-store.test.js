import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createSignIn, loginConnection, profileConnection } from '../lib/quota-connections.js';
import { createQuotaStore } from '../lib/quota-store.js';

// 앱 데이터 폴더의 파일이 더하는 연결 방식과 같은 모양이다. own 에 화면으로 나가면 안 되는 값을 둔다.
const named = {
  kind: 'named', label: '이름', form: { input: { label: '이름', placeholder: '' }, help: '', setup: '' },
  bind({ value }) {
    if (!/^[A-Z_]+$/i.test(value ?? '')) throw new Error('이름을 확인하세요.');
    return { ref: value, own: { sealed: 'private-' + value } };
  },
  open: ({ ref }) => ({ ref }),
};

async function fixture(t, options = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'quota-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'accounts.json');
  const waiters = new Set();
  const updates = [];
  const config = {
    file,
    network: async () => 'internet',
    query: async () => { throw new Error('unexpected model call'); },
    connections: [named, loginConnection(path.join(dir, 'logins')), profileConnection],
    ...options,
    onChange(snapshot) {
      updates.push(snapshot);
      for (const waiter of waiters) {
        if (waiter.predicate(snapshot)) {
          waiters.delete(waiter);
          waiter.resolve(snapshot);
        }
      }
    },
  };
  const store = createQuotaStore(config);
  const add = name => store.save({ alias: name, kind: 'named', value: 'CLAUDE_' + name });
  const next = predicate => new Promise(resolve => waiters.add({ predicate, resolve }));
  const refresh = async (scope, id) => {
    const finished = next(snapshot => !snapshot.batch && snapshot.accounts.some(row => row.attempt));
    await store.refresh(scope, id);
    return finished;
  };
  return { dir, file, config, store, add, updates, next, refresh };
}

const fullResult = (five, week, at = Date.now()) => ({
  status: 'ok', windows: { five: { remaining: five, resetsAt: at + 1000 }, week: { remaining: week } }, at,
});

test('moving an account changes only the order, also while a refresh is running', async t => {
  let answer;
  const asked = new Promise(resolve => { answer = resolve; });
  const f = await fixture(t, { query: async () => { await asked; return fullResult(80, 50); } });
  for (const name of ['A', 'B', 'C']) await f.add(name);
  const names = ({ accounts }) => accounts.map(a => a.alias).join('');
  const [a, b, c] = (await f.store.state()).accounts.map(account => account.id);

  assert.equal(names(await f.store.move(c, a)), 'CAB');
  assert.equal(names(await f.store.move(c, null)), 'ABC');
  assert.equal(names(await f.store.move(b, b)), 'ABC');
  await assert.rejects(f.store.move(a, 'gone'), /등록된 계정을 찾을 수 없습니다/);
  assert.equal(names(await f.store.state()), 'ABC');

  const finished = f.next(snapshot => !snapshot.batch && snapshot.accounts.every(account => account.attempt));
  await f.store.refresh('all');
  assert.equal(names(await f.store.move(a, null)), 'BCA');
  answer();
  const done = await finished;
  assert.equal(names(done), 'BCA');
  assert.deepEqual(done.accounts.map(account => account.state), ['ok', 'ok', 'ok']);

  const reopened = await createQuotaStore(f.config).state();
  assert.equal(names(reopened), 'BCA');
  assert.deepEqual(reopened.accounts.map(account => account.windows), done.accounts.map(account => account.windows));
});

test('plan edits keep quota data and the connection for every kind', async t => {
  const calls = [];
  const f = await fixture(t, { query: async opened => { calls.push(opened); return fullResult(80, 50); } });
  await f.store.save({ kind: 'named', alias: 'A', value: 'CLAUDE_A', plan: 'max' });
  await f.store.save({ kind: 'profile', alias: 'B', value: f.dir, plan: 'pro' });
  const { accounts } = await f.refresh('all');
  assert.deepEqual(accounts.map(a => a.plan), ['max', 'pro']);
  assert.deepEqual(calls, [{ ref: 'CLAUDE_A' }, { configDir: f.dir }]);

  const { id, alias, kind, ref: value } = accounts[0];
  const updated = await f.store.save({ id, alias, kind, value, plan: 'ultra' });
  assert.deepEqual(updated.accounts[0], { ...accounts[0], plan: 'ultra' });
  assert.equal((await f.store.save({ id, alias, kind, value })).accounts[0].plan, 'ultra');
  for (const invalid of [null, undefined, 'sk-ant-not-a-plan']) {
    await assert.rejects(f.store.save({ id, alias, kind, value, plan: invalid }), { message: '목록에서 구독 플랜을 선택하세요.' });
  }
  const saved = JSON.parse(await readFile(f.file, 'utf8'));
  delete saved.accounts[0].plan;
  saved.accounts[1].plan = 'unknown-future-plan';
  await writeFile(f.file, JSON.stringify(saved));
  const recovered = await createQuotaStore(f.config).state();
  assert.deepEqual(recovered.accounts.map(a => a.plan), ['', '']);
  assert.deepEqual(recovered.accounts.map(a => a.windows), accounts.map(a => a.windows));
  assert.equal(calls.length, 2);
});

test('an account whose connection kind is missing on this PC is shown for reconnecting and kept intact on disk', async t => {
  const calls = [];
  const f = await fixture(t, { query: async opened => { calls.push(opened); return fullResult(80, 50); } });
  await f.add('A');
  await f.store.save({ kind: 'profile', alias: 'B', value: f.dir });
  await f.refresh('all');
  const before = JSON.parse(await readFile(f.file, 'utf8')).accounts[0];
  assert.equal(before.sealed, 'private-CLAUDE_A');
  assert.ok(!JSON.stringify(f.updates).includes('private-'));

  calls.length = 0;
  const elsewhere = createQuotaStore({ ...f.config, connections: [profileConnection] });
  const { accounts: [a, b], connections } = await elsewhere.state();
  assert.deepEqual(connections.map(c => c.kind), ['profile']);
  assert.deepEqual([a.state, b.state], ['auth', 'ok']);
  assert.match(a.message, /다시 연결/);
  assert.equal(a.windows.five.remaining, 80);
  await elsewhere.save({ id: b.id, alias: '이름 변경', kind: 'profile', value: b.ref });
  assert.deepEqual(JSON.parse(await readFile(f.file, 'utf8')).accounts[0], before);

  const done = f.next(s => !s.batch && s.accounts[0].attempt !== a.attempt);
  await elsewhere.refresh('all');
  assert.equal((await done).accounts[0].state, 'auth');
  assert.deepEqual(calls, [{ configDir: f.dir }]);
  const after = JSON.parse(await readFile(f.file, 'utf8')).accounts[0];
  assert.equal(after.sealed, before.sealed);
  assert.deepEqual(after.windows, before.windows);

  await elsewhere.save({ id: a.id, alias: 'A', kind: 'profile', value: tmpdir() });
  assert.ok(!(await readFile(f.file, 'utf8')).includes('private-'));
});

test('signing in keeps one folder per account and leaves nothing behind when it fails, repeats or is removed', async t => {
  let identity = 'person-1';
  let fail = null;
  const f = await fixture(t);
  const root = path.join(f.dir, 'logins');
  const login = createSignIn({ root, store: f.store, async signIn(folder) {
    await writeFile(path.join(folder, 'credentials'), 'x');
    if (fail) throw fail;
    return identity;
  } });
  const folders = () => readdir(root).then(names => names.map(name => path.join(root, name)));

  const { accounts: [a] } = await login.start({ alias: 'A', plan: 'max' });
  assert.equal(a.kind, 'login');
  assert.deepEqual(await folders(), [a.ref]);
  assert.ok(!JSON.stringify(f.updates).includes('person-1'));
  await assert.rejects(login.start({ alias: 'B' }), /다른 계정으로/);
  fail = new Error('로그인을 취소했습니다.');
  await assert.rejects(login.start({ id: a.id, alias: 'A' }), /취소/);
  assert.deepEqual(await folders(), [a.ref]);

  fail = null;
  const renamed = (await f.store.save({ id: a.id, alias: '이름 변경', kind: 'login' })).accounts[0];
  assert.equal(renamed.ref, a.ref);
  const again = (await login.start({ id: a.id, alias: 'A' })).accounts[0];
  assert.notEqual(again.ref, a.ref);
  assert.deepEqual(await folders(), [again.ref]);

  identity = 'person-2';
  const { accounts: [, b] } = await login.start({ alias: 'B' });
  assert.equal((await folders()).length, 2);
  await f.store.save({ id: b.id, alias: 'B', kind: 'profile', value: f.dir });
  assert.deepEqual(await folders(), [again.ref]);
  await f.store.remove(a.id);
  assert.deepEqual(await folders(), []);
});

test('signing in waits for one login at a time, can be cancelled and needs the internet', async t => {
  let detected = 'internet';
  const f = await fixture(t, { network: async () => detected });
  const login = createSignIn({ root: path.join(f.dir, 'logins'), store: f.store, signIn: (folder, signal) =>
    new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('로그인을 취소했습니다.')))) });
  const waiting = login.start({ alias: 'A' });
  await assert.rejects(login.start({ alias: 'B' }), /이미 로그인을/);
  await new Promise(resolve => setTimeout(resolve, 50));
  login.cancel();
  await assert.rejects(waiting, /취소/);
  detected = 'nexus';
  await assert.rejects(login.start({ alias: 'A' }), /인터넷망/);
  assert.deepEqual((await f.store.state()).accounts, []);
});

test('only folders created for a login are ever deleted', async t => {
  const f = await fixture(t);
  const precious = path.join(f.dir, 'precious');
  await mkdir(precious);
  const connection = loginConnection(path.join(f.dir, 'logins'));
  for (const ref of [precious, path.join(f.dir, 'logins'), path.join(f.dir, 'logins', '..', 'precious'), '']) await connection.dispose({ ref });
  assert.ok((await stat(precious)).isDirectory());
  assert.throws(() => connection.bind({ signedIn: { folder: precious, identity: '' } }, null), /로그인/);
});

test('saves only validated unique bindings, supports rename, rebind, restart and removal', async t => {
  let calls = 0;
  const f = await fixture(t, { query: async () => { calls++; return fullResult(0, 91); } });
  const { accounts: [a] } = await f.add('PERSONAL');
  assert.equal(a.stage, null);
  assert.equal(a.state, 'unseen');
  assert.deepEqual(a.windows, {});
  await assert.rejects(f.store.save({ alias: 'personal', kind: 'named', value: 'OTHER' }), /별칭/);
  const duplicate = process.platform === 'win32' ? a.ref.toLowerCase() : a.ref;
  await assert.rejects(f.store.save({ alias: 'alternate', kind: 'named', value: duplicate }), /인증 환경/);
  await assert.rejects(f.store.save({ alias: 'sample', kind: 'missing', value: 'OTHER' }), /연결 방식/);
  await assert.rejects(f.store.save({ alias: 'sk-ant-example', kind: 'named', value: 'OTHER' }), /별칭/);
  await assert.rejects(f.store.save({ alias: 'sample', kind: 'profile', value: './relative' }), /프로필/);
  await assert.rejects(f.store.save({ alias: 'sample', kind: 'profile', value: path.join(f.dir, 'missing') }), /폴더/);
  assert.equal(calls, 0);

  await f.refresh('all');
  const renamed = (await f.store.save({ ...a, value: a.ref, alias: '개인 계정' })).accounts[0];
  assert.equal(renamed.windows.five.remaining, 0);
  assert.equal(renamed.windows.week.remaining, 91);
  const cached = await createQuotaStore(f.config).state();
  assert.deepEqual(cached.accounts, [renamed]);
  assert.ok(cached.lastAllAt);
  assert.ok(!/sk-ant-|stage/.test(await readFile(f.file, 'utf8')));

  const profile = path.join(f.dir, 'profile');
  await mkdir(profile);
  const changed = (await f.store.save({ id: a.id, alias: '작업 계정', kind: 'profile', value: profile })).accounts[0];
  assert.equal(changed.id, a.id);
  assert.equal(changed.state, 'unseen');
  assert.equal(changed.attempt, null);
  assert.deepEqual(changed.windows, {});
  await assert.rejects(f.store.save({ alias: '같은 폴더', kind: 'profile', value: profile + path.sep }), /인증 환경/);
  assert.deepEqual((await f.store.remove(a.id)).accounts, []);
  assert.deepEqual((await createQuotaStore(f.config).state()).accounts, []);
  assert.equal(calls, 1);
});

test('coalesces refresh, limits concurrency, and updates accounts as each result arrives', { timeout: 5000 }, async t => {
  const inFlight = new Map();
  const calls = [];
  let started;
  const f = await fixture(t, { query({ ref }) {
    calls.push(ref);
    return new Promise(resolve => {
      inFlight.set(ref, result => { inFlight.delete(ref); resolve(result); });
      started?.();
    });
  } });
  for (const name of ['A', 'B', 'C']) await f.add(name);
  const firstTwo = new Promise(resolve => { started = () => { if (inFlight.size === 2) resolve(); }; });
  const [first, second] = await Promise.all([f.store.refresh('all'), f.store.refresh('all')]);
  assert.deepEqual(first.batch, second.batch);
  assert.deepEqual(first.accounts.map(a => a.stage), ['queued', 'queued', 'queued']);
  await firstTwo;
  assert.deepEqual(calls, ['CLAUDE_A', 'CLAUDE_B']);
  const a = first.accounts[0];
  await assert.rejects(f.store.remove(a.id), /조회가 끝난 뒤/);
  await assert.rejects(f.store.save({ ...a, value: 'OTHER' }), /조회가 끝난 뒤/);

  const thirdStarted = new Promise(resolve => { started = resolve; });
  inFlight.get('CLAUDE_B')({ status: 'auth', message: '인증 필요' });
  await thirdStarted;
  const midway = await f.store.state();
  assert.equal(midway.batch.done, 1);
  assert.deepEqual(midway.accounts.map(row => [row.stage, row.state]), [
    ['running', 'unseen'], [null, 'auth'], ['running', 'unseen'],
  ]);
  const finished = f.next(s => !s.batch);
  inFlight.get('CLAUDE_C')({ status: 'partial', windows: { week: { remaining: 23 } } });
  inFlight.get('CLAUDE_A')(fullResult(32, 48));
  const end = await finished;
  assert.deepEqual(calls, ['CLAUDE_A', 'CLAUDE_B', 'CLAUDE_C']);
  assert.deepEqual(end.accounts.map(row => row.reported), [['five', 'week'], [], ['week']]);
  assert.equal(end.accounts[0].windows.week.remaining, 48);
  assert.equal(end.accounts[2].windows.week.remaining, 23);
  assert.ok(end.accounts.every(row => row.stage === null));
  assert.ok(end.lastAllAt);
  assert.deepEqual((await createQuotaStore(f.config).state()).accounts, end.accounts);
});

test('one-account failures retain prior samples and retry touches only failed accounts', async t => {
  const calls = [];
  let result = fullResult(57, 61);
  const f = await fixture(t, { query: async ({ ref }) => {
    calls.push(ref);
    if (result instanceof Error) throw result;
    return result;
  } });
  const { accounts: [a] } = await f.add('A');
  await f.add('B');
  const snapshot = await f.refresh('all');
  calls.length = 0;
  result = { status: 'partial', windows: { five: { remaining: 0 }, week: { remaining: null } } };
  const partial = (await f.refresh('one', a.id)).accounts[0];
  assert.deepEqual(partial.reported, ['five']);
  assert.equal(partial.state, 'partial');
  assert.deepEqual(partial.windows.week, snapshot.accounts[0].windows.week);
  result = new Error('sk-ant-fake-secret');
  const errored = await f.refresh('one', a.id);
  assert.equal(errored.accounts[0].state, 'error');
  assert.deepEqual(errored.accounts[0].reported, []);
  assert.deepEqual(errored.accounts[0].windows, partial.windows);
  result = fullResult(78, 98);
  const retried = await f.refresh('failed');
  assert.deepEqual(calls, ['CLAUDE_A', 'CLAUDE_A', 'CLAUDE_A']);
  assert.equal(retried.accounts[0].state, 'ok');
  assert.equal(retried.lastAllAt, snapshot.lastAllAt);
  assert.deepEqual(retried.accounts[1], snapshot.accounts[1]);
  assert.equal((await f.store.refresh('failed')).batch, null);
  assert.ok(!JSON.stringify(f.updates).includes('sk-ant-'));
});

test('manual admission checks the network afresh and queued dispatch stops on a network change', async t => {
  const probes = [];
  const calls = [];
  let detected = 'internet';
  const f = await fixture(t, {
    network: async (fresh) => { probes.push(fresh); return detected; },
    query: async ({ ref }) => { calls.push(ref); detected = 'nexus'; return fullResult(72, 83); },
  });
  for (const name of ['A', 'B', 'C']) await f.add(name);
  await f.store.state();
  detected = 'nexus';
  await assert.rejects(f.store.refresh('all'), /인터넷망/);
  assert.equal(f.updates.at(-1).network, 'nexus');
  detected = 'unknown';
  await assert.rejects(f.store.refresh('all'), /인터넷망/);
  assert.deepEqual(calls, []);
  assert.deepEqual(probes, [undefined, true, true]);
  detected = 'internet';
  const end = await f.refresh('all');
  assert.deepEqual(calls, ['CLAUDE_A']);
  assert.deepEqual(end.accounts.map(a => a.state), ['ok', 'error', 'error']);
  assert.equal(end.network, 'nexus');
  assert.deepEqual(probes.slice(3), [true, undefined, undefined, undefined]);
});

test('preserves damaged files and does not commit CRUD changes when an atomic write fails', async t => {
  const f = await fixture(t);
  await writeFile(f.file, 'broken data');
  await assert.rejects(f.add('A'), /기존 파일/);
  assert.equal(await readFile(f.file, 'utf8'), 'broken data');
  await rm(f.file);
  const { accounts: [a] } = await f.add('A');
  await rm(f.file);
  await mkdir(f.file);
  await assert.rejects(f.store.remove(a.id), /저장/);
  assert.deepEqual((await f.store.state()).accounts, [a]);
  await rm(f.file, { recursive: true });
  assert.deepEqual((await f.store.remove(a.id)).accounts, []);
});
