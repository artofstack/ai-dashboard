// 설치 파일을 만든다. 앱 id 는 실행 중인 앱과 같아야 해서 package.json 이 아니라 config.json 에서 읽는다.
//   node scripts/dist.mjs            config.json 과 installer\ 를 넣어 dist\ 에 만든다
//   node scripts/dist.mjs --public   회사 설정, 이 PC 의 폴더 경로, 플러그인 사본을 빼고 dist-public\ 에 만든다
import { build, Platform } from 'electron-builder';
import { config, parseConfig } from '../lib/config.js';

const company = {
  appId: config.appId,
  // 업무망은 GitHub 에 못 가므로 플러그인을 넣어 간다(bundle-plugins.mjs).
  extraResources: [{ from: 'bundle', to: 'bundle' }],
};
const open = {
  appId: parseConfig(null).appId,
  files: ['LICENSE', '!config.json', '!installer', '!installer/**', '!lib/source-root.txt'],
  directories: { output: 'dist-public' },
  // 내려받는 용량을 줄인다. 앱 화면이 한국어와 영어뿐이라 Electron 언어 파일도 둘만 넣는다.
  electronLanguages: ['ko', 'en-US'],
  compression: 'maximum',
  nsis: { differentialPackage: false },
};

const isPublic = process.argv.includes('--public');
console.log(isPublic ? '공개용' : config.nexus ? `사내용 (${config.nexus.url})` : '인터넷 전용 (Nexus 설정 없음)');
await build({ targets: Platform.WINDOWS.createTarget('nsis'), config: isPublic ? open : company, publish: 'never' });
