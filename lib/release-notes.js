import { shell } from 'electron';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { language, t } from '../public/i18n.js';
import { parseChangelog, recentReleases } from './changelog.js';
import { fetchOk } from './latest.js';
import { compareVersions } from './versions.js';
import { sources } from './network.js';
import { bundleDir } from './plugin-bundle.js';
import { PLUGINS, changelogPage, changelogUrl, repoLabel } from './plugin-sources.js';

const FETCH_TIMEOUT_MS = 30_000;
const VERSION = /^\d+(\.\d+)+$/;
const CHANGELOG_TTL_MS = 10 * 60_000;
const RELEASE_LIST_MAX = 30;

// 변경 기록 파일이 있는 플러그인. 업무망에서도 설치 파일에 넣어 온 파일을 읽는다.
const CHANGELOG_PLUGINS = PLUGINS.filter((entry) => entry.changelog);
const hasChangelog = (id) => CHANGELOG_PLUGINS.some((entry) => entry.id === id);

// 전체 변경사항을 브라우저로 여는 주소. 화면은 id 만 넘기고 주소는 여기서 고른다.
const LINKS = {
  'claude-cli': 'https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md',
  'codex-cli': 'https://github.com/openai/codex/releases',
  'claude-app': 'https://support.claude.com/en/articles/12138966-release-notes',
  'codex-app': 'https://developers.openai.com/codex/changelog',
  ...Object.fromEntries(CHANGELOG_PLUGINS.map((entry) => [entry.id, changelogPage(entry)])),
};

const inRange = (version, from, to) => compareVersions(version, from) > 0 && compareVersions(version, to) <= 0;
const newestFirst = (a, b) => compareVersions(b.title, a.title);

// CHANGELOG.md 는 "## 2.1.321" 제목 아래에 항목을 적는다.
async function claudeCli(from, to) {
  const res = await fetchOk('https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md', {
    timeout: FETCH_TIMEOUT_MS,
  });
  return (await res.text())
    .split(/^## /m)
    .slice(1)
    .map((chunk) => {
      const end = chunk.indexOf('\n');
      return { title: chunk.slice(0, end).trim(), body: chunk.slice(end + 1).trim() };
    })
    .filter((s) => VERSION.test(s.title) && inRange(s.title, from, to))
    .sort(newestFirst);
}

// 릴리스 본문 끝의 문서, 잡일, PR 목록은 쓰는 사람에게 필요 없어서 뺀다.
const CODEX_NOISE = /^## (Documentation|Chores|Changelog)\b/m;

const CODEX_API = 'https://api.github.com/repos/openai/codex/';
const GITHUB_JSON = { Accept: 'application/vnd.github+json' };
// 비인증 GitHub API 는 시간당 60회라서 한 번에 받는 릴리스 수를 묶어 둔다.
const CODEX_MAX_RELEASES = 10;

// 릴리스 목록은 하루에도 여러 개 나오는 alpha 의 긴 본문까지 실려 와서 시간 초과가 난다.
// 그래서 가벼운 태그 목록으로 범위 안의 정식 버전만 고른 뒤 그 릴리스만 받는다.
async function codexCli(from, to) {
  const refs = await (await fetchOk(`${CODEX_API}git/matching-refs/tags/rust-v`, { headers: GITHUB_JSON, timeout: FETCH_TIMEOUT_MS })).json();
  const versions = refs
    .map((r) => r.ref.match(/^refs\/tags\/rust-v(\d+\.\d+\.\d+)$/)?.[1])
    .filter((v) => v && inRange(v, from, to))
    .sort((a, b) => compareVersions(b, a))
    .slice(0, CODEX_MAX_RELEASES);
  const releases = await Promise.all(
    versions.map(async (version) => {
      try {
        const release = await (await fetchOk(`${CODEX_API}releases/tags/rust-v${version}`, { headers: GITHUB_JSON })).json();
        return { title: version, body: (release.body ?? '').split(CODEX_NOISE)[0].trim() };
      } catch {
        return null; // 태그만 있고 릴리스가 없는 버전
      }
    }),
  );
  return releases.filter(Boolean);
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXml = (text) =>
  text
    .replace(/^<!\[CDATA\[|\]\]>$/g, '')
    .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, name) => {
      if (name[0] !== '#') return ENTITIES[name] ?? whole;
      return String.fromCodePoint(name[1] === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
    });

// Codex 앱 버전 26.1029.61003 의 앞 두 자리는 빌드 날짜(26년 10월 29일)다.
function buildDate(version) {
  const m = version.match(/^(\d{2})\.(\d{2})(\d{2})\./);
  return m ? Date.UTC(2000 + Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

// 앱 변경사항에는 버전이 없고 날짜만 있다. 그래서 이전 버전의 빌드 날짜 뒤에 올라온 글을 보인다.
async function codexApp(from) {
  const since = buildDate(from);
  if (since === null) throw new Error(t('버전에서 날짜를 읽지 못함: {version}', { version: from }));
  const res = await fetchOk('https://developers.openai.com/codex/changelog/rss.xml', { timeout: FETCH_TIMEOUT_MS });
  return (await res.text())
    .split('<item>')
    .slice(1)
    .map((item) => {
      const pick = (tag) => decodeXml(item.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? '');
      return { title: pick('title'), date: Date.parse(pick('pubDate')), body: pick('content:encoded') };
    })
    .filter((e) => e.title === 'Codex app' && e.date > since)
    .sort((a, b) => b.date - a.date)
    .map((e) => ({
      title: new Date(e.date).toISOString().slice(0, 10),
      body: e.body.replace(/^# Codex app\s*/, '').trim(),
    }));
}

// 같은 키로 10분 안에 다시 부르면 받아 둔 결과를 쓴다. 실패는 기억하지 않는다.
const memo = new Map();
function cached(key, make) {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < CHANGELOG_TTL_MS) return hit.promise;
  const promise = make();
  const entry = { at: Date.now(), promise };
  memo.set(key, entry);
  promise.catch(() => {
    if (memo.get(key) === entry) memo.delete(key);
  });
  return promise;
}

// 인터넷이면 저장소의 원문을, 업무망이면 설치 파일에 넣어 온 파일을 읽는다.
// 망 확인에 실패했다가 새로고침으로 인터넷이 잡히면 바로 원문으로 바뀌도록 읽은 곳을 키에 넣는다.
async function changelogEntries(entry) {
  const internet = (await sources()).name === 'internet';
  return cached(`changelog:${entry.id}:${internet ? 'github' : 'bundle'}`, async () => {
    if (internet) {
      const res = await fetchOk(changelogUrl(entry), { timeout: FETCH_TIMEOUT_MS });
      return parseChangelog(await res.text());
    }
    try {
      return parseChangelog(await readFile(join(bundleDir(entry), entry.changelog), 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      throw new Error(t('설치 파일에 변경 기록이 없습니다. 설치 파일을 새로 만들면 보입니다'));
    }
  });
}

// 릴리스 날짜는 GitHub 릴리스 API 에만 있다. 비인증 한도(시간당 60회)를 아끼려고 인터넷일 때 10분에 한 번만 받는다.
const releaseDates = (entry) =>
  cached(`dates:${entry.id}`, async () => {
    const url = `https://api.github.com/repos/${repoLabel(entry)}/releases?per_page=100`;
    const releases = await (await fetchOk(url, { headers: GITHUB_JSON, timeout: FETCH_TIMEOUT_MS })).json();
    return new Map(releases.map((r) => [String(r.tag_name).replace(/^v/, ''), r.published_at]));
  });

const FETCHERS = {
  'claude-cli': claudeCli,
  'codex-cli': codexCli,
  'codex-app': codexApp,
  // 제목(### )까지 본문에 넣어 릴리스 제목도 소제목으로 보이게 한다.
  ...Object.fromEntries(
    CHANGELOG_PLUGINS.map((entry) => [
      entry.id,
      async (from, to) =>
        (await changelogEntries(entry))
          .filter((e) => inRange(e.version, from, to))
          .map((e) => ({ title: e.version, body: `### ${e.title}\n\n${e.body}` })),
    ]),
  ),
};

const cache = new Map();

// { sections: [{ title, body(마크다운) }], note: 화면에 덧붙일 설명 또는 null }
export function releaseNotes(id, from, to) {
  if (!Object.hasOwn(LINKS, id) || !VERSION.test(from) || !VERSION.test(to)) {
    return Promise.resolve({ sections: [], note: t('변경사항을 확인할 수 없는 항목입니다.') });
  }
  // note 는 만들 때의 언어라서 언어별로 따로 둔다.
  const key = `${language()}:${id}:${from}:${to}`;
  if (!cache.has(key)) {
    const loading = load(id, from, to).catch((err) => {
      cache.delete(key);
      return { sections: [], note: t('변경사항을 불러오지 못했습니다 ({error})', { error: err.message }) };
    });
    cache.set(key, loading);
  }
  return cache.get(key);
}

async function load(id, from, to) {
  const fetcher = FETCHERS[id];
  if (!fetcher) return { sections: [], note: t('버전별 변경사항이 공개되지 않는 앱입니다. 전체 릴리스 노트에서 확인하세요.') };
  // 업무망 PC 가 막힌 외부 주소를 두드리지 않게 한다 (network.js 참고). 변경 기록 파일이 있는 플러그인만 설치 파일에서 읽는다.
  const internet = (await sources()).name === 'internet';
  if (!internet && !hasChangelog(id)) return { sections: [], note: t('업무망에서는 변경사항을 불러오지 않습니다.') };
  const sections = await fetcher(from, to);
  if (!sections.length) return { sections: [], note: t('이 버전 범위의 변경사항이 아직 올라오지 않았습니다.') };
  const notes = [];
  if (id === 'codex-app') notes.push(t('이전 버전의 빌드 날짜 뒤에 공개된 Codex 앱 변경사항입니다.'));
  if (!internet) notes.push(t('설치 파일에 넣어 온 변경 기록입니다.'));
  return { sections, note: notes.join(' ') || null };
}

// { releases: [{ version, previous, title, date(ISO 또는 null) }] 최근 것부터, note }
// 날짜는 인터넷에서만 받고, 못 받아도 목록은 보인다.
export async function releaseList(id) {
  const entry = CHANGELOG_PLUGINS.find((e) => e.id === id);
  if (!entry) return { releases: [], note: t('릴리스 기록을 볼 수 없는 항목입니다.') };
  try {
    const internet = (await sources()).name === 'internet';
    const [entries, dates] = await Promise.all([
      changelogEntries(entry),
      internet ? releaseDates(entry).catch(() => new Map()) : new Map(),
    ]);
    const releases = recentReleases(entries, RELEASE_LIST_MAX).map((r) => ({ ...r, date: dates.get(r.version) ?? null }));
    return { releases, note: internet ? null : t('설치 파일에 넣어 온 변경 기록입니다.') };
  } catch (err) {
    return { releases: [], note: t('릴리스 기록을 불러오지 못했습니다 ({error})', { error: err.message }) };
  }
}

export function openReleaseNotes(id) {
  if (Object.hasOwn(LINKS, id)) shell.openExternal(LINKS[id]);
}
