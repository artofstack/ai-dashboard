import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createSettings, parseSettings, resolveLanguage } from '../lib/settings.js';

test('설정 파일이 없거나 깨졌거나 모르는 언어면 Windows 언어를 따른다', () => {
  for (const text of ['', '{', 'null', '{}', '{"language":"fr"}']) {
    assert.deepEqual(parseSettings(text), { language: 'system' });
  }
  assert.deepEqual(parseSettings('{"language":"en"}'), { language: 'en' });
});

test('Windows 언어를 따를 때 한국어가 아니면 영어로 보인다', () => {
  assert.equal(resolveLanguage('system', 'ko-KR'), 'ko');
  assert.equal(resolveLanguage('system', 'ko'), 'ko');
  assert.equal(resolveLanguage('system', 'en-US'), 'en');
  assert.equal(resolveLanguage('system', 'kok-IN'), 'en');
  assert.equal(resolveLanguage('system', undefined), 'en');
  assert.equal(resolveLanguage('ko', 'en-US'), 'ko');
  assert.equal(resolveLanguage('en', 'ko-KR'), 'en');
});

test('고른 언어는 다음 실행에도 남고, 모르는 값은 저장하지 않는다', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'dashboard-settings-')), 'settings.json');
  createSettings(file).setLanguage('en');
  assert.equal(createSettings(file).view().language, 'en');
  assert.throws(() => createSettings(file).setLanguage('fr'));
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { language: 'en' });
});
