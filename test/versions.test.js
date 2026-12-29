import assert from 'node:assert/strict';
import test from 'node:test';
import { installableCodexVersion } from '../lib/versions.js';

// npm 이 돌려주는 @openai/codex 문서 모양. builds 는 그 버전에 올라와 있는 플랫폼 실행 파일들이다.
function codexDoc(latest, releases) {
  const versions = {};
  for (const [version, builds] of Object.entries(releases)) {
    versions[version] = {
      optionalDependencies: {
        '@openai/codex-win32-x64': `npm:@openai/codex@${version}-win32-x64`,
        '@openai/codex-darwin-arm64': `npm:@openai/codex@${version}-darwin-arm64`,
      },
    };
    for (const build of builds) versions[`${version}-${build}`] = {};
  }
  return { 'dist-tags': { latest }, versions };
}

test('latest whose Windows build is published is installable', () => {
  const doc = codexDoc('0.174.0', { '0.173.0': ['win32-x64'], '0.174.0': ['win32-x64', 'darwin-arm64'] });
  assert.equal(installableCodexVersion(doc, 'x64'), '0.174.0');
});

// 2026-12-04 에 실제로 있었던 일: 0.174.0 은 macOS 실행 파일만 먼저 올라왔다.
test('latest without a Windows build falls back to the newest release that has one', () => {
  const doc = codexDoc('0.174.0', {
    '0.172.0': ['win32-x64'],
    '0.173.0': ['win32-x64'],
    '0.174.0': ['darwin-arm64'],
  });
  doc.versions['0.174.0-alpha.17'] = {};
  doc.versions['0.174.0-alpha.17-win32-x64'] = {};
  assert.equal(installableCodexVersion(doc, 'x64'), '0.173.0');
});

test('the build is checked for the PC architecture', () => {
  const doc = codexDoc('0.174.0', { '0.173.0': ['win32-x64'], '0.174.0': ['win32-x64'] });
  for (const version of ['0.173.0', '0.174.0']) {
    doc.versions[version].optionalDependencies['@openai/codex-win32-arm64'] = `npm:@openai/codex@${version}-win32-arm64`;
  }
  doc.versions['0.173.0-win32-arm64'] = {};
  assert.equal(installableCodexVersion(doc, 'arm64'), '0.173.0');
});

test('a version that does not split builds into aliases is trusted as is', () => {
  const doc = { 'dist-tags': { latest: '0.50.0' }, versions: { '0.50.0': {} } };
  assert.equal(installableCodexVersion(doc, 'x64'), '0.50.0');
});

test('no installable release is an error, not a silent latest', () => {
  const doc = codexDoc('0.174.0', { '0.174.0': ['darwin-arm64'] });
  assert.throws(() => installableCodexVersion(doc, 'x64'), /Windows 실행 파일이 아직 없음/);
});

test('missing latest tag is an error', () => {
  assert.throws(() => installableCodexVersion({ versions: {} }, 'x64'), /latest 태그 없음/);
});
