const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  preferences: {
    getItem: key => {
      const result = ipcRenderer.sendSync('preferences', 'get', key);
      if (result.error) throw new Error(result.error);
      return result.value;
    },
    setItem: (key, value) => {
      // Acknowledged writes survive an immediate window close without a flush race.
      const result = ipcRenderer.sendSync('preferences', 'set', key, value);
      if (result.error) throw new Error(result.error);
    },
  },
  onCloseRequested: callback => {
    const listener = () => callback();
    ipcRenderer.on('request-close', listener);
    return () => ipcRenderer.removeListener('request-close', listener);
  },
  allowClose: () => ipcRenderer.send('allow-close')
});
