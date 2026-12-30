import { shell } from 'electron';
import { createWriteStream, existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { t } from '../public/i18n.js';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { addAppxCommand } from './appx.js';
import { claudeInstallKind } from './claude-cli.js';
import { config } from './config.js';
import { installCodexFromClone, installCodexFromFolder, removeCodex } from './codex-plugins.js';
import { claudeAppRelease, codexAppRelease, codexCliLatest, fetchOk } from './latest.js';
import { errorText, log } from './log.js';
import { sources } from './network.js';
import { bundleDir, installFromClone, installFromFolder, installFromGithub, uninstallClaude } from './plugin-bundle.js';
import { PLUGINS } from './plugin-sources.js';
import { commandExists, run } from './run.js';
import { compareVersions } from './versions.js';

const TIMEOUT_MS = 10 * 60_000;
// Codex MSIX 는 1GB 가 넘는다.
const DOWNLOAD_TIMEOUT_MS = 30 * 60_000;

// npm 12 부터는 allow-scripts 에 적힌 패키지의 설치 스크립트만 돌린다. Claude CLI 는 설치 스크립트를
// 막으면 업데이트 뒤 claude 가 깨지므로 allowScripts 로 그 패키지만 허용한다.
const npmInstall = (packageName, registry, { allowScripts = false, version = 'latest' } = {}) => ({
  command: `npm install -g ${allowScripts ? `--allow-scripts=${packageName} ` : ''}${packageName}@${version} --registry ${registry}`,
});

// npm 의 @openai/codex 는 codex.js 껍데기이고, codex.exe 는 선택 의존성 @openai/codex-win32-x64 에 들어 있다.
// npm 은 선택 의존성을 못 받아도 성공으로 끝내므로(Nexus 캐시에 그 버전이 아직 없거나 큰 파일을 받다 끊긴 경우),
// 설치 뒤 실제로 실행해 본다. 실행 파일이 없으면 codex.js 가 'Missing optional dependency' 를 낸다.
async function verifyCodexCli() {
  try {
    await run('codex --version');
  } catch (err) {
    const output = `${err.stderr ?? ''}${err.stdout ?? ''}`;
    if (/Missing optional dependency/.test(output)) {
      throw new Error(t('Windows 실행 파일(@openai/codex-win32-x64)이 빠졌습니다. Nexus 캐시를 확인한 뒤 다시 누르세요'));
    }
    throw new Error(t('설치는 끝났지만 codex 가 실행되지 않습니다. 오류 리포트를 보내 주세요'));
  }
}

// Windows 는 실행 중인 exe 를 옮기거나 덮어쓰지 못해서, npm 이 EBUSY 로 중간에 멈추고 패키지가 반쯤 바뀐 채 남는다.
// 그래서 npm 전역 폴더의 그 패키지에서 실행 중인 프로세스가 있으면 설치를 시작하지 않는다.
async function refuseIfNpmPackageRunning(packageName, label) {
  const dir = `${join(await run('npm root -g'), packageName)}\\`;
  const out = await run(
    'powershell -NoProfile -NonInteractive -Command "' +
      `$dir = '${dir}'; ` +
      'ConvertTo-Json -InputObject @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($dir, [StringComparison]::OrdinalIgnoreCase) } | ' +
      'ForEach-Object { $_.Path } | Sort-Object -Unique)"',
  );
  const paths = JSON.parse(out || '[]');
  if (!paths.length) return;
  log('update', `${packageName}: 실행 중이라 멈춤\n${paths.join('\n')}`);
  throw new Error(t('{label} 가 켜져 있습니다. 열린 터미널·에디터의 세션을 모두 끈 뒤 다시 누르세요', { label }));
}

async function installedAppxVersion(packageName) {
  const out = await run(
    'powershell -NoProfile -NonInteractive -Command ' +
      `"(Get-AppxPackage -Name '${packageName}' | Select-Object -First 1).Version"`,
  );
  return out.trim() || null;
}

// 패키지 폴더에서 실행 중인 앱 프로세스의 경로. 패키지가 함께 설치하는 Windows 서비스
// (Claude 의 CoworkVMService 처럼 앱을 꺼도 늘 도는 것)는 빼고 본다.
async function runningAppProcesses(packageName) {
  const out = await run(
    'powershell -NoProfile -NonInteractive -Command "' +
      `$loc = (Get-AppxPackage -Name '${packageName}' | Select-Object -First 1).InstallLocation; ` +
      "if (-not $loc) { '[]'; exit } " +
      "$svc = @(Get-CimInstance Win32_Service | Where-Object { $_.PathName -like ('*' + $loc + '*') } | ForEach-Object { $_.ProcessId }); " +
      'ConvertTo-Json -InputObject @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($loc) -and $svc -notcontains $_.Id } | ' +
      'ForEach-Object { $_.Path } | Sort-Object -Unique)"',
  );
  return JSON.parse(out || '[]');
}

// 관리자 그룹에 든 계정인지. 권한을 올리지 않은 상태에서도 whoami 는 그 그룹(S-1-5-32-544)을 보여 준다.
const canElevate = async () => (await run('%SystemRoot%\\System32\\whoami.exe /groups')).includes('S-1-5-32-544');

const MB = 1024 * 1024;

// MSIX 를 받아 설치한다. 이미 같은 버전 이상이면 받지 않는다. Codex MSIX 는 1GB 가 넘어서 그냥 받으면 수 분이 걸린다.
// 앱이 켜져 있으면 받지 않고 앱을 끄라고 알린다. 미뤄 두는 설치(-DeferRegistrationWhenPackagesAreInUse)는
// Claude 처럼 패키지 서비스가 늘 도는 앱에서는 끝내 적용되지 않았다.
// 앱이 꺼져 있으니 -ForceApplicationShutdown 은 패키지 서비스만 멈추고 바로 새 버전을 등록한다.
// 두 앱 모두 localSystem 서비스가 들어 있어서, 처음 설치할 때는 관리자 권한이 없으면 Windows 가 0x80073D28 로
// 거부한다. 이미 설치된 앱의 업데이트는 권한 없이 되므로 새 설치만 승인(UAC)을 받는다.
async function installMsix(packageName, version, url, report) {
  // 받아 온 값이 파일 경로와 관리자 권한 명령에 들어간다.
  if (!/^\d+(\.\d+)+$/.test(version)) throw new Error(t('버전 형식 아님'));
  const installed = await installedAppxVersion(packageName);
  log('update', `${packageName}: 등록된 버전 ${installed ?? '없음'}, 설치할 버전 ${version}, ${url}`);
  if (installed && compareVersions(installed, version) >= 0) return t('이미 최신 버전입니다 ({version})', { version: installed });

  const running = await runningAppProcesses(packageName);
  if (running.length) {
    log('update', `${packageName}: 앱이 실행 중이라 멈춤\n${running.join('\n')}`);
    throw new Error(t('앱이 켜져 있습니다. 트레이까지 완전히 종료한 뒤 다시 누르세요'));
  }

  const elevate = !installed;
  if (elevate && !(await canElevate())) {
    throw new Error(t('새로 설치하려면 이 PC 의 관리자 권한이 필요합니다. PC 관리자에게 설치를 요청하세요'));
  }

  const file = join(tmpdir(), `${packageName}-${version}.msix`);
  const res = await fetchOk(url, { timeout: DOWNLOAD_TIMEOUT_MS });
  const total = Number(res.headers.get('content-length')) || 0;
  const of = total ? ` / ${Math.round(total / MB)}MB` : 'MB';
  try {
    let received = 0;
    let shownMb = -1;
    // 승인 창은 2분쯤 지나면 저절로 닫히고 그러면 다시 받아야 해서, 자리를 비우지 않게 미리 알린다.
    const next = elevate ? t(' · 끝나면 관리자 승인 창이 뜹니다') : '';
    report(t('{version} 받는 중{next}', { version, next }));
    await pipeline(
      Readable.fromWeb(res.body),
      async function* countBytes(source) {
        for await (const chunk of source) {
          received += chunk.length;
          const mb = Math.floor(received / MB);
          // 10MB 마다만 알려서 화면 갱신을 줄인다.
          if (mb >= shownMb + 10) {
            shownMb = mb;
            report(t('{version} 받는 중 {mb}{of}{next}', { version, mb, of, next }));
          }
          yield chunk;
        }
      },
      createWriteStream(file),
    );
    log('update', `${packageName}: ${Math.round(received / MB)}MB 받음, Add-AppxPackage 실행${elevate ? ' (관리자 승인 요청)' : ''}`);
    report(t(elevate ? '{version} 설치 중 · 관리자 승인 창에서 [예]를 누르세요' : '{version} 설치 중', { version }));
    await run(addAppxCommand(file, { elevate }), TIMEOUT_MS);
  } finally {
    await rm(file, { force: true });
  }
  const now = await installedAppxVersion(packageName);
  log('update', `${packageName}: Add-AppxPackage 끝, 지금 등록된 버전 ${now ?? '없음'}`);
  if (!now || compareVersions(now, version) < 0) {
    const registered = now ?? t('없음');
    throw new Error(t('설치했지만 아직 {version} 으로 등록돼 있습니다. 오류 리포트를 보내 주세요', { version: registered }));
  }
  return t('{version} 설치 완료', { version: now });
}

async function installClaudeApp(report) {
  const { version, hash, base } = await claudeAppRelease();
  const url = `${base}releases/win32/x64/${version}/Claude-${hash}.msix`;
  return installMsix('Claude', version, url, report);
}

// config.json 의 claudeInstaller. 토큰이나 키는 그 창이 직접 받는다. 대시보드가 받지 않도록
// 대시보드는 그 창을 열기만 하고, 끝나면 사용자가 새로고침한다.
async function openCompanyClaudeInstaller() {
  const file = config.claudeInstaller;
  if (!existsSync(file)) throw new Error(t('사내 설치 프로그램이 설치 파일에 없습니다. 오류 리포트를 보내 주세요'));
  log('update', `claude-app: 사내 설치 프로그램 실행 ${file}`);
  const error = await shell.openPath(file);
  if (error) throw new Error(error);
  return t('설치 창을 열었습니다. 창의 안내를 마친 뒤 새로고침하세요');
}

async function installCodexApp(report) {
  const { version, url } = await codexAppRelease();
  return installMsix('OpenAI.Codex', version, url, report);
}

// 타일 id 별 업데이트 방법. 지금 망에서 할 수 없으면 null 이고, 그 타일에는 버튼이 없다.
// command 는 셸로 실행하고, install 은 직접 설치한다.
// allowInstall 이면 설치돼 있지 않아도 버튼을 달아 새로 설치할 수 있게 한다.
async function updateFor(id) {
  const { name: network, npmRegistry } = await sources();
  const internet = network === 'internet';
  switch (id) {
    case 'claude-cli': {
      const kind = await claudeInstallKind();
      // 공식 설치 프로그램 판은 claude update 가 downloads.claude.ai 에 직접 접속한다.
      if (kind === 'native') return internet ? { command: 'claude update' } : null;
      // 없으면 npm 으로 새로 설치한다. 업무망에서도 Nexus 를 거쳐 받을 수 있는 방법이다.
      if (!(await commandExists('npm'))) return null;
      return {
        ...npmInstall('@anthropic-ai/claude-code', npmRegistry, { allowScripts: true }),
        precheck: () => refuseIfNpmPackageRunning('@anthropic-ai/claude-code', 'Claude Code(claude)'),
        allowInstall: true,
      };
    }
    case 'codex-cli':
      if (!(await commandExists('npm'))) return null;
      return {
        // latest 가 아니라 이 PC 용 실행 파일까지 올라온 버전을 골라 고정해서 받는다(codexCliLatest).
        // 고르려면 저장소를 읽어야 해서, 새로고침마다가 아니라 버튼을 누를 때 정한다.
        resolveCommand: async () => npmInstall('@openai/codex', npmRegistry, { version: await codexCliLatest() }).command,
        precheck: () => refuseIfNpmPackageRunning('@openai/codex', 'Codex CLI(codex)'),
        verify: verifyCodexCli,
        allowInstall: true,
      };
    case 'claude-app':
      // 최신 버전을 확인한 곳(downloads.claude.ai 또는 그 Nexus 프록시)에서 바로 MSIX 를 받는다.
      // winget 저장소는 새 버전 반영이 늦어서, 대시보드는 업데이트가 있다는데 winget 은 없다고 실패한다.
      // MSIX 는 의존 패키지가 없어서 깨끗한 PC 에도 관리자 승인만 받으면 그대로 설치된다.
      // 사내 설정까지 함께 넣는 설치 프로그램이 config.json 에 있으면 업무망의 새 설치는 그것으로 한다.
      // 이미 설치된 앱의 업데이트는 그 설정을 건드리지 않는 MSIX 로 한다.
      if (!internet && config.claudeInstaller && !(await installedAppxVersion('Claude'))) {
        return { install: openCompanyClaudeInstaller, allowInstall: true };
      }
      return { install: installClaudeApp, allowInstall: true };
    case 'codex-app':
      // 어느 망에서든 OpenAI 가 직접 배포하는 MSIX 를 받아 설치한다. 스토어로 설치한 앱도
      // 같은 게시자 서명이라 그대로 덮어 설치된다.
      return { install: installCodexApp, allowInstall: true };
    default: {
      if (id.endsWith(':codex')) return codexPluginUpdate(id.slice(0, -':codex'.length), internet);
      const entry = PLUGINS.find((p) => p.id === id);
      if (!entry) return null;
      // 플러그인은 claude 명령으로 설치하므로 Claude CLI 가 먼저 있어야 한다.
      if (!(await claudeInstallKind())) return null;
      // 업무망은 GitHub 에 못 가므로 설치 파일에 넣어 온 것을 쓴다.
      if (!internet) return { install: () => installFromFolder(entry, bundleDir(entry)), allowInstall: true };
      return {
        install: () =>
          entry.track === 'version' && !entry.viaFolder ? installFromGithub(entry) : installFromClone(entry),
        allowInstall: true,
      };
    }
  }
}

// 플러그인의 Codex 행. Claude 행과 따로 설치·업데이트한다.
async function codexPluginUpdate(pluginId, internet) {
  const entry = PLUGINS.find((p) => p.id === pluginId);
  if (!entry?.codex) return null;
  // Codex 플러그인은 codex 명령으로 넣는다. 스킬은 폴더 복사라 명령이 없어도 된다.
  if (entry.codex.kind === 'plugin' && !(await commandExists('codex'))) return null;
  return {
    install: () => (internet ? installCodexFromClone(entry) : installCodexFromFolder(entry, bundleDir(entry))),
    allowInstall: true,
  };
}

// 설치 안 된 항목에 버튼을 달면 업데이트가 아니라 새 설치가 되므로, allowInstall 인 경우만 허용한다.
// managed 가 false 면 이 대시보드가 모르는 방식(다른 마켓플레이스 등)으로 설치된 것이라 건드리지 않는다.
export async function canUpdate(item) {
  if (item.managed === false) return false;
  const update = await updateFor(item.id);
  return Boolean(update) && (Boolean(item.version) || Boolean(update.allowInstall));
}

const running = new Set();
// 업데이트는 한 번에 하나씩만 돈다. npm install -g 두 개가 같은 전역 폴더를 동시에 고치거나,
// 설치 도중에 버전 확인이 반쯤 바뀐 파일을 실행하면 '설치 안 됨'으로 보이거나 설치가 깨진다.
// queue 는 마지막으로 줄 선 업데이트가 끝나면 풀리고, 거부되지 않는다.
let queue = Promise.resolve();

export const updatesBusy = () => running.size > 0;

// 줄 선 업데이트가 모두 끝날 때까지 기다린다. 기다리는 사이 새로 줄 선 것도 기다린다.
export async function whenUpdatesIdle() {
  let tail;
  do {
    tail = queue;
    await tail;
  } while (tail !== queue);
}

// 플러그인 행 id 별 삭제 방법. 삭제할 수 없으면 null 이다.
// 업데이트와 같은 이유로 Claude 줄은 claude 명령, Codex 플러그인 줄은 codex 명령이 있어야 한다.
async function removeFor(id) {
  const codex = id.endsWith(':codex');
  const entry = PLUGINS.find((p) => p.id === (codex ? id.slice(0, -':codex'.length) : id));
  if (!entry) return null;
  if (codex) {
    if (!entry.codex) return null;
    if (entry.codex.kind === 'plugin' && !(await commandExists('codex'))) return null;
    return () => removeCodex(entry);
  }
  if (!(await commandExists('claude'))) return null;
  return () => uninstallClaude(entry);
}

// 패널이 removable 로 표시한 행(대시보드가 사용자 범위에 넣은 플러그인) 중 지울 방법이 있는 것만.
export async function canRemove(item) {
  return Boolean(item.removable && item.version && (await removeFor(item.id)));
}

// report(text) 는 오래 걸리는 설치의 진행 상황을 화면에 알린다.
export function runUpdate(id, report = () => {}) {
  return enqueue(id, 'update', report, () => performUpdate(id, report));
}

// 삭제도 업데이트와 같은 줄에 선다. 설치 도중에 같은 플러그인을 지우면 기록이 꼬인다.
export function runRemove(id, report = () => {}) {
  return enqueue(id, 'remove', report, async () => {
    const remove = await removeFor(id);
    if (!remove) return { ok: false, message: t('지금은 삭제할 수 없음') };
    return { ok: true, message: await remove() };
  });
}

async function enqueue(id, kind, report, perform) {
  if (running.has(id)) return { ok: false, message: t('이미 작업 중') };
  if (running.size) report(t('앞 작업이 끝나기를 기다리는 중'));
  running.add(id);
  const job = queue.then(() => runLogged(id, kind, perform));
  queue = job.then(
    () => {},
    () => {},
  );
  try {
    return await job;
  } finally {
    running.delete(id);
  }
}

async function runLogged(id, kind, perform) {
  const { name: network } = await sources().catch(() => ({ name: '?' }));
  log(kind, `${id} 시작 (${network})`);
  try {
    const result = await perform();
    log(kind, `${id} 끝: ${result.message ?? '완료'}`);
    return result;
  } catch (err) {
    // 명령이 실패했으면 run 이 출력 전체를 이미 남겼다.
    log(kind, `${id} 실패: ${err.stderr === undefined ? errorText(err) : '위 run 기록 참고'}`);
    const detail = (err.stderr || err.stdout || err.message || '').trim().split('\n').at(-1);
    return { ok: false, message: t('실패: {detail}', { detail }) };
  }
}

async function performUpdate(id, report) {
  const update = await updateFor(id);
  if (!update) return { ok: false, message: t('지금 망에서는 업데이트할 수 없음') };
  if (update.install) return { ok: true, message: await update.install(report) };
  await update.precheck?.();
  const command = update.command ?? (await update.resolveCommand());
  log('update', `${id} 명령: ${command}`);
  await run(command, TIMEOUT_MS);
  await update.verify?.();
  // 설치였는지 업데이트였는지는 화면이 알기 때문에 문구는 화면이 붙인다.
  return { ok: true, message: null };
}
