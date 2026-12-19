import { installNimiElectronRuntimeBridge } from '@nimiplatform/kit/shell/electron/preload-cjs';
import { contextBridge, ipcRenderer } from 'electron';

installNimiElectronRuntimeBridge({ contextBridge, ipcRenderer });

contextBridge.exposeInMainWorld('karakeepNimiHost', {
  disconnect: () => ipcRenderer.invoke('karakeep:disconnect'),
  getConnection: () => ipcRenderer.invoke('karakeep:get-connection'),
  openExternal: (url: string) => ipcRenderer.invoke('karakeep:open-external', { url }),
  prepareServerOrigin: (serverUrl: string) =>
    ipcRenderer.invoke('karakeep:prepare-server-origin', { serverUrl }),
  saveConnection: (profile: Record<string, unknown>) =>
    ipcRenderer.invoke('karakeep:save-connection', { profile }),
});
