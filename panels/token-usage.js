import { loadUsage } from '../lib/usage-logs.js';
import { localDate } from '../public/usage-range.js';

const TOOLS = ['claude', 'codex'];
const FIELDS = ['input', 'output', 'cacheRead', 'cacheWrite'];

const emptyTotals = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });

function addTo(target, source) {
  for (const field of FIELDS) target[field] += source[field];
}

export default {
  id: 'token-usage',
  title: '토큰 사용량',
  slot: 'center',
  order: 20,
  async collect() {
    const usage = await loadUsage();
    const byDay = new Map();

    for (const tool of TOOLS) {
      for (const record of usage[tool]) {
        const date = localDate(new Date(record.time));
        if (!byDay.has(date)) byDay.set(date, { claude: emptyTotals(), codex: emptyTotals() });
        addTo(byDay.get(date)[tool], record);
      }
    }

    // 기간별 합계는 화면이 고른 기간에 맞춰 직접 낸다.
    const daily = [...byDay.keys()].sort().map((date) => ({ date, ...byDay.get(date) }));
    return { earliest: daily[0]?.date ?? null, daily };
  },
};
