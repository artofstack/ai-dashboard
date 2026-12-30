import { t, tMessage } from '../i18n.js';

// 새로고침으로 타일을 다시 그려도 진행 중인 업데이트와 결과가 남도록 모듈에 둔다.
// 결과 문구는 업데이트가 부른 새로고침에서 한 번 보여 주고, 그다음 새로고침에서 지운다.
const updates = new Map();
// 타일 id 별로 지금 화면에 있는 버튼을 칠하는 함수. 진행 상황이 오면 이걸로 다시 칠한다.
const painters = new Map();

window.dashboard.onUpdateProgress((id, text) => {
  const state = updates.get(id);
  if (!state?.running) return;
  state.message = text;
  painters.get(id)?.(state);
});

function stateForRender(id) {
  const state = updates.get(id);
  if (!state || state.running) return state;
  if (state.shown) {
    updates.delete(id);
    return undefined;
  }
  state.shown = true;
  return state;
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

// 항목의 상태를 한 종류로 줄인다. 글자·색·요약 집계가 모두 이 값 하나로 갈린다.
// optional 인 항목(플러그인의 Codex 줄)은 안 깔려 있어도 문제가 아니라 고를 수 있는 것이다.
export function statusKind(item) {
  if (!item.version) return item.optional ? 'optional' : 'missing';
  if (item.update === 'available' || item.update === 'current' || item.update === 'skipped') return item.update;
  return 'unknown';
}

const STATUS = {
  missing: { className: 'status-problem', text: (item) => `! ${t(item.problem)}` },
  optional: { className: 'status-unknown', text: (item) => t(item.problem) },
  available: { className: 'status-update', text: (item) => `↑ ${tMessage(item.latest)}` },
  current: { className: 'status-ok', text: () => t('✓ 최신') },
  skipped: { className: 'status-unknown', text: () => t('확인 안 함') },
  unknown: { className: 'status-unknown', text: () => t('? 확인 실패') },
};

// 버튼 글자, 진행 중 글자, 결과 문구. 영어는 어순이 달라 조각을 이어 붙이지 않는다.
const ACTIONS = {
  update: { label: '업데이트', running: '업데이트 중…', done: '업데이트 완료' },
  install: { label: '설치', running: '설치 중…', done: '설치 완료' },
  remove: { label: '삭제', running: '삭제 중…', done: '삭제 완료' },
};

export const statusClass = (item) => STATUS[statusKind(item)].className;

// 상태 하나를 글자와 색으로 바꾼 것. 플러그인 배지처럼 줄 모양이 다른 곳에서 쓴다.
export function statusView(item) {
  const kind = statusKind(item);
  return { kind, className: STATUS[kind].className, text: STATUS[kind].text(item) };
}

// 버튼은 최신인 행에는 없을 수 있어서(button === null) 결과 문구와 따로 칠한다.
// 업데이트든 삭제든 진행 중이면 그 행의 버튼을 모두 막고, 누른 버튼에만 '… 중' 을 띄운다.
function paintActions(buttons, message, state) {
  for (const [action, { button, label, running }] of Object.entries(buttons)) {
    if (!button) continue;
    button.disabled = state?.running ?? false;
    button.textContent = state?.running && state.action === action ? running : label;
  }
  message.hidden = !state?.message;
  message.textContent = state?.message ?? '';
  message.className = `tile-update-message ${state?.ok === false ? 'status-problem' : 'muted'}`;
}

async function currentItem(id) {
  try {
    const snapshot = await window.dashboard.snapshot(true);
    return snapshot.panels.flatMap((panel) => panel.data?.items ?? []).find((item) => item.id === id) ?? null;
  } catch {
    return null;
  }
}

function actionButton(className) {
  const button = element('button', className);
  button.type = 'button';
  return button;
}

// 누른 작업을 돌리고 결과를 그 행에 남긴 뒤 새로고침한다. run 은 { result, changed } 를 돌려준다.
async function runAction(item, action, startMessage, paint, run) {
  const state = { running: true, action, message: startMessage };
  updates.set(item.id, state);
  paint(state);
  // 다른 작업이 도는 동안에는 그 작업이 끝나기를 기다린다.
  if (await window.dashboard.updatesBusy().catch(() => false)) {
    state.message = t('앞 작업이 끝나기를 기다리는 중');
    paint(state);
  }
  const { result, changed } = await run();
  updates.set(item.id, result);
  // 그 사이 타일이 다시 그려졌어도 아래 새로고침이 updates 의 결과로 다시 칠한다.
  // 그 새로고침이 결과를 보여 줄 첫 그리기라서, 여기서는 shown 을 표시하지 않는다.
  paint(result);
  // 아무것도 안 바꿨으면 방금 확인한 결과를 그대로 다시 그린다.
  window.dispatchEvent(new CustomEvent('dashboard:refresh', { detail: { force: changed } }));
}

// options.remove({ label, running })로 삭제 버튼 글자를 바꾸고, options.confirmRemove(item) 이 Promise<boolean> 으로 삭제를 묻는다.
// 없으면 버튼 글자는 업데이트·설치·삭제이고, 삭제는 확인 창으로 묻는다.
export function actionControls(item, kind, options = {}) {
  // 업데이트가 끝나 새로고침된 행은 이미 최신이라 버튼이 없지만, 결과 문구는 그 행에 떠야 한다.
  const state = stateForRender(item.id);
  const message = element('div', 'tile-update-message');
  // 설치돼 있지 않은데 버튼이 있는 경우(업무망 플러그인)는 새로 설치한다.
  const update = ACTIONS[item.version ? 'update' : 'install'];
  const words = ({ label, running }) => ({ button: null, label: t(label), running: t(running) });
  const buttons = {
    update: words(update),
    remove: options.remove ? { button: null, ...options.remove } : words(ACTIONS.remove),
  };
  if (item.updatable && (kind !== 'current' || (state?.running && state.action === 'update'))) {
    buttons.update.button = actionButton('tile-update');
    if (kind === 'available') buttons.update.button.classList.add('tile-update-available');
  }
  if (item.removable) buttons.remove.button = actionButton('tile-update tile-remove');
  const paint = (next) => paintActions(buttons, message, next);
  painters.set(item.id, paint);
  paint(state);

  buttons.update.button?.addEventListener('click', () =>
    runAction(item, 'update', t('최신 버전 확인 중'), paint, async () => {
      // 화면의 상태는 최대 10분 전 것이라, 누를 때 다시 확인해서 이미 최신이면 아무것도 하지 않는다.
      // 확인할 수 없는 항목(확인 실패, 확인 안 함)은 업데이트를 그대로 실행한다.
      const fresh = await currentItem(item.id);
      if (fresh?.update === 'current') {
        const message = t('이미 최신 버전입니다 ({version})', { version: t(fresh.version) });
        return { result: { ok: true, message }, changed: false };
      }
      const result = await window.dashboard.update(item.id);
      result.message ??= t(update.done);
      return { result, changed: true };
    }),
  );

  buttons.remove.button?.addEventListener('click', async () => {
    const where = item.agent === 'codex' ? 'Codex' : 'Claude';
    const ok = options.confirmRemove
      ? await options.confirmRemove(item)
      : window.confirm(t('{name} 을(를) {where} 에서 삭제할까요?\n필요하면 다시 설치할 수 있습니다.', { name: t(item.name), where }));
    if (!ok) return;
    runAction(item, 'remove', t('삭제 중'), paint, async () => {
      const result = await window.dashboard.remove(item.id);
      result.message ??= t(ACTIONS.remove.done);
      return { result, changed: true };
    });
  });

  return {
    update: buttons.update.button,
    remove: buttons.remove.button,
    buttons: [buttons.update.button, buttons.remove.button].filter(Boolean),
    message,
  };
}

// 한 항목이 한 줄이다. 출처와 메모는 줄에 두지 않고 마우스를 올렸을 때 툴팁으로 보인다.
// labelNode 를 주면 이름 대신 그것을 이름 칸에 둔다(플러그인 묶음의 Claude/Codex 표시).
export function renderTile(item, selection, marks = [], labelNode = null) {
  const kind = statusKind(item);
  const status = STATUS[kind];
  const tile = element('div', 'tile');
  tile.title = [item.source, item.note].filter(Boolean).map(tMessage).join('\n');

  const row = element('div', 'tile-row');
  const dot = element('span', `tile-dot ${status.className}`);
  dot.setAttribute('aria-hidden', 'true');
  const label = element('span', 'tile-label');
  label.append(labelNode ?? element('span', 'tile-name', t(item.name)));
  const statusText = status.text(item);
  const statusCell = element('span', `tile-status ${status.className}`, statusText);
  statusCell.title = statusText;
  row.append(dot, label);
  if (kind === 'missing' || kind === 'optional') {
    // 설치 안 된 이유는 길어서 버전 칸까지 차지한다.
    statusCell.classList.add('tile-status-wide');
    row.append(statusCell);
  } else {
    row.append(element('span', 'tile-version', t(item.version)), statusCell);
  }
  tile.append(row);

  if (item.updatable || item.removable) {
    const { buttons, message } = actionControls(item, kind);
    if (buttons.length) {
      const actions = element('span', 'tile-actions');
      actions.append(...buttons);
      row.append(actions);
    }
    tile.append(message);
  }

  if (selection?.isSelectable(item)) {
    tile.classList.add('tile-selectable');
    tile.tabIndex = 0;
    tile.setAttribute('role', 'button');
    label.append(element('span', 'tile-tips', t('팁 ›')));
    // 업데이트 버튼의 클릭과 키 입력은 타일 선택으로 번지지 않게 한다.
    tile.addEventListener('click', (event) => {
      if (!event.target.closest('.tile-actions')) selection.onSelect(item);
    });
    tile.addEventListener('keydown', (event) => {
      if (event.target !== tile || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      selection.onSelect(item);
    });
    marks.push(() => {
      const on = selection.isSelected(item);
      tile.classList.toggle('tile-selected', on);
      tile.setAttribute('aria-pressed', String(on));
    });
  }
  return tile;
}

// selection: { isSelectable(item), isSelected(item), onSelect(item) }. 주면 선택 가능한 타일을 눌러 고를 수 있다.
// 돌려주는 sync() 는 타일을 다시 그리지 않고 선택 표시만 맞춘다.
export function renderTiles(body, items, selection) {
  const marks = [];
  body.replaceChildren(...items.map((item) => renderTile(item, selection, marks)));
  const sync = () => marks.forEach((mark) => mark());
  sync();
  return sync;
}
