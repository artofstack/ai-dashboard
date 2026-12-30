import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, isAbsolute, join, relative } from 'node:path';
import { t } from '../public/i18n.js';

const nativeName = process.platform === 'win32' ? 'claude.exe' : 'claude';
const periods = { five_hour: 'five', seven_day: 'week' };
const baseArgs = ['--safe-mode', '--setting-sources', '', '--settings', '{"disableAllHooks":true}'];
const askArgs = [
  ...baseArgs, '-p', '--model', 'haiku', '--max-turns', '1', '--tools', '',
  '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence',
  '--system-prompt', 'Answer with OK.', '--output-format', 'stream-json', '--verbose', 'Reply OK.',
];

// Start from OS settings so inherited API keys, gateway URLs and other accounts cannot win.
const systemVariables = [
  'PATH', 'PATHEXT', 'SystemRoot', 'SystemDrive', 'WINDIR', 'ComSpec', 'TEMP', 'TMP', 'TMPDIR',
  'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'ProgramData',
  'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432', 'LANG', 'LC_ALL', 'TZ',
  'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR',
];

async function findCli() {
  const directories = (process.env.PATH ?? '').split(delimiter).map(dir => dir.replace(/^"|"$/g, ''));
  directories.push(join(homedir(), '.local', 'bin'));
  for (const dir of new Set(directories.filter(isAbsolute))) {
    const npmRoot = join(dir, 'node_modules', '@anthropic-ai', 'claude-code');
    for (const file of [join(dir, nativeName), join(npmRoot, 'bin', 'claude.exe'), join(npmRoot, 'cli.js')]) {
      try {
        await access(file, file.endsWith('.js') ? constants.R_OK : constants.X_OK);
        if (!(await stat(file)).isFile()) continue;
        return file.endsWith('.js') ? { exe: process.execPath, prefix: [file] } : { exe: file, prefix: [] };
      } catch { /* Try the next installation on PATH. */ }
    }
  }
  return null;
}

function execute(cli, args, cwd, env, timeout, signal) {
  return new Promise(resolve => {
    const child = execFile(cli.exe, [...cli.prefix, ...args], {
      env, cwd, timeout, signal, maxBuffer: 1024 * 1024, windowsHide: true, killSignal: 'SIGKILL', encoding: 'utf8',
    }, (error, stdout) => {
      resolve({ code: error ? (error.code ?? -1) : 0, killed: Boolean(error?.killed), stdout });
    });
    child.stdin?.on('error', () => {});
    child.stdin?.end();
  });
}

function outcome(status, message, windows = {}) {
  return { status, message, windows, at: Date.now() };
}

function baseEnv(cli) {
  const env = {};
  for (const key of systemVariables) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  if (cli.prefix.length && process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1';
  env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = '1';
  env.API_TIMEOUT_MS = '45000';
  return env;
}

function readWindow(data, windows, name) {
  if (!Number.isFinite(data?.utilization) || data.utilization < 0 || data.utilization > 1) return;
  const time = data.resetsAt;
  const resetsAt = Number.isSafeInteger(time) && time > 0 && time < 8.64e12 ? time * 1000 : null;
  windows[name] = { remaining: Math.round((1 - data.utilization) * 10000) / 100, resetsAt };
}

// Only consume structured rate-limit events, never model text or ordinary API token counts.
export function readQuotaResult(stdout, code) {
  const windows = {};
  let result;
  let rejected = false;
  let authFailed = false;
  for (const line of stdout.split(/\r?\n/)) {
    if (!line.startsWith('{')) continue;
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (event?.type === 'assistant' && event.error === 'authentication_failed') authFailed = true;
    if (event?.type === 'result') result = event;
    if (event?.type !== 'rate_limit_event' || !event.rate_limit_info) continue;
    const info = event.rate_limit_info;
    if (info.status === 'rejected') rejected = true;
    for (const [bucket, name] of Object.entries(periods)) {
      if (info.rateLimitType === bucket) readWindow(info, windows, name);
      readWindow(info.unifiedWindows?.[bucket], windows, name);
    }
  }
  if (authFailed || (result?.is_error && /authentication[_ ](?:failed|error)|oauth token (?:revoked|expired)|\b401\b/i.test(result.result ?? ''))) {
    return outcome('auth', 'Claude 인증을 갱신한 뒤 다시 조회하세요.');
  }
  const count = Object.keys(windows).length;
  const success = code === 0 && result?.subtype === 'success' && result?.is_error === false;
  if (!success && !(result && rejected && count)) {
    return outcome('error', rejected ? 'Claude 요청 한도에 도달했습니다.' : 'Claude Code 요청에 실패했습니다.');
  }
  if (!count) return outcome('error', '이번 응답에 구독 사용률이 없습니다.');
  return outcome(count === 2 ? 'ok' : 'partial', rejected ? 'Claude 요청 한도에 도달했습니다.' : '', windows);
}

// 공식 CLI 가 이 환경에서 어떤 계정으로 로그인돼 있는지 확인한다. 쓸 수 없으면 problem 에 이유를 담는다.
async function identify(cli, cwd, env, authMethod, exactFolder) {
  const auth = await execute(cli, [...baseArgs, 'auth', 'status', '--json'], cwd, env, 15000);
  if (auth.killed) return { problem: outcome('error', 'Claude 인증 확인 시간이 초과됐습니다.') };
  let identity;
  try { identity = JSON.parse(auth.stdout); } catch { /* CLI did not return authentication details. */ }
  if (auth.code !== 0 || identity?.loggedIn !== true || identity.apiProvider !== 'firstParty' || identity.authMethod !== authMethod) {
    return { problem: outcome('auth', '이 연결에서 공식 Claude 구독 인증을 확인할 수 없습니다.') };
  }
  if ((exactFolder || identity.configDirectory != null) &&
      (typeof identity.configDirectory !== 'string' || !isAbsolute(identity.configDirectory) ||
       relative(identity.configDirectory, env.CLAUDE_CONFIG_DIR) !== '')) {
    return { problem: outcome('auth', 'Claude Code가 선택한 인증 폴더를 확인할 수 없습니다. CLI 버전과 프로필 경로를 확인하세요.') };
  }
  return { identity };
}

// configDir 은 공식 로그인이 들어 있는 폴더다. 없으면 빈 임시 폴더에서 env 만으로 조회한다.
export async function queryQuota({ configDir, env: extra = {}, authMethod = 'claude.ai' }) {
  const cli = await findCli();
  if (!cli) return outcome('error', '이 PC에서 Claude Code를 찾을 수 없습니다.');
  if (configDir !== undefined && !(isAbsolute(configDir) && (await stat(configDir).catch(() => null))?.isDirectory())) {
    return outcome('auth', '연결한 Claude 프로필 폴더를 찾을 수 없습니다.');
  }
  let cwd;
  try {
    cwd = await mkdtemp(join(tmpdir(), 'ai-dashboard-quota-'));
    const env = { ...baseEnv(cli), ...extra, CLAUDE_CONFIG_DIR: configDir ?? join(cwd, 'config') };
    if (configDir === undefined) await mkdir(env.CLAUDE_CONFIG_DIR, { mode: 0o700 });
    const { problem } = await identify(cli, cwd, env, authMethod, configDir !== undefined);
    if (problem) return problem;
    const reply = await execute(cli, askArgs, cwd, env, 60000);
    if (reply.killed) return outcome('error', '계정 조회 시간이 초과됐습니다.');
    return readQuotaResult(reply.stdout, reply.code);
  } catch {
    return outcome('error', 'Claude Code를 실행할 수 없습니다.');
  } finally {
    if (cwd) await rm(cwd, { recursive: true, force: true, maxRetries: 2 }).catch(() => {});
  }
}

// 공식 claude auth login 을 그 폴더에서 실행한다. 로그인은 브라우저에서 하고 인증 정보는 CLI 가 폴더에 저장한다.
// 같은 계정을 두 번 연결하는지 비교할 해시만 돌려준다. 이메일은 남기지 않는다.
export async function signIn(configDir, signal) {
  const cli = await findCli();
  if (!cli) throw new Error(t('이 PC에서 Claude Code를 찾을 수 없습니다.'));
  const env = { ...baseEnv(cli), CLAUDE_CONFIG_DIR: configDir };
  const login = await execute(cli, ['auth', 'login', '--claudeai'], tmpdir(), env, 5 * 60_000, signal);
  if (signal?.aborted) throw new Error(t('로그인을 취소했습니다.'));
  if (login.killed) throw new Error(t('5분 안에 로그인이 끝나지 않았습니다. 다시 시도하세요.'));
  if (login.code !== 0) throw new Error(t('Claude 로그인에 실패했습니다. 다시 시도하세요.'));
  const { problem, identity } = await identify(cli, tmpdir(), env, 'claude.ai', true);
  if (problem) throw new Error(t(problem.message));
  if (!identity.email && !identity.orgId) return '';
  return createHash('sha256').update(JSON.stringify([identity.email, identity.orgId])).digest('hex');
}
