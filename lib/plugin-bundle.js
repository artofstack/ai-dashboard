import { app } from 'electron';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { t } from '../public/i18n.js';
import { cloneRepo, key, materialize, readSource } from './plugin-sources.js';
import { run } from './run.js';

const TIMEOUT_MS = 5 * 60_000;

// 설치 파일에 들어 있는 마켓플레이스 폴더(scripts/bundle-plugins.mjs 가 만든다).
export const bundleDir = ({ marketplace }) =>
  app.isPackaged
    ? join(process.resourcesPath, 'bundle', marketplace)
    : fileURLToPath(new URL(`../bundle/${marketplace}`, import.meta.url));

// Claude 는 폴더 마켓플레이스의 플러그인을 그 폴더에서 바로 읽는다. 설치 폴더를 그대로 등록하면
// 대시보드를 지우거나 다시 깔 때 플러그인이 같이 바뀌거나 깨지므로, 사용자 데이터 폴더에 두고 등록한다.
export const marketplaceDir = ({ marketplace }) => join(app.getPath('userData'), marketplace);

export async function bundledVersion(entry) {
  const version = (await readSource(bundleDir(entry)))?.version;
  if (!version) throw new Error(t('version 없음'));
  return version;
}

// 같은 이름의 마켓플레이스가 GitHub 로 등록돼 있어도 add 가 이 폴더로 바꿔 등록한다.
// install 은 이미 깔려 있으면 아무것도 하지 않고, update 는 최신이면 아무것도 하지 않는다.
export async function installFromFolder(entry, sourceDir) {
  const target = marketplaceDir(entry);
  if (sourceDir !== target) {
    await rm(target, { recursive: true, force: true });
    await cp(sourceDir, target, { recursive: true });
  }
  await run(
    `claude plugin marketplace add "${target}" && ` +
      `claude plugin install ${key(entry)} --scope user && ` +
      `claude plugin update ${key(entry)} --scope user`,
    TIMEOUT_MS,
  );
  return t('{name} 적용 완료. Claude Code 를 다시 시작해야 적용됩니다', { name: entry.name });
}

// 인터넷 PC 의 버전 추적 플러그인. 설치돼 있으면 업데이트하고, 없으면 GitHub 에서 설치한다.
// 마켓플레이스는 없을 때만 등록한다. 이미 있는 것을 다른 주소로 다시 등록하면 Claude 가
// 설정(extraKnownMarketplaces)과 출처가 다르다며 거부한다. 새로 등록할 때 owner/repo 형식은
// SSH 로 받으려다 실패하는 PC 가 있어서 HTTPS 주소를 쓴다.
export async function installFromGithub(entry) {
  const marketplaces = JSON.parse(await run('claude plugin marketplace list --json', TIMEOUT_MS));
  if (!marketplaces.some((m) => m.name === entry.marketplace)) {
    await run(`claude plugin marketplace add ${entry.repo}`, TIMEOUT_MS);
  }
  await run(
    `claude plugin install ${key(entry)} --scope user && ` +
      `claude plugin marketplace update ${entry.marketplace} && ` +
      `claude plugin update ${key(entry)} --scope user`,
    TIMEOUT_MS,
  );
  return t('{name} 적용 완료. Claude Code 를 다시 시작해야 적용됩니다', { name: entry.name });
}

// 사용자 범위 설치만 지운다. 마켓플레이스 등록과 폴더는 남겨서 다시 설치할 때 그대로 쓴다.
export async function uninstallClaude(entry) {
  await run(`claude plugin uninstall ${key(entry)} --scope user`, TIMEOUT_MS);
  return t('{name} 삭제 완료. Claude Code 를 다시 시작해야 적용됩니다', { name: entry.name });
}

// 인터넷 PC 의 커밋 추적 플러그인. 최신 커밋을 받아 마켓플레이스 폴더로 만든다.
export async function installFromClone(entry) {
  const clone = await mkdtemp(join(tmpdir(), `${entry.marketplace}-`));
  try {
    const commit = await cloneRepo(entry, clone);
    await materialize(entry, clone, marketplaceDir(entry), commit);
  } finally {
    await rm(clone, { recursive: true, force: true });
  }
  return installFromFolder(entry, marketplaceDir(entry));
}
