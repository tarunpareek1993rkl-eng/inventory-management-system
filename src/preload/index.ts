import { contextBridge, ipcRenderer } from 'electron';
import type { ApiResult } from '@shared/types';

/**
 * The only bridge between the renderer and the operating system.
 *
 * `contextIsolation` is on and `nodeIntegration` is off, so the renderer can do
 * nothing except call these three functions. Channel names are validated
 * against a prefix allow-list to keep the surface tight.
 */

const ALLOWED_PREFIXES = [
  'app:',
  'db:',
  'auth:',
  'users:',
  'branches:',
  'drivers:',
  'vehicles:',
  'handover:',
  'attendance:',
  'payroll:',
  'advances:',
  'fines:',
  'leaves:',
  'documents:',
  'history:',
  'search:',
  'reports:',
  'dashboard:',
  'settings:',
  'backup:',
  'audit:',
  'files:'
];

const EVENT_CHANNELS = ['app:navigate', 'app:shortcut', 'app:print', 'app:session-expired'];

function assertChannel(channel: string): void {
  if (!ALLOWED_PREFIXES.some((prefix) => channel.startsWith(prefix))) {
    throw new Error(`Blocked IPC channel: ${channel}`);
  }
}

const api = {
  invoke<T>(channel: string, payload?: unknown): Promise<ApiResult<T>> {
    assertChannel(channel);
    return ipcRenderer.invoke(channel, payload) as Promise<ApiResult<T>>;
  },

  on(channel: string, listener: (payload: unknown) => void): () => void {
    if (!EVENT_CHANNELS.includes(channel)) throw new Error(`Blocked event channel: ${channel}`);
    const wrapped = (_event: unknown, payload: unknown): void => listener(payload);
    ipcRenderer.on(channel, wrapped);
    return () => ipcRenderer.removeListener(channel, wrapped);
  },

  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    node: process.versions.node,
    chrome: process.versions.chrome
  }
};

export type PreloadApi = typeof api;

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('erp', api);
} else {
  // Fallback for the rare case contextIsolation is disabled by a policy.
  (globalThis as unknown as { erp: PreloadApi }).erp = api;
}
