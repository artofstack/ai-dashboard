// 대시보드 코드나 GitHub 의 플러그인이 마지막 설치 파일에 넣은 것과 다르면 설치 파일을 새로 만든다.
// 코드는 설치 파일에 들어가는 파일(package.json 의 build.files)의 해시로,
// 버전을 올리는 플러그인은 버전으로, 아닌 플러그인은 커밋으로 비교한다.
//   node scripts/release.mjs            코드나 플러그인이 바뀌었을 때만 만든다
//   node scripts/release.mjs --force    무조건 만든다
// 결과는 release\ 에 쌓인다. release.json 이 마지막으로 만든 설치 파일을 기록한다.
// 끝나면 release\ 와 dist\ 에 최근 버전 2개의 설치 파일만 남기고 지운다.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGINS, latestCommit, manifestUrl, readSource } from '../lib/plugin-sources.js';
import { compareVersions } from '../lib/versions.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RELEASE_DIR = join(ROOT, 'release');
const RECORD = join(RELEASE_DIR, 'release.json');
const PACKAGE = join(ROOT, 'package.json');

mkdirSync(RELEASE_DIR, { recursive: true });
// 설치된 앱의 '설치파일 만들기' 버튼이 이 소스 폴더를 찾을 수 있게 적어 둔다.
writeFileSync(join(ROOT, 'lib', 'source-root.txt'), `${ROOT}\n`);

function log(line) {
  const stamped = `${new Date().toLocaleString('sv-SE')} ${line}`;
  console.log(stamped);
  appendFileSync(join(RELEASE_DIR, 'release.log'), `${stamped}\n`);
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const installerName = (version) => `AI-Dashboard-Setup-${version}.exe`;

function bumpPatch(version) {
  const [major, minor, patch] = version.split('.').map(Number);
  return `${major}.${minor}.${patch + 1}`;
}

// 이 플러그인이 바뀌었는지 판단하는 값. 버전을 올리는 플러그인은 버전, 아니면 커밋이다.
async function latestMarker(entry) {
  if (entry.track === 'commit') return latestCommit(entry);
  const res = await fetch(manifestUrl(entry), { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${entry.id} 버전 확인 실패: HTTP ${res.status}`);
  return (await res.json()).version;
}

// 설치 파일에 들어가는 앱 코드의 해시. build.files 의 'dir/**' 는 폴더 전체, 나머지는 파일 하나다.
// 회사 설정(config.json, installer)은 없을 수 있다.
// package.json 은 이 스크립트가 올리는 version 을 빼고 본다. 안 그러면 빌드할 때마다 바뀐 것으로 보인다.
function appCodeHash() {
  const pkg = readJson(PACKAGE);
  const files = pkg.build.files.flatMap((pattern) => {
    const dir = join(ROOT, pattern.replace(/\/\*\*$/, ''));
    if (!existsSync(dir)) return [];
    if (!pattern.endsWith('/**')) return [dir];
    return readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile())
      .map((d) => join(d.parentPath, d.name));
  });
  const hash = createHash('sha256');
  for (const file of files.map((f) => relative(ROOT, f).replaceAll('\\', '/')).sort()) {
    const content =
      file === 'package.json' ? JSON.stringify({ ...pkg, version: undefined }) : readFileSync(join(ROOT, file));
    hash.update(`${file}\0`).update(content).update('\0');
  }
  return hash.digest('hex');
}

const markerOf = (entry, source) => (entry.track === 'commit' ? source?.commit : source?.version);
const show = (entry, marker) => (marker ? (entry.track === 'commit' ? marker.slice(0, 7) : marker) : '없음');

// 다음 버전 번호를 정할 때 마지막 설치 파일을 보므로 1 보다 작게 두면 안 된다.
const KEEP_VERSIONS = 2;
const INSTALLER_FILE = /^AI-Dashboard-Setup-(\d+\.\d+\.\d+)\.exe(?:\.blockmap)?$/;

// release\ 와 dist\ 에 각각 최근 버전 KEEP_VERSIONS 개의 설치 파일(.blockmap 포함)만 남기고 지운다.
function removeOldInstallers() {
  const versionOf = (name) => name.match(INSTALLER_FILE)?.[1];
  for (const dir of [RELEASE_DIR, join(ROOT, 'dist')]) {
    if (!existsSync(dir)) continue;
    const names = readdirSync(dir).filter(versionOf);
    const versions = [...new Set(names.map(versionOf))].sort((a, b) => compareVersions(b, a));
    const keep = versions.slice(0, KEEP_VERSIONS);
    for (const name of names) {
      if (keep.includes(versionOf(name))) continue;
      const file = join(dir, name);
      rmSync(file);
      log(`이전 버전 설치 파일 지움: ${relative(ROOT, file)}`);
    }
  }
}

async function release(force) {
  const latest = Object.fromEntries(await Promise.all(PLUGINS.map(async (entry) => [entry.id, await latestMarker(entry)])));

  const last = existsSync(RECORD) ? readJson(RECORD) : null;
  const lastBundled = last?.bundled ?? { pstack: last?.pstackVersion };
  const changed = PLUGINS.filter((entry) => lastBundled[entry.id] !== latest[entry.id]);
  const codeHash = appCodeHash();
  const codeChanged = last?.codeHash !== codeHash;
  const summary = [
    ...(codeChanged ? ['대시보드 코드'] : []),
    ...changed.map((entry) => `${entry.id} ${show(entry, lastBundled[entry.id])} -> ${show(entry, latest[entry.id])}`),
  ].join(', ');

  const lastExists = last && existsSync(join(RELEASE_DIR, installerName(last.appVersion)));
  if (!force && lastExists && !changed.length && !codeChanged) {
    log(`변경 없음: 마지막 설치 파일 ${installerName(last.appVersion)}`);
    spawnSync('explorer', [`/select,${join(RELEASE_DIR, installerName(last.appVersion))}`]);
    return;
  }

  // 지금 버전의 설치 파일이 이미 release 에 있을 때만 올린다.
  // 빌드가 중간에 실패했다면 다음 실행이 같은 버전으로 다시 만든다.
  const pkg = readJson(PACKAGE);
  if (existsSync(join(RELEASE_DIR, installerName(pkg.version)))) {
    pkg.version = bumpPatch(pkg.version);
    writeFileSync(PACKAGE, `${JSON.stringify(pkg, null, 2)}\n`);
  }
  log(`설치 파일 ${pkg.version} 만드는 중${summary ? ` (${summary})` : ''}`);

  const buildLog = openSync(join(RELEASE_DIR, 'build.log'), 'w');
  const build = spawnSync('npm run dist', { cwd: ROOT, shell: true, stdio: ['ignore', buildLog, buildLog] });
  if (build.status !== 0) throw new Error(`빌드 실패 (exit ${build.status}). release\\build.log 를 보세요`);

  // 확인과 빌드 사이에 GitHub 가 또 바뀌었을 수 있어서, 실제로 넣은 것을 기록한다.
  const bundled = Object.fromEntries(
    await Promise.all(
      PLUGINS.map(async (entry) => [entry.id, markerOf(entry, await readSource(join(ROOT, 'bundle', entry.marketplace)))]),
    ),
  );
  const name = installerName(pkg.version);
  copyFileSync(join(ROOT, 'dist', name), join(RELEASE_DIR, `${name}.partial`));
  renameSync(join(RELEASE_DIR, `${name}.partial`), join(RELEASE_DIR, name));
  writeFileSync(
    RECORD,
    `${JSON.stringify({ appVersion: pkg.version, bundled, codeHash, builtAt: new Date().toISOString() }, null, 2)}\n`,
  );
  log(`완료: release\\${name} (${PLUGINS.map((entry) => `${entry.id} ${show(entry, bundled[entry.id])}`).join(', ')})`);
  // 업무망으로 옮길 파일이 생겼다는 걸 알 수 있게 탐색기에서 보여 준다.
  spawnSync('explorer', [`/select,${join(RELEASE_DIR, name)}`]);
}

try {
  await release(process.argv.includes('--force'));
} catch (err) {
  log(`실패: ${err.message}`);
  process.exitCode = 1;
}
// 빌드가 실패해도 정리는 한다. 이번에 만든 파일은 새것이라 지워지지 않는다.
try {
  removeOldInstallers();
} catch (err) {
  log(`오래된 설치 파일 정리 실패: ${err.message}`);
}
