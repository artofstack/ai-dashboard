import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, chartBuckets, localDate, resolveRange, summarize } from '../public/usage-range.js';

const tokens = (input = 0, output = 0, cacheRead = 0, cacheWrite = 0) => ({ input, output, cacheRead, cacheWrite });
const record = (date, claude = tokens(), codex = tokens()) => ({ date, claude, codex });

test('날짜는 현지 시각 기준으로 적는다', () => {
  assert.equal(localDate(new Date(2026, 0, 5, 0, 30)), '2026-01-05');
  assert.equal(localDate(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
});

test('기간 버튼은 오늘을 포함해 뒤로 센다', () => {
  assert.deepEqual(PRESETS.map((p) => p.label), ['오늘', '최근 7일', '최근 30일']);
  assert.deepEqual(resolveRange({ preset: 'today' }, '2026-12-24'), { from: '2026-12-24', to: '2026-12-24', label: '오늘' });
  assert.deepEqual(resolveRange({ preset: 'week' }, '2027-01-03'), { from: '2026-12-28', to: '2027-01-03', label: '최근 7일' }, '해를 넘김');
  assert.deepEqual(resolveRange({ preset: 'month' }, '2026-03-05'), { from: '2026-02-04', to: '2026-03-05', label: '최근 30일' }, '달을 넘김');
});

test('직접 지정한 기간은 날짜를 그대로 보여 준다', () => {
  assert.deepEqual(resolveRange({ from: '2026-11-01', to: '2026-11-20' }, '2026-12-24'),
    { from: '2026-11-01', to: '2026-11-20', label: '2026.11.01 – 2026.11.20' });
  assert.equal(resolveRange({ from: '2026-11-01', to: '2026-11-01' }, '2026-12-24').label, '2026.11.01');
});

test('시작일과 종료일을 포함하고 기록 없는 날은 0 으로 채운다', () => {
  const daily = [
    record('2026-11-29', tokens(1000)),
    record('2026-11-30', tokens(1, 2), tokens(3)),
    record('2026-12-02', tokens(), tokens(0, 4)),
    record('2026-12-03', tokens(1000)),
  ];
  const { total, days } = summarize(daily, '2026-11-30', '2026-12-02');
  assert.equal(total, 10);
  assert.deepEqual(days, [
    { from: '2026-11-30', to: '2026-11-30', claude: 3, codex: 3 },
    { from: '2026-12-01', to: '2026-12-01', claude: 0, codex: 0 },
    { from: '2026-12-02', to: '2026-12-02', claude: 0, codex: 4 },
  ]);
});

test('합계, 캐시 읽기 제외, 도구별 상세를 낸다', () => {
  const daily = [
    record('2026-12-01', tokens(1, 2, 300, 4), tokens(10, 20, 500, 0)),
    record('2026-12-02', tokens(5, 0, 100, 0)),
  ];
  const sum = summarize(daily, '2026-12-01', '2026-12-02');
  assert.equal(sum.total, 942);
  assert.equal(sum.withoutCacheRead, 42);
  assert.deepEqual(sum.breakdown, [
    { tool: 'claude', input: 6, output: 2, cacheRead: 400, cacheWrite: 4, total: 412 },
    { tool: 'codex', input: 10, output: 20, cacheRead: 500, cacheWrite: 0, total: 530 },
  ]);
});

test('60일까지는 하루에 막대 하나', () => {
  // 2026-11-01 ~ 2026-12-30 은 60일이다.
  const { days } = summarize([], '2026-11-01', '2026-12-30');
  assert.equal(days.length, 60);
  assert.deepEqual(chartBuckets(days), days);
});

test('61일부터는 마지막 날에서 7일씩 묶고 맨 앞 칸만 짧다', () => {
  const daily = [record('2026-11-01', tokens(100)), record('2026-12-31', tokens(), tokens(7))];
  const sum = summarize(daily, '2026-11-01', '2026-12-31');
  assert.equal(sum.days.length, 61);
  const buckets = chartBuckets(sum.days);
  assert.equal(buckets.length, 9);
  assert.deepEqual(buckets[0], { from: '2026-11-01', to: '2026-11-05', claude: 100, codex: 0 });
  assert.deepEqual(buckets[1], { from: '2026-11-06', to: '2026-11-12', claude: 0, codex: 0 });
  assert.deepEqual(buckets.at(-1), { from: '2026-12-25', to: '2026-12-31', claude: 0, codex: 7 });
  assert.equal(buckets.reduce((n, b) => n + b.claude + b.codex, 0), sum.total);
});
