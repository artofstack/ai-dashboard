// 버전이 오른 CLI·데스크톱 앱의 변경사항을 가운데 영역 맨 위에 카드로 보인다.
// 확인을 누를 때까지 남고, 앱을 다시 켜도 남는다(기록은 main 의 whats-new.js).

import { t } from './i18n.js';

let section = null;
let shownKey = '';

const slot = () => document.querySelector('[data-slot="center"]');

export function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

// `코드`, **굵게**, [글](주소) 만 다룬다. 링크는 글자만 남긴다.
function inline(parent, text) {
  for (const part of text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/)) {
    if (!part) continue;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 1) parent.append(element('code', 'wn-code', part.slice(1, -1)));
    else if (part.startsWith('**') && part.endsWith('**') && part.length > 3) parent.append(element('strong', '', part.slice(2, -2)));
    else if (/^\[[^\]]+\]\([^)]+\)$/.test(part)) parent.append(part.slice(1, part.indexOf('](')));
    else parent.append(part);
  }
}

// 변경사항 글에 나오는 제목, 목록, 문단만 그린다. innerHTML 을 쓰지 않는다.
function markdown(text) {
  const root = element('div', 'wn-md');
  let list = null;
  let last = null; // 다음 줄이 이어 붙을 문단이나 목록 항목
  const lines = [];
  const flush = () => {
    if (last) inline(last, lines.join(' '));
    lines.length = 0;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    const bullet = line.match(/^(\s*)[-*]\s+(.*)$/);
    if (!line.trim()) {
      flush();
      last = null;
      list = null;
    } else if (heading) {
      flush();
      list = null;
      last = element('h4', 'wn-heading');
      root.append(last);
      lines.push(heading[1]);
      flush();
      last = null;
    } else if (bullet) {
      flush();
      if (!list) root.append((list = element('ul', 'wn-list')));
      last = element('li', bullet[1].length >= 2 ? 'wn-sub' : '');
      list.append(last);
      lines.push(bullet[2]);
    } else {
      if (!last) root.append((last = element('p', 'wn-text')));
      lines.push(line.trim());
    }
  }
  flush();
  return root;
}

export const LOADING_NOTES = '변경사항을 불러오는 중…';

export async function fillNotes(body, entry) {
  let result;
  try {
    result = await window.dashboard.releaseNotes(entry.id, entry.from, entry.to);
  } catch (err) {
    result = { sections: [], note: t('변경사항을 불러오지 못했습니다 ({error})', { error: err.message }) };
  }
  body.replaceChildren();
  if (result.note) body.append(element('p', 'wn-note', result.note));
  for (const { title, body: text } of result.sections) {
    const part = element('section', 'wn-version');
    part.append(element('h3', 'wn-version-title', title), markdown(text));
    body.append(part);
  }
}

function entryElement(entry) {
  const article = element('article', 'wn-entry');
  const head = element('div', 'wn-entry-head');
  const label = element('div', 'wn-entry-label');
  label.append(element('span', 'wn-name', t(entry.name)), element('span', 'wn-versions', `${entry.from} → ${entry.to}`));
  const link = element('button', 'wn-link', t('전체 보기'));
  link.type = 'button';
  link.title = t('브라우저에서 전체 변경사항 열기');
  link.addEventListener('click', () => window.dashboard.openReleaseNotes(entry.id));
  head.append(label, link);
  const body = element('div', 'wn-body');
  body.append(element('p', 'wn-note', t(LOADING_NOTES)));
  article.append(head, body);
  fillNotes(body, entry);
  return article;
}

function close() {
  section?.remove();
  section = null;
  shownKey = '';
}

// 새로고침마다 불리므로, 알릴 항목이 그대로면 다시 그리지 않는다(읽던 스크롤과 불러온 글 유지).
export function renderWhatsNew(entries = []) {
  const key = JSON.stringify(entries);
  if (key === shownKey) return;
  close();
  if (!entries.length) return;
  shownKey = key;

  section = element('section', 'panel whats-new');
  const head = element('div', 'tips-head');
  const done = element('button', 'tips-close', t('확인'));
  done.type = 'button';
  done.addEventListener('click', async () => {
    done.disabled = true;
    try {
      await window.dashboard.dismissWhatsNew();
      close();
    } catch {
      done.disabled = false;
    }
  });
  head.append(element('h2', 'tips-title', t('업데이트됨 · 변경사항')), done);
  section.append(head, ...entries.map(entryElement));
  slot().prepend(section);
}
