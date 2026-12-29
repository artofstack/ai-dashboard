import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_DIR = fileURLToPath(new URL('..', import.meta.url));
const CONFIG_FILE = resolve(APP_DIR, 'config.json');

// 회사마다 다른 값은 코드에 적지 않고 config.json 에만 둔다. 이 파일은 git 에 올리지 않는다.
// 모양은 config.example.json 에 있고, 파일이 없으면 인터넷 전용으로 동작한다.
export function parseConfig(text) {
  const { nexus, claudeInstaller, appId } = text ? JSON.parse(text) : {};
  return {
    // null 이면 업무망 판별을 하지 않는다.
    nexus: nexus?.url
      ? {
          npmRepository: 'npm-group',
          // https://downloads.claude.ai/ 를 프록시하는 raw 저장소
          claudeDownloadsRepository: 'claude-downloads',
          ...nexus,
          url: nexus.url.endsWith('/') ? nexus.url : `${nexus.url}/`,
        }
      : null,
    // 업무망에서 Claude 앱을 새로 설치할 때 여는 사내 설치 프로그램. 상대 경로는 앱 폴더 기준이다.
    claudeInstaller: claudeInstaller ? resolve(APP_DIR, claudeInstaller) : null,
    // 설치 프로그램은 이 값으로 같은 앱인지 알아본다. 배포한 뒤에 바꾸면 덮어 설치되지 않고 앱이 두 개가 된다.
    appId: appId || 'ai-dashboard',
  };
}

function load() {
  let text = null;
  try {
    text = readFileSync(CONFIG_FILE, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  // 파일이 있는데 깨졌으면 기본값으로 조용히 넘어가지 않고 앱 시작에서 실패시킨다.
  return parseConfig(text);
}

export const config = load();
