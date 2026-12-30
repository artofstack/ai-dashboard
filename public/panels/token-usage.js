import { t } from '../i18n.js';
import { PRESETS, chartBuckets, localDate, resolveRange, summarize } from '../usage-range.js';

const TOOL_NAMES = { claude: 'Claude', codex: 'Codex' };
const COLUMNS = [
  ['input', '입력'],
  ['output', '출력'],
  ['cacheRead', '캐시 읽기'],
  ['cacheWrite', '캐시 쓰기'],
  ['total', '합계'],
];

const exact = new Intl.NumberFormat('ko-KR');

let selection = { preset: 'month' };
let latest = null;
let view = null;

function compact(value) {
  const units = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (const [size, unit] of units) {
    if (value >= size) return `${(value / size).toFixed(value >= size * 100 ? 0 : 1)}${unit}`;
  }
  return String(value);
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

const withoutCacheText = (sum) => t('캐시 읽기 제외 {value}', { value: compact(sum.withoutCacheRead) });

function buildTile(preset) {
  const button = element('button', 'usage-period');
  button.type = 'button';
  const value = element('span', 'usage-value');
  const sub = element('span', 'usage-sub');
  button.append(element('span', 'usage-label', t(preset.label)), value, sub);
  button.addEventListener('click', () => {
    selection = { preset: preset.id };
    paint();
  });
  return { preset, button, value, sub };
}

function buildDateInput(end, name) {
  const input = element('input');
  input.type = 'date';
  input.setAttribute('aria-label', name);
  const current = () => resolveRange(selection, localDate(new Date()));
  // 날짜를 치는 도중의 중간 값이 반대쪽을 끌고 가지 않게, 반대쪽은 입력을 시작할 때의 날짜를 기준으로 한다.
  let before = null;
  input.addEventListener('focus', () => {
    before = current();
  });
  input.addEventListener('change', () => {
    // 연도를 치는 동안에도 change 가 온다(0002, 0020, …). min 보다 이른 값은 버린다.
    if (!input.value || !input.validity.valid) return;
    const { from, to } = before ?? current();
    const date = input.value;
    selection = end === 'from'
      ? { from: date, to: date > to ? date : to }
      : { from: date < from ? date : from, to: date };
    paint();
  });
  input.addEventListener('blur', () => {
    input.value = current()[end];
  });
  return input;
}

function buildLegend() {
  const legend = element('div', 'usage-legend');
  for (const [tool, name] of Object.entries(TOOL_NAMES)) {
    const key = element('span', 'usage-legend-key', name);
    key.prepend(element('i', `swatch swatch-${tool}`));
    legend.append(key);
  }
  return legend;
}

function buildView(body) {
  const periods = element('div', 'usage-periods');
  const tiles = PRESETS.map(buildTile);
  periods.append(...tiles.map((tile) => tile.button));

  const from = buildDateInput('from', t('시작일'));
  const to = buildDateInput('to', t('종료일'));
  const dates = element('span', 'usage-range-dates');
  dates.append(from, element('span', 'muted', '–'), to);
  const totalValue = element('b');
  const totalSub = element('span', 'usage-sub');
  const total = element('span', 'usage-range-total');
  total.append(totalValue, totalSub);
  const range = element('div', 'usage-range');
  range.append(element('span', 'usage-label', t('직접 지정')), dates, total);

  const chart = element('div', 'usage-chart');

  const caption = element('caption');
  const head = element('tr');
  head.append(element('th', '', t('도구')));
  COLUMNS.forEach(([, label]) => head.append(element('th', '', t(label))));
  const thead = element('thead');
  thead.append(head);
  const tbody = element('tbody');
  const table = element('table', 'usage-table');
  table.append(caption, thead, tbody);

  const note = element('p', 'usage-note');
  body.replaceChildren(periods, range, buildLegend(), chart, table, note);
  return { body, periods, tiles, from, to, total, totalValue, totalSub, chart, caption, tbody, note };
}

function tooltipLines(bucket) {
  return [
    bucket.from === bucket.to ? bucket.from : `${bucket.from} – ${bucket.to}`,
    `Claude ${exact.format(bucket.claude)}`,
    `Codex ${exact.format(bucket.codex)}`,
    t('합계 {value}', { value: exact.format(bucket.claude + bucket.codex) }),
  ];
}

function paintChart(chart, days) {
  const buckets = chartBuckets(days);
  const max = Math.max(...buckets.map((d) => d.claude + d.codex), 1);
  const plot = element('div', 'usage-plot');
  const axisMax = element('span', 'usage-axis-max', t(buckets.length < days.length ? '주 최대' : '일 최대'));
  axisMax.append(element('b', '', compact(max)));
  plot.append(axisMax);
  const tooltip = element('div', 'usage-tooltip');
  tooltip.hidden = true;

  buckets.forEach((bucket, index) => {
    const column = element('div', 'usage-column');
    column.tabIndex = 0;
    column.setAttribute('role', 'img');
    column.setAttribute('aria-label', tooltipLines(bucket).join(', '));

    // 아래쪽부터 Claude, Codex 순서로 쌓는다.
    for (const tool of ['codex', 'claude']) {
      if (!bucket[tool]) continue;
      const bar = element('div', `usage-bar swatch-${tool}`);
      bar.style.height = `max(2px, ${(bucket[tool] / max) * 100}%)`;
      column.append(bar);
    }

    const show = () => {
      tooltip.replaceChildren(...tooltipLines(bucket).map((line) => element('div', '', line)));
      tooltip.hidden = false;
      const position = (index + 0.5) / buckets.length;
      tooltip.style.left = `${position * 100}%`;
      tooltip.style.transform = `translateX(${-position * 100}%)`;
    };
    const hide = () => {
      tooltip.hidden = true;
    };
    column.addEventListener('pointerenter', show);
    column.addEventListener('pointerleave', hide);
    column.addEventListener('focus', show);
    column.addEventListener('blur', hide);
    plot.append(column);
  });

  const axis = element('div', 'usage-axis');
  const shortDate = (date) => date.slice(5).replace('-', '.');
  const first = buckets[0].from;
  const last = buckets.at(-1).to;
  axis.append(element('span', '', shortDate(first)));
  if (first === last) axis.classList.add('usage-axis-single');
  else axis.append(element('span', '', shortDate(last)));
  chart.replaceChildren(plot, tooltip, axis);
}

function tableRow(row) {
  const tr = element('tr');
  tr.append(element('th', '', TOOL_NAMES[row.tool]));
  for (const [field] of COLUMNS) {
    const cell = element('td', '', compact(row[field]));
    cell.title = exact.format(row[field]);
    tr.append(cell);
  }
  return tr;
}

function paint() {
  const { daily, earliest } = latest;
  const today = localDate(new Date());

  for (const { preset, button, value, sub } of view.tiles) {
    const { from, to } = resolveRange({ preset: preset.id }, today);
    const sum = summarize(daily, from, to);
    button.setAttribute('aria-pressed', String(selection.preset === preset.id));
    value.textContent = compact(sum.total);
    sub.textContent = withoutCacheText(sum);
  }

  const range = resolveRange(selection, today);
  const monthStart = resolveRange({ preset: 'month' }, today).from;
  const min = earliest && earliest < monthStart ? earliest : monthStart;
  for (const [input, date] of [[view.from, range.from], [view.to, range.to]]) {
    // 입력 중인 칸은 건드리지 않는다. 다시 쓰면 치던 날짜가 지워진다.
    if (input === document.activeElement) continue;
    input.min = min;
    input.max = today;
    input.value = date;
  }

  const sum = summarize(daily, range.from, range.to);
  view.total.hidden = Boolean(selection.preset);
  view.totalValue.textContent = compact(sum.total);
  view.totalSub.textContent = withoutCacheText(sum);
  paintChart(view.chart, sum.days);
  view.caption.textContent = t('{range} 상세', { range: t(range.label) });
  view.tbody.replaceChildren(...sum.breakdown.map(tableRow));
  const since = earliest ? earliest.replaceAll('-', '.') : t('없음');
  view.note.textContent = t(
    '이 PC의 Claude Code·Codex 세션 로그 기준, 가장 오래된 기록 {since}. 세션 로그를 지운 날은 실제 사용량보다 적게 보일 수 있습니다.',
    { since },
  );
}

export function render(body, data) {
  // 업데이트 직후에는 지난 실행이 저장한 예전 모양의 데이터가 한 번 온다.
  if (!data.daily) return;
  latest = data;
  if (view?.body !== body || view.periods.parentNode !== body) view = buildView(body);
  paint();
}
