// 환경설정 화면. 마크업은 index.html 에 있고, 값은 열 때마다 다시 읽는다(시작 시 실행은 트레이에서도 바뀐다).
import { t } from './i18n.js';

const RETURN_KEY = 'settings-after-reload';

// 언어를 바꿔 다시 불러온 화면인지. 한 번 읽으면 지운다.
export function takeReturnToSettings() {
  const returned = sessionStorage.getItem(RETURN_KEY) !== null;
  sessionStorage.removeItem(RETURN_KEY);
  return returned;
}

function failureText(error) {
  return error.message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
}

export function mountSettings(root, api) {
  const radios = [...root.querySelectorAll('input[name="language"]')];
  const startup = root.querySelector('#settings-startup');
  const languageError = root.querySelector('#settings-language-error');
  const startupError = root.querySelector('#settings-startup-error');
  let saved = null;

  function paint() {
    for (const radio of radios) radio.checked = radio.value === saved?.language;
    startup.checked = saved?.launchAtLogin ?? false;
  }

  function show(target, message) {
    target.textContent = message;
    target.hidden = !message;
  }

  async function open({ focusLanguage = false } = {}) {
    show(languageError, '');
    show(startupError, '');
    try {
      saved = await api.get();
    } catch (error) {
      show(languageError, failureText(error));
      return;
    }
    paint();
    if (focusLanguage) radios.find((radio) => radio.checked)?.focus();
  }

  for (const radio of radios) {
    radio.addEventListener('change', async () => {
      show(languageError, '');
      // 다시 불러오기가 응답보다 먼저일 수 있어서 요청 전에 표시해 둔다.
      sessionStorage.setItem(RETURN_KEY, '1');
      try {
        const reloading = await api.setLanguage(radio.value);
        if (reloading) return;
        sessionStorage.removeItem(RETURN_KEY);
        saved = { ...saved, language: radio.value };
      } catch (error) {
        sessionStorage.removeItem(RETURN_KEY);
        show(languageError, failureText(error));
        paint();
      }
    });
  }

  startup.addEventListener('change', async () => {
    const wanted = startup.checked;
    show(startupError, '');
    try {
      const launchAtLogin = await api.setLaunchAtLogin(wanted);
      saved = { ...saved, launchAtLogin };
      if (launchAtLogin !== wanted) show(startupError, t('Windows 시작 설정을 바꾸지 못했습니다.'));
    } catch (error) {
      show(startupError, failureText(error));
    }
    paint();
  });

  return { open };
}
