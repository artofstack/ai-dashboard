import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { en } from '../public/i18n/en.js';
import { setLanguage, t } from '../public/i18n.js';
import { htmlTexts, koreanLiterals } from './korean-text.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
// 이 함수들에 넘기는 문구는 로그 파일에만 남는다.
const LOG_CALLS = ['log', 'recover'];
// 화면에 나오지 않지만 log() 밖에 적힌 문구.
const LOG_ONLY = new Set([
  // network.js 의 npmAnswers 가 돌려주는 실패 이유. 받는 쪽은 모두 log() 에만 적는다.
  '패키지 문서가 아님',
]);
// 화면에 나와도 어느 언어에서나 그대로 두는 글자.
const NOT_TRANSLATED = new Set([
  // 언어 이름은 그 언어로 적는다.
  '한국어',
  // 실행할 파일의 이름.
  '설치파일 만들기.cmd',
]);

const files = ['electron', 'lib', 'panels', 'public']
  .flatMap((dir) => readdirSync(join(ROOT, dir), { recursive: true }).map((name) => join(dir, name)))
  .filter((file) => /\.(js|cjs|html)$/.test(file) && !file.startsWith(join('public', 'i18n')));

const shown = files.flatMap((file) => {
  const source = readFileSync(join(ROOT, file), 'utf8');
  const found = file.endsWith('.html')
    ? htmlTexts(source).map((text) => ({ text }))
    : koreanLiterals(source).filter(({ text, calls }) => !calls.some((name) => LOG_CALLS.includes(name)) && !LOG_ONLY.has(text));
  return found.filter(({ text }) => !NOT_TRANSLATED.has(text)).map((literal) => ({ ...literal, where: literal.line ? `${file}:${literal.line}` : file }));
});

const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

test('화면에 나오는 한국어 문구는 모두 영어 번역이 있다', () => {
  const missing = shown.filter(({ text, joined }) => !joined && !Object.hasOwn(en, text));
  assert.deepEqual(missing.map(({ where, text }) => `${where} ${JSON.stringify(text)}`), []);
});

test('값이 끼어드는 한국어 문구는 ${} 대신 t() 의 {이름} 을 쓴다', () => {
  assert.deepEqual(shown.filter(({ joined }) => joined).map(({ where, text }) => `${where} ${text}`), []);
});

test('쓰지 않는 번역이 남아 있지 않다', () => {
  const used = new Set(shown.map(({ text }) => text));
  assert.deepEqual(Object.keys(en).filter((text) => !used.has(text)), []);
});

test('번역은 원문과 같은 값을 쓰고 한국어가 섞이지 않는다', () => {
  for (const [text, translated] of Object.entries(en)) {
    const read = new Set();
    const result = typeof translated === 'function'
      ? translated(new Proxy({}, { get: (_, name) => (read.add(name), 2) }))
      : translated;
    const names = typeof translated === 'function' ? [...read].sort() : [...new Set(holes(translated))];
    assert.deepEqual(names, [...new Set(holes(text))], text);
    assert.doesNotMatch(result, /[가-힣]/, text);
  }
});

test('t 는 고른 언어로 바꾸고 번역이 없으면 원문을 쓴다', () => {
  assert.equal(t('없는 문구 {n}개', { n: 3 }), '없는 문구 3개');
  setLanguage('en');
  try {
    assert.equal(t('새로고침'), 'Refresh');
    assert.equal(t('없는 문구 {n}개', { n: 3 }), '없는 문구 3개');
  } finally {
    setLanguage('ko');
  }
});
