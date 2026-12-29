const { app, BrowserWindow, Menu, protocol, net, session } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const APP_SCHEME = 'app';
const APP_HOST = 'tunicate';
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

// Register a privileged secure scheme so ES modules, dynamic music-metadata
// parser chunks, localStorage, WebGL2, and Web Audio setSinkId all work cleanly
// in the packaged desktop app without opening a local HTTP port.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

let mainWindow = null;

function registerAppProtocol() {
  protocol.handle(APP_SCHEME, (request) => {
    const url = new URL(request.url);
    let pathname = decodeURIComponent(url.pathname || '/');
    if (pathname === '/' || pathname === '') {
      pathname = '/index.html';
    }
    const resolved = path.resolve(DIST_DIR, `.${pathname}`);
    const relative = path.relative(DIST_DIR, resolved);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      return new Response('Forbidden', { status: 403 });
    }
    return net.fetch(pathToFileURL(resolved).toString());
  });
}

function configurePermissions() {
  const ses = session.defaultSession;
  const allowedPermissions = new Set([
    'media',
    'audioCapture',
    'speaker-selection',
    'mediaKeySystem',
  ]);

  ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    const isTrustedOrigin =
      requestingOrigin.startsWith(`${APP_SCHEME}://${APP_HOST}`) ||
      requestingOrigin.startsWith('http://127.0.0.1') ||
      requestingOrigin.startsWith('http://localhost');
    if (!isTrustedOrigin) return false;
    return allowedPermissions.has(permission);
  });

  ses.setPermissionRequestHandler((webContents, permission, callback) => {
    const origin = webContents.getURL();
    const isTrustedOrigin =
      origin.startsWith(`${APP_SCHEME}://${APP_HOST}`) ||
      origin.startsWith('http://127.0.0.1') ||
      origin.startsWith('http://localhost');
    callback(isTrustedOrigin && allowedPermissions.has(permission));
  });
}

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 920,
    minHeight: 660,
    title: 'Tunicate',
    backgroundColor: '#F6F8EC',
    autoHideMenuBar: true,
    show: false,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  // Prevent dropped files or external links from navigating away from the deck.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    const isAllowed =
      targetUrl.startsWith(`${APP_SCHEME}://${APP_HOST}`) ||
      (devUrl && targetUrl.startsWith(devUrl));
    if (!isAllowed) {
      event.preventDefault();
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadURL(`${APP_SCHEME}://${APP_HOST}/index.html`);
  }

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  mainWindow = win;
  return win;
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    registerAppProtocol();
    configurePermissions();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
