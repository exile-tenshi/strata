const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');

let mainWindow = null;
const isSmokeTest = process.argv.includes('--smoke-test');

function findBlenderExecutable() {
  const candidates = [
    'blender',
    'C:\\Program Files\\Blender Foundation\\Blender 4.3\\blender.exe',
    'C:\\Program Files\\Blender Foundation\\Blender 4.2\\blender.exe',
    'C:\\Program Files\\Blender Foundation\\Blender 4.1\\blender.exe',
    'C:\\Program Files\\Blender Foundation\\Blender 4.0\\blender.exe',
    'C:\\Program Files\\Blender Foundation\\Blender 3.6\\blender.exe'
  ];
  // Also scan C:\Program Files\Blender Foundation dynamically
  try {
    const baseDir = 'C:\\Program Files\\Blender Foundation';
    if (fs.existsSync(baseDir)) {
      for (const entry of fs.readdirSync(baseDir)) {
        const p = path.join(baseDir, entry, 'blender.exe');
        if (fs.existsSync(p) && !candidates.includes(p)) {
          candidates.unshift(p);
        }
      }
    }
  } catch {}

  for (const cmd of candidates) {
    try {
      if (cmd !== 'blender' && !fs.existsSync(cmd)) continue;
      execFileSync(cmd, ['--version'], { stdio: 'ignore', timeout: 4000 });
      return cmd;
    } catch {}
  }
  return null;
}

function createWindow() {
  const iconPath = path.join(__dirname, '..', 'assets', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1540,
    height: 940,
    minWidth: 1100,
    minHeight: 700,
    show: !isSmokeTest,
    backgroundColor: '#1b1d21',
    title: 'Strata',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    frame: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  Menu.setApplicationMenu(null);

  if (isSmokeTest) {
    const errors = [];
    mainWindow.webContents.on('console-message', (_e, level, message) => {
      if (level >= 3) errors.push(`console.error: ${message}`);
    });
    mainWindow.webContents.on('render-process-gone', (_e, details) => {
      errors.push(`render-process-gone: ${details.reason}`);
    });
    mainWindow.webContents.on('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 1500));
      const report = await mainWindow.webContents.executeJavaScript(`(() => {
        const root = document.querySelector('.studio-root');
        const canvases = document.querySelectorAll('canvas');
        const layers = document.querySelectorAll('.layer-row').length;
        const assets = document.querySelectorAll('.asset-card').length;
        const hasAPI = Boolean(window.materialForgeAPI && window.materialForgeAPI.isElectron);
        return {
          mounted: Boolean(root),
          canvasCount: canvases.length,
          layers,
          assets,
          hasAPI
        };
      })()`);
      console.log('SMOKE_REPORT:', JSON.stringify({ ...report, errors }));
      app.exit(errors.length > 0 || !report.mounted || report.canvasCount < 2 ? 1 : 0);
    });
  }

  const isDev = !app.isPackaged && process.env.VITE_DEV_SERVER === '1';
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// IPC: Open 3D Mesh (all Blender & Substance Painter interchange formats + .blend bridge if Blender installed)
ipcMain.handle('dialog:openMesh', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Import 3D Mesh',
    properties: ['openFile'],
    filters: [
      {
        name: 'All 3D Meshes (Blender / Substance)',
        extensions: ['fbx', 'obj', 'glb', 'gltf', 'dae', 'stl', 'ply', 'usdz', 'usd', 'usda', 'usdc', 'abc', '3ds', '3mf', 'wrl', 'amf', 'svg', 'blend']
      },
      { name: 'FBX / OBJ / glTF', extensions: ['fbx', 'obj', 'glb', 'gltf'] },
      { name: 'COLLADA / USDZ / STL / PLY', extensions: ['dae', 'usdz', 'stl', 'ply'] },
      { name: 'Blender Project (.blend)', extensions: ['blend'] },
      { name: '3DS / 3MF / VRML / AMF / SVG', extensions: ['3ds', '3mf', 'wrl', 'amf', 'svg'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });
  if (result.canceled || !result.filePaths.length) return null;

  const filePath = result.filePaths[0];
  let ext = path.extname(filePath).toLowerCase();
  const name = path.basename(filePath);

  if (ext === '.blend') {
    const blender = findBlenderExecutable();
    if (!blender) {
      return {
        error:
          'Native .blend import requires Blender installed on this PC so Strata can bridge it automatically. Install Blender or export your model from Blender as .GLB, .FBX, .OBJ, .USDZ, or .DAE.'
      };
    }
    const tmpGlb = path.join(os.tmpdir(), `strata_blend_import_${Date.now()}.glb`);
    try {
      const py = `import bpy; bpy.ops.export_scene.gltf(filepath=r'${tmpGlb.replace(/'/g, "\\'")}', export_format='GLB')`;
      execFileSync(blender, ['--background', filePath, '--python-expr', py], {
        stdio: 'ignore',
        timeout: 45000
      });
      const buf = fs.readFileSync(tmpGlb);
      fs.unlinkSync(tmpGlb);
      return { name, ext: '.glb', bytes: new Uint8Array(buf) };
    } catch (err) {
      return { error: `Blender .blend conversion failed: ${err.message}` };
    }
  }

  const buffer = fs.readFileSync(filePath);
  return {
    name,
    ext,
    filePath,
    bytes: new Uint8Array(buffer)
  };
});

// IPC: Fallback converter via Blender CLI for legacy/exotic FBX or unsupported sub-variants
ipcMain.handle('dialog:convertMeshViaBlender', async (_event, { filePath, ext }) => {
  const blender = findBlenderExecutable();
  if (!blender || !filePath || !fs.existsSync(filePath)) return null;

  const tmpGlb = path.join(os.tmpdir(), `strata_fbx_fallback_${Date.now()}.glb`);
  const safeIn = filePath.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const safeOut = tmpGlb.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const lower = (ext || '').toLowerCase();

  let importOp = '';
  if (lower === '.fbx') importOp = `bpy.ops.import_scene.fbx(filepath='${safeIn}')`;
  else if (lower === '.obj') importOp = `bpy.ops.wm.obj_import(filepath='${safeIn}')`;
  else if (lower === '.dae') importOp = `bpy.ops.wm.collada_import(filepath='${safeIn}')`;
  else if (lower === '.usd' || lower === '.usda' || lower === '.usdc' || lower === '.usdz')
    importOp = `bpy.ops.wm.usd_import(filepath='${safeIn}')`;
  else if (lower === '.abc') importOp = `bpy.ops.wm.alembic_import(filepath='${safeIn}')`;
  else return null;

  try {
    const py = `import bpy; bpy.ops.wm.read_factory_settings(use_empty=True); ${importOp}; bpy.ops.export_scene.gltf(filepath='${safeOut}', export_format='GLB')`;
    execFileSync(blender, ['--background', '--python-expr', py], {
      stdio: 'ignore',
      timeout: 45000
    });
    if (!fs.existsSync(tmpGlb)) return null;
    const buf = fs.readFileSync(tmpGlb);
    fs.unlinkSync(tmpGlb);
    return { bytes: new Uint8Array(buf), ext: '.glb' };
  } catch {
    try { if (fs.existsSync(tmpGlb)) fs.unlinkSync(tmpGlb); } catch {}
    return null;
  }
});

// IPC: Open Image / Texture / Brush Alpha / HDRI (supports multi-file + fast binary Uint8Array for 8K textures)
ipcMain.handle('dialog:openImage', async (_event, opts = {}) => {
  const mode = opts.mode || 'image'; // 'image' | 'hdri' | 'alpha'
  const multi = Boolean(opts.multi);
  const filters =
    mode === 'hdri'
      ? [
          { name: 'HDRI & Image Environments', extensions: ['hdr', 'exr', 'png', 'jpg', 'jpeg', 'webp'] },
          { name: 'All Files', extensions: ['*'] }
        ]
      : [
          {
            name: 'All Texture & Image Formats',
            extensions: ['png', 'jpg', 'jpeg', 'gif', 'tga', 'tif', 'tiff', 'exr', 'hdr', 'webp', 'bmp', 'svg']
          },
          { name: 'PNG / JPG / GIF / WEBP / BMP', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] },
          { name: 'TGA / TIFF / EXR / HDR', extensions: ['tga', 'tif', 'tiff', 'exr', 'hdr'] },
          { name: 'SVG Vector', extensions: ['svg'] },
          { name: 'All Files', extensions: ['*'] }
        ];

  const result = await dialog.showOpenDialog(mainWindow, {
    title: opts.title || 'Import Image / Texture',
    properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
    filters
  });
  if (result.canceled || !result.filePaths.length) return null;

  const loadOne = (filePath) => {
    const ext = path.extname(filePath).toLowerCase();
    const buffer = fs.readFileSync(filePath);
    return {
      name: path.basename(filePath),
      ext,
      bytes: new Uint8Array(buffer)
    };
  };

  if (multi) {
    return result.filePaths.map(loadOne);
  }
  return loadOne(result.filePaths[0]);
});

// IPC: Export PBR Texture Maps (supports binary PNG/JPG/WEBP/TGA/BMP/TIF/EXR + text scripts like Blender .py)
ipcMain.handle('dialog:exportTextures', async (_event, payload) => {
  const { files } = payload; // files: [{ filename, base64?, dataUrl?, text? }]
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Export Folder for PBR Textures',
    properties: ['openDirectory', 'createDirectory']
  });
  if (result.canceled || !result.filePaths.length) {
    return { canceled: true };
  }
  const dir = result.filePaths[0];
  const written = [];
  for (const file of files) {
    const outPath = path.join(dir, file.filename);
    if (typeof file.text === 'string') {
      fs.writeFileSync(outPath, file.text, 'utf-8');
    } else if (file.base64) {
      fs.writeFileSync(outPath, Buffer.from(file.base64, 'base64'));
    } else if (file.dataUrl) {
      const b64 = file.dataUrl.replace(/^data:[^;]+;base64,/, '');
      fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));
    }
    written.push(outPath);
  }
  return { canceled: false, dir, count: written.length, written };
});

// IPC: Export 3D Mesh (+ optional sidecar .mtl / texture files / .blend via Blender bridge)
ipcMain.handle('dialog:exportMesh', async (_event, payload) => {
  const { suggestedName, ext, primaryBase64, primaryText, sidecarFiles = [], convertToBlend = false } = payload;
  const cleanExt = ext.replace(/^\./, '').toLowerCase();
  const result = await dialog.showSaveDialog(mainWindow, {
    title: `Export 3D Mesh (.${cleanExt.toUpperCase()})`,
    defaultPath: suggestedName || `Strata_Asset.${cleanExt}`,
    filters: [{ name: `${cleanExt.toUpperCase()} 3D File`, extensions: [cleanExt] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };

  const outPath = result.filePath;
  const outDir = path.dirname(outPath);

  if (convertToBlend) {
    const blender = findBlenderExecutable();
    if (!blender) {
      return {
        canceled: false,
        error:
          'Direct .blend export requires Blender installed on this PC. Export as .GLB, .USDZ, .OBJ+.MTL, or .DAE instead—they open directly in Blender with PBR textures!'
      };
    }
    const tmpGlb = path.join(os.tmpdir(), `strata_blend_export_${Date.now()}.glb`);
    fs.writeFileSync(tmpGlb, Buffer.from(primaryBase64, 'base64'));
    try {
      const py = `import bpy; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=r'${tmpGlb.replace(/'/g, "\\'")}'); bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=r'${outPath.replace(/'/g, "\\'")}')`;
      execFileSync(blender, ['--background', '--python-expr', py], {
        stdio: 'ignore',
        timeout: 45000
      });
      fs.unlinkSync(tmpGlb);
      return { canceled: false, filePath: outPath, count: 1 };
    } catch (err) {
      try { fs.unlinkSync(tmpGlb); } catch {}
      return { canceled: false, error: `Blender .blend export failed: ${err.message}` };
    }
  }

  if (typeof primaryText === 'string') {
    fs.writeFileSync(outPath, primaryText, 'utf-8');
  } else if (primaryBase64) {
    fs.writeFileSync(outPath, Buffer.from(primaryBase64, 'base64'));
  }

  let count = 1;
  for (const sc of sidecarFiles) {
    const scPath = path.join(outDir, sc.filename);
    if (typeof sc.text === 'string') {
      fs.writeFileSync(scPath, sc.text, 'utf-8');
    } else if (sc.base64) {
      fs.writeFileSync(scPath, Buffer.from(sc.base64, 'base64'));
    }
    count++;
  }

  return { canceled: false, filePath: outPath, count };
});

// IPC: Save Animated 360° Turntable GIF (.gif)
ipcMain.handle('dialog:saveGif', async (_event, { bytes, suggestedName }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export Animated Turntable GIF',
    defaultPath: suggestedName || 'Strata_Turntable.gif',
    filters: [{ name: 'Animated GIF Image', extensions: ['gif'] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  fs.writeFileSync(result.filePath, Buffer.from(bytes));
  return { canceled: false, filePath: result.filePath };
});

// IPC: Save Project (.strata)
ipcMain.handle('dialog:saveProject', async (_event, { jsonString, suggestedName }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Strata Project',
    defaultPath: suggestedName || 'Untitled.strata',
    filters: [{ name: 'Strata Project', extensions: ['strata', 'mfp'] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  fs.writeFileSync(result.filePath, jsonString, 'utf-8');
  return { canceled: false, filePath: result.filePath };
});

// IPC: Open Project (.strata)
ipcMain.handle('dialog:openProject', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Strata Project',
    properties: ['openFile'],
    filters: [{ name: 'Strata Project', extensions: ['strata', 'mfp'] }]
  });
  if (result.canceled || !result.filePaths.length) return { canceled: true };
  const filePath = result.filePaths[0];
  const content = fs.readFileSync(filePath, 'utf-8');
  return { canceled: false, filePath, name: path.basename(filePath), content };
});
