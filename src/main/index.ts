import { app, BrowserWindow, Menu, shell, dialog, type MenuItemConstructorOptions } from 'electron';
import { join } from 'node:path';
import { APP_NAME } from '@shared/constants';
import { initDatabase, closeDatabase, getDatabaseStatus } from './db';
import { registerIpcHandlers } from './ipc';
import { backupService } from './services/backup.service';
import { authService } from './services/auth.service';
import { log } from './utils/logger';
import { dataRoot } from './utils/paths';

/**
 * Application entry point.
 *
 * Start-up order matters: the database (and its migrations) must be ready
 * before any IPC handler can run, and the automatic backup runs after that but
 * before the window appears, so a corrupted upgrade is always recoverable.
 */

const isDev = !app.isPackaged;
let mainWindow: BrowserWindow | null = null;

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 680,
    show: false,
    backgroundColor: '#0f172a',
    title: APP_NAME,
    icon: join(__dirname, '../../build/icon.ico'),
    autoHideMenuBar: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      devTools: isDev
    }
  });

  window.on('ready-to-show', () => {
    window.maximize();
    window.show();
  });

  // Everything is offline: refuse navigation and popups to the outside world.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('file://')) return { action: 'allow' };
    shell.openExternal(url).catch(() => undefined);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    const devServer = process.env.ELECTRON_RENDERER_URL;
    if (devServer && url.startsWith(devServer)) return;
    if (!url.startsWith('file://')) event.preventDefault();
  });

  if (isDev && process.env.ELECTRON_RENDERER_URL) {
    window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    window.loadFile(join(__dirname, '../renderer/index.html'));
  }

  window.on('closed', () => {
    mainWindow = null;
  });

  return window;
}

function send(channel: string, payload?: unknown): void {
  mainWindow?.webContents.send(channel, payload);
}

function buildMenu(): void {
  const navigate = (route: string): void => send('app:navigate', route);

  const template: MenuItemConstructorOptions[] = [
    {
      label: '&File',
      submenu: [
        { label: 'Dashboard', accelerator: 'CmdOrCtrl+1', click: () => navigate('/dashboard') },
        { label: 'Drivers', accelerator: 'CmdOrCtrl+2', click: () => navigate('/drivers') },
        { label: 'Vehicles', accelerator: 'CmdOrCtrl+3', click: () => navigate('/vehicles') },
        { label: 'Handover / Takeover', accelerator: 'CmdOrCtrl+4', click: () => navigate('/handover') },
        { label: 'Attendance', accelerator: 'CmdOrCtrl+5', click: () => navigate('/attendance') },
        { label: 'Payroll', accelerator: 'CmdOrCtrl+6', click: () => navigate('/payroll') },
        { type: 'separator' },
        { label: 'Print', accelerator: 'CmdOrCtrl+P', click: () => send('app:print') },
        { type: 'separator' },
        { label: 'Exit', role: 'quit' }
      ]
    },
    {
      label: '&Transactions',
      submenu: [
        { label: 'Advances', click: () => navigate('/advances') },
        { label: 'Fines', click: () => navigate('/fines') },
        { label: 'Leave', click: () => navigate('/leaves') },
        { label: 'Documents', click: () => navigate('/documents') },
        { label: 'Transfers', click: () => navigate('/transfers') }
      ]
    },
    {
      label: '&Reports',
      submenu: [
        { label: 'Reports', accelerator: 'CmdOrCtrl+R', click: () => navigate('/reports') },
        { label: 'Driver history', click: () => navigate('/history/driver') },
        { label: 'Vehicle history', click: () => navigate('/history/vehicle') }
      ]
    },
    {
      label: '&Tools',
      submenu: [
        { label: 'Global search', accelerator: 'CmdOrCtrl+K', click: () => send('app:shortcut', 'search') },
        { label: 'Toggle theme', accelerator: 'CmdOrCtrl+D', click: () => send('app:shortcut', 'theme') },
        { type: 'separator' },
        { label: 'Backup & restore', click: () => navigate('/backup') },
        { label: 'Open data folder', click: () => shell.openPath(dataRoot()) },
        { label: 'Settings', accelerator: 'CmdOrCtrl+,', click: () => navigate('/settings') },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        ...(isDev ? [{ role: 'toggleDevTools' } as MenuItemConstructorOptions] : [])
      ]
    },
    {
      label: '&View',
      submenu: [
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'resetZoom' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: '&Help',
      submenu: [
        { label: 'Keyboard shortcuts', click: () => send('app:shortcut', 'help') },
        { label: 'User manual', click: () => navigate('/help') },
        {
          label: `About ${APP_NAME}`,
          click: () => {
            const status = getDatabaseStatus();
            dialog.showMessageBox({
              type: 'info',
              title: `About ${APP_NAME}`,
              message: APP_NAME,
              detail: [
                `Version: ${app.getVersion()}`,
                `Electron: ${process.versions.electron}`,
                `Database: ${status.driver}`,
                `Encryption: ${status.encrypted ? 'enabled' : 'not available'}`,
                `Data folder: ${dataRoot()}`,
                '',
                'Runs fully offline. No internet connection is required or used.'
              ].join('\n')
            });
          }
        }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// A single instance keeps one writer on the SQLite file.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    try {
      const status = initDatabase();
      if (!status.encrypted) {
        log.warn('Database encryption is NOT active - rebuild better-sqlite3-multiple-ciphers for this Electron build.');
      }
      registerIpcHandlers();
      try {
        backupService.runAutomatic();
      } catch (error) {
        log.error('Automatic backup failed', error);
      }
      buildMenu();
      mainWindow = createWindow();
    } catch (error) {
      log.error('Startup failed', error);
      dialog.showErrorBox(
        'Unable to start',
        `${APP_NAME} could not open its database.\n\n${
          error instanceof Error ? error.message : String(error)
        }\n\nData folder: ${dataRoot()}`
      );
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', () => {
    try {
      authService.logout();
    } catch {
      /* no session to close */
    }
    closeDatabase();
    log.info('Application closed.');
  });
}
