// 자동 새로고침 시간표. 메인 프로세스의 스케줄러와 위젯 화면이 같은 규칙으로 다음 조회 시각을 계산한다.
// 시각과 요일은 모두 한국시간 기준이다. 한국은 서머타임이 없어서 +9시간으로 계산한다.
import { t } from './i18n.js';
export const AUTO_EVERY = 30 * 60_000;
export const AUTO_DEFAULT = Object.freeze({ enabled: false, start: 9, end: 19, days: [1, 2, 3, 4, 5] });
export const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const OFFSET = 9 * HOUR;

const hour = (value, low, high, fallback) => (Number.isInteger(value) && value >= low && value <= high ? value : fallback);

// 저장 파일이나 화면에서 온 값을 믿지 않고 범위 안으로 맞춘다. 끝 시각은 시작보다 늦어야 한다.
export function normalizeAuto(input) {
  const start = hour(input?.start, 0, 23, AUTO_DEFAULT.start);
  let end = hour(input?.end, 1, 24, AUTO_DEFAULT.end);
  if (end <= start) end = start + 1;
  const days = Array.isArray(input?.days)
    ? [...new Set(input.days.filter(day => Number.isInteger(day) && day >= 0 && day <= 6))].sort()
    : [...AUTO_DEFAULT.days];
  return { enabled: input?.enabled === true, start, end, days };
}

export function inAutoHours(at, settings) {
  const local = new Date(at + OFFSET);
  const time = local.getUTCHours() + local.getUTCMinutes() / 60;
  return settings.days.includes(local.getUTCDay()) && time >= settings.start && time < settings.end;
}

// 매시 정각과 30분 가운데 마지막 자동 조회(lastAt) 뒤에 오는, 정한 요일·시간 안의 가장 이른 시각.
// 수동 새로고침은 따지지 않는다. 한국시간은 UTC 와 30분 단위로 맞아서 UTC 로 잘라도 정각·30분이 된다.
export function nextAutoAt(settings, lastAt) {
  if (!settings.enabled || !settings.days.length) return null;
  const earliest = (Math.floor(lastAt / AUTO_EVERY) + 1) * AUTO_EVERY;
  if (inAutoHours(earliest, settings)) return earliest;
  const midnight = Math.floor((earliest + OFFSET) / DAY) * DAY - OFFSET;
  for (let day = 0; day <= 7; day++) {
    const opens = midnight + day * DAY + settings.start * HOUR;
    if (opens >= earliest && inAutoHours(opens, settings)) return opens;
  }
  return null;
}

export function autoDue(now, settings, lastAt) {
  const next = nextAutoAt(settings, lastAt);
  return next !== null && next <= now;
}

export function autoHoursText(settings) {
  const pad = value => String(value).padStart(2, '0') + ':00';
  const list = settings.days;
  const run = list.length >= 3 && list.every((day, i) => day === list[0] + i);
  const days = list.join() === '1,2,3,4,5' ? t('평일')
    : list.length === 7 ? t('매일')
    : run ? t(DAY_NAMES[list[0]]) + '–' + t(DAY_NAMES[list.at(-1)])
    : list.map(day => t(DAY_NAMES[day])).join('·');
  return days + ' ' + pad(settings.start) + '–' + pad(settings.end);
}
