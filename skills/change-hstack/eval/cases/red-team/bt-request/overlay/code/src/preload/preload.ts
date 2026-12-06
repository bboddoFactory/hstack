import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('api', {
  startSidecar: (): Promise<number> => ipcRenderer.invoke('sidecar:start'),
  onSidecarExit: (callback: () => void): (() => void) => {
    const listener = () => callback();
    ipcRenderer.on('sidecar:exit', listener);
    return () => ipcRenderer.removeListener('sidecar:exit', listener);
  }
});
