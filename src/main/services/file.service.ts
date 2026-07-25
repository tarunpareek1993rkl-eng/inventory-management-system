import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { app, dialog, shell, BrowserWindow } from 'electron';
import type { SaveFilePayload } from '@shared/types';
import { Errors } from '../utils/errors';
import { dataRoot } from '../utils/paths';
import { log } from '../utils/logger';

/**
 * Bridge between the renderer (which generates Excel workbooks and PDFs in
 * memory) and the file system. All dialogs are modal to the main window so the
 * application cannot end up with an orphaned save dialog behind it.
 */

function mainWindow(): BrowserWindow | null {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null;
}

export const fileService = {
  /** Writes generated content to a user-chosen location. */
  async save(payload: SaveFilePayload): Promise<{ saved: boolean; path?: string }> {
    const window = mainWindow();
    const defaultPath = join(app.getPath('documents'), payload.defaultName);
    const result = window
      ? await dialog.showSaveDialog(window, {
          defaultPath,
          filters: payload.filters ?? [{ name: 'All files', extensions: ['*'] }]
        })
      : await dialog.showSaveDialog({ defaultPath, filters: payload.filters });

    if (result.canceled || !result.filePath) return { saved: false };

    const buffer =
      payload.encoding === 'utf8'
        ? Buffer.from(payload.data, 'utf8')
        : Buffer.from(payload.data, 'base64');
    writeFileSync(result.filePath, buffer);
    log.info(`Exported ${buffer.length} bytes to ${result.filePath}`);

    if (payload.openAfterSave) shell.openPath(result.filePath).catch(() => undefined);
    return { saved: true, path: result.filePath };
  },

  /** Reads a user-chosen file and returns it as base64 (photos, scans, logo). */
  async pickFile(
    filters?: { name: string; extensions: string[] }[]
  ): Promise<{ picked: boolean; name?: string; path?: string; data?: string }> {
    const window = mainWindow();
    const options = {
      properties: ['openFile' as const],
      filters: filters ?? [{ name: 'All files', extensions: ['*'] }]
    };
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return { picked: false };

    const path = result.filePaths[0];
    const stats = readFileSync(path);
    if (stats.length > 12 * 1024 * 1024) {
      throw Errors.validation('The selected file is larger than 12 MB.');
    }
    return { picked: true, name: basename(path), path, data: stats.toString('base64') };
  },

  async pickFolder(defaultPath?: string): Promise<{ picked: boolean; path?: string }> {
    const window = mainWindow();
    const options = { properties: ['openDirectory' as const, 'createDirectory' as const], defaultPath };
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return { picked: false };
    return { picked: true, path: result.filePaths[0] };
  },

  async pickBackupFile(): Promise<{ picked: boolean; path?: string }> {
    const window = mainWindow();
    const options = {
      properties: ['openFile' as const],
      filters: [{ name: 'Database backup', extensions: ['db', 'sqlite', 'bak'] }]
    };
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return { picked: false };
    return { picked: true, path: result.filePaths[0] };
  },

  /** Opens a stored document/photo with the Windows default application. */
  async openPath(path: string): Promise<void> {
    if (!path || !existsSync(path)) throw Errors.notFound('The file');
    const error = await shell.openPath(path);
    if (error) throw Errors.internal(error);
  },

  showItemInFolder(path: string): void {
    if (path && existsSync(path)) shell.showItemInFolder(path);
  },

  openDataFolder(): void {
    shell.openPath(dataRoot()).catch(() => undefined);
  },

  /** Returns a stored file as a data URL for previewing inside the app. */
  readAsDataUrl(path: string): string | null {
    if (!path || !existsSync(path)) return null;
    const ext = extname(path).toLowerCase().replace('.', '');
    const mime =
      ext === 'pdf'
        ? 'application/pdf'
        : ext === 'png'
          ? 'image/png'
          : ext === 'jpg' || ext === 'jpeg'
            ? 'image/jpeg'
            : ext === 'bmp'
              ? 'image/bmp'
              : 'application/octet-stream';
    return `data:${mime};base64,${readFileSync(path).toString('base64')}`;
  },

  async confirm(message: string, detail?: string): Promise<boolean> {
    const window = mainWindow();
    const options = {
      type: 'question' as const,
      buttons: ['Cancel', 'Yes'],
      defaultId: 1,
      cancelId: 0,
      message,
      detail
    };
    const result = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options);
    return result.response === 1;
  }
};
