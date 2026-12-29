import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createAutoRefresh } from '../lib/quota-autorefresh.js';

const always = { enabled: true, start: 0, end: 24, days: [0, 1, 2, 3, 4, 5, 6] };
const MINUTE = 60_000;
// 한국시간으로 적은 시각을 UTC 밀리초로 바꾼다.
const kst = text => Date.parse(text + '+09:00');

// 시계와 1분 확인을 가짜로 돌린다. 앱은 start 시각에 켜진다.
async function fixture(t, { start, refresh = async () => {} }) {
  const dir = await mkdtemp(path.join(tmpdir(), 'quota-auto-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: kst(start) });
  const calls = [];
  const store = { refresh: async scope => { calls.push(new Date(Date.now() + 9 * 3600_000).toISOString().slice(11, 16)); return refresh(scope); } };
  const file = path.join(dir, 'auto.json');
  const auto = createAutoRefresh({ file, store, onChange: () => {} });
  const minutes = async count => {
    for (let i = 0; i < count; i++) {
      t.mock.timers.tick(MINUTE);
      await new Promise(resolve => setImmediate(resolve));
    }
  };
  return { auto, calls, file, minutes };
}

test('켜 둔 동안 매시 정각과 30분에 전체 새로고침을 한다', async t => {
  const { auto, calls, file, minutes } = await fixture(t, { start: '2026-12-07T10:05:00' });
  const view = await auto.set(always);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), always);
  assert.equal(view.nextAt, kst('2026-12-07T10:30:00'), '켜자마자 하지 않고 다음 30분을 기다린다');
  await minutes(60);
  assert.deepEqual(calls, ['10:30', '11:00']);
  assert.equal(auto.view().nextAt, kst('2026-12-07T11:30:00'));
});

test('조회가 실패해도 다음 정각·30분까지 다시 시도하지 않는다', async t => {
  const { auto, calls, minutes } = await fixture(t, {
    start: '2026-12-07T10:25:00',
    refresh: async () => { throw new Error('인터넷망에서 조회할 수 있습니다.'); },
  });
  await auto.set(always);
  await minutes(20);
  assert.deepEqual(calls, ['10:30']);
});

test('정한 시간 밖이나 꺼져 있는 동안 지난 시각은 따라잡지 않는다', async t => {
  const { auto, calls, minutes } = await fixture(t, { start: '2026-12-07T08:10:00' });
  await auto.set({ ...always, start: 9, end: 10 });
  await minutes(80);
  assert.deepEqual(calls, ['09:00', '09:30'], '10:00 은 끝 시각이라 하지 않는다');
  await auto.set({ ...always, enabled: false });
  await minutes(45);
  assert.deepEqual(calls, ['09:00', '09:30']);
  assert.equal(auto.view().nextAt, null);
  await auto.set(always);
  await minutes(1);
  assert.deepEqual(calls, ['09:00', '09:30'], '켜자마자 지난 10:00·10:30 을 따라잡지 않는다');
});
