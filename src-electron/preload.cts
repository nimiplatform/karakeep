import { installNimiElectronRuntimeBridge } from '@nimiplatform/kit/shell/electron/preload-cjs';
import { contextBridge, ipcRenderer } from 'electron';

installNimiElectronRuntimeBridge({ contextBridge, ipcRenderer });

contextBridge.exposeInMainWorld('karakeepNimiHost', {
  connect: (payload: { serverUrl: string; apiKey: string }) =>
    ipcRenderer.invoke('karakeep:connect', payload),
  disconnect: () => ipcRenderer.invoke('karakeep:disconnect'),
  getConnection: () => ipcRenderer.invoke('karakeep:get-connection'),
  getReconnectHint: () => ipcRenderer.invoke('karakeep:get-reconnect-hint'),
  openExternal: (url: string) => ipcRenderer.invoke('karakeep:open-external', { url }),
  testConnection: (payload: { serverUrl: string; apiKey: string }) =>
    ipcRenderer.invoke('karakeep:test-connection', payload),
});
