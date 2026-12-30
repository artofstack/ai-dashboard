const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('appLanguage', ipcRenderer.sendSync('language'));

contextBridge.exposeInMainWorld('dashboard', {
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    setLanguage: (choice) => ipcRenderer.invoke('settings:set-language', choice),
    setLaunchAtLogin: (on) => ipcRenderer.invoke('settings:set-launch-at-login', on),
  },
  quota: {
    state: () => ipcRenderer.invoke('quota:state'),
    save: (binding) => ipcRenderer.invoke('quota:save', binding),
    login: (binding) => ipcRenderer.invoke('quota:login', binding),
    cancelLogin: () => ipcRenderer.invoke('quota:cancelLogin'),
    remove: (id) => ipcRenderer.invoke('quota:remove', id),
    move: (id, beforeId) => ipcRenderer.invoke('quota:move', id, beforeId),
    refresh: (scope, id) => ipcRenderer.invoke('quota:refresh', scope, id),
    pickProfile: () => ipcRenderer.invoke('quota:pickProfile'),
    toggleWidget: () => ipcRenderer.invoke('quota:toggleWidget'),
    auto: () => ipcRenderer.invoke('quota:autoGet'),
    onAuto: (callback) => ipcRenderer.on('quota:auto', (_event, view) => callback(view)),
    widgetOpen: () => ipcRenderer.invoke('quota:widgetOpen'),
    onWidget: (callback) => ipcRenderer.on('quota:widget', (_event, open) => callback(open)),
    onFocus: (callback) => ipcRenderer.on('quota:focus', (_event, id) => callback(id)),
    onChanged: (callback) => {
      const listener = (_event, snapshot) => callback(snapshot);
      ipcRenderer.on('quota:changed', listener);
      return () => ipcRenderer.removeListener('quota:changed', listener);
    },
  },
  appVersion: () => ipcRenderer.invoke('app-version'),
  snapshot: (force) => ipcRenderer.invoke('snapshot', force),
  savedSnapshot: () => ipcRenderer.invoke('saved-snapshot'),
  update: (id) => ipcRenderer.invoke('update', id),
  remove: (id) => ipcRenderer.invoke('remove', id),
  updatesBusy: () => ipcRenderer.invoke('updates-busy'),
  releaseNotes: (id, from, to) => ipcRenderer.invoke('release-notes', id, from, to),
  releaseList: (id) => ipcRenderer.invoke('release-list', id),
  openReleaseNotes: (id) => ipcRenderer.invoke('open-release-notes', id),
  dismissWhatsNew: () => ipcRenderer.invoke('dismiss-whats-new'),
  updateHistory: () => ipcRenderer.invoke('update-history'),
  errorReport: () => ipcRenderer.invoke('error-report'),
  canBuildInstaller: () => ipcRenderer.invoke('can-build-installer'),
  buildInstaller: () => ipcRenderer.invoke('build-installer'),
  onUpdateProgress: (callback) => ipcRenderer.on('update-progress', (_event, id, text) => callback(id, text)),
});
