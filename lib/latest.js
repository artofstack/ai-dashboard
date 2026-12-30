import { net } from 'electron';
import { t } from '../public/i18n.js';
import { errorText, log } from './log.js';
import { sources } from './network.js';
import { compareVersions, installableCodexVersion } from './versions.js';

const TIMEOUT_MS = 10_000;

// Chromium 네트워크를 쓰는 net.fetch 라서 Windows 인증서 저장소(사내 CA)와 시스템 프록시를 따른다.
// timeout 은 본문을 다 읽을 때까지 적용되므로 큰 파일을 받을 때는 늘려서 넘긴다.
export async function fetchOk(url, { headers = {}, timeout = TIMEOUT_MS } = {}) {
  let res;
  try {
    res = await net.fetch(url, { headers, signal: AbortSignal.timeout(timeout) });
  } catch (err) {
    log('fetch', `${url} 연결 실패: ${errorText(err)}`);
    throw err;
  }
  if (!res.ok) {
    log('fetch', `${url} HTTP ${res.status}`);
    throw new Error(`HTTP ${res.status}`);
  }
  return res;
}

const fetchJson = async (url, headers) => (await fetchOk(url, { headers })).json();

// Nexus 는 dist-tags 단독 경로를 지원하지 않는 저장소가 있어서 패키지 문서에서 읽는다.
async function npmDocument(packageName) {
  const { npmRegistry } = await sources();
  return fetchJson(`${npmRegistry}${packageName.replace('/', '%2f')}`, {
    Accept: 'application/vnd.npm.install-v1+json',
  });
}

export async function npmLatest(packageName) {
  const latest = (await npmDocument(packageName))['dist-tags']?.latest;
  if (!latest) throw new Error(t('latest 태그 없음'));
  return latest;
}

// latest 대신 이 PC 용 실행 파일까지 올라온 버전. 화면의 최신 버전과 실제로 설치하는 버전이 같아야 한다.
export async function codexCliLatest() {
  const doc = await npmDocument('@openai/codex');
  const version = installableCodexVersion(doc, process.arch);
  if (version !== doc['dist-tags']?.latest) {
    log('latest', `@openai/codex ${doc['dist-tags']?.latest} 은 win32-${process.arch} 실행 파일이 아직 없어 ${version} 을 최신으로 봄`);
  }
  return version;
}

// 공식 설치 프로그램(claude.ai/install.ps1)이 버전을 고르는 파일이다.
export async function claudeNativeLatest() {
  const { claudeDownloads } = await sources();
  const version = (await (await fetchOk(`${claudeDownloads}claude-code-releases/latest`)).text()).trim();
  if (!/^\d+(\.\d+)+$/.test(version)) throw new Error(t('버전 형식 아님'));
  return version;
}

// Nexus raw 프록시는 .latest 에 404 를 돌려주는 경우가 있어서, Nexus 에서 못 읽으면 이 주소로 직접 읽는다.
const CLAUDE_DOWNLOADS_DIRECT = 'https://downloads.claude.ai/';

// 공식 문서에 없는 앱 다운로드 경로다. 형식이 바뀌면 '확인 실패'로 표시된다.
// { version, hash, base } 이고, 설치 파일 이름에 hash 가 들어간다.
// base 는 버전을 읽은 곳으로, 설치 파일도 같은 곳에서 받는다.
export async function claudeAppRelease() {
  const { claudeDownloads } = await sources();
  const bases = [...new Set([claudeDownloads, CLAUDE_DOWNLOADS_DIRECT])];
  let lastError;
  for (const base of bases) {
    try {
      const release = await fetchJson(`${base}releases/win32/x64/.latest`);
      if (!release.version || !release.hash) throw new Error(t('version 또는 hash 없음'));
      return { version: release.version, hash: release.hash, base };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

const CODEX_FEEDS = 'https://persistent.oaistatic.com/codex-app-prod/';

// Codex 앱의 MSIX 직접 배포 정보. Nexus 를 거치지 않고 어느 망에서든 직접 접속한다.
// 직접 배포 정보에는 패키지 버전만 있다. 앱 정보 창 번호(releaseVersion)는 Store 용 피드에 있어서,
// 두 피드가 같은 버전일 때만 그 번호를 label 로 붙인다.
export async function codexAppRelease() {
  const [feed, store] = await Promise.all([
    fetchJson(`${CODEX_FEEDS}windows-release.json`),
    fetchJson(`${CODEX_FEEDS}windows-store-update.json`).catch(() => null),
  ]);
  const version = feed.packageVersion;
  const url = feed.packages?.find((pkg) => pkg.architecture === 'x64')?.downloadUrl;
  if (!version || !url) throw new Error(t('packageVersion 또는 x64 downloadUrl 없음'));
  const label = store?.buildVersion === version && store.releaseVersion
    ? store.releaseVersion
    : { text: '패키지 {version}', values: { version } };
  return { version, url, label };
}

export async function manifestVersion(url) {
  const { version } = await fetchJson(url);
  if (!version) throw new Error(t('version 없음'));
  return version;
}

// fetchLatest 가 null 이면 지금 망에서는 최신 버전을 확인할 곳이 없다는 뜻이다.
// 표시하는 버전과 비교하는 버전이 다른 항목(데스크톱 앱)은 item.compareVersion 과
// fetchLatest 의 { version, label } 로 비교용과 표시용을 나눈다.
export async function withUpdateStatus(item, fetchLatest) {
  if (!item.version) return item;
  if (!fetchLatest) return { ...item, latest: null, update: 'skipped' };
  try {
    const found = await fetchLatest();
    const { version, label } = typeof found === 'string' ? { version: found, label: found } : found;
    const older = compareVersions(item.compareVersion ?? item.version, version) < 0;
    return { ...item, latest: label, update: older ? 'available' : 'current' };
  } catch (err) {
    log('latest', `${item.id} 최신 버전 확인 실패: ${errorText(err)}`);
    return { ...item, latest: null, update: 'unknown' };
  }
}
