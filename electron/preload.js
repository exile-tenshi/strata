const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('materialForgeAPI', {
  isElectron: true,
  openMesh: () => ipcRenderer.invoke('dialog:openMesh'),
  convertMeshViaBlender: (payload) => ipcRenderer.invoke('dialog:convertMeshViaBlender', payload),
  openImage: (opts) => ipcRenderer.invoke('dialog:openImage', opts),
  exportTextures: (payload) => ipcRenderer.invoke('dialog:exportTextures', payload),
  exportMesh: (payload) => ipcRenderer.invoke('dialog:exportMesh', payload),
  saveGif: (payload) => ipcRenderer.invoke('dialog:saveGif', payload),
  saveProject: (payload) => ipcRenderer.invoke('dialog:saveProject', payload),
  openProject: () => ipcRenderer.invoke('dialog:openProject')
});
