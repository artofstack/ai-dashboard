import { app } from 'electron';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { t } from '../public/i18n.js';
import { errorText, log } from './log.js';
import { redetectIfUnknown, sources } from './network.js';
import { canRemove, canUpdate, updatesBusy, whenUpdatesIdle } from './updates.js';
import { trackVersions } from './whats-new.js';

const PANELS_DIR = fileURLToPath(new URL('../panels', import.meta.url));
const CACHE_MS = 60_000;

// panels/*.js 를 자동으로 불러온다. 파일 하나가 패널 하나.
async function loadPanels() {
  const files = (await readdir(PANELS_DIR)).filter((f) => f.endsWith('.js')).sort();
  const modules = await Promise.all(
    files.map((f) => import(pathToFileURL(join(PANELS_DIR, f)).href)),
  );
  return modules.map((m) => m.default).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

const panels = await loadPanels();

async function collectAll() {
  await redetectIfUnknown();
  const results = new Map();
  // 패널끼리 ctx.get(id) 로 다른 패널 결과를 재사용한다. 명령은 한 번만 실행된다.
  const get = (id) => {
    if (!results.has(id)) {
      const panel = panels.find((p) => p.id === id);
      if (!panel) throw new Error(t('없는 패널: {id}', { id }));
      results.set(id, Promise.resolve().then(() => panel.collect({ get })));
    }
    return results.get(id);
  };

  const collected = await Promise.all(
    panels.map(async ({ id, title, slot }) => {
      try {
        const data = await get(id);
        // 지금 망에서 업데이트할 방법이 있는 타일만 버튼을 단다.
        await Promise.all(
          (data?.items ?? []).map(async (item) => {
            [item.updatable, item.removable] = await Promise.all([canUpdate(item), canRemove(item)]);
          }),
        );
        for (const item of data?.items ?? []) {
          if (item.problem) log('panel', `${id}/${item.id}: ${item.problem}`);
        }
        return { id, title, slot, data };
      } catch (err) {
        log('panel', `${id} 실패: ${errorText(err)}`);
        return { id, title, slot, error: err.message };
      }
    }),
  );
  let whatsNew = [];
  try {
    whatsNew = await trackVersions(collected.flatMap((panel) => panel.data?.items ?? []));
  } catch {
    // 기록 파일을 못 쓰더라도 대시보드는 그대로 보인다.
  }
  const { name, label } = await sources();
  // 업무망에서는 켤 때 한 번만 확인하고, 그 뒤로는 새로고침 버튼을 누를 때만 확인한다.
  return {
    generatedAt: new Date().toISOString(),
    network: label,
    autoRefresh: name === 'internet',
    panels: collected,
    whatsNew,
  };
}

let cache = null;
let cachedAt = 0;
let inflight = null;

const savedFile = () => join(app.getPath('userData'), 'last-snapshot.json');

// 앱을 켠 직후에는 망 판별과 최신 버전 확인이 끝날 때까지 몇 초가 걸린다.
// 그동안 빈 화면 대신 지난번 결과를 보여 줄 수 있게 마지막 스냅샷을 파일로 남긴다.
export async function savedSnapshot() {
  if (cache) return cache;
  try {
    return JSON.parse(await readFile(savedFile(), 'utf8'));
  } catch {
    return null;
  }
}

// 다음 getSnapshot(false) 가 새로 모으게 한다. savedSnapshot 은 그동안 지난 결과를 돌려준다.
export function expireSnapshot() {
  cachedAt = 0;
}

let queued = null;

// 업데이트가 도는 동안에는 모으지 않는다. 바뀌는 중인 claude·codex 를 --version 으로 실행하면
// 실패해서 '설치 안 됨'으로 보이고, npm 이 옮기려는 파일을 잡아 설치를 깨뜨릴 수도 있다.
function startCollect() {
  inflight = whenUpdatesIdle()
    .then(collectAll)
    .then((snapshot) => {
      cache = snapshot;
      cachedAt = Date.now();
      writeFile(savedFile(), JSON.stringify(snapshot)).catch((err) => log('snapshot', `저장 실패: ${errorText(err)}`));
      return snapshot;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function getSnapshot(force) {
  // 업데이트 중의 자동 확인은 끝날 때까지 기다리지 않고 지난 결과를 그대로 쓴다. 업데이트가 끝나면 화면이 강제로 다시 확인한다.
  if (!force && cache && (updatesBusy() || Date.now() - cachedAt < CACHE_MS)) return Promise.resolve(cache);
  if (!inflight) return startCollect();
  if (!force) return inflight;
  // 지금 모으는 중인 것은 이 요청 전에 시작해서, 방금 끝난 설치를 못 봤을 수 있다(여러 설치 버튼을 함께 누른 경우).
  // 그 수집이 끝나면 한 번 더 모은다. 그 사이 들어온 강제 요청들은 이 한 번에 합류한다.
  queued ??= inflight
    .catch(() => {})
    .then(() => {
      queued = null;
      return inflight ?? startCollect();
    });
  return queued;
}
