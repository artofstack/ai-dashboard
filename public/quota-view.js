import { localize, t } from './i18n.js';
import { autoHoursText } from './quota-auto.js';
import { PIN_LIMIT, onPinsChanged, readPins, writePins } from './quota-pins.js';
import { QUOTA_PLAN_GROUPS, quotaPlanLabel } from './quota-plans.js';
import { PERIODS, STATES, confirmedAt, kst, messageText, nextChangeIn, readWindow, stateOf, viewState } from './quota-read.js';
import { enableRowDrag } from './row-drag.js';

function node(tag, cls, value) {
  const item = document.createElement(tag);
  if (cls) item.className = cls;
  if (value !== undefined) item.textContent = value;
  return item;
}

function meter(value, large = false) {
  const bar = node('span', large ? 'quota-segments' : 'quota-meter');
  bar.setAttribute('aria-hidden', 'true');
  const fill = node('i');
  fill.style.width = String(value ?? 0) + '%';
  bar.append(fill);
  return bar;
}

function statusBadge(account) {
  const [label, tone] = stateOf(account);
  return node('span', 'quota-status quota-tone-' + tone, label);
}

function tableRow(account, selected, now, pins) {
  const tr = node('tr', selected ? 'quota-selected' : '');
  tr.dataset.id = account.id;
  const identity = node('td', 'quota-name-cell');
  const grip = node('span', 'quota-grip');
  grip.title = t('끌어서 순서 바꾸기 (키보드는 Alt + ↑↓)');
  const picker = node('button', 'quota-account');
  picker.type = 'button';
  picker.dataset.pick = account.id;
  picker.setAttribute('aria-label', t('{alias} 상세 보기', { alias: account.alias }));
  picker.setAttribute('aria-pressed', String(selected));
  picker.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown');
  const mark = node('span', 'quota-mark', Array.from(account.alias)[0]);
  mark.setAttribute('aria-hidden', 'true');
  const names = node('span');
  names.append(node('b', 'quota-alias', account.alias));
  const plan = quotaPlanLabel(account.plan);
  if (plan) names.append(node('span', 'quota-sub', plan));
  picker.append(mark, names);
  identity.append(grip, picker);
  // 위젯을 접었을 때 보여 줄 대표 계정. 최대 PIN_LIMIT 개까지 고를 수 있다.
  const pinned = pins.includes(account.id);
  const pin = node('button', 'quota-pin');
  pin.type = 'button';
  pin.dataset.pin = account.id;
  pin.setAttribute('aria-pressed', String(pinned));
  pin.disabled = !pinned && pins.length >= PIN_LIMIT;
  pin.title = pinned ? t('위젯 대표 계정에서 빼기')
    : pin.disabled ? t('위젯 대표 계정은 {n}개까지 고를 수 있습니다', { n: PIN_LIMIT })
    : t('위젯을 접었을 때 이 계정을 보여 주기');
  pin.setAttribute('aria-label', t(pinned ? '{alias} 위젯 대표 계정에서 빼기' : '{alias} 위젯 대표 계정으로 지정', { alias: account.alias }));
  pin.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.2"/><circle class="quota-pin-dot" cx="8" cy="8" r="2"/></svg><span aria-hidden="true">위젯 대표</span>';
  localize(pin);
  identity.append(pin);
  tr.append(identity);
  const low = [];
  for (const [key, label] of Object.entries(PERIODS)) {
    const read = readWindow(account, key, now);
    const cell = node('td', 'quota-field quota-tone-' + read.tone);
    cell.dataset.label = t(label);
    const amount = node('div', 'quota-cell-value');
    if (read.amount === undefined) amount.append(node('span', '', read.text));
    else {
      const percent = read.isPrevious ? t('이전 {value}%', { value: read.text }) : read.text + '%';
      amount.append(node('strong', 'quota-percent', percent), meter(read.amount));
      if (read.tone === 'warning') low.push(key);
    }
    cell.append(amount, node('small', 'quota-sub', read.note));
    tr.append(cell);
  }
  const stateCell = node('td', 'quota-status-cell');
  stateCell.append(statusBadge(account));
  if (account.message) stateCell.title = messageText(account.message);
  if (low.length) {
    const text = low.length > 1 ? '5시간·주간 잔여 적음' : low[0] === 'five' ? '5시간 잔여 적음' : '주간 잔여 적음';
    stateCell.append(node('small', 'quota-sub quota-tone-warning', t(text)));
  }
  const when = node('td', 'quota-time-cell');
  when.append(node('time', '', kst(confirmedAt(account), now, true)));
  if (['auth','error'].includes(account.state) && confirmedAt(account) !== null) when.append(node('small', 'quota-sub', t('이전 확인')));
  tr.append(stateCell, when);
  return tr;
}

function spotlight(account, now) {
  const identity = node('div', 'quota-identity');
  identity.append(node('span', 'quota-kicker', t('선택한 계정')), node('h2', '', account.alias));
  const info = node('div', 'quota-identity-meta');
  info.append(statusBadge(account));
  const plan = quotaPlanLabel(account.plan);
  if (plan) info.append(node('span', '', plan));
  identity.append(info);
  if (account.message) identity.append(node('p', 'quota-reason', messageText(account.message)));
  const result = [identity];
  for (const [key,label] of Object.entries(PERIODS)) {
    const read = readWindow(account, key, now);
    const metric = node('div', 'quota-metric quota-tone-' + read.tone);
    const value = node('div', 'quota-big-value' + (read.amount === undefined ? ' quota-word' : ''), read.text);
    if (read.amount !== undefined) value.append(node('small', '', '%'));
    const kicker = read.isPrevious ? t('{label} · 이전 값', { label: t(label) }) : t(label);
    metric.append(node('span', 'quota-kicker', kicker), value, meter(read.amount, true),
      node('span', 'quota-metric-note', read.isPrevious ? read.resetText + ' · ' + read.note : read.note));
    result.push(metric);
  }
  return result;
}

const layout = '<div class="quota-wrap">' +
  '<header class="quota-heading"><div><h1>Claude 구독 잔여량</h1><p>전체 새로고침을 누르면 연결한 계정마다 짧은 요청을 보내 구독 사용량을 소모합니다.</p></div>' +
  '<div class="quota-actions"><button class="quota-btn" id="quota-widget" type="button" aria-pressed="false" title="작은 창으로 계정별 잔여량을 항상 위에 띄웁니다"><i class="quota-ring-icon" aria-hidden="true"></i>미니 위젯</button><button class="quota-btn" id="quota-add" type="button"><i class="quota-plus" aria-hidden="true"></i>계정 연결</button>' +
  '<button class="quota-btn quota-primary" id="quota-refresh-all" type="button"><i class="quota-reload" aria-hidden="true"></i>전체 새로고침</button></div></header>' +
  '<div id="quota-warning" class="quota-notice" hidden><span></span> <button id="quota-recheck" type="button">망 상태 다시 확인</button></div>' +
  '<div id="quota-screen-error" class="quota-notice quota-danger" role="alert" hidden><span></span> <button id="quota-reload-state" type="button">다시 읽기</button></div>' +
  '<section id="quota-focus" class="quota-focus" aria-label="선택한 계정" hidden><div class="quota-spotlight" id="quota-spotlight"></div>' +
  '<div class="quota-focus-foot"><span id="quota-focus-time"></span><div><button id="quota-one" type="button">이 계정만 조회</button>' +
  '<button id="quota-edit" type="button">연결 수정</button><button id="quota-remove" type="button">연결 해제</button></div></div></section>' +
  '<section class="quota-list" aria-labelledby="quota-list-title"><div class="quota-list-head"><h2 id="quota-list-title">연결된 계정 <span id="quota-count"></span><small id="quota-pins" class="quota-pins-count" title="계정 이름 오른쪽의 링 버튼으로 위젯을 접었을 때 보여 줄 계정을 고릅니다"></small></h2>' +
  '<p id="quota-summary" role="status" aria-live="polite">계정 목록을 읽는 중…</p></div>' +
  '<div id="quota-table" class="quota-table-box" hidden><table><thead><tr><th scope="col">계정</th><th scope="col">5시간 잔여</th><th scope="col">주간 잔여</th><th scope="col">조회 상태</th><th scope="col">확인 시각</th></tr></thead><tbody id="quota-rows"></tbody></table></div>' +
  '<div id="quota-empty" class="quota-empty" hidden><h3>연결한 계정이 없습니다</h3><p>이 PC에서 사용할 Claude Code 계정을 연결한 뒤 잔여량을 조회하세요.</p><button type="button" class="quota-btn" id="quota-first-add">첫 계정 연결</button></div>' +
  '<div class="quota-bottom"><span>마지막 전체 조회 <time id="quota-last-all">—</time> · 한국시간<span id="quota-auto"></span></span><button id="quota-retry" type="button">실패 계정만 다시 조회</button></div></section></div>' +
  '<dialog id="quota-dialog" class="quota-dialog" aria-labelledby="quota-dialog-title"><form id="quota-form" novalidate><h2 id="quota-dialog-title"></h2>' +
  '<div id="quota-form-fields"><label for="quota-alias">계정 별칭</label><input id="quota-alias" maxlength="24" autocomplete="off" placeholder="예: 개발 메인">' +
  '<label for="quota-plan">구독 플랜</label><div class="quota-select"><select id="quota-plan"><option value="">미선택</option></select></div>' +
  '<label for="quota-kind">연결 방식</label><div class="quota-select"><select id="quota-kind"></select></div>' +
  '<div id="quota-value-field"><label id="quota-value-label" for="quota-value"></label><div class="quota-input-row"><input id="quota-value" autocomplete="off" spellcheck="false" autocapitalize="none" aria-describedby="quota-help"><button class="quota-btn" id="quota-picker" type="button">폴더 선택</button></div></div>' +
  '<button class="quota-btn quota-relogin" id="quota-relogin" type="button">다시 로그인</button><p id="quota-help" class="quota-help"></p>' +
  '<details class="quota-setup"><summary>처음 연결하는 방법</summary><p id="quota-setup-text"></p></details></div>' +
  '<p id="quota-login-wait" class="quota-login-wait" role="status" hidden>브라우저에서 Claude에 로그인하세요. 로그인이 끝나면 자동으로 연결됩니다.</p>' +
  '<p id="quota-remove-copy" hidden></p><p id="quota-form-error" class="quota-form-error" role="alert" hidden></p>' +
  '<div class="quota-dialog-actions"><button type="button" class="quota-btn" id="quota-dialog-cancel">취소</button><button class="quota-btn quota-primary" id="quota-dialog-save" type="submit">계정 연결</button></div>' +
  '</form></dialog>';

function failureText(error) {
  return (error instanceof Error ? error.message : t('작업을 완료하지 못했습니다. 다시 시도하세요.'))
    .replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
}

export function mountQuota(root, api) {
  root.classList.add('quota-page');
  root.innerHTML = layout;
  localize(root);
  const byId = name => root.querySelector('#quota-' + name);
  const dialog = byId('dialog');
  const planSelect = byId('plan');
  for (const { label, options } of QUOTA_PLAN_GROUPS) {
    const group = document.createElement('optgroup');
    group.label = t(label);
    for (const option of options) group.append(new Option(t(option.label), option.id));
    planSelect.append(group);
  }
  let snapshot = null;
  let pins = readPins();
  let selectedId = null;
  let pending = false;
  let saving = false;
  let signingIn = false;
  let mode = 'add';
  let editingId = null;
  let timeUpdate;
  function setError(error, target = byId('screen-error')) {
    const message = target.querySelector('span') || target;
    message.textContent = error ? failureText(error) : '';
    target.hidden = !error;
  }

  function render() {
    if (rowDrag.active()) return;
    clearTimeout(timeUpdate);
    const entries = snapshot?.accounts ?? [];
    const selected = entries.find(account => account.id === selectedId) || entries[0];
    selectedId = selected?.id ?? null;
    const busy = pending || Boolean(snapshot?.batch);
    const online = snapshot?.network === 'internet';
    const now = Date.now();
    const focused = document.activeElement?.dataset.pick;
    // 해제한 계정의 핀은 개수에 세지 않는다.
    const livePins = pins.filter(id => entries.some(account => account.id === id));
    byId('pins').textContent = entries.length ? t('위젯 대표 {n}/{limit}', { n: livePins.length, limit: PIN_LIMIT }) : '';
    byId('rows').replaceChildren(...entries.map(account => tableRow(account, account.id === selectedId, now, livePins)));
    if (focused) [...byId('rows').querySelectorAll('[data-pick]')].find(b => b.dataset.pick === focused)?.focus({ preventScroll: true });
    byId('count').textContent = snapshot ? String(entries.length) : '';
    byId('focus').hidden = !selected;
    byId('empty').hidden = !snapshot || entries.length !== 0;
    byId('table').hidden = !entries.length;
    if (selected) {
      byId('spotlight').replaceChildren(...spotlight(selected, now));
      const at = confirmedAt(selected);
      byId('focus-time').textContent = at === null ? t('아직 확인한 값이 없습니다.') : t('마지막 확인 {time} KST', { time: kst(at, now, true) });
    }
    byId('last-all').textContent = kst(snapshot?.lastAllAt, now, true);
    byId('refresh-all').disabled = !online || busy || entries.length === 0;
    byId('one').disabled = !online || busy || !selected;
    byId('retry').disabled = !online || busy || !entries.some(a => ['auth','error'].includes(a.state));
    for (const id of ['add', 'first-add','edit','remove']) byId(id).disabled = !snapshot || busy;
    byId('refresh-all').setAttribute('aria-busy', String(Boolean(snapshot?.batch)));
    const networkNotice = byId('warning');
    networkNotice.hidden = !snapshot || online;
    networkNotice.querySelector('span').textContent = t(snapshot?.network === 'nexus' ? '업무망에서는 저장된 값만 표시합니다. 조회는 인터넷망에서 사용할 수 있습니다.' : '인터넷망을 확인한 뒤 조회할 수 있습니다.');
    byId('recheck').disabled = busy;
    const batch = snapshot?.batch;
    if (batch) byId('summary').textContent = t('조회 중 · {done}/{total}개 처리', { done: batch.done, total: batch.total });
    else if (snapshot) {
      const counts = new Map();
      for (const account of entries) {
        const label = (STATES[viewState(account)] || STATES.error)[0];
        counts.set(label, (counts.get(label) || 0) + 1);
      }
      byId('summary').textContent = [...counts].map(([label, n]) => t(label) + ' ' + n).join(' · ');
    }
    // 만료 직후에도 지난 창의 잔여율이 보이지 않도록 로컬 시계만 사용한다.
    const wait = nextChangeIn(entries, now);
    if (wait !== null) timeUpdate = setTimeout(render, wait);
  }

  function accept(value) {
    if (!value || (snapshot && value.revision < snapshot.revision)) return;
    if (!snapshot) byId('kind').append(...value.connections.map(({ kind, label }) => new Option(t(label), kind)));
    snapshot = value;
    render();
  }

  async function reloadView() {
    try {
      setError(null);
      accept(await api.state());
    } catch (error) { setError(error); }
  }

  async function refresh(scope) {
    if (!snapshot || pending || snapshot.batch || snapshot.network !== 'internet') return;
    pending = true;
    setError(null);
    render();
    try { accept(await api.refresh(scope, scope === 'one' ? selectedId : undefined)); }
    catch (error) { setError(error); }
    finally { pending = false; render(); }
  }

  // to 는 옮긴 뒤 목록에서의 번호다.
  async function moveAccount(id, to) {
    const others = snapshot.accounts.filter(account => account.id !== id);
    try {
      setError(null);
      accept(await api.move(id, others[to]?.id ?? null));
    } catch (error) { setError(error); }
  }
  const rowDrag = enableRowDrag(byId('rows'), { onDrop: moveAccount, onEnd: render });

  const formOf = kind => snapshot.connections.find(connection => connection.kind === kind)?.form;

  // 고른 연결 방식으로 이미 연결돼 있는 계정을 고치는 중이면 그 계정.
  function sameKindAccount() {
    return mode === 'edit' ? snapshot.accounts.find(a => a.id === editingId && a.kind === byId('kind').value) : undefined;
  }

  function describeBinding() {
    const form = formOf(byId('kind').value);
    const current = sameKindAccount();
    const input = form.input;
    byId('value-field').hidden = !input;
    byId('relogin').hidden = !(form.login && current);
    if (input) {
      byId('value-label').textContent = t(input.label);
      byId('value').type = input.secret ? 'password' : 'text';
      byId('value').placeholder = t((current && input.keepPlaceholder) || input.placeholder);
      byId('value').readOnly = Boolean(input.picker);
      byId('picker').hidden = !input.picker;
    }
    byId('value').value = current && input && !input.secret ? current.ref : '';
    byId('help').textContent = t((current && form.keepHelp) || form.help);
    byId('setup-text').textContent = t(form.setup);
    byId('dialog-save').textContent = t(mode === 'edit' && (current || !form.login) ? '변경 저장' : form.login ? '로그인하고 연결' : '계정 연결');
    setError(null, byId('form-error'));
  }

  function openForm(nextMode) {
    if (!snapshot || pending || snapshot.batch || dialog.open) return;
    const account = snapshot.accounts.find(a => a.id === selectedId);
    if (nextMode !== 'add' && !account) return;
    mode = nextMode;
    editingId = nextMode === 'add' ? null : selectedId;
    const remove = mode === 'remove';
    byId('dialog-title').textContent = t({add:'계정 연결',edit:'연결 수정',remove:'연결 해제'}[mode]);
    byId('form-fields').hidden = remove;
    byId('remove-copy').hidden = !remove;
    byId('remove-copy').textContent = remove
      ? t('이 PC의 목록에서 ‘{alias}’ 계정을 해제합니다.', { alias: account.alias }) + ' ' + t(formOf(account.kind)?.onRemove ?? '저장해 둔 연결 정보도 함께 지웁니다.')
      : '';
    byId('alias').value = mode === 'edit' ? account.alias : '';
    planSelect.value = mode === 'edit' && quotaPlanLabel(account.plan) ? account.plan : '';
    // 이 PC에서 쓸 수 없는 방식으로 연결된 계정은 첫 번째 방식으로 다시 연결하게 한다.
    byId('kind').value = mode === 'edit' && formOf(account.kind) ? account.kind : snapshot.connections[0].kind;
    if (remove) byId('dialog-save').textContent = t('연결 해제');
    else describeBinding();
    dialog.querySelector('details').open = false;
    setError(null, byId('form-error'));
    dialog.showModal();
    (remove ? byId('dialog-cancel') : byId('alias')).focus();
  }

  async function submit(relogin) {
    if (saving || snapshot?.batch) return;
    const formError = byId('form-error');
    setError(null, formError);
    const alias = byId('alias').value.trim();
    const kind = byId('kind').value;
    const form = formOf(kind);
    const binding = { ...(editingId ? {id:editingId} : {}), alias, kind, plan: planSelect.value, value: byId('value').value };
    if (mode !== 'remove') {
      const problem = !alias || /sk-ant-/i.test(alias) ? '계정을 구분할 별칭을 입력하세요.'
        : snapshot.accounts.some(a => a.id !== editingId && a.alias.toLowerCase() === alias.toLowerCase()) ? '이미 사용 중인 계정 별칭입니다.' : '';
      if (problem) {
        setError(new Error(t(problem)), formError);
        byId('alias').focus();
        return;
      }
    }
    saving = true;
    signingIn = mode !== 'remove' && Boolean(form.login) && (relogin || !sameKindAccount());
    byId('dialog-save').disabled = true;
    byId('dialog-cancel').disabled = !signingIn;
    byId('form-fields').inert = signingIn;
    byId('login-wait').hidden = !signingIn;
    if (form?.input?.secret) byId('value').value = '';
    try {
      const next = mode === 'remove' ? await api.remove(editingId) : signingIn ? await api.login(binding) : await api.save(binding);
      if (mode === 'add') selectedId = next.accounts.find(a => a.alias === alias)?.id ?? selectedId;
      else if (mode === 'edit') selectedId = editingId;
      accept(next);
      dialog.close();
    } catch (error) {
      setError(error, formError);
      if (mode !== 'remove' && form.input?.secret && binding.value) formError.append(' ' + t('다시 저장하려면 다시 입력하세요.'));
    }
    finally {
      saving = signingIn = false;
      byId('dialog-save').disabled = byId('dialog-cancel').disabled = byId('form-fields').inert = false;
      byId('login-wait').hidden = true;
    }
  }

  // 로그인을 기다리는 중의 취소는 로그인만 그만두고 창은 남긴다.
  function cancelDialog() {
    if (signingIn) api.cancelLogin();
    else if (!saving) dialog.close();
  }

  byId('rows').addEventListener('click', event => {
    const pin = event.target.closest('[data-pin]');
    if (pin) {
      const id = pin.dataset.pin;
      const live = pins.filter(item => snapshot?.accounts.some(account => account.id === item));
      pins = live.includes(id) ? live.filter(item => item !== id) : [...live, id].slice(0, PIN_LIMIT);
      writePins(pins);
      render();
      root.querySelector('[data-pin="' + CSS.escape(id) + '"]')?.focus({ preventScroll: true });
      return;
    }
    const row = event.target.closest('tr[data-id]');
    if (row) { selectedId = row.dataset.id; render(); }
  });
  byId('rows').addEventListener('keydown', event => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    const from = snapshot?.accounts.findIndex(account => account.id === event.target.dataset.pick) ?? -1;
    if (!step || !event.altKey || from < 0) return;
    event.preventDefault();
    if (snapshot.accounts[from + step]) moveAccount(event.target.dataset.pick, from + step);
  });
  byId('refresh-all').addEventListener('click', () => refresh('all'));
  byId('one').addEventListener('click', () => refresh('one'));
  byId('retry').addEventListener('click', () => refresh('failed'));
  for (const id of ['add','first-add']) byId(id).addEventListener('click', () => openForm('add'));
  byId('edit').addEventListener('click', () => openForm('edit'));
  byId('remove').addEventListener('click', () => openForm('remove'));
  byId('form').addEventListener('submit', event => { event.preventDefault(); submit(false); });
  byId('relogin').addEventListener('click', () => submit(true));
  byId('dialog-cancel').addEventListener('click', cancelDialog);
  dialog.addEventListener('cancel', event => { if (saving) { event.preventDefault(); cancelDialog(); } });
  dialog.addEventListener('close', () => { if (!dialog.open) byId('value').value = ''; });
  byId('kind').addEventListener('change', describeBinding);
  byId('picker').addEventListener('click', async () => {
    try {
      const path = await api.pickProfile();
      if (path) byId('value').value = path;
    } catch (error) { setError(error, byId('form-error')); }
  });
  const widgetButton = byId('widget');
  const showWidgetState = open => widgetButton.setAttribute('aria-pressed', String(open));
  widgetButton.addEventListener('click', async () => {
    try { showWidgetState(await api.toggleWidget()); } catch (error) { setError(error); }
  });
  api.widgetOpen().then(showWidgetState, () => {});
  api.onWidget(showWidgetState);
  // 자동 새로고침 설정은 미니 위젯에서 바꾼다. 여기서는 켜져 있다는 것만 알린다.
  const showAuto = view => {
    byId('auto').textContent = view?.enabled && view.days.length ? ' · ' + t('자동 새로고침 30분 주기 · {hours}', { hours: autoHoursText(view) }) : '';
  };
  api.auto().then(showAuto, () => {});
  api.onAuto(showAuto);
  byId('reload-state').addEventListener('click', reloadView);
  byId('recheck').addEventListener('click', reloadView);
  api.onChanged(accept);
  onPinsChanged(next => { pins = next; render(); });
  render();
  reloadView();
  return {
    reload: reloadView,
    // 위젯에서 고른 계정을 이 화면의 상세 영역에 띄운다.
    // 처음 열 때는 목록이 오기 전이라 고른 id 만 남겨 두고, 목록이 오면 그 계정을 그린다.
    select(id) {
      selectedId = id;
      if (!snapshot) return;
      render();
      byId('focus').scrollIntoView({ block: 'nearest' });
    },
  };
}
