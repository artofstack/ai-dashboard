import { app } from 'electron';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PLUGINS } from './plugin-sources.js';
import { compareVersions } from './versions.js';

// 변경사항을 알려 줄 항목. 플러그인은 변경 기록 파일이 있는 것만 넣는다(Claude 행 id 는 플러그인 id 와 같다).
const TRACKED = new Set([
  'claude-cli',
  'codex-cli',
  'claude-app',
  'codex-app',
  ...PLUGINS.filter((entry) => entry.changelog).map((entry) => entry.id),
]);

const file = () => join(app.getPath('userData'), 'whats-new.json');

// versions: 타일 id 별로 마지막에 본 { key: 비교용 버전, label: 화면 버전 }
// pending: 버전이 올라갔는데 아직 확인을 안 누른 항목. 앱을 다시 켜도 남는다.
// history: 버전이 오를 때마다 쌓는 { id, name, from, to, at(ISO 시각 또는 null) }. 확인을 눌러도 남는다.
let state = null;

const HISTORY_MAX = 200;

async function load() {
  try {
    const saved = JSON.parse(await readFile(file(), 'utf8'));
    const pending = saved.pending ?? {};
    // 기록을 남기기 전 버전에서 확인을 안 누른 항목은 오른 시각을 모르는 채로 옮긴다.
    const history = saved.history ?? Object.values(pending).map((entry) => ({ ...entry, at: null }));
    return { versions: saved.versions ?? {}, pending, history };
  } catch {
    return { versions: {}, pending: {}, history: [] };
  }
}

const save = () => writeFile(file(), JSON.stringify(state, null, 2));

// 업데이트 버튼, 자동 업데이트, 스토어 중 무엇으로 올라갔든 버전이 오른 것만 보고 알린다.
// 처음 보는 항목은 기준 버전만 적어 둔다. 설치 직후 첫 실행에 알림이 쏟아지지 않게 하려는 것이다.
export async function trackVersions(items) {
  state ??= await load();
  let changed = false;
  for (const item of items) {
    if (!TRACKED.has(item.id) || !item.version) continue;
    const key = item.compareVersion ?? item.version;
    const seen = state.versions[item.id];
    if (seen?.key === key) continue;
    if (seen && compareVersions(key, seen.key) > 0) {
      // 확인하기 전에 두 번 올라갔으면 처음 버전부터 지금 버전까지를 한 번에 보인다.
      const from = state.pending[item.id]?.from ?? seen.label;
      state.pending[item.id] = { id: item.id, name: item.name, from, to: item.version };
      state.history.push({ id: item.id, name: item.name, from: seen.label, to: item.version, at: new Date().toISOString() });
      state.history.splice(0, state.history.length - HISTORY_MAX);
    }
    state.versions[item.id] = { key, label: item.version };
    changed = true;
  }
  if (changed) await save();
  return Object.values(state.pending);
}

// 최근 것부터.
export async function updateHistory() {
  state ??= await load();
  return state.history.toReversed();
}

export async function dismissWhatsNew() {
  state ??= await load();
  state.pending = {};
  await save();
}
