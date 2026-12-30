import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { t } from '../public/i18n.js';
import { run } from './run.js';

// Claude Code 처럼 CLAUDE_CONFIG_DIR 이 있으면 그 폴더를 쓴다.
const PLUGINS_DIR = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'plugins');
const REGISTRY = join(PLUGINS_DIR, 'installed_plugins.json');
const MARKETPLACES = join(PLUGINS_DIR, 'known_marketplaces.json');
// 이 형식일 때만 파일을 믿는다. Claude 가 형식을 바꾸면 명령으로 넘어간다.
const REGISTRY_VERSION = 2;

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));

// `claude plugin list --json` 이 돌려주는 것 중 대시보드가 쓰는 값(id, version, scope, readFromFolder)을
// Claude 의 기록 파일 두 개로 만든다. readFromFolder 는 설치 기록에는 없고, 폴더로 등록된 마켓플레이스의 경로에서 나온다.
// 명령은 플러그인 폴더(예: <마켓플레이스>\plugin)까지 알려 주지만, 여기서는 마켓플레이스 폴더까지만 안다.
export async function installedFromFiles() {
  const registry = await readJson(REGISTRY);
  if (registry.version !== REGISTRY_VERSION || !registry.plugins || typeof registry.plugins !== 'object') {
    throw new Error(t('모르는 설치 기록 형식: version {version}', { version: registry.version }));
  }
  const marketplaces = await readJson(MARKETPLACES);
  return Object.entries(registry.plugins).flatMap(([id, installs]) => {
    const source = marketplaces[id.split('@')[1]]?.source;
    const folder = source?.source === 'directory' ? { readFromFolder: source.path } : {};
    return [].concat(installs).map((install) => ({ id, ...install, ...folder }));
  });
}

// [{ id: 'pstack@pstack-claude', version, scope, readFromFolder? }] 목록.
// claude 명령은 켤 때마다 1초 넘게 걸려서 기록 파일을 먼저 읽고, 파일을 믿을 수 없을 때만 명령으로 묻는다.
// 둘 다 실패하면 null 이다.
export async function installedPlugins() {
  let fileError;
  try {
    return await installedFromFiles();
  } catch (err) {
    fileError = err;
  }
  try {
    return JSON.parse(await run('claude plugin list --json'));
  } catch {
    // 플러그인을 하나도 설치한 적 없으면 파일이 없다. 읽기 실패가 아니라 설치 기록 없음이다.
    return fileError.code === 'ENOENT' ? [] : null;
  }
}
