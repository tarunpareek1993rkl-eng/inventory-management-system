# Build Instructions

How to turn this source tree into a Windows installer.

---

## 1. Prerequisites

Build on **Windows 10 or 11 (64-bit)** - the installer must be produced on the
platform it targets, because the native SQLite module is compiled during the
build.

| Requirement | Version | Notes |
|---|---|---|
| Node.js | 20 LTS or 22 LTS | `node -v` |
| npm | 10 or newer | ships with Node |
| Visual Studio Build Tools | 2022 | workload: **Desktop development with C++** |
| Python | 3.8 - 3.12 | required by `node-gyp` |
| Git | any | optional, for cloning |

The Build Tools and Python are needed only to compile
`better-sqlite3-multiple-ciphers` (the encrypted database driver). Everything
else is pure JavaScript.

Verify the toolchain:

```powershell
node -v
npm -v
python --version
```

## 2. Install dependencies

```powershell
cd driver-payroll-fleet-erp
npm install
```

`npm install` runs `electron-builder install-app-deps`, which compiles the
native SQLite module against the Electron ABI. If that step is skipped or fails
you will see a warning:

```
WARNING: native module rebuild skipped
```

The application still runs (it falls back to Node's built-in `node:sqlite`), but
**the database will not be encrypted**, so a release build must not be shipped in
that state. Fix the toolchain and run:

```powershell
npm run rebuild
```

Confirm the result in the running app under **Settings &rarr; About &rarr;
Database**: *Encryption: ENABLED*.

## 3. Development run

```powershell
npm run dev
```

Hot reload is active for the renderer; the main process restarts automatically
when files under `src/main` change.

## 4. Quality gates

Run all three before packaging:

```powershell
npm run typecheck      # main, preload and renderer
npm test               # 36 unit tests over the compiled main process
npm run build          # typecheck + production bundles into out/
```

`npm test` compiles `src/main` and `src/shared` with `tsc` into `.tmp-test/` and
runs the Node test runner against that output, so the tests exercise exactly the
code that ships.

## 5. Application icon

The icon is generated procedurally - no image editor required:

```powershell
node scripts/generate-icons.mjs
```

This writes `build/icon.ico` (16/24/32/48/64/128/256 px) and `build/icon.png`.
Both files are committed, so this step is only needed when the artwork changes.

## 6. Build the Windows installer

```powershell
npm run build:win
```

Output in `release/`:

| File | Description |
|---|---|
| `Driver Payroll & Fleet Management ERP-Setup-1.0.0-x64.exe` | NSIS installer: choose the folder, desktop and start-menu shortcuts, licence page, uninstaller |
| `Driver Payroll & Fleet Management ERP-Portable-1.0.0.exe` | Portable single EXE, no installation |
| `win-unpacked/` | The unpacked application, useful for debugging |

Other targets:

```powershell
npm run build:win:portable   # portable EXE only
npm run build:dir            # unpacked folder only, fastest for testing
```

## 7. What goes into the package

Controlled by `electron-builder.yml`:

* `out/main`, `out/preload`, `out/renderer` - the compiled application.
* `node_modules/better-sqlite3-multiple-ciphers` - unpacked from the asar archive
  (`asarUnpack`), because native modules cannot be loaded from inside an archive.
* `resources/templates` - optional extra resources copied next to the app.

Source maps and test folders are excluded.

## 8. Version and branding

* Version: `package.json` &rarr; `version`. electron-builder uses it in the
  installer file name and the Windows file properties.
* Product name, application ID and shortcut name: `electron-builder.yml`.
* Licence text shown by the installer: `build/license.txt`.

## 9. Code signing (optional)

Unsigned installers trigger SmartScreen on first run. With a code-signing
certificate:

```powershell
$env:CSC_LINK="C:\path\to\certificate.pfx"
$env:CSC_KEY_PASSWORD="your-password"
npm run build:win
```

electron-builder signs the application and the installer automatically.

## 10. Building on Linux or macOS

The renderer and main bundles build anywhere:

```bash
npm run build
```

Producing a **Windows** installer from Linux/macOS is not supported by this
project, because the native SQLite module must be compiled for Windows. Build the
installer on Windows.

## 11. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `node-gyp` fails with `MSBuild not found` | Install "Desktop development with C++" in the Visual Studio Build Tools, then `npm run rebuild`. |
| `Could not locate the bindings file` at start-up | The native module was not rebuilt for Electron. Run `npm run rebuild`. |
| Settings &rarr; About shows *Encryption: NOT ACTIVE* | Same as above - the app is running on the `node:sqlite` fallback. |
| electron-builder cannot download Electron | The build machine needs one-time internet access to fetch the Electron binaries; the built application itself never uses the network. |
| `Application entry file "out/main/index.js" does not exist` | Run `npm run build` before `electron-builder`, or use the `build:win` script which does both. |
