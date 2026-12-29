import { net } from 'electron';
import { config } from './config.js';
import { log } from './log.js';

// Nexus 가 처음 받는 패키지는 바깥 npm 에서 가져오느라 느릴 수 있어서 넉넉히 둔다.
const PROBE_TIMEOUT_MS = 5_000;
const QUICK_TIMEOUT_MS = 500;
const INTERNET_TIMEOUT_MS = 3_000;

const INTERNET = {
  name: 'internet',
  label: '인터넷',
  npmRegistry: 'https://registry.npmjs.org/',
  claudeDownloads: 'https://downloads.claude.ai/',
};

// config.json 에 Nexus 가 없으면 null 이고, 그때는 업무망을 찾지 않는다.
const NEXUS = config.nexus && {
  name: 'nexus',
  label: '사내 Nexus',
  npmRegistry: `${config.nexus.url}repository/${config.nexus.npmRepository}/`,
  claudeDownloads: `${config.nexus.url}repository/${config.nexus.claudeDownloadsRepository}/`,
};

// Nexus 도 공개 npm 도 답하지 않은 상태. Nexus 가 있으면 업무망일 수 있으므로 외부 주소는 두드리지 않고
// Nexus 주소를 그대로 쓴다. 새로고침 때 다시 판별한다.
const UNKNOWN = { ...(NEXUS ?? INTERNET), name: 'unknown', label: '망 확인 실패' };

// 작고 바뀔 일 없는 npm 패키지. 저장소가 이 패키지 문서를 돌려주는지로 판별한다.
const PROBE_PACKAGE = 'is-number';

// 아무 응답이나 받아들이면 다른 회사 프록시의 차단 페이지도 받아들이게 되므로,
// npm 저장소가 진짜 패키지 문서를 돌려줄 때만 된다고 본다. 안 되면 이유를 돌려준다.
async function npmAnswers(registry, timeoutMs) {
  try {
    const res = await net.fetch(`${registry}${PROBE_PACKAGE}`, {
      headers: { Accept: 'application/vnd.npm.install-v1+json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return `HTTP ${res.status}`;
    if ((await res.json()).name !== PROBE_PACKAGE) return '패키지 문서가 아님';
    return null;
  } catch (err) {
    // 연결 실패, 시간 초과, JSON 아님
    return err.message;
  }
}

// Nexus 가 응답하면 업무망으로 보고, Codex 앱을 받는 OpenAI 주소 말고는 외부에 접속하지 않는다.
// 업무망에서 막힌 외부 주소를 두드리지 않도록 Nexus 부터 확인한다.
// Nexus 가 안 되는 것만으로는 인터넷이라고 할 수 없으므로, 공개 npm 저장소가 답할 때만 인터넷으로 본다.
async function probeNexus() {
  if (!NEXUS) return null;
  const failure = await npmAnswers(NEXUS.npmRegistry, PROBE_TIMEOUT_MS);
  if (failure) {
    log('network', `Nexus 확인 실패: ${failure} (${NEXUS.npmRegistry})`);
    return null;
  }
  log('network', `사내 Nexus 로 판단 (${NEXUS.npmRegistry})`);
  return NEXUS;
}

async function internetReachable() {
  const failure = await npmAnswers(INTERNET.npmRegistry, INTERNET_TIMEOUT_MS);
  if (failure) log('network', `공개 npm 확인 실패: ${failure}`);
  return !failure;
}

// 인터넷 PC 에서는 Nexus 주소가 응답 없이 시간 초과까지 가서, 켤 때마다 PROBE_TIMEOUT_MS 를 다 기다리게 된다.
// 그래서 Nexus 는 잠깐만 기다려 보고, 그 안에 답이 없거나 실패하면 인터넷이 되는지 확인해서 되면 바로 인터넷으로 진행한다.
// 인터넷이 안 되면 느린 Nexus 일 수 있으니 처음 보낸 Nexus 확인을 끝까지 기다리고, 그것도 안 되면 '망 확인 실패'다.
// 인터넷으로 진행한 뒤에라도 Nexus 가 답하면 그때부터 Nexus 로 바꾼다.
async function detect() {
  const full = probeNexus();
  const early = new Promise((done) => setTimeout(() => done(undefined), QUICK_TIMEOUT_MS));
  const first = await Promise.race([full, early]);
  if (first) return first;
  if (await internetReachable()) {
    log('network', NEXUS ? 'Nexus 가 답하지 않고 인터넷은 되므로 인터넷으로 진행' : '인터넷으로 진행');
    full.then((found) => {
      if (!found) return;
      log('network', '인터넷으로 진행했지만 Nexus 가 답함. 지금부터 Nexus 로 바꿈');
      detected = Promise.resolve(found);
    });
    return INTERNET;
  }
  const found = await full;
  if (found) return found;
  log('network', '답하는 npm 저장소가 없어 망 확인 실패. 새로고침 때 다시 확인');
  return UNKNOWN;
}

let detected = null;

// PC 가 망을 옮겨 다니지 않으므로 판별에 성공하면 앱이 켜져 있는 동안 그 결과를 쓴다.
export function sources() {
  detected ??= detect();
  return detected;
}

// 켤 때 네트워크가 아직 준비되지 않았거나 Nexus 가 잠깐 답하지 않았으면 판별이 실패한다.
// 그 결과에 계속 묶이지 않도록, 실패했던 경우에만 다시 판별한다. 새로 모으기 전에 부른다.
export async function redetectIfUnknown() {
  if (detected && (await detected).name === 'unknown') detected = null;
}

// 구독 조회는 실제 계정으로 요청을 보낸다. 수동 조회 시에는 느린 Nexus 응답까지 기다린다.
let quotaCheck;
export function confirmQuotaNetwork() {
  quotaCheck ??= (async () => {
    const nexus = await probeNexus();
    const current = nexus ?? ((await internetReachable()) ? INTERNET : UNKNOWN);
    detected = Promise.resolve(current);
    return current.name;
  })().finally(() => { quotaCheck = null; });
  return quotaCheck;
}
