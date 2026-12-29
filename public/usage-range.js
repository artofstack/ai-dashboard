// 토큰 사용량의 기간 계산. 수집기(메인 프로세스)와 화면이 함께 쓴다.
const TOOLS = ['claude', 'codex'];
const FIELDS = ['input', 'output', 'cacheRead', 'cacheWrite'];
const DAILY_LIMIT = 60;

export const PRESETS = [
  { id: 'today', label: '오늘', days: 1 },
  { id: 'week', label: '최근 7일', days: 7 },
  { id: 'month', label: '최근 30일', days: 30 },
];

export function localDate(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// 'YYYY-MM-DD' 를 new Date 에 그대로 넘기면 UTC 로 읽혀 날짜가 밀릴 수 있어 나눠서 넘긴다.
function addDays(date, count) {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + count));
}

export function resolveRange(selection, today) {
  const preset = PRESETS.find((p) => p.id === selection.preset);
  if (preset) return { from: addDays(today, 1 - preset.days), to: today, label: preset.label };
  const { from, to } = selection;
  const dotted = (date) => date.replaceAll('-', '.');
  return { from, to, label: from === to ? dotted(from) : `${dotted(from)} – ${dotted(to)}` };
}

export function summarize(daily, from, to) {
  const byDate = new Map(daily.map((day) => [day.date, day]));
  const breakdown = TOOLS.map((tool) => ({ tool, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }));
  const days = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const record = byDate.get(date);
    const day = { from: date, to: date, claude: 0, codex: 0 };
    for (const row of breakdown) {
      for (const field of FIELDS) {
        const value = record?.[row.tool][field] ?? 0;
        row[field] += value;
        row.total += value;
        day[row.tool] += value;
      }
    }
    days.push(day);
  }
  const total = breakdown.reduce((sum, row) => sum + row.total, 0);
  const cacheRead = breakdown.reduce((sum, row) => sum + row.cacheRead, 0);
  return { total, withoutCacheRead: total - cacheRead, breakdown, days };
}

// 긴 기간은 주 단위로 묶는다. 마지막 날부터 7일씩 끊어서 모자라는 것은 맨 앞 칸뿐이다.
export function chartBuckets(days) {
  if (days.length <= DAILY_LIMIT) return days;
  const buckets = [];
  for (let end = days.length; end > 0; end -= 7) {
    const week = days.slice(Math.max(0, end - 7), end);
    buckets.unshift({
      from: week[0].from,
      to: week.at(-1).to,
      claude: week.reduce((sum, day) => sum + day.claude, 0),
      codex: week.reduce((sum, day) => sum + day.codex, 0),
    });
  }
  return buckets;
}
