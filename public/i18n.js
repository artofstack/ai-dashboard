// 화면 문구 번역. 메인 프로세스와 화면이 함께 쓴다. 한국어 원문이 곧 열쇠라서 번역이 없으면 한국어가 그대로 나온다.
//
// - 모듈 맨 위의 상수와 파일에 남기는 값(스냅샷, 업데이트 기록, 계정 상태)은 한국어로 두고 보여 줄 때 t() 를 부른다.
//   그래야 언어를 바꿨을 때 예전에 저장한 문구도 함께 바뀐다.
// - 값이 끼어드는 문구는 문장째 t('업데이트 {n}개', { n }) 로 쓴다. 조각을 이어 붙이면 영어 어순이 안 맞는다.
// - log() 로 남기는 기록은 번역하지 않는다.
import { en } from './i18n/en.js';

const LANGUAGES = {
  ko: { locale: 'ko-KR', texts: {} },
  en: { locale: 'en-US', texts: en },
};

// 화면에서는 preload 가 알려 준다. 메인 프로세스는 설정을 읽은 뒤 setLanguage 로 정한다.
let current = globalThis.appLanguage ?? 'ko';

export const language = () => current;
export const locale = () => LANGUAGES[current].locale;
export function setLanguage(code) {
  current = code;
}

// 번역은 문자열이거나, 단수·복수처럼 값에 따라 달라지면 (values) => 문자열 이다.
export function t(text, values) {
  const found = LANGUAGES[current].texts[text] ?? text;
  if (typeof found === 'function') return found(values);
  return values ? found.replace(/\{(\w+)\}/g, (_, name) => values[name]) : found;
}

// 값이 끼어드는 문구를 저장해야 하면 { text, values } 로 남긴다. values 안의 객체도 같은 모양의 문구다.
// 글자 값은 경로나 이름일 수 있어서 번역하지 않는다.
export function tMessage(message) {
  if (typeof message !== 'object' || message === null) return t(message);
  const values = Object.entries(message.values).map(([name, value]) => [name, typeof value === 'object' ? tMessage(value) : value]);
  return t(message.text, Object.fromEntries(values));
}

const ATTRIBUTES = ['title', 'aria-label', 'placeholder'];

// HTML 에 적어 둔 문구를 지금 언어로 바꾼다. 사용자가 넣은 값(별칭 등)을 채우기 전에 부른다.
export function localize(root) {
  if (current === 'ko') return;
  const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (nodes.nextNode()) {
    const node = nodes.currentNode;
    const text = node.nodeValue.trim();
    if (text) node.nodeValue = node.nodeValue.replace(text, () => t(text));
  }
  for (const name of ATTRIBUTES) {
    for (const element of root.querySelectorAll(`[${name}]`)) element.setAttribute(name, t(element.getAttribute(name)));
  }
}
