import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
import { startSidecar, stopSidecar } from './sidecar';

let window: BrowserWindow;
app.whenReady().then(() => {
  window = new BrowserWindow({ webPreferences: { preload: path.join(__dirname, '../preload/preload.js') } });
  ipcMain.handle('sidecar:start', () => startSidecar(window));
  void window.loadFile(path.join(__dirname, '../renderer/index.html'));
});
app.on('before-quit', stopSidecar);
app.on('window-all-closed', () => app.quit());
