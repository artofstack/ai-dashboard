import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, protocol, safeStorage, shell, Tray } from 'electron';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { config } from '../lib/config.js';
import { errorText, log } from '../lib/log.js';
import { confirmQuotaNetwork, sources } from '../lib/network.js';
import { createSettings, resolveLanguage } from '../lib/settings.js';
import { language, setLanguage, t } from '../public/i18n.js';
import { queryQuota, signIn } from '../lib/quota-cli.js';
import { createSignIn, loginConnection, profileConnection } from '../lib/quota-connections.js';
import { createAutoRefresh } from '../lib/quota-autorefresh.js';
import { createQuotaStore } from '../lib/quota-store.js';
import { createQuotaWidget } from './quota-widget.js';
import { openReleaseNotes, releaseList, releaseNotes } from '../lib/release-notes.js';
import { createErrorReport } from '../lib/report.js';
import { expireSnapshot, getSnapshot, savedSnapshot } from '../lib/snapshot.js';
import { runRemove, runUpdate, updatesBusy } from '../lib/updates.js';
import { dismissWhatsNew, updateHistory } from '../lib/whats-new.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));
const ICON = fileURLToPath(new URL('../assets/icon.ico', import.meta.url));
// 소스 폴더에만 있다. 설치된 앱은 설치 파일을 만든 PC 의 소스 폴더(release.mjs 가 적어 둔다)에서 찾는다.
// 다른 PC 에는 그 폴더가 없어서 버튼이 보이지 않는다.
const SOURCE_ROOT_FILE = fileURLToPath(new URL('../lib/source-root.txt', import.meta.url));
const SOURCE_ROOT = app.isPackaged
  ? existsSync(SOURCE_ROOT_FILE) && readFileSync(SOURCE_ROOT_FILE, 'utf8').trim()
  : fileURLToPath(new URL('..', import.meta.url));
const INSTALLER_CMD = SOURCE_ROOT ? resolve(SOURCE_ROOT, '설치파일 만들기.cmd') : '';
const ORIGIN = 'app://dashboard';
const HIDDEN_ARG = '--hidden';
// 설치본과 개발 실행을 화면에서 구분하려고 창 제목, 트레이, 상단 바에 같은 문구를 쓴다.
// 언어는 whenReady 에서 정해지므로 부를 때마다 만든다.
const versionLabel = () => `v${app.getVersion()}${app.isPackaged ? '' : ` · ${t('개발')}`}`;
const appTitle = () => `AI Dashboard ${versionLabel()}`;

// 화면 파일은 app:// 로만 내보낸다. ES 모듈 import 가 file:// 보다 안정적이다.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// 두 번째 실행은 첫 실행의 창만 띄우고 끝난다. 그 사이 whenReady 가 와도 아무것도 하지 않는다.
const primary = app.requestSingleInstanceLock();
if (!primary) app.quit();

process.on('uncaughtException', (err) => log('main', `처리 안 된 오류: ${errorText(err)}\n${err?.stack ?? ''}`));
process.on('unhandledRejection', (err) => log('main', `처리 안 된 Promise 오류: ${errorText(err)}\n${err?.stack ?? ''}`));
// 설치 프로그램이 만든 바로가기와 같은 id 여야 알림이 이 앱 이름으로 묶인다.
app.setAppUserModelId(config.appId);

let win = null;
let widget = null;
let tray = null;
let settings = null;
let quitting = false;
let trayHintShown = false;

// 시작 프로그램 등록은 지금 실행 중인 exe 를 그대로 쓴다. 개발 중에는 electron.exe 라서 앱 폴더도 넘긴다.
// 조회도 같은 path, args 로 해야 등록 여부가 맞게 나온다.
// 레지스트리 값 이름은 기본이 앱 id 라서, id 를 바꿔도 예전 등록과 같은 값을 쓰도록 고정한다.
const loginItem = {
  name: 'AI Dashboard',
  path: process.execPath,
  args: app.isPackaged ? [HIDDEN_ARG] : [app.getAppPath(), HIDDEN_ARG],
};

// openAtLogin 은 args 까지 비교하는데, Electron 이 등록값을 다시 읽을 때 --hidden 같은 스위치를
// args 에서 빼 버려서 늘 false 가 된다. 이 exe 가 로그인 때 실행되는지만 보는 값을 쓴다.
const launchesAtLogin = () => app.getLoginItemSettings(loginItem).executableWillLaunchAtLogin;
const setLaunchAtLogin = (on) => app.setLoginItemSettings({ ...loginItem, openAtLogin: on });

function showWindow() {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 720,
    minHeight: 520,
    title: appTitle(),
    icon: ICON,
    show: !process.argv.includes(HIDDEN_ARG),
    backgroundColor: '#0a0908',
    autoHideMenuBar: true,
    webPreferences: {
      preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)),
      contextIsolation: true,
      sandbox: true,
    },
  });
  // index.html 의 <title> 이 창 제목을 덮어쓰지 않게 막는다.
  win.on('page-title-updated', (event) => event.preventDefault());
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // 창을 닫으면 트레이로 숨긴다. 끝내려면 트레이 메뉴의 종료를 쓴다.
  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    win.hide();
    if (!trayHintShown) {
      trayHintShown = true;
      tray.displayBalloon({ iconType: 'info', title: 'AI Dashboard', content: t('트레이에서 계속 실행 중입니다.') });
    }
  });
  // 위젯만 떠 있을 때는 위젯도 작업표시줄에서 뺀다.
  win.on('show', () => widget.syncTaskbar());
  win.on('hide', () => widget.syncTaskbar());
  win.loadURL(`${ORIGIN}/index.html`);
}

function trayMenu() {
  return Menu.buildFromTemplate([
    { label: t('대시보드 열기'), click: showWindow },
    {
      label: t('구독 잔여량 미니 위젯'),
      type: 'checkbox',
      checked: widget.isOpen(),
      click: (item) => (item.checked ? widget.open() : widget.close()),
    },
    { type: 'separator' },
    {
      label: t('Windows 시작 시 실행'),
      type: 'checkbox',
      checked: launchesAtLogin(),
      click: (item) => setLaunchAtLogin(item.checked),
    },
    { type: 'separator' },
    { label: t('종료'), click: () => app.quit() },
  ]);
}

function createTray() {
  tray = new Tray(ICON);
  tray.setToolTip(appTitle());
  tray.on('click', showWindow);
  // 레지스트리를 밖에서 바꿨을 수도 있어서 메뉴를 열 때마다 다시 읽는다.
  tray.on('right-click', () => tray.popUpContextMenu(trayMenu()));
}

// 이 PC 의 앱 데이터 폴더에 quota-connections.mjs 가 있으면 거기 적힌 연결 방식을 함께 쓴다. 설치 파일에는 들어 있지 않다.
async function localConnections() {
  const file = resolve(app.getPath('userData'), 'quota-connections.mjs');
  if (!existsSync(file)) return [];
  try {
    const { default: create } = await import(pathToFileURL(file).href);
    return create({ safeStorage });
  } catch (err) {
    log('quota', `quota-connections.mjs 를 읽지 못했습니다: ${errorText(err)}`);
    return [];
  }
}

async function registerQuota() {
  const loginRoot = resolve(app.getPath('userData'), 'claude-accounts');
  const store = createQuotaStore({
    file: resolve(app.getPath('userData'), 'claude-quota-accounts.json'),
    query: queryQuota,
    connections: [...await localConnections(), loginConnection(loginRoot), profileConnection],
    network: async (verify) => verify ? confirmQuotaNetwork() : (await sources()).name,
    onChange(snapshot) {
      if (win && !win.isDestroyed()) win.webContents.send('quota:changed', snapshot);
      widget.contents()?.send('quota:changed', snapshot);
    },
  });
  const login = createSignIn({ root: loginRoot, store, signIn });
  app.on('before-quit', () => login.cancel());
  const auto = createAutoRefresh({
    file: resolve(app.getPath('userData'), 'quota-auto-refresh.json'),
    store,
    log: (text) => log('quota', text),
    onChange(view) {
      if (win && !win.isDestroyed()) win.webContents.send('quota:auto', view);
      widget.contents()?.send('quota:auto', view);
    },
  });
  const actions = {
    autoGet: () => auto.view(),
    autoSet: (settings) => auto.set(settings),
    state: async () => {
      if ((await sources()).name !== 'internet') await confirmQuotaNetwork();
      return store.state();
    },
    save: (binding) => store.save(binding),
    login: (binding) => login.start(binding),
    cancelLogin: () => login.cancel(),
    remove: (id) => store.remove(id),
    move: (id, beforeId) => store.move(id, beforeId),
    refresh: (scope, id) => store.refresh(scope, id),
    pickProfile: async () => {
      const result = await dialog.showOpenDialog(win, {
        title: t('이 계정으로 로그인한 Claude Code 프로필 폴더 선택'),
        properties: ['openDirectory'],
      });
      return result.canceled ? null : result.filePaths[0];
    },
  };
  for (const [name, run] of Object.entries(actions)) {
    ipcMain.handle('quota:' + name, (event, ...args) => {
      // 위젯은 읽기, 전체 새로고침, 자동 새로고침 설정만 한다. 연결 변경은 대시보드 화면에서만 받는다.
      const widgetAllowed = ['state', 'autoGet', 'autoSet'].includes(name) || (name === 'refresh' && args[0] === 'all');
      if (!fromPage(event, win?.webContents, '/index.html') && !(widgetAllowed && fromPage(event, widget.contents(), '/widget.html'))) {
        throw new Error(t('대시보드 화면에서 다시 시도하세요.'));
      }
      return run(...args);
    });
  }
}

// 요청이 우리 창의 최상위 화면에서 왔는지 본다. 창마다 열어 둔 화면 파일이 다르다.
function fromPage(event, contents, page) {
  const frame = event.senderFrame;
  return Boolean(contents) && event.sender === contents && frame === event.sender.mainFrame && frame?.url === ORIGIN + page;
}

function registerWidget() {
  widget = createQuotaWidget({
    file: resolve(app.getPath('userData'), 'quota-widget.json'),
    url: `${ORIGIN}/widget.html`,
    preload: fileURLToPath(new URL('./widget-preload.cjs', import.meta.url)),
    icon: ICON,
    dashboardShown: () => Boolean(win && !win.isDestroyed() && win.isVisible()),
    onToggle(open) {
      if (win && !win.isDestroyed()) win.webContents.send('quota:widget', open);
    },
  });
  ipcMain.handle('quota:toggleWidget', (event) => {
    if (!fromPage(event, win?.webContents, '/index.html')) throw new Error(t('대시보드 화면에서 다시 시도하세요.'));
    return widget.toggle();
  });
  ipcMain.handle('quota:widgetOpen', () => widget.isOpen());
  const fromWidget = (handler) => (event, ...args) => {
    if (fromPage(event, widget.contents(), '/widget.html')) handler(...args);
  };
  ipcMain.on('widget:resize', fromWidget((width, height) => widget.resize(Number(width), Number(height))));
  ipcMain.on('widget:minimize', fromWidget(() => widget.minimize()));
  ipcMain.on('widget:close', fromWidget(() => widget.close()));
  ipcMain.handle('widget:top', (event, on) => {
    if (!fromPage(event, widget.contents(), '/widget.html')) throw new Error(t('위젯 화면에서 다시 시도하세요.'));
    return typeof on === 'boolean' ? widget.setTop(on) : widget.isTop();
  });
  ipcMain.on('widget:open-dashboard', fromWidget((id) => {
    showWindow();
    if (typeof id === 'string' && /^[a-f\d-]{36}$/i.test(id)) win.webContents.send('quota:focus', id);
  }));
}

const systemLanguage = () => app.getPreferredSystemLanguages()[0];

// 화면은 다시 불러와야 새 언어로 그려진다. 돌려주는 값은 다시 불러오는지 여부다.
function changeLanguage(choice) {
  // 다시 불러오면 진행 중인 설치의 화면 표시가 사라진다.
  if (updatesBusy()) throw new Error(t('업데이트가 끝난 뒤 언어를 바꾸세요.'));
  settings.setLanguage(choice);
  const next = resolveLanguage(choice, systemLanguage());
  if (next === language()) return false;
  setLanguage(next);
  expireSnapshot();
  win.setTitle(appTitle());
  tray.setToolTip(appTitle());
  win.webContents.reload();
  widget.reload();
  return true;
}

function registerSettings() {
  settings = createSettings(resolve(app.getPath('userData'), 'settings.json'));
  setLanguage(resolveLanguage(settings.view().language, systemLanguage()));
  // preload 가 화면 스크립트보다 먼저 언어를 알아야 해서 동기로 답한다.
  ipcMain.on('language', (event) => {
    event.returnValue = language();
  });
  const actions = {
    get: () => ({ language: settings.view().language, launchAtLogin: launchesAtLogin() }),
    'set-language': (choice) => changeLanguage(choice),
    'set-launch-at-login': (on) => {
      setLaunchAtLogin(on === true);
      return launchesAtLogin();
    },
  };
  for (const [name, run] of Object.entries(actions)) {
    ipcMain.handle('settings:' + name, (event, ...args) => {
      if (!fromPage(event, win?.webContents, '/index.html')) throw new Error(t('대시보드 화면에서 다시 시도하세요.'));
      return run(...args);
    });
  }
}

app.on('second-instance', () => win && showWindow());
app.on('before-quit', () => (quitting = true));

app.whenReady().then(async () => {
  if (!primary) return;
  nativeTheme.themeSource = 'dark';
  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url);
    const target = resolve(PUBLIC_DIR, `.${decodeURIComponent(pathname)}`);
    if (!target.startsWith(PUBLIC_DIR + sep)) return new Response('Forbidden', { status: 403 });
    return net.fetch(pathToFileURL(target).href);
  });
  // 창, 트레이, 위젯 문구가 언어를 따르므로 그것들보다 먼저 정한다.
  registerSettings();
  ipcMain.handle('snapshot', (_event, force) => getSnapshot(Boolean(force)));
  ipcMain.handle('saved-snapshot', () => savedSnapshot());
  registerWidget();
  await registerQuota();
  // 창이 뜨기를 기다리지 않고 바로 모으기 시작한다. 화면의 첫 요청은 이 수집에 합류한다.
  getSnapshot(false).catch(() => {});
  ipcMain.handle('update', (event, id) =>
    runUpdate(String(id), (text) => {
      if (!event.sender.isDestroyed()) event.sender.send('update-progress', String(id), text);
    }),
  );
  ipcMain.handle('remove', (event, id) =>
    runRemove(String(id), (text) => {
      if (!event.sender.isDestroyed()) event.sender.send('update-progress', String(id), text);
    }),
  );
  ipcMain.handle('app-version', () => versionLabel());
  ipcMain.handle('updates-busy', () => updatesBusy());
  ipcMain.handle('release-notes', (_event, id, from, to) => releaseNotes(String(id), String(from), String(to)));
  ipcMain.handle('release-list', (_event, id) => releaseList(String(id)));
  ipcMain.handle('open-release-notes', (_event, id) => openReleaseNotes(String(id)));
  ipcMain.handle('dismiss-whats-new', () => dismissWhatsNew());
  ipcMain.handle('update-history', () => updateHistory());
  ipcMain.handle('error-report',() => createErrorReport());
  ipcMain.handle('can-build-installer', () => Boolean(INSTALLER_CMD) && existsSync(INSTALLER_CMD));
  // 탐색기에서 더블클릭한 것처럼 새 cmd 창에서 돈다.
  ipcMain.handle('build-installer', async () => {
    const error = await shell.openPath(INSTALLER_CMD);
    if (error) throw new Error(error);
  });
  log('main', `시작${app.getVersion()}${app.isPackaged ? '' : ' (개발 실행)'} · ${process.execPath}`);
  createTray();
  createWindow();
  widget.restore();
});
