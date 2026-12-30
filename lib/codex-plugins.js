// 플러그인을 Codex 에 넣고, Codex 에 무엇이 들어 있는지 읽는 곳.
// 플러그인마다 Codex 에 넣는 방법이 둘이다(plugin-sources.js 의 codex 참고).
//   plugin: Codex 플러그인 정의가 있는 저장소. 폴더 마켓플레이스로 등록하고 `codex plugin add` 로 설치한다.
//   skills: 스킬 폴더만 있는 저장소. Codex 가 읽는 사용자 스킬 폴더(~/.agents/skills)에 복사한다.
import { app } from 'electron';
import { cp, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { t } from '../public/i18n.js';
import { compareVersions } from './versions.js';
import { cloneRepo, key, materialize, readSource } from './plugin-sources.js';
import { run } from './run.js';

const TIMEOUT_MS = 5 * 60_000;
const SOURCE_FILE = '.dashboard-source.json';
const RESTART = 'Codex 를 다시 시작해야 적용됩니다';

const codexHome = () => process.env.CODEX_HOME || join(homedir(), '.codex');
export const codexSkillsDir = () => join(homedir(), '.agents', 'skills');

// Codex 가 읽는 폴더 마켓플레이스. Claude 용 폴더(marketplaceDir)와 나눠야 Codex 를 갱신해도
// Claude 쪽 화면의 커밋 비교가 흔들리지 않는다.
const codexMarketplaceDir = ({ marketplace }) => join(app.getPath('userData'), 'codex', marketplace);

const isDir = (path) => stat(path).then((s) => s.isDirectory(), () => false);

async function subdirs(dir) {
  try {
    return (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

// ---- 읽기 ----

// config.toml 의 [plugins."이름@마켓플레이스"] 표 이름들. 설치 기록이 여기에 남는다.
async function configuredPlugins() {
  try {
    const text = await readFile(join(codexHome(), 'config.toml'), 'utf8');
    return [...text.matchAll(/^\[plugins\."([^"]+)"\]/gm)].map((m) => m[1]);
  } catch {
    return [];
  }
}

// 설치하면 plugins/cache/<마켓플레이스>/<플러그인>/<버전> 폴더가 생긴다. 가장 높은 버전을 쓴다.
async function cachedVersion(id) {
  const [plugin, marketplace] = id.split('@');
  const versions = await subdirs(join(codexHome(), 'plugins', 'cache', marketplace, plugin));
  return versions.filter((v) => /^\d+(\.\d+)*/.test(v)).sort(compareVersions).at(-1) ?? null;
}

// Codex 플러그인 설치 정보: { id, version, managed } 또는 null.
// 다른 마켓플레이스 이름으로 설치한 것도 찾지만, 대시보드가 건드리지는 않는다(managed: false).
async function readCodexPlugin(entry) {
  const ids = (await configuredPlugins()).filter((id) => id.startsWith(`${entry.plugin}@`));
  const id = ids.includes(key(entry)) ? key(entry) : ids[0];
  if (!id) return null;
  const version = await cachedVersion(id);
  return version ? { id, version, managed: id === key(entry) } : null;
}

// 스킬로 넣은 플러그인. 대시보드가 복사한 폴더에는 출처 파일이 있다.
// 출처 파일 없이 같은 이름의 폴더가 있으면 다른 방법(npx skills add 등)으로 넣은 것이다.
async function readCodexSkills(entry, sourceDir) {
  const root = codexSkillsDir();
  const mine = [];
  for (const name of await subdirs(root)) {
    const source = await readSource(join(root, name));
    if (source?.marketplace === entry.marketplace) mine.push(source);
  }
  if (mine.length) {
    const { version, commit } = mine[0];
    const id = { text: '{plugin} 스킬 {n}개', values: { plugin: entry.plugin, n: mine.length } };
    return { id, version, commit, managed: true };
  }
  const expected = sourceDir ? await skillNames(entry, sourceDir) : [entry.plugin];
  const present = await Promise.all(expected.map((name) => isDir(join(root, name))));
  const id = { text: '{plugin} 스킬', values: { plugin: entry.plugin } };
  return present.some(Boolean) ? { id, version: '설치됨', commit: null, managed: false } : null;
}

// { id, version, commit?, managed } 또는 null(설치 안 됨).
// sourceDir 는 설치할 스킬 이름을 알아낼 수 있는 폴더(설치 파일에 넣어 온 폴더)다.
export async function readCodexInstall(entry, sourceDir) {
  return entry.codex.kind === 'plugin' ? readCodexPlugin(entry) : readCodexSkills(entry, sourceDir);
}

// ---- 설치 ----

async function skillNames(entry, dir) {
  const base = join(dir, entry.codex.path);
  const names = [];
  for (const name of await subdirs(base)) {
    if (await stat(join(base, name, 'SKILL.md')).then(() => true, () => false)) names.push(name);
  }
  return names;
}

// 같은 이름의 마켓플레이스가 다른 폴더나 GitHub 로 등록돼 있으면 add 가 거부하므로 지우고 다시 등록한다.
// 마켓플레이스를 지워도 설치 기록([plugins."..."])과 캐시는 남는다.
async function addMarketplace(entry, dir) {
  try {
    await run(`codex plugin marketplace add "${dir}"`, TIMEOUT_MS);
  } catch (err) {
    if (!/different source/.test(`${err.stderr}${err.stdout}`)) throw err;
    await run(`codex plugin marketplace remove ${entry.marketplace}`, TIMEOUT_MS);
    await run(`codex plugin marketplace add "${dir}"`, TIMEOUT_MS);
  }
}

// `codex plugin add` 는 이미 있어도 마켓플레이스 폴더의 지금 버전을 다시 캐시에 넣는다. 그래서 설치와 업데이트가 같다.
async function installPlugin(entry, sourceDir) {
  const target = codexMarketplaceDir(entry);
  if (sourceDir !== target) {
    await rm(target, { recursive: true, force: true });
    await cp(sourceDir, target, { recursive: true });
  }
  if (!(await isDir(join(target, '.agents')))) {
    throw new Error(t('Codex 플러그인 정의(.agents)가 없습니다. 설치 파일을 다시 만들어야 합니다'));
  }
  await addMarketplace(entry, target);
  await run(`codex plugin add ${key(entry)}`, TIMEOUT_MS);
  return t('{name} Codex 적용 완료. {restart}', { name: entry.name, restart: t(RESTART) });
}

// 예전에 대시보드가 넣은 이 플러그인의 스킬 폴더를 지우고 새로 복사한다. 저장소에서 빠진 스킬도 함께 정리된다.
// 대시보드가 넣지 않은 같은 이름의 폴더가 있으면 덮어쓰지 않고 멈춘다.
async function installSkills(entry, sourceDir) {
  const root = codexSkillsDir();
  const names = await skillNames(entry, sourceDir);
  if (!names.length) throw new Error(t('{path} 에 스킬이 없습니다', { path: entry.codex.path }));
  const source = await readSource(sourceDir);

  const existing = [];
  for (const name of await subdirs(root)) {
    existing.push({ name, source: await readSource(join(root, name)) });
  }
  const foreign = existing.filter((e) => names.includes(e.name) && e.source?.marketplace !== entry.marketplace);
  if (foreign.length) {
    throw new Error(t('다른 방법으로 넣은 스킬 폴더가 있습니다: {names}', { names: foreign.map((e) => e.name).join(', ') }));
  }
  for (const { name } of existing.filter((e) => e.source?.marketplace === entry.marketplace)) {
    await rm(join(root, name), { recursive: true, force: true });
  }
  for (const name of names) {
    const target = join(root, name);
    await cp(join(sourceDir, entry.codex.path, name), target, { recursive: true });
    const marker = { marketplace: entry.marketplace, repo: entry.repo, commit: source?.commit, version: source?.version };
    await writeFile(join(target, SOURCE_FILE), `${JSON.stringify(marker, null, 2)}\n`);
  }
  return t('{name} 스킬 {n}개를 Codex 에 넣었습니다. {restart}', { name: entry.name, n: names.length, restart: t(RESTART) });
}

// ---- 삭제 ----

// 대시보드가 넣은 것만 지운다. 다른 방법으로 넣은 플러그인이나 스킬 폴더는 건드리지 않는다.
export async function removeCodex(entry) {
  if (entry.codex.kind === 'plugin') {
    await run(`codex plugin remove ${key(entry)}`, TIMEOUT_MS);
    return t('{name} 을 Codex 에서 삭제했습니다. {restart}', { name: entry.name, restart: t(RESTART) });
  }
  const root = codexSkillsDir();
  let removed = 0;
  for (const name of await subdirs(root)) {
    if ((await readSource(join(root, name)))?.marketplace !== entry.marketplace) continue;
    await rm(join(root, name), { recursive: true, force: true });
    removed += 1;
  }
  if (!removed) throw new Error(t('대시보드가 넣은 스킬 폴더가 없습니다'));
  return t('{name} 스킬 {n}개를 Codex 에서 삭제했습니다. {restart}', { name: entry.name, n: removed, restart: t(RESTART) });
}

// sourceDir: 이미 만들어 둔 마켓플레이스 폴더(업무망은 설치 파일에 넣어 온 폴더).
export function installCodexFromFolder(entry, sourceDir) {
  return entry.codex.kind === 'plugin' ? installPlugin(entry, sourceDir) : installSkills(entry, sourceDir);
}

// 인터넷 PC. 최신 커밋을 받아 마켓플레이스 폴더로 만든 뒤 넣는다.
export async function installCodexFromClone(entry) {
  const work = await mkdtemp(join(tmpdir(), `${entry.marketplace}-codex-`));
  const clone = join(work, 'clone');
  const built = entry.codex.kind === 'plugin' ? codexMarketplaceDir(entry) : join(work, 'built');
  try {
    const commit = await cloneRepo(entry, clone);
    await materialize(entry, clone, built, commit);
    return await installCodexFromFolder(entry, built);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
