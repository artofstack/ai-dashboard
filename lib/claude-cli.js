import { run } from './run.js';

let kind = null;

// 공식 설치 프로그램(claude.ai/install.ps1)은 늘 ~/.local/bin/claude.exe 에 둔다. 그 밖은 npm 설치로 본다.
// npm 전역 폴더는 사람마다 달라서(nvm, 직접 정한 prefix 등) npm 쪽 경로로 판별하면 npm 설치를 놓친다.
// 설치돼 있지 않으면 null 이다. 대시보드로 설치한 뒤 다시 찾을 수 있도록 null 은 기억하지 않는다.
export async function claudeInstallKind() {
  kind ??= await run('where claude')
    .then((out) => (/\\\.local\\bin\\claude\.exe$/i.test(out.split(/\r?\n/)[0].trim()) ? 'native' : 'npm'))
    .catch(() => null);
  return kind;
}
