import { language, locale, localize, t } from './i18n.js';
import { refreshHistory } from './history-view.js';
import { mountQuota } from './quota-view.js';
import { mountSettings, takeReturnToSettings } from './settings-view.js';
import { renderWhatsNew } from './whats-new-view.js';
import { statusClass, statusKind } from './panels/version-tiles.js';

const AUTO_REFRESH_MS = 10 * 60_000;

// 사용자 데이터를 채우기 전에 HTML 의 문구를 먼저 바꾼다.
document.documentElement.lang = language();
localize(document);

const updatedEl = document.getElementById('updated');
const refreshBtn = document.getElementById('refresh');
const summaryEl = document.getElementById('summary');
const mounted = new Map();

const quotaView = document.getElementById('quota-view');
let quotaScreen;
let settingsScreen;

// 상단 탭 하나가 화면 하나다. open 은 그 화면으로 바꿀 때마다 부른다.
const VIEWS = {
  dashboard: { view: document.getElementById('dashboard-view'), tab: document.getElementById('view-dashboard') },
  quota: {
    view: quotaView,
    tab: document.getElementById('view-quota'),
    open() {
      if (quotaScreen) quotaScreen.reload();
      else quotaScreen = mountQuota(quotaView, window.dashboard.quota);
    },
  },
  settings: {
    view: document.getElementById('settings-view'),
    tab: document.getElementById('view-settings'),
    open(options) {
      settingsScreen ??= mountSettings(document.getElementById('settings-view'), window.dashboard.settings);
      settingsScreen.open(options);
    },
  },
};

function showView(name, options) {
  if (!VIEWS[name].view.hidden) return;
  for (const [key, { view, tab }] of Object.entries(VIEWS)) {
    view.hidden = key !== name;
    if (key === name) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  document.getElementById('dashboard-tools').hidden = name !== 'dashboard';
  document.querySelector('.topbar-status').hidden = name !== 'dashboard';
  VIEWS[name].open?.(options);
}
for (const [name, { tab }] of Object.entries(VIEWS)) tab.addEventListener('click', () => showView(name));
// 미니 위젯에서 '대시보드에서 보기'를 누르면 구독 잔여량 화면으로 바꿔 그 계정을 띄운다.
window.dashboard.quota.onFocus((id) => {
  showView('quota');
  quotaScreen.select(id);
});
// 언어를 바꾸면 화면을 다시 불러오므로, 보던 환경설정으로 돌아간다.
if (takeReturnToSettings()) showView('settings', { focusLanguage: true });

// 패널 id 와 같은 이름의 /panels/<id>.js 가 화면을 그린다.
async function mount(panel) {
  const section = document.createElement('section');
  section.className = 'panel';
  section.dataset.panel = panel.id;
  const title = document.createElement('h2');
  title.className = 'panel-title';
  const body = document.createElement('div');
  let dots = null;
  // 가운데 패널은 남는 높이를 차트가 채워야 해서 접지 않는다.
  if (panel.slot === 'center') {
    title.textContent = t(panel.title);
    body.style.cssText = 'flex:1;min-height:0;display:flex;flex-direction:column';
    section.append(title, body);
  } else {
    dots = collapsible(section, title, body, panel);
  }
  document.querySelector(`[data-slot="${panel.slot}"]`).append(section);
  const { render } = await import(`/panels/${panel.id}.js`);
  return { body, render, dots };
}

const COLLAPSED_KEY = 'collapsed-panels';

function collapsedIds() {
  try {
    return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]'));
  } catch {
    return new Set();
  }
}

function rememberCollapsed(id, collapsed) {
  const ids = collapsedIds();
  if (collapsed) ids.add(id);
  else ids.delete(id);
  try {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...ids]));
  } catch {
    // 저장이 막혀도 이번 실행 동안은 접힌 상태가 유지된다.
  }
}

// 제목을 누르면 접히고, 접힌 동안에는 제목 옆 점으로 항목별 상태가 남는다. 돌려주는 것은 그 점을 담는 칸이다.
function collapsible(section, title, body, panel) {
  section.classList.add('panel-collapsible');
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'panel-toggle';
  const chevron = span('', 'panel-chevron');
  chevron.setAttribute('aria-hidden', 'true');
  const dots = span('', 'panel-dots');
  toggle.append(chevron, span(t(panel.title), ''), dots);
  title.append(toggle);
  const fold = document.createElement('div');
  fold.className = 'panel-fold';
  fold.append(body);
  section.append(title, fold);

  const set = (collapsed) => {
    section.classList.toggle('panel-collapsed', collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
  };
  set(collapsedIds().has(panel.id));
  toggle.addEventListener('click', () => {
    const collapsed = !section.classList.contains('panel-collapsed');
    set(collapsed);
    rememberCollapsed(panel.id, collapsed);
  });
  return dots;
}

function renderDots(dots, items) {
  const updates = items.filter((item) => statusKind(item) === 'available').length;
  dots.replaceChildren(
    ...items.map((item) => {
      const dot = span('', `panel-dot ${statusClass(item)}`);
      dot.title = t(item.name);
      return dot;
    }),
    ...(updates ? [span(t('업데이트 {n}', { n: updates }), 'panel-count status-update')] : []),
  );
}

function showError(body, message) {
  const p = document.createElement('p');
  p.className = 'panel-error';
  p.textContent = t('! 불러오기 실패: {message}', { message: t(message) });
  body.replaceChildren(p);
}

// 순서대로 이어 붙일 요약 조각. 0개인 조각은 건너뛴다.
const SUMMARY_SEGMENTS = [
  { kinds: ['available'], text: '업데이트 {n}개', className: 'status-update' },
  { kinds: ['missing'], text: '설치 안 됨 {n}개', className: 'status-problem' },
  { kinds: ['skipped', 'unknown'], text: '확인 못 함 {n}개', className: 'muted' },
  { kinds: ['current'], text: '최신 {n}개', className: 'muted' },
];

function renderSummary(snapshot) {
  // 넣을지 말지 고르는 항목(optional)은 요약에 세지 않는다.
  const kinds = snapshot.panels
    .flatMap((panel) => panel.data?.items ?? [])
    .map(statusKind)
    .filter((kind) => kind !== 'optional');
  summaryEl.hidden = kinds.length === 0;
  if (kinds.length === 0) return;
  const count = (wanted) => kinds.filter((kind) => wanted.includes(kind)).length;
  const nodes = [];
  if (count(['current']) === kinds.length) {
    nodes.push(span(t('✓ {n}개 모두 최신', { n: kinds.length }), 'status-ok'));
  } else {
    for (const { kinds: wanted, text, className } of SUMMARY_SEGMENTS) {
      const n = count(wanted);
      if (n === 0) continue;
      if (nodes.length) nodes.push(span(' · ', 'muted'));
      nodes.push(span(t(text, { n }), className));
    }
  }
  summaryEl.replaceChildren(...nodes);
}

function span(text, className) {
  const el = document.createElement('span');
  el.className = className;
  el.textContent = text;
  return el;
}

async function paintPanels(snapshot) {
  for (const panel of snapshot.panels) {
    if (!mounted.has(panel.id)) mounted.set(panel.id, mount(panel));
  }
  await Promise.all(
    snapshot.panels.map(async (panel) => {
      const { body, render, dots } = await mounted.get(panel.id);
      if (panel.error) showError(body, panel.error);
      else render(body, panel.data);
      if (dots) renderDots(dots, panel.data?.items ?? []);
    }),
  );
  renderSummary(snapshot);
}

let freshShown = false;

// 첫 확인이 끝나기 전까지 지난번 결과를 먼저 보여 준다. 새 결과가 먼저 오면 아무것도 하지 않는다.
async function showSaved() {
  const snapshot = await window.dashboard.savedSnapshot().catch(() => null);
  if (!snapshot || freshShown) return;
  await paintPanels(snapshot);
  if (freshShown) return;
  const at = new Date(snapshot.generatedAt).toLocaleString(locale(), {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  setStatus({ label: t('이전 확인'), time: at, notes: [t('확인 중')], tone: 'busy' });
}

// 상태 줄은 라벨·시각·짧은 표시로 나눠 그린다. 시각만 고정폭으로 두고 나머지는 본문 글꼴을 쓴다.
function setStatus({ label, time = '', notes = [], tone = '', title = '' }) {
  const part = (tag, cls, text) => {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    return node;
  };
  updatedEl.replaceChildren(
    part('span', 'sync-label', label),
    ...(time ? [part('time', 'sync-time', time)] : []),
    ...notes.map((note) => part('span', 'sync-note', note)),
  );
  updatedEl.dataset.tone = tone;
  updatedEl.title = title;
}

// 마지막 확인이 알려 준 값. 업무망이면 false 라서 주기적인 확인을 건너뛴다.
let autoRefresh = true;
let lastStatus = null;

async function refresh(force = false) {
  refreshBtn.disabled = true;
  if (lastStatus) setStatus({ ...lastStatus, notes: [t('확인 중')], tone: 'busy' });
  try {
    const snapshot = await window.dashboard.snapshot(force);
    freshShown = true;
    await paintPanels(snapshot);
    renderWhatsNew(snapshot.whatsNew);
    refreshHistory();
    autoRefresh = snapshot.autoRefresh;
    lastStatus = {
      label: t('마지막 확인'),
      time: new Date(snapshot.generatedAt).toTimeString().slice(0, 8),
      notes: [t(snapshot.network), ...(autoRefresh ? [] : [t('자동 확인 꺼짐')])],
    };
    setStatus(lastStatus);
  } catch (err) {
    setStatus({ label: t('불러오지 못했습니다'), notes: [err.message], tone: 'error', title: err.message });
  } finally {
    refreshBtn.disabled = false;
  }
}

refreshBtn.addEventListener('click', () => refresh(true));

const reportBtn = document.getElementById('report');
reportBtn.addEventListener('click', async () => {
  reportBtn.disabled = true;
  reportBtn.textContent = t('만드는 중…');
  try {
    const file = await window.dashboard.errorReport();
    reportBtn.title = t('저장됨: {file}', { file });
    reportBtn.textContent = t('저장됨 · 바탕화면');
  } catch (err) {
    reportBtn.textContent = t('리포트 실패');
    reportBtn.title = err.message;
  } finally {
    reportBtn.disabled = false;
    setTimeout(() => (reportBtn.textContent = t('오류 리포트')), 5000);
  }
});
// 이 PC 에 소스 폴더가 있을 때만 보인다.
const installerBtn = document.getElementById('installer');
window.dashboard.appVersion().then((label) => (document.getElementById('app-version').textContent = label));
window.dashboard.canBuildInstaller().then((ok) => (installerBtn.hidden = !ok));
installerBtn.addEventListener('click', async () => {
  installerBtn.disabled = true;
  try {
    await window.dashboard.buildInstaller();
    installerBtn.textContent = t('창에서 진행 중');
  } catch (err) {
    installerBtn.textContent = t('실행 실패');
    installerBtn.title = err.message;
  } finally {
    setTimeout(() => {
      installerBtn.disabled = false;
      installerBtn.textContent = t('설치파일 만들기');
    }, 5000);
  }
});
window.addEventListener('dashboard:refresh', (event) => refresh(event.detail?.force ?? true));
setInterval(() => autoRefresh && refresh(), AUTO_REFRESH_MS);
showSaved();
refresh();
