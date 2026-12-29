import assert from 'node:assert/strict';
import test from 'node:test';
import { parseChangelog, recentReleases } from '../lib/changelog.js';

const SAMPLE = `# CHANGES

머리말 문단. 릴리스가 아니다.

## 1.0.0 - Version 1.0.0

This release sets the version to 1.0.0.

## Upstream review through \`0452e08\` (v0.10.0), 2026-07-01

- 이 본문은 어느 릴리스에도 붙으면 안 된다.

## 0.9.188 - OpenCode routing survives denied skills

OpenCode keeps routing.

- first bullet
- second bullet

## 0.9.9 - Older release

Old body.
`;

test('entries come newest first with titles and trimmed bodies', () => {
  const entries = parseChangelog(SAMPLE);
  assert.deepEqual(
    entries.map(({ version, title }) => [version, title]),
    [
      ['1.0.0', 'Version 1.0.0'],
      ['0.9.188', 'OpenCode routing survives denied skills'],
      ['0.9.9', 'Older release'],
    ],
  );
  assert.equal(entries[0].body, 'This release sets the version to 1.0.0.');
  assert.equal(entries[1].body, 'OpenCode keeps routing.\n\n- first bullet\n- second bullet');
});

test('a ## section that is not a version is dropped without leaking its body into a neighbor', () => {
  const entries = parseChangelog(SAMPLE);
  assert.equal(entries.length, 3);
  for (const entry of entries) {
    assert.doesNotMatch(entry.title, /Upstream/);
    assert.doesNotMatch(entry.body, /어느 릴리스에도/);
  }
});

test('entries written oldest first still come back newest first', () => {
  const text = '## 0.9.9 - a\n\nx\n\n## 0.9.10 - b\n\ny\n';
  assert.deepEqual(parseChangelog(text).map((e) => e.version), ['0.9.10', '0.9.9']);
});

test('CRLF input gives the same entries as LF input', () => {
  const crlf = parseChangelog(SAMPLE.replace(/\n/g, '\r\n'));
  assert.deepEqual(crlf, parseChangelog(SAMPLE));
  for (const { title, body } of crlf) assert.doesNotMatch(title + body, /\r/);
});

test('recentReleases pairs each release with the next older version and respects the limit', () => {
  const entries = parseChangelog(SAMPLE);
  assert.deepEqual(recentReleases(entries, 2), [
    { version: '1.0.0', previous: '0.9.188', title: 'Version 1.0.0' },
    { version: '0.9.188', previous: '0.9.9', title: 'OpenCode routing survives denied skills' },
  ]);
});

test('the oldest release starts from 0.0.0', () => {
  const releases = recentReleases(parseChangelog(SAMPLE), 30);
  assert.equal(releases.length, 3);
  assert.equal(releases.at(-1).previous, '0.0.0');
});
