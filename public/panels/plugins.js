import { t, tMessage } from '../i18n.js';
import { actionControls, statusView } from './version-tiles.js';
import { openReleases, syncReleases } from '../history-view.js';
import { anyOpen, hasTips, isOpen, onChange, tagline, toggle } from '../plugin-tips-view.js';

const AGENTS = { claude: 'Claude', codex: 'Codex' };

// 보기 필터. 새로고침으로 다시 그려도 남도록 모듈에 둔다.
const FILTERS = [
  { id: 'all', label: '전체', test: () => true },
  { id: 'update', label: '업데이트', test: (items) => items.some((item) => statusView(item).kind === 'available') },
  { id: 'missing', label: '미설치', test: (items) => items.some((item) => !item.version) },
];
let filter = 'all';

// 팁 화면이 닫기 버튼이나 Escape 로 닫혀도 행 표시가 따라오도록 지금 그려진 행을 기억한다.
let sync = () => {};
onChange(() => sync());

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function button(className, text) {
  const el = element('button', className, text);
  el.type = 'button';
  return el;
}

// Claude·Codex 이름표. 색 네모가 토큰 사용량 차트의 색과 같다.
function agentLabel(agent) {
  const label = element('span', 'plugin-column');
  const swatch = element('span', `swatch swatch-${agent}`);
  label.append(swatch, AGENTS[agent]);
  return label;
}

// 한 플러그인의 Claude 또는 Codex 칸. 위에는 할 일이 있으면 버튼, 없으면 상태가 있고, 아래에는 버전이 있다.
// 전체 버전(커밋 포함), 출처, 메모는 툴팁으로 본다.
function agentCell(item, update) {
  const status = statusView(item);
  const cell = element('div', 'plugin-cell');
  cell.setAttribute('role', 'group');
  cell.setAttribute('aria-label', `${item.name} ${AGENTS[item.agent]}`);
  const current = item.version ? t('설치된 버전 {version}', { version: t(item.version) }) : t(item.problem);
  cell.title = [current, item.source, item.note].filter(Boolean).map(tMessage).join('\n');
  if (!item.version) {
    // 설치할 수 없는 이유는 길어서 목록 위에 한 번만 적는다(renderNotice).
    cell.append(update ?? element('span', `plugin-state ${status.className}`, '–'));
    return cell;
  }
  const version = t(item.version).split(' ')[0];
  cell.append(
    update ?? element('span', `plugin-state ${status.className}`, status.text),
    update && status.kind !== 'current'
      ? element('span', `plugin-version ${status.className}`, status.text)
      : element('span', 'plugin-version', version),
  );
  return cell;
}

// 삭제는 확인 창 대신 행 안에서 묻는다. 고른 답으로 풀리는 Promise 를 돌려준다.
function askInRow(row, item) {
  row.querySelector('.plugin-confirm')?.remove();
  return new Promise((resolve) => {
    const where = AGENTS[item.agent];
    const box = element('div', 'plugin-confirm');
    const question = t('{name} 을(를) {where} 에서 삭제할까요? 다시 설치할 수 있습니다.', { name: t(item.name), where });
    box.append(element('span', 'plugin-confirm-text', question));
    const cancel = button('plugin-confirm-cancel', t('취소'));
    const ok = button('plugin-confirm-ok', t('삭제'));
    const done = (answer) => {
      box.remove();
      resolve(answer);
    };
    cancel.addEventListener('click', () => done(false));
    ok.addEventListener('click', () => done(true));
    // Escape 는 이 물음만 닫는다. 열려 있는 팁 화면까지 닫히지 않게 한다.
    box.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      done(false);
    });
    box.append(cancel, ok);
    row.append(box);
    cancel.focus();
  });
}

// releaseItem: 릴리스 기록을 볼 수 있는 플러그인의 Claude 항목(없으면 undefined).
// 메뉴는 popover 라서 패널 밖으로 잘리지 않고, 바깥을 누르거나 다른 메뉴를 열면 저절로 닫힌다.
function menuFor(name, group, removeButtons, releaseItem) {
  const menu = element('div', 'plugin-menu');
  menu.popover = 'auto';
  menu.setAttribute('role', 'menu');
  const entry = (item) => {
    item.setAttribute('role', 'menuitem');
    // 고른 일을 하기 전에 메뉴부터 닫는다. 삭제 확인과 진행 상황은 행 안에서 본다.
    item.addEventListener('click', () => menu.hidePopover(), { capture: true });
    menu.append(item);
  };
  if (hasTips(group)) {
    const tips = button('', t('사용 팁 열기'));
    tips.addEventListener('click', () => {
      if (!isOpen(group)) toggle(group, name);
    });
    entry(tips);
  }
  if (releaseItem) {
    const releases = button('', t('릴리스 기록'));
    releases.addEventListener('click', () => openReleases({ id: group, name, installed: releaseItem.version }));
    entry(releases);
  }
  if (removeButtons.length) {
    if (menu.childElementCount) menu.append(element('hr'));
    for (const remove of removeButtons) {
      remove.className = 'plugin-menu-danger';
      entry(remove);
    }
  }
  if (!menu.childElementCount) return [];
  menu.querySelector('button').autofocus = true;
  // Escape 는 메뉴만 닫는다. 열려 있는 팁 화면까지 닫히지 않게 한다.
  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') event.stopPropagation();
  });

  const more = button('plugin-more', '⋯');
  more.setAttribute('aria-label', t('{name} 메뉴', { name }));
  more.setAttribute('aria-haspopup', 'menu');
  more.popoverTargetElement = menu;
  return [more, menu];
}

// 플러그인 하나가 한 행이다. 이름과 한 줄 설명, Claude 칸, Codex 칸, ⋯ 메뉴가 세로로 줄을 맞춘다.
// 설치와 업데이트는 그 칸에서 바로 누르고, 삭제는 ⋯ 메뉴에 있다. 행을 누르면 팁이 열린다.
function renderRow(items, marks) {
  const [first] = items;
  const group = first.group;
  const row = element('li', 'plugin-row');

  const name = button('plugin-name', first.name);
  const main = element('div', 'plugin-main');
  main.append(name);
  const line = tagline(group);
  if (line) {
    const desc = element('p', 'plugin-desc', line);
    desc.title = line;
    main.append(desc);
  }
  const messages = element('div', 'plugin-messages');
  messages.setAttribute('aria-live', 'polite');
  const removeButtons = [];

  const cells = Object.keys(AGENTS).map((agent) => {
    const item = items.find((candidate) => candidate.agent === agent);
    if (!item) return element('div', 'plugin-cell');
    const where = { agent: AGENTS[agent] };
    const controls = actionControls(item, statusView(item).kind, {
      remove: { label: t('{agent} 에서 삭제', where), running: t('{agent} 에서 삭제 중…', where) },
      confirmRemove: (target) => askInRow(row, target),
    });
    if (controls.remove) removeButtons.push(controls.remove);
    controls.message.dataset.agent = AGENTS[agent];
    messages.append(controls.message);
    return agentCell(item, controls.update);
  });

  row.append(main, ...cells, ...menuFor(first.name, group, removeButtons, items.find((item) => item.releases)), messages);

  if (hasTips(group)) {
    row.classList.add('plugin-row-selectable');
    const hint = element('span', 'tile-tips', t('팁 ›'));
    hint.setAttribute('aria-hidden', 'true');
    name.append(hint);
    const select = () => toggle(group, first.name);
    name.addEventListener('click', select);
    // 행의 빈 곳을 눌러도 팁이 열린다. 버튼과 확인 칸은 각자 할 일을 한다.
    row.addEventListener('click', (event) => {
      if (!event.target.closest('button, .plugin-menu, .plugin-confirm')) select();
    });
    marks.push(() => {
      const on = isOpen(group);
      row.classList.toggle('plugin-row-selected', on);
      name.setAttribute('aria-pressed', String(on));
    });
  } else {
    name.disabled = true;
  }
  return row;
}

// 이름에 포커스가 있을 때 ↑↓ 로 옆 플러그인으로 간다. 팁이 열려 있으면 팁도 따라 바뀐다.
function moveWithArrows(event) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  const name = event.target.closest('.plugin-name');
  if (!step || !name) return;
  event.preventDefault();
  const names = [...event.currentTarget.querySelectorAll('.plugin-name:not(:disabled)')];
  const next = names[names.indexOf(name) + step];
  if (!next) return;
  next.focus();
  if (anyOpen() && next.getAttribute('aria-pressed') !== 'true') next.click();
}

// 설치할 방법이 없는 이유(먼저 깔아야 하는 CLI, 목록 읽기 실패). 플러그인마다 같은 말이라 한 번씩만 적는다.
function renderNotice(items) {
  const blocked = items.filter((item) => !item.version && !item.updatable && item.problem);
  const reasons = new Set(blocked.map((item) => `${AGENTS[item.agent]}: ${t(item.problem)}`));
  return [...reasons].map((reason) => element('p', 'plugin-notice', reason));
}

function renderToolbar(groups, rowEls, onFilter) {
  const bar = element('div', 'plugin-toolbar');
  const filters = element('div', 'plugin-filters');
  filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', t('보기'));
  for (const option of FILTERS) {
    const count = groups.filter((items) => option.test(items)).length;
    const chip = button('plugin-filter');
    chip.append(t(option.label), element('span', 'plugin-filter-count', String(count)));
    chip.setAttribute('aria-pressed', String(filter === option.id));
    chip.addEventListener('click', () => onFilter(option.id));
    filters.append(chip);
  }
  bar.append(filters);

  // 업데이트가 둘 이상일 때만 한 번에 누르는 버튼을 둔다. 작업은 앞 작업이 끝나면 차례로 돈다.
  // 필터로 가려진 행도 센다.
  const pending = () => rowEls.flatMap((row) => [...row.querySelectorAll('.tile-update-available:not(:disabled)')]);
  if (pending().length > 1) {
    const all = button('plugin-update-all', t('모두 업데이트 {n}', { n: pending().length }));
    all.addEventListener('click', () => {
      all.disabled = true;
      for (const update of pending()) update.click();
    });
    bar.append(all);
  }
  return bar;
}

export function render(body, data) {
  const groups = new Map();
  for (const item of data.items) {
    const id = item.group ?? item.id;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(item);
  }
  const all = [...groups.values()];
  // 열려 있는 릴리스 기록이 지금 설치된 버전을 따라가게 한다.
  for (const item of data.items) if (item.releases) syncReleases({ id: item.id, installed: item.version });
  const marks = [];
  const rows = all.map((items) => ({ items, row: renderRow(items, marks) }));
  const list = element('ul', 'plugin-list');
  list.addEventListener('keydown', moveWithArrows);
  const columns = element('div', 'plugin-columns');
  // 칸마다 이름이 붙어 있어서(agentCell) 화면 읽기 프로그램에는 머리줄을 읽어 주지 않는다.
  columns.setAttribute('aria-hidden', 'true');
  columns.append(...Object.keys(AGENTS).map(agentLabel));
  const notice = renderNotice(data.items);
  const empty = element('p', 'plugin-empty');

  const apply = () => {
    const test = FILTERS.find((option) => option.id === filter).test;
    const shown = rows.filter(({ items }) => test(items));
    list.replaceChildren(...shown.map(({ row }) => row));
    columns.hidden = shown.length === 0;
    empty.hidden = shown.length > 0;
    empty.textContent = t(filter === 'update' ? '업데이트할 플러그인이 없습니다. 모두 최신입니다.' : '모든 플러그인이 설치돼 있습니다.');
  };
  const paint = () => {
    apply();
    const toolbar = renderToolbar(all, rows.map(({ row }) => row), (id) => { filter = id; paint(); });
    body.replaceChildren(toolbar, ...notice, columns, list, empty);
  };
  paint();
  sync = () => marks.forEach((mark) => mark());
  sync();
}
