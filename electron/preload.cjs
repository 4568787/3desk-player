const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('tunicateDesktop', {
  isElectron: true,
  platform: process.platform,
});
