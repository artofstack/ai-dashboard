import { t } from './i18n.js';
import { PLUGIN_TIPS } from './plugin-tips.js';

const COPIED_MS = 1200;

// 선택된 플러그인. 타일이 다시 그려져도 남도록 모듈에 둔다.
let selected = null;
let section = null;
let savedScroll = 0;
let savedPageScroll = 0;
const listeners = new Set();

const slot = () => document.querySelector('[data-slot="center"]');

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function commandChip(command) {
  const row = element('div', 'tips-command-row');
  const chip = element('button', 'tips-command', command);
  chip.type = 'button';
  chip.title = t('눌러서 복사');
  const done = element('span', 'tips-copied', t('복사됨'));
  done.hidden = true;
  let timer;
  chip.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(command);
    } catch {
      // 복사가 막혀도 칩의 글자는 그대로 드래그해서 복사할 수 있다.
      return;
    }
    done.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { done.hidden = true; }, COPIED_MS);
  });
  row.append(chip, done);
  return row;
}

// 명령이 있는 항목은 왼쪽에 명령, 오른쪽에 설명을 두고, 명령 없는 안내는 한 칸으로 둔다.
function renderSection({ heading, items }, index) {
  const wrap = element('section', 'tips-section');
  wrap.id = `tips-section-${index}`;
  wrap.append(element('h3', 'tips-heading', t(heading)));
  const list = element('ul', 'tips-list');
  for (const item of items) {
    const li = element('li', item.command ? 'tips-item' : 'tips-item tips-note');
    if (item.command) li.append(commandChip(item.command));
    li.append(element('p', 'tips-text', t(item.text)));
    list.append(li);
  }
  wrap.append(list);
  return wrap;
}

// 처음 보는 사람이 바로 따라 칠 명령. 누르면 복사된다.
function renderQuick(quick) {
  const wrap = element('div', 'tips-quick');
  wrap.id = 'tips-quick';
  for (const { command, text } of quick) {
    const card = element('button', 'tips-quick-item');
    card.type = 'button';
    card.title = t('눌러서 복사');
    card.append(element('code', 'tips-quick-command', command), element('span', 'tips-quick-text', t(text)));
    let timer;
    card.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(command);
      } catch {
        return;
      }
      card.classList.add('tips-quick-copied');
      clearTimeout(timer);
      timer = setTimeout(() => card.classList.remove('tips-quick-copied'), COPIED_MS);
    });
    wrap.append(card);
  }
  return wrap;
}

// 스크롤해도 위에 붙어 있는 섹션 바로가기. 지금 보고 있는 섹션을 표시한다.
function renderNav(targets) {
  const nav = element('nav', 'tips-nav');
  nav.setAttribute('aria-label', t('팁 섹션'));
  // 끝쪽 섹션은 맨 위까지 올라오지 못하므로, 끝까지 스크롤된 동안에는 누른 섹션을 표시한다.
  let clicked = null;
  const links = targets.map(({ id, label }) => {
    const link = element('button', 'tips-nav-link', label);
    link.type = 'button';
    nav.append(link);
    const entry = { id, link };
    link.addEventListener('click', () => {
      clicked = entry;
      document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
    return entry;
  });
  const atBottom = () => {
    const center = slot();
    const inner = center.scrollHeight > center.clientHeight;
    return inner
      ? center.scrollTop + center.clientHeight >= center.scrollHeight - 2
      : window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  };
  const mark = () => {
    const navBottom = nav.getBoundingClientRect().bottom;
    let current = links[0];
    for (const entry of links) {
      const el = document.getElementById(entry.id);
      if (el && el.getBoundingClientRect().top <= navBottom + 8) current = entry;
    }
    if (clicked && atBottom()) current = clicked;
    for (const entry of links) entry.link.setAttribute('aria-current', String(entry === current));
  };
  // 사용자가 직접 스크롤하면 누른 섹션 표시를 놓는다.
  const release = () => { clicked = null; };
  return { nav, mark, release };
}

let unmarkScroll = () => {};

function paint(name, tips) {
  const head = element('div', 'tips-head');
  const title = element('div', 'tips-title-wrap');
  title.append(element('div', 'tips-kicker', t('사용 팁')), element('h2', 'tips-title', name));
  const close = element('button', 'tips-close', t('닫기 Esc'));
  close.type = 'button';
  close.addEventListener('click', closeTips);
  head.append(title, close);

  const targets = [
    ...(tips.quick?.length ? [{ id: 'tips-quick', label: t('자주 쓰는 것') }] : []),
    ...tips.sections.map(({ heading }, index) => ({ id: `tips-section-${index}`, label: t(heading) })),
  ];
  const { nav, mark, release } = renderNav(targets);
  section.replaceChildren(
    head,
    element('p', 'tips-summary', t(tips.summary)),
    nav,
    ...(tips.quick?.length ? [renderQuick(tips.quick)] : []),
    ...tips.sections.map(renderSection),
  );
  unmarkScroll();
  const center = slot();
  // 960px 이하에서는 가운데 영역 대신 페이지가 스크롤된다.
  center.addEventListener('scroll', mark, { passive: true });
  window.addEventListener('scroll', mark, { passive: true });
  window.addEventListener('wheel', release, { passive: true });
  window.addEventListener('touchstart', release, { passive: true });
  unmarkScroll = () => {
    center.removeEventListener('scroll', mark);
    window.removeEventListener('scroll', mark);
    window.removeEventListener('wheel', release);
    window.removeEventListener('touchstart', release);
  };
  mark();
}

function notify() {
  for (const fn of listeners) fn();
}

export function hasTips(id) {
  return Object.hasOwn(PLUGIN_TIPS, id);
}

// 플러그인 목록에 이름 아래 한 줄로 보이는 설명.
export function tagline(id) {
  const line = hasTips(id) ? PLUGIN_TIPS[id].tagline : null;
  return line ? t(line) : null;
}

export function isOpen(id) {
  return selected?.id === id;
}

export function anyOpen() {
  return selected !== null;
}

export function onChange(fn) {
  listeners.add(fn);
}

export function open(id, name) {
  if (!hasTips(id)) return;
  const center = slot();
  if (!selected) {
    savedScroll = center.scrollTop;
    savedPageScroll = window.scrollY;
    section = element('section', 'panel tips-view');
    center.prepend(section);
    center.classList.add('tips-open');
  }
  selected = { id, name };
  paint(name, PLUGIN_TIPS[id]);
  center.scrollTop = 0;
  // 960px 이하에서는 가운데 영역이 타일 아래로 내려가므로 팁이 보이는 곳까지 스크롤한다.
  section.scrollIntoView({ block: 'start' });
  notify();
}

export function closeTips() {
  if (!selected) return;
  selected = null;
  unmarkScroll();
  unmarkScroll = () => {};
  section.remove();
  section = null;
  const center = slot();
  center.classList.remove('tips-open');
  center.scrollTop = savedScroll;
  window.scrollTo(0, savedPageScroll);
  notify();
}

export function toggle(id, name) {
  if (isOpen(id)) closeTips();
  else open(id, name);
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && selected) closeTips();
});
