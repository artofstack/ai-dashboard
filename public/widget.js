import { language, localize, t } from './i18n.js';
import { quotaPlanLabel } from './quota-plans.js';
import { DAY_NAMES, autoHoursText } from './quota-auto.js';
import { onPinsChanged, readPins } from './quota-pins.js';
import { PERIODS, confirmedAt, kst, messageText, nextChangeIn, readWindow, stateOf } from './quota-read.js';

// 계정 별칭 같은 사용자 데이터를 채우기 전에 HTML 의 문구를 먼저 바꾼다.
document.documentElement.lang = language();
localize(document);

const api = window.quotaWidget;
const PREFS_KEY = 'quota-widget';
const MAX_COLUMNS = 5;
const SEARCH_FROM = 8;
const SHORT = { five: '5시간', week: '주간' };
const RING = { size: 46, r: 19 };

const $ = id => document.getElementById(id);
const el = {
  w: $('w'), fold: $('fold'), status: $('status'), pins: $('pins'), grid: $('grid'), detail: $('detail'),
  picker: $('picker'), pick: $('pick'), search: $('search'), list: $('list'), sort: $('sort'),
  count: $('pick-count'), empty: $('empty'), foot: $('foot'), last: $('last'), progress: $('progress'), refresh: $('refresh'),
  top: $('top'), autoOpen: $('auto-open'), autoPanel: $('auto-panel'), autoOn: $('auto-on'), autoNext: $('auto-next'),
  autoStart: $('auto-start'), autoEnd: $('auto-end'), autoDays: $('auto-days'), autoError: $('auto-error'),
};

function node(tag, cls, text) {
  const item = document.createElement(tag);
  if (cls) item.className = cls;
  if (text !== undefined) item.textContent = text;
  return item;
}

function svg(tag, attrs) {
  const item = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) item.setAttribute(key, value);
  return item;
}

// watched 가 null 이면 아직 고른 적이 없어서 모든 계정을 보인다.
function loadPrefs() {
  try {
    const data = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}');
    return {
      watched: Array.isArray(data.watched) ? data.watched.filter(id => typeof id === 'string') : null,
      // 위젯에서 끌어서 정한 계정 순서. 없으면 대시보드에 연결한 순서다.
      order: Array.isArray(data.order) ? data.order.filter(id => typeof id === 'string') : null,
      sortLow: data.sortLow === true,
      folded: data.folded === true,
    };
  } catch {
    return { watched: null, order: null, sortLow: false, folded: false };
  }
}

function savePrefs() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* 이번 실행 동안만 유지된다. */ }
}

let prefs = loadPrefs();
let snapshot = null;
let openId = null;
let panel = null; // null, 'pick'(계정 선택), 'auto'(자동 새로고침)
let auto = null;
let autoError = '';
let refreshing = false;
let pins = readPins();
let shownIds = [];
let drag = null;
let suppressClick = false;
let renderLater = false;
let refreshError = '';
let timer;

// 위젯은 값이 있으면 오래된 값이어도 파랑으로 칠하고, 20% 이하는 노랑, 5% 이하는 빨강으로 경고한다.
// 오래된 값인지는 상세의 '이전' 표시와 마지막 조회 시각으로 알린다.
function toneOf(read) {
  if (read.amount === undefined) return 'empty';
  if (read.amount <= 5) return 'critical';
  return read.amount <= 20 ? 'warning' : 'normal';
}

// 링은 주간 잔여량 하나만 그린다. 5시간 값은 상세에서 본다.
function summarize(account, now) {
  const reads = Object.fromEntries(Object.keys(PERIODS).map(key => [key, readWindow(account, key, now)]));
  const week = reads.week;
  const [stateLabel, stateTone] = stateOf(account);
  return {
    account, reads, week, stateLabel, stateTone,
    value: week.amount ?? null,
    tone: toneOf(week),
    failed: ['auth', 'error'].includes(account.state),
  };
}

function orderedAccounts() {
  const accounts = snapshot?.accounts ?? [];
  if (!prefs.order) return accounts;
  const rank = new Map(prefs.order.map((id, i) => [id, i]));
  // 순서를 정한 뒤 새로 연결한 계정은 맨 뒤에 연결한 순서대로 붙는다.
  return accounts
    .map((account, i) => [account, rank.get(account.id) ?? prefs.order.length + i])
    .sort((a, b) => a[1] - b[1])
    .map(([account]) => account);
}

function visibleAccounts() {
  const accounts = orderedAccounts();
  if (!prefs.watched) return accounts;
  const watched = new Set(prefs.watched);
  return accounts.filter(account => watched.has(account.id));
}

function columnsFor(count) {
  if (count <= MAX_COLUMNS) return Math.max(count, 1);
  return Math.ceil(count / Math.ceil(count / MAX_COLUMNS));
}

function ring(view, size = RING.size, r = RING.r) {
  const c = size / 2;
  const box = svg('svg', { viewBox: `0 0 ${size} ${size}`, class: 'w-ring', 'aria-hidden': 'true' });
  box.append(svg('circle', { class: 'w-track', cx: c, cy: c, r }));
  if (view.value !== null) {
    box.append(svg('circle', {
      class: 'w-arc', cx: c, cy: c, r, pathLength: 100,
      'stroke-dasharray': Math.max(view.value, 0.01) + ' 100',
    }));
  }
  return box;
}

function tile(view) {
  const { account } = view;
  const button = node('button', 'w-tile is-' + view.tone);
  button.type = 'button';
  button.dataset.id = account.id;
  button.classList.toggle('is-open', account.id === openId);
  button.classList.toggle('is-busy', account.stage === 'running');
  button.classList.toggle('is-queued', account.stage === 'queued');
  button.setAttribute('aria-expanded', String(account.id === openId));
  const parts = Object.entries(view.reads).map(([key, read]) => t(SHORT[key]) + ' ' + (read.amount === undefined ? read.text : read.text + '%'));
  const label = [account.alias, ...parts, view.stateLabel].join(' · ');
  button.title = label;
  button.setAttribute('aria-label', label);
  const face = node('span', 'w-face');
  face.append(ring(view));
  const center = node('span', 'w-center');
  if (view.value === null) center.textContent = '—';
  else center.append(String(Math.round(view.value)), node('small', '', '%'));
  face.append(center);
  if (view.failed) face.append(node('i', 'w-alert'));
  button.append(face, node('span', 'w-name', account.alias));
  return button;
}

function skeleton() {
  const item = node('span', 'w-tile w-skeleton');
  item.setAttribute('aria-hidden', 'true');
  item.append(node('span', 'w-face'), node('span', 'w-name'));
  return item;
}

// 접었을 때 머리줄에 보이는 대표 계정. 누르면 펼쳐서 그 계정 상세를 연다.
function pinChip(view) {
  const { account } = view;
  const button = node('button', 'w-pin is-' + view.tone);
  button.type = 'button';
  button.dataset.id = account.id;
  const value = view.value === null ? '—' : Math.round(view.value) + '%';
  button.title = t('{alias} · 주간 {value} · {state}', { alias: account.alias, value, state: view.stateLabel });
  button.setAttribute('aria-label', t('{alias} 주간 {value}, 펼쳐서 상세 보기', { alias: account.alias, value }));
  button.append(ring(view, 20, 8), node('span', 'w-pin-name', account.alias), node('b', 'w-pin-value', value));
  if (view.failed) button.append(node('i', 'w-pin-alert'));
  return button;
}

function bar(read) {
  const track = node('span', 'w-bar');
  const fill = node('i');
  fill.style.width = (read.amount ?? 0) + '%';
  track.append(fill);
  return track;
}

function detail(view, now) {
  const { account } = view;
  const head = node('div', 'w-d-head');
  head.append(node('b', 'w-d-name', account.alias));
  const plan = quotaPlanLabel(account.plan);
  if (plan) head.append(node('span', 'w-d-plan', plan));
  head.append(node('span', 'w-badge w-tone-' + view.stateTone, view.stateLabel));
  const rows = [head];
  for (const key of ['week', 'five']) {
    const read = view.reads[key];
    const row = node('div', 'w-d-row is-' + toneOf(read));
    row.append(node('span', 'w-d-label', t(SHORT[key])), bar(read),
      read.amount === undefined
        ? node('b', 'w-d-value w-d-word', read.text)
        : node('b', 'w-d-value', read.isPrevious ? t('이전 {value}%', { value: read.text }) : read.text + '%'));
    rows.push(row, node('small', 'w-d-note', read.isPrevious && read.resetText ? read.resetText + ' · ' + read.note : read.note));
  }
  if (account.message) rows.push(node('p', 'w-d-reason', messageText(account.message)));
  const foot = node('div', 'w-d-foot');
  const at = confirmedAt(account);
  const go = node('button', 'w-link', t('대시보드에서 보기'));
  go.type = 'button';
  go.addEventListener('click', () => api.openDashboard(account.id));
  foot.append(node('span', '', at === null ? t('아직 확인한 값 없음') : t('확인 {time}', { time: kst(at, now, true) })), go);
  rows.push(foot);
  return rows;
}

function statusText(views, hasPins) {
  const batch = snapshot?.batch;
  if (batch) return t('조회 중 {done}/{total}', { done: batch.done, total: batch.total });
  if (!views.length) return '';
  const alerts = views.filter(v => v.tone === 'warning' || v.tone === 'critical' || v.failed).length;
  const warning = alerts ? t('주의 {n}', { n: alerts }) : '';
  if (prefs.folded && hasPins) return warning;
  if (prefs.folded) {
    const lowest = views.filter(v => v.value !== null).sort((a, b) => a.value - b.value)[0];
    return [lowest ? t('최저 {alias} {value}%', { alias: lowest.account.alias, value: Math.round(lowest.value) }) : '', warning]
      .filter(Boolean).join(' · ');
  }
  return [t('{n}개 계정', { n: views.length }), warning].filter(Boolean).join(' · ');
}

function renderFoot(accounts, now) {
  const batch = snapshot?.batch;
  const online = snapshot?.network === 'internet';
  el.foot.classList.toggle('is-running', Boolean(batch) || refreshing);
  el.progress.style.transform = 'scaleX(' + (batch ? batch.done / Math.max(batch.total, 1) : 0) + ')';
  el.refresh.disabled = !snapshot || refreshing || Boolean(batch) || !online || accounts.length === 0;
  el.refresh.querySelector('span').textContent = batch ? t('조회 중 {done}/{total}', { done: batch.done, total: batch.total }) : t('전체 새로고침');
  const autoOn = Boolean(auto?.enabled && auto.days.length);
  if (refreshError) el.last.textContent = refreshError;
  else if (snapshot && !online) el.last.textContent = t(snapshot.network === 'nexus' ? '업무망 · 저장된 값' : '망 확인 전 · 저장된 값');
  else if (!Number.isFinite(snapshot?.lastAllAt)) el.last.textContent = t('아직 전체 조회 전');
  else el.last.textContent = t('마지막 {time}', { time: clockText(snapshot.lastAllAt, now, true) });
  if (autoOn && auto.nextAt && !refreshError && online) el.last.append(node('small', '', t('다음 자동 {time}', { time: clockText(auto.nextAt, now) })));
  // 줄여 쓴 시각이라도 잘릴 수 있으니, 올리면 연도까지 다 보이게 한다.
  el.last.title = [
    Number.isFinite(snapshot?.lastAllAt) && !refreshError && online ? t('마지막 {time}', { time: fullClock(snapshot.lastAllAt, true) }) : '',
    autoOn && auto.nextAt && !refreshError && online ? t('다음 자동 {time}', { time: fullClock(auto.nextAt) }) : '',
  ].filter(Boolean).join('\n');
  el.last.classList.toggle('is-error', Boolean(refreshError));
  el.autoOpen.classList.toggle('is-on', autoOn);
  el.autoOpen.title = autoOn ? t('자동 새로고침 · 30분 주기 · {hours}', { hours: autoHoursText(auto) }) : t('자동 새로고침 · 꺼짐');
}

function showEmpty(text, action, onClick) {
  el.empty.hidden = false;
  el.empty.querySelector('p').textContent = text;
  const button = el.empty.querySelector('button');
  button.textContent = action;
  button.onclick = onClick;
}

function render() {
  // 끄는 동안 카드를 다시 그리면 잡고 있던 카드가 사라진다. 놓은 뒤에 그린다.
  if (drag?.active) { renderLater = true; return; }
  clearTimeout(timer);
  const now = Date.now();
  const accounts = snapshot?.accounts ?? [];
  let views = visibleAccounts().map(account => summarize(account, now));
  if (prefs.sortLow) views = views.sort((a, b) => (a.value ?? 101) - (b.value ?? 101));
  if (!views.some(view => view.account.id === openId)) openId = null;

  el.w.classList.toggle('is-folded', prefs.folded && !panel);
  el.fold.setAttribute('aria-expanded', String(!prefs.folded));
  el.pick.setAttribute('aria-pressed', String(panel === 'pick'));
  el.autoOpen.setAttribute('aria-pressed', String(panel === 'auto'));
  const pinViews = pins.map(id => accounts.find(account => account.id === id)).filter(Boolean).map(account => summarize(account, now));
  const showPins = prefs.folded && !panel && pinViews.length > 0;
  el.pins.hidden = !showPins;
  el.w.classList.toggle('has-pins', showPins);
  if (showPins) el.pins.replaceChildren(...pinViews.map(pinChip));
  el.status.textContent = snapshot ? statusText(views, pinViews.length > 0) : t('읽는 중…');
  shownIds = views.map(view => view.account.id);
  el.picker.hidden = panel !== 'pick';
  el.autoPanel.hidden = panel !== 'auto';
  el.foot.hidden = panel === 'pick';
  el.grid.hidden = Boolean(panel) || (snapshot && views.length === 0);
  el.empty.hidden = true;
  if (snapshot) {
    el.grid.style.setProperty('--cols', String(columnsFor(views.length)));
    el.grid.replaceChildren(...views.map(tile));
  } else {
    el.grid.style.setProperty('--cols', '3');
    el.grid.replaceChildren(...Array.from({ length: 3 }, skeleton));
  }

  const open = views.find(view => view.account.id === openId);
  el.detail.hidden = Boolean(panel) || !open;
  if (open) el.detail.replaceChildren(...detail(open, now));

  if (panel === 'pick') renderPicker(orderedAccounts());
  else if (panel === 'auto') renderAuto();
  else if (snapshot && accounts.length === 0) showEmpty(t('연결한 계정이 없습니다.'), t('대시보드에서 연결'), () => api.openDashboard());
  else if (snapshot && views.length === 0) showEmpty(t('표시할 계정을 선택하세요.'), t('계정 선택'), () => setPanel('pick'));
  renderFoot(accounts, now);

  const wait = nextChangeIn(accounts, now);
  if (wait !== null) timer = setTimeout(render, wait);
}

function renderPicker(accounts) {
  const watched = new Set(prefs.watched ?? accounts.map(account => account.id));
  const query = el.search.value.trim().toLowerCase();
  el.search.hidden = accounts.length < SEARCH_FROM;
  el.sort.checked = prefs.sortLow;
  const focused = document.activeElement?.value;
  el.list.replaceChildren(...accounts
    .filter(account => !query || account.alias.toLowerCase().includes(query))
    .map(account => {
      const item = node('li');
      const label = node('label');
      const box = node('input');
      box.type = 'checkbox';
      box.value = account.id;
      box.checked = watched.has(account.id);
      label.append(box, node('span', 'w-p-name', account.alias));
      const plan = quotaPlanLabel(account.plan);
      if (plan) label.append(node('small', '', plan));
      item.append(label);
      return item;
    }));
  if (focused) el.list.querySelector(`input[value="${CSS.escape(focused)}"]`)?.focus();
  el.count.textContent = t('{shown}/{total}개 표시', { shown: accounts.filter(a => watched.has(a.id)).length, total: accounts.length });
}

function setWatched(ids) {
  prefs.watched = ids;
  savePrefs();
  render();
}

// 위젯 아래줄은 좁다. 오늘은 시각만, 어제·내일은 말로, 그 밖에는 연도를 뺀 월.일로 줄인다.
// now 자리에 NaN을 주면 kst는 오늘로 줄이지 않고 연도까지 쓴다.
const fullClock = (at, seconds = false) => kst(at, NaN, seconds);
const kstDay = at => Math.floor((at + 9 * 3600_000) / 86400_000);
function clockText(at, now, seconds = false) {
  const full = kst(at, now, seconds);
  if (!Number.isFinite(at)) return full;
  const time = full.slice(full.lastIndexOf(' ') + 1);
  const gap = kstDay(at) - kstDay(now);
  if (gap === 0) return time;
  if (gap === 1) return t('내일 {time}', { time });
  if (gap === -1) return t('어제 {time}', { time });
  return full.slice(5, 10) + ' ' + time;
}
const hourLabel = value => String(value).padStart(2, '0') + ':00';

function fillHours(select, from, to) {
  select.replaceChildren(...Array.from({ length: to - from + 1 }, (_, i) => new Option(hourLabel(from + i), String(from + i))));
}

function renderAuto() {
  if (!auto) return;
  el.autoOn.checked = auto.enabled;
  el.autoPanel.classList.toggle('is-off', !auto.enabled);
  el.autoStart.value = String(auto.start);
  el.autoEnd.value = String(auto.end);
  for (const chip of el.autoDays.children) chip.setAttribute('aria-pressed', String(auto.days.includes(Number(chip.value))));
  el.autoNext.textContent = !auto.enabled ? t('꺼져 있음')
    : !auto.days.length ? t('요일을 하나 이상 고르세요')
    : auto.nextAt ? t('{hours} · 다음 {time}', { hours: autoHoursText(auto), time: clockText(auto.nextAt, Date.now()) }) : autoHoursText(auto);
  el.autoError.hidden = !autoError;
  el.autoError.textContent = autoError;
}

async function saveAuto(patch) {
  if (!auto) return;
  autoError = '';
  try { acceptAuto(await api.setAuto({ ...auto, ...patch })); }
  catch (error) {
    autoError = (error instanceof Error ? error.message : t('설정을 저장하지 못했습니다.'))
      .replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
    render();
  }
}

function acceptAuto(value) {
  if (!value) return;
  auto = value;
  render();
}

function setPanel(next) {
  const was = panel;
  panel = next;
  if (panel) {
    el.search.value = '';
    prefs.folded = false;
    savePrefs();
  }
  render();
  if (panel === 'pick') (el.search.hidden ? el.list.querySelector('input') : el.search)?.focus();
  else if (panel === 'auto') el.autoOn.focus();
  else (was === 'auto' ? el.autoOpen : el.pick).focus();
}

function accept(value) {
  if (!value || (snapshot && value.revision < snapshot.revision)) return;
  snapshot = value;
  // 고른 뒤 해제된 계정 id 는 목록에서 지운다.
  if (prefs.watched) {
    const ids = new Set(snapshot.accounts.map(account => account.id));
    const kept = prefs.watched.filter(id => ids.has(id));
    if (kept.length !== prefs.watched.length) { prefs.watched = kept; savePrefs(); }
  }
  render();
}

async function refreshAll() {
  if (refreshing || snapshot?.batch) return;
  refreshing = true;
  refreshError = '';
  render();
  try { accept(await api.refreshAll()); }
  catch (error) {
    refreshError = (error instanceof Error ? error.message : t('조회하지 못했습니다.'))
      .replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
  }
  finally { refreshing = false; render(); }
}

el.grid.addEventListener('click', event => {
  const button = event.target.closest('.w-tile');
  if (!button || suppressClick) return;
  openId = openId === button.dataset.id ? null : button.dataset.id;
  render();
  el.grid.querySelector(`[data-id="${CSS.escape(button.dataset.id)}"]`)?.focus();
});
// 보이는 계정들의 새 순서를 전체 순서에 반영한다. 숨긴 계정은 제자리에 둔다.
function applyOrder(ids) {
  const moved = new Set(ids);
  let next = 0;
  prefs.order = orderedAccounts().map(account => account.id).map(id => (moved.has(id) ? ids[next++] : id));
  // 직접 순서를 정하면 잔여 적은 순 정렬은 끈다. 다시 켜도 정한 순서는 남는다.
  prefs.sortLow = false;
  savePrefs();
  render();
}

function moveTo(id, targetId, after) {
  const ids = shownIds.filter(item => item !== id);
  const at = ids.indexOf(targetId);
  if (at < 0) return;
  ids.splice(at + (after ? 1 : 0), 0, id);
  if (ids.join() !== shownIds.join()) applyOrder(ids);
}

function markDrop(target, x) {
  for (const item of el.grid.querySelectorAll('.drop-before, .drop-after')) item.classList.remove('drop-before', 'drop-after');
  drag.target = null;
  if (!target) return;
  const box = target.getBoundingClientRect();
  const after = x > box.left + box.width / 2;
  target.classList.add(after ? 'drop-after' : 'drop-before');
  drag.target = { id: target.dataset.id, after };
}

// 카드를 누른 채 6px 넘게 움직이면 끌기로 본다. 그보다 짧으면 지금처럼 상세를 연다.
el.grid.addEventListener('pointerdown', event => {
  const card = event.target.closest('.w-tile:not(.w-skeleton)');
  if (!card || event.button !== 0 || !snapshot) return;
  drag = { id: card.dataset.id, card, x: event.clientX, y: event.clientY, pointer: event.pointerId, active: false, target: null };
});
el.grid.addEventListener('pointermove', event => {
  if (!drag || event.pointerId !== drag.pointer) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!drag.active) {
    if (Math.hypot(dx, dy) < 6) return;
    drag.active = true;
    drag.card.setPointerCapture(drag.pointer);
    drag.card.classList.add('is-dragging');
    el.grid.classList.add('is-sorting');
  }
  drag.card.style.transform = `translate(${dx}px, ${dy}px) scale(1.06)`;
  const over = document.elementsFromPoint(event.clientX, event.clientY)
    .map(item => item.closest?.('.w-tile')).find(item => item && item !== drag.card && el.grid.contains(item));
  markDrop(over ?? null, event.clientX);
});
function endDrag(event) {
  if (!drag || event.pointerId !== drag.pointer) return;
  const done = drag;
  drag = null;
  if (!done.active) return;
  suppressClick = true;
  setTimeout(() => { suppressClick = false; });
  done.card.style.transform = '';
  done.card.classList.remove('is-dragging');
  el.grid.classList.remove('is-sorting');
  for (const item of el.grid.querySelectorAll('.drop-before, .drop-after')) item.classList.remove('drop-before', 'drop-after');
  if (event.type === 'pointerup' && done.target) moveTo(done.id, done.target.id, done.target.after);
  if (renderLater) { renderLater = false; render(); }
}
el.grid.addEventListener('pointerup', endDrag);
el.grid.addEventListener('pointercancel', endDrag);
// 키보드: 카드에서 Alt + 방향키로 한 칸(위아래는 한 줄)씩 옮긴다.
el.grid.addEventListener('keydown', event => {
  const card = event.target.closest('.w-tile');
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columnsFor(shownIds.length), ArrowDown: columnsFor(shownIds.length) }[event.key];
  if (!card || !event.altKey || !step) return;
  event.preventDefault();
  const from = shownIds.indexOf(card.dataset.id);
  const to = Math.max(0, Math.min(shownIds.length - 1, from + step));
  if (to === from) return;
  const ids = shownIds.filter(id => id !== card.dataset.id);
  ids.splice(to, 0, card.dataset.id);
  applyOrder(ids);
  el.grid.querySelector(`[data-id="${CSS.escape(card.dataset.id)}"]`)?.focus();
});
el.pins.addEventListener('click', event => {
  const chip = event.target.closest('.w-pin');
  if (!chip) return;
  prefs.folded = false;
  openId = chip.dataset.id;
  savePrefs();
  render();
});
onPinsChanged(next => { pins = next; render(); });

el.list.addEventListener('change', event => {
  const ids = new Set(prefs.watched ?? snapshot.accounts.map(account => account.id));
  if (event.target.checked) ids.add(event.target.value);
  else ids.delete(event.target.value);
  // 목록 순서를 지켜 저장해야 위젯도 대시보드와 같은 순서로 보인다.
  setWatched(snapshot.accounts.map(account => account.id).filter(id => ids.has(id)));
});
$('all').addEventListener('click', () => setWatched(snapshot.accounts.map(account => account.id)));
$('none').addEventListener('click', () => setWatched([]));
el.sort.addEventListener('change', () => { prefs.sortLow = el.sort.checked; savePrefs(); render(); });
el.search.addEventListener('input', render);
$('done').addEventListener('click', () => setPanel(null));
el.pick.addEventListener('click', () => setPanel(panel === 'pick' ? null : 'pick'));
el.autoOpen.addEventListener('click', () => setPanel(panel === 'auto' ? null : 'auto'));
el.fold.addEventListener('click', () => {
  prefs.folded = !prefs.folded;
  panel = null;
  savePrefs();
  render();
});
el.refresh.addEventListener('click', refreshAll);
fillHours(el.autoStart, 0, 23);
fillHours(el.autoEnd, 1, 24);
el.autoDays.replaceChildren(...DAY_NAMES.map((name, day) => {
  const chip = node('button', 'w-day', t(name));
  chip.type = 'button';
  chip.value = String(day);
  return chip;
}));
el.autoOn.addEventListener('change', () => saveAuto({ enabled: el.autoOn.checked }));
el.autoStart.addEventListener('change', () => saveAuto({ start: Number(el.autoStart.value) }));
el.autoEnd.addEventListener('change', () => saveAuto({ end: Number(el.autoEnd.value) }));
el.autoDays.addEventListener('click', event => {
  const chip = event.target.closest('.w-day');
  if (!chip || !auto) return;
  const day = Number(chip.value);
  saveAuto({ days: auto.days.includes(day) ? auto.days.filter(d => d !== day) : [...auto.days, day] });
});
$('auto-weekdays').addEventListener('click', () => saveAuto({ days: [1, 2, 3, 4, 5] }));
$('auto-everyday').addEventListener('click', () => saveAuto({ days: [0, 1, 2, 3, 4, 5, 6] }));
$('auto-done').addEventListener('click', () => setPanel(null));
$('dash').addEventListener('click', () => api.openDashboard(openId));
$('minimize').addEventListener('click', () => api.minimize());
$('close').addEventListener('click', () => api.close());

// 항상 위는 창 설정이라 메인 프로세스가 기억한다. 화면은 받은 값을 그대로 보여 준다.
function showTop(on) {
  el.top.setAttribute('aria-pressed', String(on));
  el.top.title = t(on ? '항상 위 · 켜짐' : '항상 위 · 꺼짐 (작업표시줄에서 찾을 수 있습니다)');
}
el.top.addEventListener('click', () => {
  api.setTop(el.top.getAttribute('aria-pressed') !== 'true').then(showTop, () => {});
});
api.top().then(showTop, () => {});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (panel) setPanel(null);
  else if (openId) { openId = null; render(); }
});

// 창 크기를 내용에 맞춘다. 내용 폭은 창 폭과 무관하게 정해져서 서로 되먹임하지 않는다.
new ResizeObserver(() => {
  const box = el.w.getBoundingClientRect();
  api.resize(box.width, box.height);
}).observe(el.w);

api.onChanged(accept);
api.onAuto(acceptAuto);
api.auto().then(acceptAuto, () => {});
render();
api.state().then(accept, () => {
  el.status.textContent = t('읽기 실패');
  showEmpty(t('잔여량을 읽지 못했습니다.'), t('다시 읽기'), () => api.state().then(accept, () => {}));
});
