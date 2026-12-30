import { app, shell } from 'electron';
import { writeFile } from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';
import { t, tMessage } from '../public/i18n.js';
import { errorText, log, LOG_DIR, recentLog } from './log.js';
import { sources } from './network.js';
import { run } from './run.js';
import { getSnapshot } from './snapshot.js';
import { updatesBusy } from './updates.js';

const LOG_LINES = 400;

const ITEM_FIELDS = ['version', 'compareVersion', 'latest', 'update', 'updatable', 'removable', 'problem', 'source'];

function describeSnapshot(snapshot) {
  return snapshot.panels
    .map((panel) => {
      if (panel.error) return t('[{id}] 실패: {error}', { id: panel.id, error: panel.error });
      const items = (panel.data?.items ?? []).map((item) => {
        const fields = ITEM_FIELDS.filter((key) => item[key] !== undefined).map((key) => `${key}=${tMessage(item[key])}`);
        return `  ${item.id} (${t(item.name)}): ${fields.join(', ')}`;
      });
      return [`[${panel.id}]`, ...items].join('\n');
    })
    .join('\n');
}

// 한국어 Windows 콘솔은 cp949 로 내보내서, 경로나 이벤트 문구의 한글이 깨지지 않게 UTF-8 로 바꾼다.
const powershell = (script, timeout) =>
  run(
    `powershell -NoProfile -NonInteractive -Command "[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${script}"`,
    timeout,
  );

const PACKAGE_PATH = "($_.PathName -like '*WindowsApps*Claude_*' -or $_.PathName -like '*WindowsApps*OpenAI.Codex_*')";

// 471(지운 패키지 폴더 정리 재시도), 617(상태 플래그), 5507(리소스 병합)은 몇 분마다 쌓여서 뺀다.
const NOISY_EVENTS = '471,617,5507';

const DIAGNOSTICS = [
  ['네트워크', async () => {
    const network = await sources();
    return JSON.stringify({ ...network, label: t(network.label) });
  }],
  // 업데이트 중에는 새로 확인하지 않고(끝날 때까지 기다리게 된다) 지난 결과를 적는다.
  ['대시보드 화면 값', async () => describeSnapshot(await getSnapshot(!updatesBusy()))],
  [
    '데스크톱 앱 패키지',
    () =>
      powershell(
        "Get-AppxPackage | Where-Object { @('Claude','OpenAI.Codex') -contains $_.Name } | " +
          'Select-Object Name, Version, Status, SignatureKind, InstallLocation | Format-List | Out-String -Width 300',
      ),
  ],
  [
    '실행 중인 Claude·Codex 프로세스 (Codex 앱은 ChatGPT.exe)',
    () =>
      powershell(
        'Get-Process -Name claude,codex,ChatGPT -ErrorAction SilentlyContinue | ' +
          'Group-Object Path | Select-Object Count, Name | Format-Table -AutoSize | Out-String -Width 300',
      ),
  ],
  [
    '앱 패키지가 설치한 서비스',
    () =>
      powershell(
        `Get-CimInstance Win32_Service | Where-Object { ${PACKAGE_PATH} } | ` +
          'Select-Object Name, State, StartMode, PathName | Format-List | Out-String -Width 300',
      ),
  ],
  [
    'Windows 앱 설치 기록 (Claude·Codex, 최근 25개)',
    () =>
      powershell(
        "Get-WinEvent -LogName 'Microsoft-Windows-AppXDeploymentServer/Operational' -MaxEvents 5000 | " +
          `Where-Object { $_.Id -notin ${NOISY_EVENTS} -and ($_.Message -like '*Claude_*' -or $_.Message -like '*OpenAI.Codex_*') } | ` +
          'Select-Object -First 25 | ' +
          "ForEach-Object { $_.TimeCreated.ToString('s') + ' ' + $_.Id + ' ' + ($_.Message -split [char]10)[0] } | Out-String -Width 400",
        60_000,
      ),
  ],
  ['winget', () => run('winget --version')],
  ['npm', () => run('npm --version')],
];

async function section([title, collect]) {
  let body;
  try {
    body = (await collect()) || t('(비어 있음)');
  } catch (err) {
    body = t('! 확인 실패: {error}', { error: errorText(err) });
  }
  return `## ${t(title)}\n${body}`;
}

const fileStamp = () => new Date().toLocaleString('sv-SE').replaceAll(/[-: ]/g, '').replace(/^(\d{8})/, '$1-');

// 다른 PC 에서 생긴 문제를 그대로 전달받으려고 만드는 텍스트 파일이다. 바탕화면에 저장하고 탐색기로 보여 준다.
export async function createErrorReport() {
  log('report', '오류 리포트 만드는 중');
  const dev = app.isPackaged ? '' : t(' (개발 실행)');
  const header = [
    t('# AI Dashboard 오류 리포트'),
    t('만든 시각: {time}', { time: new Date().toLocaleString('sv-SE') }),
    t('대시보드: {version}{dev} · {path}', { version: app.getVersion(), dev, path: process.execPath }),
    `Electron ${process.versions.electron} · Windows ${os.release()} (${os.version()}) · ${os.arch()}`,
    t('로그 폴더: {dir}', { dir: LOG_DIR }),
  ].join('\n');
  const sections = await Promise.all(DIAGNOSTICS.map(section));
  const logs = `${t('## 최근 로그 ({n}줄)', { n: LOG_LINES })}\n${recentLog(LOG_LINES) || t('(없음)')}`;
  const text = [header, ...sections, logs].join('\n\n');

  const file = join(app.getPath('desktop'), t('AI-Dashboard-리포트-{stamp}.txt', { stamp: fileStamp() }));
  await writeFile(file, `${text}\n`, 'utf8');
  log('report', `저장: ${file}`);
  shell.showItemInFolder(file);
  return file;
}
