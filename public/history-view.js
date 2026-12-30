// 상단 "업데이트 기록" 버튼으로 가운데 영역에 이 PC 에서 버전이 오른 기록을 보인다(기록은 main 의 whats-new.js).
// 플러그인 ⋯ 메뉴의 "릴리스 기록"도 같은 자리를 쓴다. 한 번에 하나만 열리고, 바꿔 열면 그 자리에서 내용만 바뀐다.
// 변경사항은 항목을 펼칠 때 받는다. 한꺼번에 받으면 GitHub API 한도가 든다.

import { locale, t } from './i18n.js';
import { anyOpen, closeTips, onChange } from './plugin-tips-view.js';
import { element, fillNotes, LOADING_NOTES } from './whats-new-view.js';

const button = document.getElementById('history');
const slot = () => document.querySelector('[data-slot="center"]');

// { kind: 'history' } 또는 { kind: 'releases', id, name, installed }. 닫혀 있으면 null.
let mode = null;
let section = null;
let list = null;
let shownKey = '';
let savedScroll = 0;
let savedPageScroll = 0;

function when(at) {
  if (!at) return t('날짜 기록 없음');
  return new Date(at).toLocaleString(locale(), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

// lib/versions.js 의 compareVersions 와 같다. 화면에서는 lib 를 못 불러온다.
function compareVersions(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff) return Math.sign(diff);
  }
  return 0;
}

// "변경사항" 버튼을 누르면 entry({ id, from, to })의 변경사항을 처음 한 번만 받아 펼친다.
function attachNotes(article, notes, entry) {
  notes.setAttribute('aria-expanded', 'false');
  let body = null;
  notes.addEventListener('click', () => {
    if (!body) {
      body = element('div', 'wn-body');
      body.append(element('p', 'wn-note', t(LOADING_NOTES)));
      article.append(body);
      fillNotes(body, entry);
    } else {
      body.hidden = !body.hidden;
    }
    notes.setAttribute('aria-expanded', String(!body.hidden));
  });
}

function entryElement(entry) {
  const article = element('article', 'wn-entry');
  const head = element('div', 'wn-entry-head');
  const label = element('div', 'wn-entry-label');
  label.append(
    element('span', 'history-when', when(entry.at)),
    element('span', 'wn-name', t(entry.name)),
    element('span', 'wn-versions', `${entry.from} → ${entry.to}`),
  );
  const tools = element('div', 'history-tools');
  const notes = element('button', 'wn-link', t('변경사항'));
  notes.type = 'button';
  const link = element('button', 'wn-link', t('전체 보기'));
  link.type = 'button';
  link.title = t('브라우저에서 전체 변경사항 열기');
  link.addEventListener('click', () => window.dashboard.openReleaseNotes(entry.id));
  tools.append(notes, link);
  head.append(label, tools);
  article.append(head);
  attachNotes(article, notes, entry);
  return article;
}

// 기다리는 사이에 닫혔거나 다른 목록으로 바뀌었으면 target 이 더 이상 list 가 아니다.
async function paintHistory(target) {
  let entries;
  try {
    entries = await window.dashboard.updateHistory();
  } catch (err) {
    if (list === target) target.replaceChildren(element('p', 'panel-error', t('! 불러오기 실패: {message}', { message: err.message })));
    shownKey = '';
    return;
  }
  // 기록이 그대로면 펼쳐 둔 변경사항을 지우지 않는다.
  const key = JSON.stringify(entries);
  if (list !== target || key === shownKey) return;
  shownKey = key;
  if (entries.length) target.replaceChildren(...entries.map(entryElement));
  else target.replaceChildren(element('p', 'tips-summary', t('아직 기록된 업데이트가 없습니다. Claude·Codex CLI 와 앱, pstack 의 버전이 오르면 여기에 쌓입니다.')));
}

function releaseElement(id, release, installed) {
  const article = element('article', 'wn-entry');
  const head = element('div', 'wn-entry-head');
  const label = element('div', 'wn-entry-label release-label');
  label.append(element('span', 'release-version', release.version));
  if (installed) {
    const order = compareVersions(release.version, installed);
    if (order > 0) label.append(element('span', 'release-badge release-new', t('새 버전')));
    else if (order === 0) label.append(element('span', 'release-badge release-installed', t('설치됨')));
  }
  if (release.title) label.append(element('span', 'release-title', release.title));
  if (release.date) {
    label.append(element('span', 'history-when', new Date(release.date).toLocaleDateString(locale(), { month: '2-digit', day: '2-digit' })));
  }
  const notes = element('button', 'wn-link', t('변경사항'));
  notes.type = 'button';
  head.append(label, notes);
  article.append(head);
  attachNotes(article, notes, { id, from: release.previous, to: release.version });
  return article;
}

function releaseSummary(releases, installed) {
  if (!installed) return t('설치돼 있지 않습니다.');
  const newer = releases.filter((r) => compareVersions(r.version, installed) > 0).length;
  return newer
    ? t('설치된 {installed} 보다 새 버전 {n}개', { installed, n: newer })
    : t('최신 버전({installed})이 설치돼 있습니다.', { installed });
}

async function paintReleases(target) {
  let result;
  try {
    result = await window.dashboard.releaseList(mode.id);
  } catch (err) {
    if (list === target) target.replaceChildren(element('p', 'panel-error', t('! 불러오기 실패: {message}', { message: err.message })));
    shownKey = '';
    return;
  }
  if (list !== target) return;
  // 기다리는 사이 설치 버전이 바뀌었을 수 있어서 지금 값으로 그린다.
  const { id, installed } = mode;
  const key = JSON.stringify([result, installed]);
  if (key === shownKey) return;
  shownKey = key;
  const rows = [];
  if (result.note) rows.push(element('p', 'wn-note', result.note));
  if (result.releases.length) {
    rows.push(element('p', 'tips-summary', releaseSummary(result.releases, installed)));
    rows.push(...result.releases.map((release) => releaseElement(id, release, installed)));
  }
  target.replaceChildren(...rows);
}

function paint() {
  if (mode.kind === 'history') paintHistory(list);
  else paintReleases(list);
}

function header() {
  const close = element('button', 'tips-close', t('닫기'));
  close.type = 'button';
  close.addEventListener('click', closeHistory);
  const head = element('div', 'tips-head');
  if (mode.kind === 'history') {
    head.append(element('h2', 'tips-title', t('업데이트 기록')), close);
    return head;
  }
  const { id } = mode;
  const full = element('button', 'wn-link', t('전체 보기'));
  full.type = 'button';
  full.title = t('브라우저에서 전체 변경 기록 열기');
  full.addEventListener('click', () => window.dashboard.openReleaseNotes(id));
  const tools = element('div', 'history-tools');
  tools.append(full, close);
  head.append(element('h2', 'tips-title', t('{name} 릴리스 기록', { name: mode.name })), tools);
  return head;
}

function show(next) {
  closeTips();
  const center = slot();
  // 이미 열려 있으면 내용만 바꾸고, 닫을 때 돌아갈 스크롤은 처음 열 때 것을 지킨다.
  if (!section) {
    savedScroll = center.scrollTop;
    savedPageScroll = window.scrollY;
    section = element('section', 'panel tips-view');
    center.prepend(section);
    center.classList.add('tips-open');
  }
  mode = next;
  shownKey = '';
  list = element('div', 'history-list');
  list.append(element('p', 'wn-note', t('불러오는 중…')));
  section.replaceChildren(header(), list);
  center.scrollTop = 0;
  section.scrollIntoView({ block: 'start' });
  button.setAttribute('aria-pressed', String(next.kind === 'history'));
  paint();
}

// restore: 플러그인 팁이 대신 열릴 때는 가운데 영역을 팁이 쓰므로 되돌리지 않는다.
function closeHistory({ restore = true } = {}) {
  if (!section) return;
  section.remove();
  section = null;
  list = null;
  mode = null;
  shownKey = '';
  button.setAttribute('aria-pressed', 'false');
  if (!restore) return;
  const center = slot();
  center.classList.remove('tips-open');
  center.scrollTop = savedScroll;
  window.scrollTo(0, savedPageScroll);
}

// 플러그인 ⋯ 메뉴의 "릴리스 기록". installed 는 지금 설치된 버전(없으면 null)이다.
export function openReleases({ id, name, installed }) {
  show({ kind: 'releases', id, name, installed });
}

// 플러그인 목록을 다시 그릴 때마다 부른다. 행에서 업데이트해 설치 버전이 바뀌면 열려 있는 목록의 표시도 따라간다.
export function syncReleases({ id, installed }) {
  if (mode?.kind !== 'releases' || mode.id !== id || mode.installed === installed) return;
  mode = { ...mode, installed };
  paint();
}

// 새로고침으로 버전이 오른 것이 잡히면 열려 있는 목록에도 바로 넣는다.
export function refreshHistory() {
  if (mode?.kind === 'history') paint();
}

button.addEventListener('click', () => (mode?.kind === 'history' ? closeHistory() : show({ kind: 'history' })));
onChange(() => {
  if (anyOpen()) closeHistory({ restore: false });
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeHistory();
});
