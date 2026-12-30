import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { t } from '../public/i18n.js';
import { isQuotaPlan } from '../public/quota-plans.js';
import { SAVE_FAILED } from '../public/quota-read.js';

const PERIODS = ['five', 'week'];
const STATES = ['unseen', 'ok', 'partial', 'auth', 'error'];
const failed = (account) => account.state === 'auth' || account.state === 'error';
const hasSecret = (value) => /sk-ant-|bearer\s+\S+/i.test(value);
const invalidFile = '구독 계정 파일을 읽을 수 없습니다. 기존 파일을 보존했습니다.';
const writeError = '이 PC에 구독 계정 정보를 저장할 수 없습니다.';
const unavailable = '이 PC에서 쓸 수 없는 연결 방식입니다. 연결 수정에서 다시 연결하세요.';
const samePath = (ref) => (process.platform === 'win32' ? ref.toLowerCase() : ref);

function readAlias(value) {
  const alias = typeof value === 'string' ? value.trim() : '';
  if (!alias || [...alias].length > 24 || /[\x00-\x1f\x7f]/.test(alias) || hasSecret(alias)) {
    throw new Error(t('토큰이 아닌 계정 별칭을 1~24자로 입력하세요.'));
  }
  return alias;
}

function emptyAccount(id, data) {
  return { id, ...data, state: 'unseen', windows: {}, reported: [], attempt: null, message: '' };
}

function time(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= 8.64e15;
}

function validSample(sample) {
  return sample && Number.isFinite(sample.remaining) && sample.remaining >= 0 && sample.remaining <= 100 &&
    (sample.resetsAt == null || time(sample.resetsAt));
}

function readAccount(entry) {
  if (typeof entry?.id !== 'string' || !/^[a-f\d-]{36}$/i.test(entry.id) || !STATES.includes(entry.state)) throw new Error(t(invalidFile));
  // own 은 연결 방식이 따로 적어 둔 값이다. 이 PC 에 그 방식이 없어도 버리지 않고 그대로 다시 저장한다.
  const { id, alias, kind, ref = '', plan, state, windows, reported, attempt, message, ...own } = entry;
  if (typeof kind !== 'string' || !kind || typeof ref !== 'string' || hasSecret(ref)) throw new Error(t(invalidFile));
  const account = emptyAccount(id, { alias: readAlias(alias), kind, ref, plan: isQuotaPlan(plan) ? plan : '', own });
  account.state = entry.state;
  account.attempt = time(entry.attempt) ? entry.attempt : null;
  account.message = readingMessage(entry.message);
  for (const period of PERIODS) {
    const sample = entry.windows?.[period];
    if (!validSample(sample) || !time(sample.at)) continue;
    account.windows[period] = { remaining: sample.remaining, resetsAt: sample.resetsAt ?? null, at: sample.at };
    if (entry.reported?.includes(period)) account.reported.push(period);
  }
  return account;
}

// query() returns product copy, never raw process output. Only persist a short, single-line message.
function readingMessage(value) {
  return typeof value === 'string' && value.length <= 240 && !hasSecret(value) && !/[\r\n]/.test(value) ? value : '';
}

function applyResult(account, result) {
  const at = time(result?.at) ? result.at : Date.now();
  const windows = { ...account.windows };
  const reported = [];
  if (result?.status === 'ok' || result?.status === 'partial') {
    for (const period of PERIODS) {
      const sample = result.windows?.[period];
      if (!validSample(sample)) continue;
      windows[period] = { remaining: sample.remaining, resetsAt: sample.resetsAt ?? null, at };
      reported.push(period);
    }
  }
  let state = result?.status === 'auth' ? 'auth' : 'error';
  if (reported.length) state = reported.length === PERIODS.length ? 'ok' : 'partial';
  return { ...account, state, windows, reported, attempt: at, message: readingMessage(result?.message) };
}

// connections 는 이 PC 에서 쓸 수 있는 연결 방식이다. 모양은 quota-connections.js 에 적어 둔다.
export function createQuotaStore({ file, query, network, onChange, connections }) {
  const available = new Map(connections.map((connection) => [connection.kind, connection]));
  let accounts = [];
  let lastAllAt = null;
  let currentNetwork = 'unknown';
  let loaded = false;
  let revision = 0;
  let batch = null;
  let tail = Promise.resolve();
  const stages = new Map();

  function snapshot() {
    return structuredClone({
      revision, network: currentNetwork, lastAllAt, batch,
      connections: connections.map(({ kind, label, form }) => ({ kind, label, form })),
      accounts: accounts.map(({ own, ...account }) => ({
        ...account,
        ...(!available.has(account.kind) && { state: 'auth', message: unavailable }),
        stage: stages.get(account.id) ?? null,
      })),
    });
  }

  function publish() {
    revision++;
    // A renderer may close while a background refresh is still finishing.
    try { onChange?.(snapshot()); } catch {}
  }

  async function load() {
    try {
      const data = JSON.parse(await readFile(file, 'utf8'));
      if (data.version !== 1 || !Array.isArray(data.accounts)) throw new Error(t(invalidFile));
      accounts = data.accounts.map(readAccount);
      lastAllAt = time(data.lastAllAt) ? data.lastAllAt : null;
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Error(t(invalidFile));
    }
    loaded = true;
  }

  // Serialize changes to the same file. Model calls happen outside this queue.
  function serial(operation) {
    const result = tail.then(async () => {
      if (!loaded) await load();
      return operation();
    });
    tail = result.catch(() => {});
    return result;
  }

  async function persist(next, last = lastAllAt) {
    const tmp = file + '.' + randomUUID() + '.tmp';
    try {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(tmp, JSON.stringify({
        version: 1, lastAllAt: last, accounts: next.map(({ own, ...account }) => ({ ...own, ...account })),
      }), { mode: 0o600 });
      await rename(tmp, file);
    } catch {
      await unlink(tmp).catch(() => {});
      throw new Error(t(writeError));
    }
  }

  async function detectNetwork(fresh = false) {
    let next;
    try { next = fresh ? await network(true) : await network(); } catch { next = 'unknown'; }
    if (next !== 'internet' && next !== 'nexus') next = 'unknown';
    if (next !== currentNetwork) {
      currentNetwork = next;
      publish();
    }
    return currentNetwork;
  }

  const state = () => serial(async () => {
    await detectNetwork();
    return snapshot();
  });

  function ensureEditable() {
    if (batch) throw new Error(t('조회가 끝난 뒤 계정 연결을 변경하세요.'));
  }

  function find(id) {
    const account = accounts.find(item => item.id === id);
    if (!account) throw new Error(t('등록된 계정을 찾을 수 없습니다.'));
    return account;
  }

  function keyOf(account) {
    const connection = available.get(account.kind);
    return connection ? samePath(connection.key?.(account) ?? account.ref) : account.id;
  }

  const save = input => serial(async () => {
    ensureEditable();
    const previous = input.id == null ? null : find(input.id);
    const alias = readAlias(input.alias);
    const plan = Object.hasOwn(input, 'plan') ? input.plan : (previous?.plan ?? '');
    if (!isQuotaPlan(plan)) throw new Error(t('목록에서 구독 플랜을 선택하세요.'));
    const others = accounts.filter(item => item !== previous);
    if (others.some(item => item.alias.toLowerCase() === alias.toLowerCase())) {
      throw new Error(t('이미 사용 중인 계정 별칭입니다.'));
    }
    const connection = available.get(input.kind);
    if (!connection) throw new Error(t('계정 연결 방식을 선택하세요.'));
    const same = previous?.kind === input.kind ? previous : null;
    const { ref = '', own = {} } = await connection.bind(input, same);
    const data = { alias, kind: input.kind, ref, plan, own };
    if (others.some(item => keyOf(item) === keyOf(data))) throw new Error(t(connection.duplicate ?? '이미 연결한 인증 환경입니다.'));
    const rebound = !same || keyOf(same) !== keyOf(data) || samePath(same.ref) !== samePath(ref);
    if (previous && rebound) await release(previous);
    const account = rebound ? emptyAccount(previous?.id ?? randomUUID(), data) : { ...previous, ...data };
    const next = previous ? accounts.map(item => item === previous ? account : item) : [...accounts, account];
    await persist(next);
    accounts = next;
    publish();
    return snapshot();
  });

  // 지우지 못하면 목록을 바꾸기 전에 멈춰서, 인증 정보가 남은 채 계정만 사라지지 않게 한다.
  const release = async account => available.get(account.kind)?.dispose?.(account);

  const remove = id => serial(async () => {
    ensureEditable();
    const account = find(id);
    await release(account);
    const next = accounts.filter(item => item !== account);
    await persist(next);
    accounts = next;
    publish();
    return snapshot();
  });

  // 계정을 beforeId 앞으로 옮긴다. null 이면 맨 뒤로 보낸다.
  // 조회 결과는 id 로 찾아 적으므로 조회 중에도 옮길 수 있다.
  const move = (id, beforeId) => serial(async () => {
    const account = find(id);
    const next = accounts.filter(item => item !== account);
    const at = beforeId === null ? next.length : next.indexOf(find(beforeId));
    if (at < 0) return snapshot();
    next.splice(at, 0, account);
    await persist(next);
    accounts = next;
    publish();
    return snapshot();
  });

  async function runAccount(account) {
    // 연결을 먼저 열어 두고, 망은 요청을 보내기 직전에 확인한다.
    let opened;
    let problem = '';
    try {
      const connection = available.get(account.kind);
      if (!connection) throw new Error(unavailable);
      opened = await connection.open(account);
    } catch (error) { problem = error.message; }
    const online = await serial(async () => {
      if (await detectNetwork() !== 'internet') return false;
      stages.set(account.id, 'running');
      publish();
      return true;
    });
    let result;
    if (!online) {
      result = { status: 'error', message: '인터넷망 연결을 확인하세요.' };
    } else if (problem) {
      result = { status: 'auth', message: problem };
    } else {
      try { result = await query(opened); }
      catch { result = { status: 'error', message: '계정 조회에 실패했습니다.' }; }
    }
    await serial(async () => {
      const updated = applyResult(account, result);
      const next = accounts.map(item => item.id === account.id ? updated : item);
      const done = batch.done + 1 === batch.total;
      const last = done && batch.scope === 'all' ? Date.now() : lastAllAt;
      try { await persist(next, last); }
      catch { updated.message = [updated.message, SAVE_FAILED].filter(Boolean).join(' '); }
      accounts = next;
      lastAllAt = last;
      stages.delete(account.id);
      batch.done++;
      if (done) batch = null;
      publish();
    });
  }

  const refresh = (scope, id) => serial(async () => {
    if (batch) return snapshot();
    if (!['all', 'one', 'failed'].includes(scope)) throw new Error(t('조회 범위를 선택하세요.'));
    const targets = scope === 'one' ? [find(id)] : scope === 'failed' ? accounts.filter(failed) : [...accounts];
    if (!targets.length) return snapshot();
    if (await detectNetwork(true) !== 'internet') throw new Error(t('인터넷망에서 구독 잔여량을 조회할 수 있습니다.'));
    batch = { scope, total: targets.length, done: 0 };
    for (const item of targets) stages.set(item.id, 'queued');
    publish();
    let cursor = 0;
    async function worker() {
      while (cursor < targets.length) await runAccount(targets[cursor++]);
    }
    // Workers join this same serial queue after the acceptance snapshot has been returned.
    for (let i = 0; i < Math.min(2, targets.length); i++) void worker();
    return snapshot();
  });

  return { state, save, remove, move, refresh };
}
