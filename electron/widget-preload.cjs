const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('appLanguage', ipcRenderer.sendSync('language'));

// 위젯은 잔여량 읽기와 전체 새로고침만 한다. 계정 변경 통로는 열지 않는다.
contextBridge.exposeInMainWorld('quotaWidget', {
  state: () => ipcRenderer.invoke('quota:state'),
  refreshAll: () => ipcRenderer.invoke('quota:refresh', 'all'),
  auto: () => ipcRenderer.invoke('quota:autoGet'),
  setAuto: (settings) => ipcRenderer.invoke('quota:autoSet', settings),
  onAuto: (callback) => ipcRenderer.on('quota:auto', (_event, view) => callback(view)),
  onChanged: (callback) => ipcRenderer.on('quota:changed', (_event, snapshot) => callback(snapshot)),
  resize: (width, height) => ipcRenderer.send('widget:resize', width, height),
  minimize: () => ipcRenderer.send('widget:minimize'),
  close: () => ipcRenderer.send('widget:close'),
  top: () => ipcRenderer.invoke('widget:top'),
  setTop: (on) => ipcRenderer.invoke('widget:top', on === true),
  openDashboard: (id) => ipcRenderer.send('widget:open-dashboard', id ?? null),
});
