import { BrowserWindow, screen } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { errorText, log } from '../lib/log.js';
import { edgeRange, snapToEdges } from '../lib/widget-snap.js';
import { t } from '../public/i18n.js';

const START = { width: 260, height: 120 };
const LIMIT = { width: 720, height: 960 };
// 위젯 화면이 죽었을 때: 1초 뒤 다시 불러오고, 10분 안에 3번 넘게 죽으면 그만둔다.
const RETRY = { delay: 1000, max: 3, within: 10 * 60_000 };
const ERR_ABORTED = -3;
// 항상 위 위젯이 다른 창에 덮였는지 보는 간격.
const COVER_CHECK = 10_000;

const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const inside = (area, x, y) => x >= area.x && y >= area.y && x < area.x + area.width && y < area.y + area.height;

// 작은 잔여량 창. 열림 여부, 위치, 항상 위 여부는 다음 실행에도 이어진다.
export function createQuotaWidget({ file, url, preload, icon, onToggle, dashboardShown }) {
  const title = () => t('구독 잔여량 위젯');
  let win = null;
  let shown = false;
  let saved = read();

  function read() {
    try {
      const data = JSON.parse(readFileSync(file, 'utf8'));
      const int = (value) => (Number.isSafeInteger(value) ? value : null);
      return { open: data.open === true, top: data.top !== false, x: int(data.x), y: int(data.y), width: int(data.width), height: int(data.height) };
    } catch {
      return { open: false, top: true, x: null, y: null, width: null, height: null };
    }
  }

  function save(patch) {
    saved = { ...saved, ...patch };
    try {
      writeFileSync(file, JSON.stringify(saved));
    } catch (err) {
      log('widget', `위젯 위치를 저장하지 못했습니다: ${errorText(err)}`);
    }
  }

  // 지난번 크기까지 되살려야 오른쪽(아래)에 붙어 있던 위젯이 첫 크기 조정 때 가장자리에서 밀려나지 않는다.
  // 모니터 구성이 바뀌어 저장한 자리가 화면 밖이면 주 모니터 오른쪽 아래에 띄운다.
  function startBounds() {
    if (saved.x !== null && screen.getAllDisplays().some(({ workArea }) => inside(workArea, saved.x, saved.y))) {
      const bounds = { x: saved.x, y: saved.y, width: saved.width ?? START.width, height: saved.height ?? START.height };
      return snapToEdges(bounds, screen.getDisplayMatching(bounds).workArea);
    }
    const area = screen.getPrimaryDisplay().workArea;
    return {
      x: edgeRange(START.width, area.x, area.width).high,
      y: edgeRange(START.height, area.y, area.height).high,
      ...START,
    };
  }

  // 항상 위를 끄면 다른 창 뒤로 갈 수 있으니 작업표시줄에 올려 다시 찾을 수 있게 한다.
  // 다만 대시보드가 트레이로 숨어 위젯만 떠 있을 때는 작업표시줄에 올리지 않는다(트레이 메뉴로 찾는다).
  // 최소화한 동안에는 늘 올린다. 안 그러면 내려간 위젯이 화면 어디에도 남지 않는다.
  const skipTaskbar = () => !win?.isMinimized() && (saved.top || !dashboardShown());
  const syncTaskbar = () => win?.setSkipTaskbar(skipTaskbar());
  // 최소화한 위젯은 열려 있지 않은 것으로 본다. 대시보드 버튼과 트레이 메뉴를 누르면 닫지 않고 다시 띄운다.
  const isOpen = () => Boolean(win) && !win.isMinimized();

  function reveal() {
    if (!win || shown) return;
    shown = true;
    win.showInactive();
  }

  function open() {
    if (win) {
      win.showInactive();
      return;
    }
    shown = false;
    const current = new BrowserWindow({
      ...startBounds(),
      title: title(),
      icon,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: skipTaskbar(),
      alwaysOnTop: saved.top,
      webPreferences: { preload, contextIsolation: true, sandbox: true },
    });
    win = current;
    if (saved.top) current.setAlwaysOnTop(true, 'floating');
    current.webContents.on('will-navigate', (event) => event.preventDefault());
    current.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    current.on('page-title-updated', (event) => event.preventDefault());
    const onMinimizeChange = () => {
      if (win !== current) return;
      syncTaskbar();
      log('widget', isOpen() ? '최소화한 위젯을 다시 띄웠습니다' : '위젯을 최소화했습니다');
      onToggle(isOpen());
    };
    current.on('minimize', onMinimizeChange);
    current.on('restore', onMinimizeChange);
    // 끌어다 놓을 때 한 번 온다. 가장자리 가까이 놓였으면 붙인다(자석).
    current.on('moved', () => {
      const now = current.getBounds();
      const snapped = snapToEdges(now, screen.getDisplayMatching(now).workArea);
      if (snapped.x !== now.x || snapped.y !== now.y) current.setBounds(snapped);
      save({ x: snapped.x, y: snapped.y, width: snapped.width, height: snapped.height });
    });
    // 앱 종료로 닫힐 때는 열림 상태를 남겨 두어 다음 실행에 다시 뜬다.
    current.on('closed', () => {
      if (win !== current) return;
      win = null;
      log('widget', '위젯 창이 닫혔습니다(앱 종료 등)');
      onToggle(false);
    });
    // 화면을 그리는 프로세스가 죽거나 화면을 못 불러오면 투명한 창만 남아 위젯이 사라진 것처럼 보인다.
    // 다시 불러와도 거듭 죽으면 창을 닫아, 미니 위젯 버튼 한 번으로 다시 열 수 있게 한다.
    let failures = [];
    const recover = (reason) => {
      const now = Date.now();
      failures = [...failures.filter((at) => now - at < RETRY.within), now];
      const giveUp = failures.length > RETRY.max;
      log('widget', `${reason} · ${giveUp ? '거듭 실패해 위젯을 닫습니다' : `다시 불러옵니다(${failures.length}/${RETRY.max})`}`);
      setTimeout(() => {
        if (win !== current) return;
        if (giveUp) current.destroy();
        else current.loadURL(url);
      }, RETRY.delay);
    };
    current.webContents.on('render-process-gone', (_event, { reason, exitCode }) => {
      if (win === current) recover(`위젯 화면 프로세스가 종료됐습니다: ${reason} (${exitCode})`);
    });
    current.webContents.on('did-fail-load', (_event, code, text, _url, isMainFrame) => {
      if (win === current && isMainFrame && code !== ERR_ABORTED) recover(`위젯 화면을 불러오지 못했습니다: ${text} (${code})`);
    });
    // 항상 위 위젯이 '항상 위' 표시는 남은 채 일반 창 아래로 밀려나 덮이는 일이 있다(무엇이 밀어내는지는 아직 모른다).
    // 완전히 덮이면 Chromium 이 화면을 hidden 으로 바꾸므로, 그동안 항상 위를 다시 걸어 맨 위로 올린다.
    // 화면이 꺼지거나 잠겨도 hidden 이 되는데, 그때 다시 거는 것은 해가 없다.
    let coveredSince = 0;
    const liftIfCovered = async () => {
      if (win !== current) return;
      const page = current.webContents;
      const watched = saved.top && current.isVisible() && !current.isMinimized() && !page.isLoading() && !page.isCrashed();
      const covered = watched && (await page.executeJavaScript('document.hidden').catch(() => false));
      if (win !== current) return;
      if (covered) {
        if (!coveredSince) {
          coveredSince = Date.now();
          log('widget', '위젯이 다른 창에 덮여 맨 위로 다시 올립니다');
        }
        current.setAlwaysOnTop(true, 'floating');
      } else if (coveredSince) {
        if (watched) log('widget', `위젯이 다시 보입니다 · ${Math.round((Date.now() - coveredSince) / 1000)}초 덮여 있었습니다`);
        coveredSince = 0;
      }
    };
    const coverWatch = setInterval(liftIfCovered, COVER_CHECK);
    current.once('closed', () => clearInterval(coverWatch));
    // 화면이 첫 크기를 알려 오면 그때 보인다. 알려 오지 않아도 잠시 뒤에는 보인다.
    setTimeout(reveal, 1500);
    current.loadURL(url);
    const { x, y, width, height } = current.getBounds();
    log('widget', `위젯을 열었습니다 · 위치 ${x},${y} · 크기 ${width}x${height}`);
    save({ open: true });
    onToggle(true);
  }

  function close() {
    const current = win;
    if (!current) return;
    win = null;
    save({ open: false });
    current.destroy();
    log('widget', '위젯을 닫았습니다');
    onToggle(false);
  }

  function setTop(on) {
    save({ top: on });
    win?.setAlwaysOnTop(on, 'floating');
    syncTaskbar();
    return on;
  }

  // 화면 오른쪽(아래)에 붙어 있으면 그쪽 가장자리를 고정한 채 늘고 줄어서, 펼쳐도 모서리에서 떨어지지 않는다.
  function resize(width, height) {
    if (!win || !Number.isFinite(width) || !Number.isFinite(height)) return;
    width = clamp(Math.ceil(width), 120, LIMIT.width);
    height = clamp(Math.ceil(height), 48, LIMIT.height);
    const now = win.getBounds();
    const area = screen.getDisplayMatching(now).workArea;
    const right = now.x + now.width / 2 > area.x + area.width / 2;
    const bottom = now.y + now.height / 2 > area.y + area.height / 2;
    // 커져서 화면을 넘어가면 붙는 자리(가장자리에서 띄운 자리) 안으로 들인다.
    const h = edgeRange(width, area.x, area.width);
    const v = edgeRange(height, area.y, area.height);
    const x = clamp(right ? now.x + now.width - width : now.x, h.low, h.high);
    const y = clamp(bottom ? now.y + now.height - height : now.y, v.low, v.high);
    if (x !== now.x || y !== now.y || width !== now.width || height !== now.height) {
      win.setBounds({ x, y, width, height });
    }
    reveal();
  }

  return {
    open,
    close,
    minimize: () => win?.minimize(),
    toggle: () => (isOpen() ? close() : open(), isOpen()),
    isOpen,
    restore: () => saved.open && open(),
    resize,
    isTop: () => saved.top,
    setTop,
    // 언어를 바꾼 뒤 창 제목과 화면을 새로 그린다.
    reload() {
      win?.setTitle(title());
      win?.webContents.reload();
    },
    // 대시보드를 보이거나 숨길 때 불러 작업표시줄 표시를 맞춘다.
    syncTaskbar,
    contents: () => win?.webContents ?? null,
  };
}
