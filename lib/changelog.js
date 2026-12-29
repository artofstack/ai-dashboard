// 플러그인 저장소의 CHANGES.md 를 읽는 곳. electron 을 import 하지 않아 테스트할 수 있다.
import { compareVersions } from './versions.js';

// release-notes.js 의 VERSION 과 같은 모양이다.
const HEADING = /^(\d+(?:\.\d+)+)(?:[ \t]+-[ \t]+(.*))?$/;

// [{ version, title, body }] 최근 것부터 (compareVersions 내림차순). "## <버전> - <제목>" 이 아닌 ## 제목 항목은 버린다.
export function parseChangelog(text) {
  // Windows 에서 clone 하면 줄 끝이 CRLF 일 수 있다.
  return text
    .replace(/\r\n?/g, '\n')
    .split(/^## /m)
    .slice(1) // 첫 ## 앞의 머리말은 릴리스가 아니다
    .flatMap((chunk) => {
      const end = chunk.indexOf('\n');
      const heading = (end < 0 ? chunk : chunk.slice(0, end)).trim().match(HEADING);
      // 버전이 아닌 ## 제목(예: Upstream review ...)은 본문째 버린다. 앞 릴리스에 붙지 않는다.
      if (!heading) return [];
      return [{ version: heading[1], title: (heading[2] ?? '').trim(), body: end < 0 ? '' : chunk.slice(end + 1).trim() }];
    })
    .sort((a, b) => compareVersions(b.version, a.version));
}

// 최근 limit 개에 바로 앞(더 오래된) 버전을 붙인다. 행을 펼칠 때 releaseNotes(id, previous, version) 범위가 그 버전 하나가 된다.
// 가장 오래된 항목의 previous 는 '0.0.0'.
export function recentReleases(entries, limit) {
  return entries.slice(0, limit).map(({ version, title }, index) => ({
    version,
    previous: entries[index + 1]?.version ?? '0.0.0',
    title,
  }));
}
