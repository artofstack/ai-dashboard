import { readFileSync, writeFileSync } from 'node:fs';
import { t } from '../public/i18n.js';
import { autoDue, inAutoHours, nextAutoAt, normalizeAuto } from '../public/quota-auto.js';

const TICK = 60_000;

// 정한 요일·시간 안에서 매시 정각과 30분에 전체 새로고침을 한다. 1분마다 때가 됐는지만 본다.
// 중간의 수동 새로고침과는 상관없이 돈다. 망 확인과 실제 조회는 수동 새로고침과 같은 store.refresh('all') 이 맡는다.
export function createAutoRefresh({ file, store, onChange, log = () => {} }) {
  const errorText = err => (err instanceof Error ? err.message : String(err));
  let settings = read();
  // 이 시각 뒤의 정각·30분부터 조회한다. 자동 조회를 시도한 시각이고, 실패한 시도도 넣어서
  // 업무망에서 1분마다 망 확인을 반복하지 않게 한다. 앱을 켜기 전, 꺼 둔 동안, 시간 밖에 지난 시각은
  // 따라잡지 않는다. 시간 안에서 절전으로 놓친 시각이 있으면 깨어나서 한 번만 바로 한다.
  let lastRun = Date.now();
  let running = false;

  function read() {
    try {
      return normalizeAuto(JSON.parse(readFileSync(file, 'utf8')));
    } catch {
      return normalizeAuto(null);
    }
  }

  const view = () => ({ ...settings, nextAt: nextAutoAt(settings, lastRun) });

  async function tick() {
    const now = Date.now();
    if (running) return;
    if (!settings.enabled || !inAutoHours(now, settings)) {
      lastRun = now;
      return;
    }
    running = true;
    try {
      if (!autoDue(now, settings, lastRun)) return;
      lastRun = now;
      await store.refresh('all');
      log('자동 새로고침 시작');
    } catch (err) {
      log(`자동 새로고침 건너뜀: ${errorText(err)}`);
    } finally {
      running = false;
      onChange(view());
    }
  }

  setInterval(tick, TICK).unref?.();

  return {
    view,
    async set(input) {
      settings = normalizeAuto(input);
      try {
        writeFileSync(file, JSON.stringify(settings));
      } catch (err) {
        log(`자동 새로고침 설정을 저장하지 못했습니다: ${errorText(err)}`);
        throw new Error(t('자동 새로고침 설정을 저장하지 못했습니다.'));
      }
      onChange(view());
      return view();
    },
  };
}
