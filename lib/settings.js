import { readFileSync, writeFileSync } from 'node:fs';
import { t } from '../public/i18n.js';

export const LANGUAGE_CHOICES = ['system', 'ko', 'en'];

// 저장 파일을 믿지 않고, 없거나 깨졌거나 모르는 값이면 Windows 언어를 따른다.
export function parseSettings(text) {
  let saved = null;
  try {
    saved = JSON.parse(text);
  } catch {
    // 아래 기본값을 쓴다.
  }
  return { language: LANGUAGE_CHOICES.includes(saved?.language) ? saved.language : 'system' };
}

export function resolveLanguage(choice, systemLanguage) {
  if (choice !== 'system') return choice;
  return /^ko\b/i.test(systemLanguage ?? '') ? 'ko' : 'en';
}

export function createSettings(file) {
  let settings;
  try {
    settings = parseSettings(readFileSync(file, 'utf8'));
  } catch {
    settings = parseSettings('');
  }
  return {
    view: () => ({ ...settings }),
    setLanguage(choice) {
      if (!LANGUAGE_CHOICES.includes(choice)) throw new Error(t('모르는 언어: {choice}', { choice }));
      const next = { ...settings, language: choice };
      writeFileSync(file, JSON.stringify(next));
      settings = next;
    },
  };
}
