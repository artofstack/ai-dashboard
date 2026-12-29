import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_EVERY, autoDue, autoHoursText, inAutoHours, nextAutoAt, normalizeAuto } from '../public/quota-auto.js';

// 한국시간으로 적은 시각을 UTC 밀리초로 바꾼다. 2026-12-07 은 월요일이다.
const kst = text => Date.parse(text + '+09:00');
const weekdays = normalizeAuto({ enabled: true, start: 9, end: 19, days: [1, 2, 3, 4, 5] });

test('정한 요일과 시간 안에서만 조회 시간으로 본다', () => {
  assert.equal(inAutoHours(kst('2026-12-07T09:00:00'), weekdays), true);
  assert.equal(inAutoHours(kst('2026-12-07T18:59:00'), weekdays), true);
  assert.equal(inAutoHours(kst('2026-12-07T19:00:00'), weekdays), false);
  assert.equal(inAutoHours(kst('2026-12-07T08:59:00'), weekdays), false);
  assert.equal(inAutoHours(kst('2026-12-12T10:00:00'), weekdays), false, '토요일');
});

test('마지막 조회 뒤의 매시 정각이나 30분에 조회한다', () => {
  const last = kst('2026-12-07T10:12:00');
  assert.equal(nextAutoAt(weekdays, last), kst('2026-12-07T10:30:00'));
  assert.equal(autoDue(kst('2026-12-07T10:29:59'), weekdays, last), false);
  assert.equal(autoDue(kst('2026-12-07T10:30:00'), weekdays, last), true);
  assert.equal(nextAutoAt(weekdays, kst('2026-12-07T10:30:00')), kst('2026-12-07T11:00:00'), '정각에 돈 뒤에는 다음 칸');
  assert.equal(nextAutoAt(weekdays, kst('2026-12-07T10:30:40')), kst('2026-12-07T11:00:00'));
  assert.equal(AUTO_EVERY, 30 * 60_000);
});

test('시간 밖이면 다음 근무 시작 시각까지 미룬다', () => {
  assert.equal(nextAutoAt(weekdays, kst('2026-12-07T20:00:00')), kst('2026-12-08T09:00:00'));
  assert.equal(nextAutoAt(weekdays, kst('2026-12-07T08:59:00')), kst('2026-12-07T09:00:00'), '시작 시각도 조회한다');
  assert.equal(nextAutoAt(weekdays, kst('2026-12-07T18:30:00')), kst('2026-12-08T09:00:00'), '끝 시각 19:00 은 조회하지 않는다');
  assert.equal(nextAutoAt(weekdays, kst('2026-12-11T18:40:00')), kst('2026-12-14T09:00:00'), '금요일 저녁 → 월요일');
  assert.equal(autoDue(kst('2026-12-13T12:00:00'), weekdays, kst('2026-12-13T11:00:00')), false, '일요일');
});

test('꺼져 있거나 요일이 없으면 조회하지 않는다', () => {
  assert.equal(nextAutoAt({ ...weekdays, enabled: false }, kst('2026-12-07T10:00:00')), null);
  assert.equal(nextAutoAt({ ...weekdays, days: [] }, kst('2026-12-07T10:00:00')), null);
});

test('저장 값은 범위 안으로 맞춘다', () => {
  assert.deepEqual(normalizeAuto(null), { enabled: false, start: 9, end: 19, days: [1, 2, 3, 4, 5] });
  assert.deepEqual(normalizeAuto({ enabled: true, start: 18, end: 10, days: [5, 1, 1, 9, 'x'] }),
    { enabled: true, start: 18, end: 19, days: [1, 5] });
  assert.equal(normalizeAuto({ start: 23, end: 24 }).end, 24);
});

test('설정을 한 줄로 보여 준다', () => {
  assert.equal(autoHoursText(weekdays), '평일 09:00–19:00');
  assert.equal(autoHoursText({ ...weekdays, days: [1, 3], end: 24 }), '월·수 09:00–24:00');
  assert.equal(autoHoursText({ ...weekdays, days: [1, 2, 3, 4, 5, 6] }), '월–토 09:00–19:00');
});
