import { resolve, sep } from 'node:path';
import { readCodexInstall } from '../lib/codex-plugins.js';
import { installedPlugins } from '../lib/installed-plugins.js';
import { manifestVersion, withUpdateStatus } from '../lib/latest.js';
import { sources } from '../lib/network.js';
import { bundleDir, bundledVersion, marketplaceDir } from '../lib/plugin-bundle.js';
import { PLUGINS, key as pluginKey, latestCommit, manifestUrl, readSource, repoLabel } from '../lib/plugin-sources.js';
import { commandExists } from '../lib/run.js';
import { t } from '../public/i18n.js';

// 같은 플러그인을 다른 마켓플레이스(예: pstack@다른이름)로 설치했어도 찾는다. 정해 둔 key 를 먼저 본다.
function findInstall(installed, key) {
  const pluginName = key.split('@')[0];
  const matches = (installed ?? []).filter((p) => p.id === key || p.id.startsWith(`${pluginName}@`));
  const rank = (p) => (p.id === key ? 0 : 2) + (p.scope === 'user' ? 0 : 1);
  return matches.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

function missingProblem(installed, hasClaude) {
  if (!installed) return '플러그인 목록 읽기 실패';
  // 플러그인은 claude 명령으로 설치하므로 Claude CLI 가 없으면 설치 버튼도 없다.
  return hasClaude ? '설치 안 됨' : '설치 안 됨 · Claude CLI 먼저 설치 필요';
}

const short = (sha) => sha.slice(0, 7);

// 대시보드가 만든 마켓플레이스 폴더에서 읽는 설치인지(Windows 경로는 대소문자를 구분하지 않는다).
function installedFromDashboardFolder(install, dir) {
  const from = install?.readFromFolder;
  if (!from) return false;
  const lower = (p) => resolve(p).toLowerCase();
  return lower(from) === lower(dir) || lower(from).startsWith(lower(dir) + sep);
}

// 커밋으로 최신 여부를 판단한다. 설치된 커밋을 모르면(다른 방법으로 설치) 항상 업데이트 대상이다.
async function withCommitStatus(item, installedCommit, fetchLatest) {
  if (!item.version) return item;
  try {
    const latest = await fetchLatest();
    return { ...item, latest: short(latest), update: latest === installedCommit ? 'current' : 'available' };
  } catch {
    return { ...item, latest: null, update: 'unknown' };
  }
}

async function readClaude(installed, hasClaude, internet, entry) {
  const { id, name, upstream } = entry;
  const key = pluginKey(entry);
  const install = findInstall(installed, key);
  const managed = !install || install.id === key;
  const byCommit = entry.track === 'commit';
  const commit =
    byCommit && managed && installedFromDashboardFolder(install, marketplaceDir(entry))
      ? ((await readSource(marketplaceDir(entry)))?.commit ?? null)
      : null;
  const version = install ? (commit ? `${install.version} (${short(commit)})` : install.version) : null;
  const item = {
    id,
    name,
    group: id,
    agent: 'claude',
    version,
    // 다른 마켓플레이스로 설치된 것은 이 대시보드가 업데이트하지 않는다.
    managed,
    // 대시보드가 사용자 범위에 넣은 것만 지운다. 프로젝트 범위나 다른 마켓플레이스 설치는 건드리지 않는다.
    removable: Boolean(install) && managed && install.scope === 'user',
    // 변경 기록 파일이 있으면 ⋯ 메뉴에 릴리스 기록이 붙는다(Codex 행에는 없다).
    ...(entry.changelog ? { releases: true } : {}),
    source: { text: 'Claude 플러그인: {id}', values: { id: install?.id ?? key } },
    ...(byCommit ? { note: `${repoLabel(entry)} ${entry.ref}` } : {}),
    ...(version ? {} : { problem: missingProblem(installed, hasClaude) }),
  };

  if (byCommit) {
    return withCommitStatus(item, commit, latestCommitFor(entry, internet));
  }

  const [checked, upstreamVersion] = await Promise.all([
    // 업무망은 GitHub 대신 설치 파일에 넣어 온 버전과 비교한다.
    withUpdateStatus(item, internet ? () => manifestVersion(manifestUrl(entry)) : () => bundledVersion(entry)),
    internet && upstream ? manifestVersion(upstream.url).catch(() => null) : null,
  ]);
  return upstreamVersion ? { ...checked, note: { text: upstream.label, values: { version: upstreamVersion } } } : checked;
}

// 업무망은 GitHub 대신 설치 파일에 넣어 온 커밋과 비교한다.
const latestCommitFor = (entry, internet) =>
  internet
    ? () => latestCommit(entry)
    : async () => {
        const bundled = (await readSource(bundleDir(entry)))?.commit;
        if (!bundled) throw new Error(t('커밋 없음'));
        return bundled;
      };

// Codex 행. 버전을 올리는 플러그인은 버전으로, 나머지는 대시보드가 넣은 커밋으로 비교한다.
async function readCodex(hasCodex, internet, entry) {
  const install = await readCodexInstall(entry, bundleDir(entry)).catch(() => null);
  const byCommit = entry.track === 'commit';
  const commit = install?.commit ?? null;
  const version = install ? (commit ? `${install.version} (${short(commit)})` : install.version) : null;
  // 스킬은 폴더 복사라 Codex CLI 가 없어도 넣을 수 있다(Codex 앱도 같은 폴더를 읽는다).
  const needsCli = entry.codex.kind === 'plugin' && !hasCodex;
  const item = {
    id: `${entry.id}:codex`,
    name: entry.name,
    group: entry.id,
    agent: 'codex',
    // Codex 에 넣을지는 사용자가 고른다. 안 넣었어도 문제로 세지 않는다.
    optional: true,
    version,
    managed: install?.managed ?? true,
    removable: Boolean(install?.managed),
    source: entry.codex.kind === 'plugin'
      ? { text: 'Codex 플러그인: {id}', values: { id: install?.id ?? pluginKey(entry) } }
      : { text: 'Codex 스킬: ~/.agents/skills ({id})', values: { id: install?.id ?? entry.plugin } },
    ...(version ? {} : { problem: needsCli ? '설치 안 됨 · Codex CLI 먼저 설치 필요' : '설치 안 됨' }),
  };
  if (!install) return item;
  // 다른 방법으로 넣은 스킬 폴더는 어느 커밋인지 모른다.
  if (!install.managed && entry.codex.kind === 'skills') return { ...item, update: 'skipped' };
  if (byCommit) return withCommitStatus(item, commit, latestCommitFor(entry, internet));
  return withUpdateStatus(item, internet ? () => manifestVersion(manifestUrl(entry)) : () => bundledVersion(entry));
}

async function readPlugin(installed, hasClaude, hasCodex, internet, entry) {
  return Promise.all([
    readClaude(installed, hasClaude, internet, entry),
    ...(entry.codex ? [readCodex(hasCodex, internet, entry)] : []),
  ]);
}

export default {
  id: 'plugins',
  title: '플러그인',
  slot: 'left',
  order: 30,
  async collect() {
    const [installed, hasClaude, hasCodex, { name: network }] = await Promise.all([
      installedPlugins(),
      commandExists('claude'),
      commandExists('codex'),
      sources(),
    ]);
    const internet = network === 'internet';
    const groups = await Promise.all(PLUGINS.map((plugin) => readPlugin(installed, hasClaude, hasCodex, internet, plugin)));
    return { items: groups.flat() };
  },
};
