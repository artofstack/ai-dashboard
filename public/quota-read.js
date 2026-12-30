// 구독 잔여량 화면과 미니 위젯이 같은 기준으로 값을 읽도록 판정 규칙을 한곳에 둔다.
import { t } from './i18n.js';
import { quotaPlanHasPeriod } from './quota-plans.js';

export const PERIODS = { five: '5시간 잔여', week: '주간 잔여' };
export const FRESH_FOR = 30 * 60_000;
export const STATES = {
  queued: ['대기', 'muted'], running: ['조회 중', 'accent'], unseen: ['첫 조회 전', 'muted'],
  ok: ['확인', 'good'], partial: ['일부 확인', 'warning'],
  auth: ['인증 필요', 'critical'], error: ['조회 실패', 'critical'],
};
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
export const numbers = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });

// quota-store.js 가 조회 결과의 안내 문구 뒤에 붙인다. 붙은 문장은 열쇠가 아니라서 나눠 번역한다.
export const SAVE_FAILED = '결과를 디스크에 저장하지 못했습니다.';

export function messageText(message) {
  if (!message.endsWith(' ' + SAVE_FAILED)) return t(message);
  return messageText(message.slice(0, -(SAVE_FAILED.length + 1))) + ' ' + t(SAVE_FAILED);
}

export function kst(at, now, seconds = false) {
  if (!Number.isFinite(at)) return '—';
  const part = Object.fromEntries(clock.formatToParts(at).map(({ type, value }) => [type, value]));
  const time = part.hour + ':' + part.minute + (seconds ? ':' + part.second : '');
  const isToday = Math.floor((at + 9 * 3600_000) / 86400_000) === Math.floor((now + 9 * 3600_000) / 86400_000);
  if (isToday) return seconds ? time : t('오늘 {time}', { time });
  return part.year + '.' + part.month + '.' + part.day + ' ' + time;
}

export function confirmedAt(account) {
  const times = Object.values(account.windows).map(sample => sample?.at).filter(Number.isFinite);
  return times.length ? Math.max(...times) : null;
}

// 플랜에 없는 기간만 빠진 응답은 일부 확인이 아니라 확인으로 본다.
export function viewState(account) {
  const missing = Object.keys(PERIODS).filter(key => !account.reported.includes(key));
  if (account.state === 'partial' && missing.every(key => !quotaPlanHasPeriod(account.plan, key))) return 'ok';
  return account.state;
}

export function stateOf(account) {
  const [label, tone] = STATES[account.stage || viewState(account)] || STATES.error;
  return [t(label), tone];
}

export function readWindow(account, key, now) {
  const sample = account.windows[key];
  if (!quotaPlanHasPeriod(account.plan, key) && !account.reported.includes(key)) {
    return { text: t('해당 없음'), note: t('이 플랜은 주간 한도만 적용'), tone: 'muted', absent: true };
  }
  const missingThisTurn = account.state === 'partial' && !account.reported.includes(key);
  if (sample && Number.isFinite(sample.resetsAt) && sample.resetsAt <= now) {
    return { text: t('새 조회 필요'), note: t('초기화 시각 경과'), tone: 'muted' };
  }
  if (missingThisTurn) {
    const note = sample
      ? t('이전 {value}% · {time}', { value: numbers.format(sample.remaining), time: kst(sample.at, now, true) })
      : t('이번 응답에 값 없음');
    return { text: t('미제공'), note, tone: 'muted' };
  }
  if (!sample) return { text: t('확인 전'), note: t('확인한 값 없음'), tone: 'muted' };
  const isPrevious = Boolean(account.stage) || ['auth','error'].includes(account.state) || now - sample.at >= FRESH_FOR;
  const resetText = Number.isFinite(sample.resetsAt) ? t('{time} 초기화', { time: kst(sample.resetsAt, now) }) : t('초기화 시각 미제공');
  return {
    amount: sample.remaining, text: numbers.format(sample.remaining), isPrevious,
    note: isPrevious ? t('이전 확인 {time}', { time: kst(sample.at, now, true) }) : resetText,
    resetText, tone: isPrevious ? 'muted' : sample.remaining <= 20 ? 'warning' : 'normal',
  };
}

// 초기화 시각이나 신선도 기한이 지나면 같은 값이라도 다르게 보여야 해서, 다음으로 바뀔 시각까지 기다렸다 다시 그린다.
export function nextChangeIn(accounts, now) {
  const upcoming = accounts.flatMap(a => Object.values(a.windows)).filter(Boolean)
    .flatMap(w => [w.resetsAt, w.at + FRESH_FOR]).filter(t => Number.isFinite(t) && t > now);
  return upcoming.length ? Math.min(2147483000, Math.min(...upcoming) - now + 10) : null;
}
