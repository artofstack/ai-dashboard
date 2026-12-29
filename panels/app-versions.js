import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { claudeAppRelease, codexAppRelease, withUpdateStatus } from '../lib/latest.js';
import { run } from '../lib/run.js';

// fetchLatest 는 { version: 비교할 패키지 버전, label: 화면에 보일 버전 } 을 돌려준다.
const APPS = [
  {
    id: 'claude-app',
    name: 'Claude 앱',
    packageName: 'Claude',
    fetchLatest: async () => {
      const { version } = await claudeAppRelease();
      return { version, label: version };
    },
  },
  {
    id: 'codex-app',
    name: 'Codex 앱',
    packageName: 'OpenAI.Codex',
    // 어느 망에서든 직접 받는 MSIX 로 업데이트하므로 그 버전과 비교한다.
    fetchLatest: codexAppRelease,
  },
];

const names = APPS.map((a) => `'${a.packageName}'`).join(',');
const COMMAND =
  'powershell -NoProfile -NonInteractive -Command "ConvertTo-Json -InputObject ' +
  `@(Get-AppxPackage | Where-Object { @(${names}) -contains $_.Name } | Select-Object Name, Version, InstallLocation)"`;

// 앱 정보 창에 나오는 버전. Codex 는 패키지 버전(26.1029.7803.0)과 다른 번호(26.1029.61003)를 쓴다.
// Electron 의 fs 는 app.asar 안의 파일을 그대로 읽을 수 있다.
async function appVersion(installLocation) {
  try {
    const pkg = JSON.parse(await readFile(join(installLocation, 'app', 'resources', 'app.asar', 'package.json'), 'utf8'));
    return pkg.version ?? null;
  } catch {
    return null;
  }
}

export default {
  id: 'app-versions',
  title: '데스크톱 앱',
  slot: 'left',
  order: 20,
  async collect() {
    let installed = null;
    try {
      installed = JSON.parse(await run(COMMAND));
    } catch {
      // 조회 자체가 실패해도 각 앱 타일에 실패로 표시한다.
    }
    const items = await Promise.all(
      APPS.map(async ({ id, name, packageName, fetchLatest }) => {
        const found = installed?.find((p) => p.Name === packageName);
        const item = {
          id,
          name,
          version: found ? ((await appVersion(found.InstallLocation)) ?? found.Version) : null,
          compareVersion: found?.Version ?? null,
          source: found ? `Appx: ${packageName} ${found.Version}` : `Appx: ${packageName}`,
          ...(found ? {} : { problem: installed ? '패키지를 찾지 못함' : '앱 목록 조회 실패' }),
        };
        return withUpdateStatus(item, fetchLatest);
      }),
    );
    return { items };
  },
};
