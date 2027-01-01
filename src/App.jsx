import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Paintbrush,
  Eraser,
  PaintBucket,
  Pipette,
  FlipHorizontal2,
  Undo2,
  Redo2,
  Upload,
  Download,
  Save,
  FolderOpen,
  FilePlus2,
  Grid,
  Maximize2,
  Columns2,
  Box,
  Layers,
  ChevronDown,
  ChevronUp,
  RotateCcw
} from 'lucide-react';
import { TextureEngine } from './engine/TextureEngine.js';
import {
  createStarterMeshParts,
  loadCustomMeshFromBuffer,
  mergeVisiblePartsGeometry,
  bakeMeshMaps
} from './engine/MeshManager.js';
import { decodeImageFile } from './engine/ImageCodec.js';
import { registerCustomBrushAlpha } from './engine/ProceduralTextures.js';
import { registerCustomEnvironment } from './engine/EnvironmentFactory.js';
import Viewport3D from './components/Viewport3D.jsx';
import Viewport2D from './components/Viewport2D.jsx';
import LayerStackPanel from './components/LayerStackPanel.jsx';
import PropertiesPanel from './components/PropertiesPanel.jsx';
import AssetShelf from './components/AssetShelf.jsx';
import ExportModal from './components/ExportModal.jsx';

const SOLO_CHANNELS = ['color', 'roughness', 'metallic', 'height', 'normal', 'ao', 'curvature', 'mask'];

const INITIAL_BRUSH = {
  size: 30,
  flow: 0.85,
  opacity: 1.0,
  hardness: 0.45,
  spacing: 0.16,
  angle: 0,
  jitter: 0,
  alpha: 'softRound',
  baseColor: '#e0a519',
  roughness: 0.35,
  metallic: 0.15,
  height: 0.65,
  maskValue: 1.0,
  channels: {
    color: true,
    roughness: true,
    metallic: true,
    height: true
  }
};

export default function App() {
  const engine = useMemo(() => new TextureEngine(1024), []);
  const fileInputRef = useRef(null);

  const [layers, setLayers] = useState(() => engine.getLayersMetadata());
  const [activeLayerId, setActiveLayerId] = useState(() => {
    const meta = engine.getLayersMetadata();
    return meta[meta.length - 1]?.id || null;
  });
  const [editTarget, setEditTarget] = useState('layer'); // 'layer' | 'mask'

  const [activeTool, setActiveTool] = useState('brush'); // 'brush' | 'eraser' | 'fill' | 'picker'
  const [brush, setBrush] = useState(INITIAL_BRUSH);
  const [symmetryX, setSymmetryX] = useState(false);

  const [layoutMode, setLayoutMode] = useState('split'); // 'split' | '3d' | '2d'
  const [displayChannel, setDisplayChannel] = useState('material');
  const [showWireframe, setShowWireframe] = useState(false);
  const [showUVWireframe, setShowUVWireframe] = useState(true);
  const [showEnvBackground, setShowEnvBackground] = useState(true);
  const [envPreset, setEnvPreset] = useState('studio');
  const [envRotation, setEnvRotation] = useState(35);
  const [envExposure, setEnvExposure] = useState(1.15);
  const [resolution, setResolution] = useState(1024);
  const [normalStrength, setNormalStrength] = useState(2.4);

  const [activeMeshId, setActiveMeshId] = useState('shader-orb');
  const [meshName, setMeshName] = useState('Shader_Orb');
  const [meshParts, setMeshParts] = useState([]);
  const [bakedMaps, setBakedMaps] = useState(null);

  const [shelfOpen, setShelfOpen] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportTab, setExportTab] = useState('textures');
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const [customAlphas, setCustomAlphas] = useState([]);
  const [customEnvs, setCustomEnvs] = useState([]);
  const [importedImages, setImportedImages] = useState([]);
  const [inspectorTab, setInspectorTab] = useState('properties');
  const [resetCameraSignal, setResetCameraSignal] = useState(0);
  const [toast, setToast] = useState('Welcome to Strata — paint directly on the 3D mesh or 2D UV view.');
  const [banner, setBanner] = useState(null); // { type: 'info' | 'ok' | 'err', text: string }
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const bannerTimerRef = useRef(null);

  const showToast = useCallback((msg, type = 'info') => {
    setToast(msg);
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    if (type === 'err' || type === 'ok' || type === 'loading') {
      setBanner({ type, text: msg });
      if (type === 'ok') {
        bannerTimerRef.current = setTimeout(() => setBanner(null), 5000);
      }
    }
  }, []);

  const syncLayers = useCallback(() => {
    const meta = engine.getLayersMetadata();
    setLayers(meta);
    return meta;
  }, [engine]);

  const bakeForParts = useCallback(
    (parts) => {
      const merged = mergeVisiblePartsGeometry(parts);
      if (!merged) {
        setBakedMaps(null);
        engine.setBakedMaps({});
        return;
      }
      const baked = bakeMeshMaps(merged, 512);
      merged.dispose();
      setBakedMaps(baked);
      engine.setBakedMaps(baked);
    },
    [engine]
  );

  // Load starter mesh parts & bake mesh maps
  const loadStarterMesh = useCallback(
    (meshId) => {
      const parts = createStarterMeshParts(meshId);
      setActiveMeshId(meshId);
      setMeshName(meshId.replace(/-/g, '_'));
      setMeshParts((prev) => {
        prev.forEach((p) => p.geometry && p.geometry.dispose());
        return parts;
      });
      bakeForParts(parts);
      setResetCameraSignal((n) => n + 1);
      showToast(`Loaded "${meshId}" (${parts.length} part${parts.length > 1 ? 's' : ''}) & baked Curvature / AO maps.`);
    },
    [bakeForParts, showToast]
  );

  useEffect(() => {
    loadStarterMesh('shader-orb');
  }, [loadStarterMesh]);

  // Unified helper to parse & display any imported 3D mesh ArrayBuffer (replace OR append)
  const applyImportedMeshBuffer = useCallback(
    async (name, ext, arrayBuffer, filePath = null, appendMode = false) => {
      showToast(`Importing "${name}"...`, 'loading');
      await new Promise((r) => setTimeout(r, 20));
      try {
        let loaded;
        try {
          loaded = await loadCustomMeshFromBuffer(name, ext, arrayBuffer);
        } catch (primaryErr) {
          if (filePath && window.materialForgeAPI?.convertMeshViaBlender) {
            showToast(`Converting "${name}" via Blender bridge...`, 'loading');
            const conv = await window.materialForgeAPI.convertMeshViaBlender({ filePath, ext });
            if (conv && conv.bytes) {
              const u8 = conv.bytes instanceof Uint8Array ? conv.bytes : new Uint8Array(conv.bytes);
              const glbBuf = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
              loaded = await loadCustomMeshFromBuffer(name, '.glb', glbBuf);
            } else {
              throw primaryErr;
            }
          } else {
            throw primaryErr;
          }
        }
        if (loaded.geometry) loaded.geometry.dispose();
        const incomingParts = loaded.parts || [];

        if (appendMode) {
          setMeshParts((prev) => {
            const combined = [...prev, ...incomingParts];
            bakeForParts(combined);
            return combined;
          });
          setActiveMeshId('custom');
          const tris = incomingParts.reduce((s, p) => s + p.triCount, 0);
          showToast(
            `Added "${loaded.name}" (${incomingParts.length} part${incomingParts.length > 1 ? 's' : ''}, ${tris.toLocaleString()} tris) to scene.`,
            'ok'
          );
        } else {
          setMeshParts((prev) => {
            prev.forEach((p) => p.geometry && p.geometry.dispose());
            return incomingParts;
          });
          setActiveMeshId('custom');
          setMeshName(loaded.name);
          bakeForParts(incomingParts);
          setResetCameraSignal((n) => n + 1);
          const tris = incomingParts.reduce((s, p) => s + p.triCount, 0);
          showToast(
            `Loaded "${loaded.name}" (${incomingParts.length} part${incomingParts.length > 1 ? 's' : ''}, ${tris.toLocaleString()} tris) — ready to paint!`,
            'ok'
          );
        }
      } catch (err) {
        console.error('Mesh import error:', err);
        showToast(`Failed to import "${name}": ${err.message || err}`, 'err');
      }
    },
    [bakeForParts, showToast]
  );

  // Import custom 3D mesh (replace or append)
  const handleImportMesh = useCallback(
    async (appendMode = false) => {
      setImportMenuOpen(false);
      try {
        if (window.materialForgeAPI?.openMesh) {
          const res = await window.materialForgeAPI.openMesh();
          if (!res) return;
          if (res.error) {
            showToast(res.error, 'err');
            return;
          }
          let arrayBuffer;
          if (res.bytes) {
            const u8 = res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array(res.bytes);
            arrayBuffer = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
          } else if (res.data) {
            const binStr = atob(res.data);
            const bytes = new Uint8Array(binStr.length);
            for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
            arrayBuffer = bytes.buffer;
          } else {
            throw new Error('Empty file buffer returned from disk.');
          }
          await applyImportedMeshBuffer(res.name, res.ext, arrayBuffer, res.filePath || null, appendMode);
        } else {
          fileInputRef.current?.click();
        }
      } catch (err) {
        console.error('Import dialog error:', err);
        showToast(`Mesh import failed: ${err.message}`, 'err');
      }
    },
    [applyImportedMeshBuffer, showToast]
  );

  // Mesh Visibility & Removal Controls
  const handleToggleMeshPartVisible = useCallback((id) => {
    setMeshParts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, visible: !p.visible } : p))
    );
  }, []);

  const handleSoloMeshPart = useCallback((id) => {
    setMeshParts((prev) => {
      const visibleCount = prev.filter((p) => p.visible).length;
      const target = prev.find((p) => p.id === id);
      const alreadySoloed = prev.length > 1 && target?.visible && visibleCount === 1;
      if (alreadySoloed) {
        return prev.map((p) => ({ ...p, visible: true }));
      }
      return prev.map((p) => ({ ...p, visible: p.id === id }));
    });
  }, []);

  const handleRemoveMeshPart = useCallback(
    (id) => {
      setMeshParts((prev) => {
        const target = prev.find((p) => p.id === id);
        if (target?.geometry) target.geometry.dispose();
        const next = prev.filter((p) => p.id !== id);
        bakeForParts(next);
        if (next.length === 0) setMeshName('Empty Scene');
        return next;
      });
      showToast('Removed mesh part from scene.');
    },
    [bakeForParts, showToast]
  );

  const handleShowAllMeshes = useCallback(() => {
    setMeshParts((prev) => prev.map((p) => ({ ...p, visible: true })));
    showToast('All meshes visible.');
  }, [showToast]);

  const handleHideAllMeshes = useCallback(() => {
    setMeshParts((prev) => prev.map((p) => ({ ...p, visible: false })));
    showToast('All meshes hidden.');
  }, [showToast]);

  const handleClearAllMeshes = useCallback(() => {
    setMeshParts((prev) => {
      prev.forEach((p) => p.geometry && p.geometry.dispose());
      return [];
    });
    setBakedMaps(null);
    engine.setBakedMaps({});
    setMeshName('Empty Scene');
    showToast('Cleared all meshes from scene.');
  }, [engine, showToast]);

  const handleBrowserFileMesh = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    await applyImportedMeshBuffer(file.name, ext, buf);
    e.target.value = '';
  };

  // Create a compact 128px preview thumbnail so storing 4K/8K images stays super lightweight in UI
  const makeThumbnailUrl = (srcCanvas) => {
    const thumb = document.createElement('canvas');
    const maxDim = 128;
    const scale = Math.min(1, maxDim / Math.max(srcCanvas.width, srcCanvas.height, 1));
    thumb.width = Math.max(1, Math.round(srcCanvas.width * scale));
    thumb.height = Math.max(1, Math.round(srcCanvas.height * scale));
    const ctx = thumb.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(srcCanvas, 0, 0, thumb.width, thumb.height);
    return thumb.toDataURL('image/png');
  };

  const registerImportedImage = useCallback((decoded) => {
    const entry = {
      id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: decoded.name,
      width: decoded.width,
      height: decoded.height,
      canvas: decoded.canvas,
      frames: decoded.frames || null,
      activeFrame: 0,
      hdrTexture: decoded.hdrTexture || null,
      isHDR: Boolean(decoded.hdrTexture),
      preview: makeThumbnailUrl(decoded.canvas)
    };
    setImportedImages((prev) => [entry, ...prev]);
    return entry;
  }, []);

  const handleSelectGifFrame = useCallback((imgId, frameIdx) => {
    setImportedImages((prev) =>
      prev.map((im) => {
        if (im.id !== imgId || !im.frames || !im.frames[frameIdx]) return im;
        const fc = im.frames[frameIdx];
        return {
          ...im,
          activeFrame: frameIdx,
          canvas: fc,
          preview: makeThumbnailUrl(fc)
        };
      })
    );
  }, []);

  const decodeIpcPayload = async (item) => {
    let arrayBuffer;
    if (item.bytes) {
      const u8 = item.bytes instanceof Uint8Array ? item.bytes : new Uint8Array(item.bytes);
      arrayBuffer = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
    } else if (item.data) {
      const binStr = atob(item.data);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
      arrayBuffer = bytes.buffer;
    } else {
      throw new Error('Empty image buffer.');
    }
    return decodeImageFile(item.name, item.ext, arrayBuffer);
  };

  // Drag & Drop 3D meshes AND image textures (up to 8K) directly onto Strata window
  const handleDragOver = (e) => {
    e.preventDefault();
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDragLeave = (e) => {
    if (e.currentTarget === e.target) setIsDraggingFile(false);
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length === 0) return;

    const meshExts = new Set([
      '.fbx', '.obj', '.glb', '.gltf', '.dae', '.stl', '.ply', '.usdz', '.usd', '.usda', '.usdc', '.abc', '.3ds', '.3mf', '.wrl', '.amf', '.svg'
    ]);
    const imgExts = new Set([
      '.png', '.jpg', '.jpeg', '.gif', '.tga', '.tif', '.tiff', '.exr', '.hdr', '.webp', '.bmp'
    ]);

    let addedImgs = 0;
    for (const file of files) {
      const dotIdx = file.name.lastIndexOf('.');
      if (dotIdx === -1) continue;
      const ext = file.name.slice(dotIdx).toLowerCase();
      if (imgExts.has(ext)) {
        try {
          showToast(`Importing image "${file.name}"...`, 'loading');
          const buf = await file.arrayBuffer();
          const decoded = await decodeImageFile(file.name, ext, buf);
          registerImportedImage(decoded);
          addedImgs++;
        } catch (err) {
          showToast(`Failed to import "${file.name}": ${err.message}`, 'err');
        }
      } else if (meshExts.has(ext)) {
        const buf = await file.arrayBuffer();
        await applyImportedMeshBuffer(file.name, ext, buf);
        return;
      }
    }

    if (addedImgs > 0) {
      setInspectorTab('images');
      showToast(`Imported ${addedImgs} image(s) into the Imported Images panel.`, 'ok');
    } else {
      showToast(`Unsupported dropped file format.`, 'err');
    }
  };

  // Helper to decode a single image picked from Electron dialog (and register into Imported Images panel!)
  const pickAndDecodeImage = useCallback(async (opts) => {
    if (!window.materialForgeAPI?.openImage) {
      showToast('Image file dialog is available in the Strata desktop app.');
      return null;
    }
    const res = await window.materialForgeAPI.openImage(opts);
    if (!res) return null;
    const decoded = await decodeIpcPayload(res);
    registerImportedImage(decoded);
    return decoded;
  }, [registerImportedImage, showToast]);

  // Multi-file import straight into the Imported Images panel
  const handleImportImagesToPanel = useCallback(async () => {
    setImportMenuOpen(false);
    try {
      if (!window.materialForgeAPI?.openImage) {
        showToast('Image file dialog is available in the Strata desktop app.');
        return;
      }
      const list = await window.materialForgeAPI.openImage({
        mode: 'image',
        multi: true,
        title: 'Import Images / Textures (Select one or multiple — up to 8K)'
      });
      if (!list || list.length === 0) return;
      showToast(`Importing ${list.length} image(s)...`, 'loading');
      await new Promise((r) => setTimeout(r, 20));
      let count = 0;
      for (const item of list) {
        const decoded = await decodeIpcPayload(item);
        registerImportedImage(decoded);
        count++;
      }
      setInspectorTab('images');
      showToast(`Added ${count} image(s) to the Imported Images panel.`, 'ok');
    } catch (err) {
      showToast(`Image import failed: ${err.message}`, 'err');
    }
  }, [registerImportedImage, showToast]);

  // Reuse actions from Imported Images panel
  const handleUseImportedImageAsLayer = useCallback(
    (item, channel = 'color') => {
      const id = engine.addImageLayer(
        `${item.name.replace(/\.[^.]+$/, '')} (${channel})`,
        item.canvas,
        channel
      );
      syncLayers();
      setActiveLayerId(id);
      setEditTarget('layer');
      showToast(`Applied "${item.name}" (${item.width}×${item.height}) to ${channel} layer.`, 'ok');
    },
    [engine, syncLayers, showToast]
  );

  const handleUseImportedImageAsMask = useCallback(
    (item) => {
      if (!activeLayerId) {
        showToast('Select a layer first to apply a mask image.', 'err');
        return;
      }
      engine.applyImageAsMask(activeLayerId, item.canvas);
      syncLayers();
      setEditTarget('mask');
      showToast(`Applied "${item.name}" into active layer mask.`, 'ok');
    },
    [activeLayerId, engine, syncLayers, showToast]
  );

  const handleUseImportedImageAsAlpha = useCallback(
    (item) => {
      const id = `custom_alpha_${item.id}`;
      const preview = registerCustomBrushAlpha(id, item.canvas);
      const cleanName = item.name.replace(/\.[^.]+$/, '');
      setCustomAlphas((prev) =>
        prev.some((a) => a.id === id) ? prev : [{ id, name: cleanName, preview }, ...prev]
      );
      setBrush((b) => ({ ...b, alpha: id }));
      setActiveTool('brush');
      showToast(`Loaded "${cleanName}" as active Brush Alpha.`, 'ok');
    },
    [showToast]
  );

  const handleUseImportedImageAsHDRI = useCallback(
    (item) => {
      const id = `custom_env_${item.id}`;
      const cleanName = item.name.replace(/\.[^.]+$/, '');
      registerCustomEnvironment(id, {
        name: cleanName,
        canvas: item.canvas,
        hdrTexture: item.hdrTexture
      });
      setCustomEnvs((prev) =>
        prev.some((e) => e.id === id) ? prev : [{ id, name: cleanName, preview: item.preview }, ...prev]
      );
      setEnvPreset(id);
      showToast(`Activated "${cleanName}" as 3D HDRI Environment.`, 'ok');
    },
    [showToast]
  );

  const handleRemoveImportedImage = useCallback((id) => {
    setImportedImages((prev) => prev.filter((im) => im.id !== id));
  }, []);

  const handleImportImageAsLayer = useCallback(
    async (channel = 'color') => {
      setImportMenuOpen(false);
      try {
        const decoded = await pickAndDecodeImage({
          mode: 'image',
          title: `Import Texture into ${channel.toUpperCase()} Layer`
        });
        if (!decoded) return;
        const id = engine.addImageLayer(
          `${decoded.name.replace(/\.[^.]+$/, '')} (${channel})`,
          decoded.canvas,
          channel
        );
        syncLayers();
        setActiveLayerId(id);
        setEditTarget('layer');
        showToast(`Imported "${decoded.name}" (${decoded.width}×${decoded.height}) as ${channel} layer.`);
      } catch (err) {
        showToast(`Texture import failed: ${err.message}`);
      }
    },
    [pickAndDecodeImage, engine, syncLayers, showToast]
  );

  const handleImportImageAsMask = useCallback(async () => {
    setImportMenuOpen(false);
    if (!activeLayerId) {
      showToast('Select a layer first to import a mask image.');
      return;
    }
    try {
      const decoded = await pickAndDecodeImage({
        mode: 'image',
        title: 'Import Image as Active Layer Mask'
      });
      if (!decoded) return;
      engine.applyImageAsMask(activeLayerId, decoded.canvas);
      syncLayers();
      setEditTarget('mask');
      showToast(`Imported "${decoded.name}" into active layer mask.`);
    } catch (err) {
      showToast(`Mask import failed: ${err.message}`);
    }
  }, [activeLayerId, pickAndDecodeImage, engine, syncLayers, showToast]);

  const handleImportBrushAlpha = useCallback(async () => {
    setImportMenuOpen(false);
    try {
      const decoded = await pickAndDecodeImage({
        mode: 'alpha',
        title: 'Import Custom Brush Alpha (PNG / TGA / TIFF / SVG / JPG)'
      });
      if (!decoded) return;
      const id = `custom_alpha_${Date.now()}`;
      const preview = registerCustomBrushAlpha(id, decoded.canvas);
      const cleanName = decoded.name.replace(/\.[^.]+$/, '');
      setCustomAlphas((prev) => [{ id, name: cleanName, preview }, ...prev]);
      setBrush((b) => ({ ...b, alpha: id }));
      setActiveTool('brush');
      showToast(`Loaded custom brush alpha "${cleanName}".`);
    } catch (err) {
      showToast(`Brush alpha import failed: ${err.message}`);
    }
  }, [pickAndDecodeImage, showToast]);

  const handleImportHDRI = useCallback(async () => {
    setImportMenuOpen(false);
    try {
      const decoded = await pickAndDecodeImage({
        mode: 'hdri',
        title: 'Import Custom HDRI Environment (.HDR / .EXR / .PNG / .JPG)'
      });
      if (!decoded) return;
      const id = `custom_env_${Date.now()}`;
      const cleanName = decoded.name.replace(/\.[^.]+$/, '');
      registerCustomEnvironment(id, {
        name: cleanName,
        canvas: decoded.canvas,
        hdrTexture: decoded.hdrTexture
      });
      const preview = decoded.canvas.toDataURL('image/jpeg', 0.75);
      setCustomEnvs((prev) => [{ id, name: cleanName, preview }, ...prev]);
      setEnvPreset(id);
      showToast(`Loaded custom HDRI environment "${cleanName}".`);
    } catch (err) {
      showToast(`HDRI import failed: ${err.message}`);
    }
  }, [pickAndDecodeImage, showToast]);

  // New / Save / Open Project (.mfp)
  const handleNewProject = () => {
    engine.initDefaultStack();
    const meta = syncLayers();
    setActiveLayerId(meta[meta.length - 1]?.id || null);
    setEditTarget('layer');
    showToast('Created new project with Base Fill + Paint Layer.');
  };

  const handleSaveProject = useCallback(async () => {
    try {
      const jsonString = engine.exportProjectJSON({ activeMeshId, meshName });
      if (window.materialForgeAPI?.saveProject) {
        const res = await window.materialForgeAPI.saveProject({
          jsonString,
          suggestedName: `${meshName.replace(/\.[^.]+$/, '')}.strata`
        });
        if (!res.canceled) {
          showToast(`Project saved to ${res.filePath}`);
        }
      } else {
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${meshName.replace(/\.[^.]+$/, '')}.strata`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Project downloaded as .strata file.');
      }
    } catch (err) {
      showToast(`Save failed: ${err.message}`);
    }
  }, [engine, activeMeshId, meshName, showToast]);

  const handleOpenProject = useCallback(async () => {
    try {
      if (!window.materialForgeAPI?.openProject) {
        showToast('Open Project dialog is available in the desktop app.');
        return;
      }
      const res = await window.materialForgeAPI.openProject();
      if (res.canceled) return;
      const meshMeta = await engine.importProjectJSON(res.content);
      setResolution(engine.resolution);
      setNormalStrength(engine.normalStrength);
      const meta = syncLayers();
      setActiveLayerId(meta[meta.length - 1]?.id || null);
      setEditTarget('layer');
      if (meshMeta?.activeMeshId && meshMeta.activeMeshId !== 'custom') {
        loadStarterMesh(meshMeta.activeMeshId);
      }
      showToast(`Opened project "${res.name}" (${meta.length} layers).`);
    } catch (err) {
      showToast(`Open failed: ${err.message}`);
    }
  }, [engine, syncLayers, loadStarterMesh, showToast]);

  // Undo / Redo
  const handleUndo = useCallback(() => {
    if (engine.undo()) {
      const meta = syncLayers();
      if (!meta.some((l) => l.id === activeLayerId)) {
        setActiveLayerId(meta[meta.length - 1]?.id || null);
      }
      showToast('Undo');
    }
  }, [engine, syncLayers, activeLayerId, showToast]);

  const handleRedo = useCallback(() => {
    if (engine.redo()) {
      syncLayers();
      showToast('Redo');
    }
  }, [engine, syncLayers, showToast]);

  // Layer actions
  const handleAddPaintLayer = () => {
    const id = engine.addPaintLayer();
    syncLayers();
    setActiveLayerId(id);
    setEditTarget('layer');
    setActiveTool('brush');
  };

  const handleAddFillLayer = (preset = {}) => {
    const id = engine.addFillLayer(preset);
    syncLayers();
    setActiveLayerId(id);
    setEditTarget('layer');
  };

  const handleDeleteLayer = useCallback(
    (id) => {
      const target = engine.getLayer(id);
      if (engine.deleteLayer(id)) {
        const meta = syncLayers();
        setActiveLayerId((prev) =>
          prev === id ? meta[meta.length - 1]?.id || null : prev
        );
        setEditTarget('layer');
        showToast(`Deleted "${target?.name || 'layer'}" (Ctrl+Z to undo).`);
      }
    },
    [engine, syncLayers, showToast]
  );

  const handleDuplicateLayer = (id) => {
    const newId = engine.duplicateLayer(id);
    if (newId) {
      syncLayers();
      setActiveLayerId(newId);
    }
  };

  const handleMoveLayer = (id, dir) => {
    if (engine.moveLayer(id, dir)) {
      syncLayers();
    }
  };

  const handleUpdateLayer = (id, patch) => {
    engine.updateLayer(id, patch, false);
    syncLayers();
  };

  const handleAddMask = (id, mode) => {
    engine.addMaskToLayer(id, mode);
    syncLayers();
    setActiveLayerId(id);
    setEditTarget('mask');
    setBrush((b) => ({ ...b, maskValue: mode === 'black' ? 1.0 : 0.0 }));
    showToast(`Added ${mode} mask — paint with White to reveal, Black to hide.`);
  };

  const handleRemoveMask = (id) => {
    engine.removeMaskFromLayer(id);
    syncLayers();
    setEditTarget('layer');
  };

  const handleInvertMask = (id) => {
    engine.invertLayerMask(id);
    syncLayers();
  };

  const handleApplyMaskGenerator = (id, genConfig) => {
    engine.applyMaskGenerator(id, genConfig);
    syncLayers();
  };

  // Shelf handlers
  const handleApplyMaterialToBrush = (mat) => {
    setBrush((b) => ({
      ...b,
      baseColor: mat.baseColor,
      roughness: mat.roughness,
      metallic: mat.metallic,
      height: mat.height ?? 0.5
    }));
    setActiveTool('brush');
    showToast(`Loaded "${mat.name}" into active Paint Brush.`);
  };

  const handleAddMaterialAsFill = (mat) => {
    const id = engine.addFillLayer({
      name: mat.name,
      baseColor: mat.baseColor,
      secondaryColor: mat.secondaryColor,
      roughness: mat.roughness,
      metallic: mat.metallic,
      height: mat.height ?? 0.5,
      fillPattern: mat.fillPattern || 'solid',
      uvScale: mat.uvScale ?? 4,
      patternIntensity: mat.patternIntensity ?? 0.65
    });
    syncLayers();
    setActiveLayerId(id);
    setEditTarget('layer');
    showToast(`Added Fill Layer "${mat.name}".`);
  };

  const handleApplySmartMaterial = (sm) => {
    const topId = engine.addSmartMaterial(sm);
    syncLayers();
    setActiveLayerId(topId);
    setEditTarget('layer');
    showToast(`Applied Smart Material "${sm.name}" (${sm.layers.length} procedural layers).`);
  };

  const handleSelectBrushPreset = (preset) => {
    setBrush((b) => ({
      ...b,
      alpha: preset.alpha,
      size: preset.size,
      hardness: preset.hardness,
      flow: preset.flow,
      spacing: preset.spacing,
      jitter: preset.jitter
    }));
    setActiveTool('brush');
    showToast(`Brush preset: ${preset.name}`);
  };

  const handlePickMaterial = useCallback(
    (sampled) => {
      setBrush((b) => ({
        ...b,
        baseColor: sampled.baseColor,
        roughness: sampled.roughness,
        metallic: sampled.metallic,
        height: sampled.height
      }));
      setActiveTool('brush');
      showToast(
        `Sampled ${sampled.baseColor.toUpperCase()} | Rough ${sampled.roughness} | Metal ${sampled.metallic}`
      );
    },
    [showToast]
  );

  // Global keyboard shortcuts (matching Substance Painter muscle memory!)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') {
        return;
      }

      const key = e.key.toLowerCase();

      if (e.ctrlKey || e.metaKey) {
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
        } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
          e.preventDefault();
          handleRedo();
        } else if (key === 's') {
          e.preventDefault();
          handleSaveProject();
        } else if (key === 'e' && e.shiftKey) {
          e.preventDefault();
          setExportOpen(true);
        }
        return;
      }

      if (key === 'b') setActiveTool('brush');
      else if (key === 'e') setActiveTool('eraser');
      else if (key === 'g') setActiveTool('fill');
      else if (key === 'p') setActiveTool('picker');
      else if (key === 'l') setSymmetryX((s) => !s);
      else if (key === 'f') setResetCameraSignal((n) => n + 1);
      else if (key === 'm') setDisplayChannel('material');
      else if (key === 'c') {
        setDisplayChannel((prev) => {
          const idx = SOLO_CHANNELS.indexOf(prev);
          return SOLO_CHANNELS[(idx + 1) % SOLO_CHANNELS.length];
        });
      } else if (key === '[') {
        setBrush((b) => ({ ...b, size: Math.max(2, Math.round(b.size * 0.84)) }));
      } else if (key === ']') {
        setBrush((b) => ({ ...b, size: Math.min(180, Math.round(b.size * 1.18 + 1)) }));
      } else if (key === 'x' && editTarget === 'mask') {
        setBrush((b) => ({ ...b, maskValue: (b.maskValue ?? 1) > 0.5 ? 0 : 1 }));
      } else if (e.key === 'Delete' && activeLayerId) {
        e.preventDefault();
        handleDeleteLayer(activeLayerId);
      } else if (e.key === 'F1') {
        e.preventDefault();
        setLayoutMode('split');
      } else if (e.key === 'F2') {
        e.preventDefault();
        setLayoutMode('3d');
      } else if (e.key === 'F3') {
        e.preventDefault();
        setLayoutMode('2d');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleSaveProject, handleDeleteLayer, activeLayerId, editTarget]);

  const activeLayer = layers.find((l) => l.id === activeLayerId) || null;

  return (
    <div
      className="studio-root"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isDraggingFile && (
        <div className="drop-overlay">
          <div className="drop-overlay-box">
            Drop 3D Meshes (.FBX, .OBJ, .GLB, .DAE, .STL, .PLY, .USDZ) or Images (PNG, JPG, GIF, TGA, TIFF, EXR, HDR up to 8K)
          </div>
        </div>
      )}

      {banner && (
        <div className={`floating-banner type-${banner.type}`}>
          <span>{banner.text}</span>
          {banner.type !== 'loading' && (
            <button className="banner-close" onClick={() => setBanner(null)}>×</button>
          )}
        </div>
      )}
      {/* Hidden fallback file input when running outside Electron */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".fbx,.obj,.glb,.gltf,.dae,.stl,.ply,.usdz,.3ds,.3mf,.wrl,.amf,.svg"
        style={{ display: 'none' }}
        onChange={handleBrowserFileMesh}
      />

      {/* TOP MENU & CONTEXTUAL BAR */}
      <header className="top-bar">
        <div className="brand-cluster">
          <img className="brand-logo-img" src="./logo.png" alt="Strata" />
          <div className="brand-titles">
            <span className="brand-name">Strata</span>
            <span className="brand-mesh">{meshName}</span>
          </div>
        </div>

        <div className="top-actions">
          <button className="top-btn" onClick={handleNewProject} title="New Project">
            <FilePlus2 size={14} /> <span>New</span>
          </button>
          <button className="top-btn" onClick={handleOpenProject} title="Open Project (.strata)">
            <FolderOpen size={14} /> <span>Open</span>
          </button>
          <button className="top-btn" onClick={handleSaveProject} title="Save Project (Ctrl+S)">
            <Save size={14} /> <span>Save</span>
          </button>
          <div className="top-sep" />
          <div className="dropdown-wrap">
            <button
              className="top-btn"
              onClick={() => setImportMenuOpen((o) => !o)}
              title="Import 3D Meshes, Textures, Alphas, Masks, or HDRIs"
            >
              <Upload size={14} /> <span>Import</span> <ChevronDown size={11} />
            </button>
            {importMenuOpen && (
              <>
                <div className="dropdown-backdrop" onClick={() => setImportMenuOpen(false)} />
                <div className="dropdown-menu">
                  <button className="dropdown-item" onClick={() => handleImportMesh(false)}>
                    <strong>3D Mesh (Replace Scene)</strong>
                    <span>FBX, OBJ, GLB, GLTF, DAE, STL, PLY, USDZ, USD, ABC, 3DS, 3MF, WRL, AMF, SVG, BLEND</span>
                  </button>
                  <button className="dropdown-item" onClick={() => handleImportMesh(true)}>
                    <strong>Add 3D Mesh (Append to Scene)</strong>
                    <span>Keep current meshes and add another 3D model alongside them</span>
                  </button>
                  <div className="dropdown-sep" />
                  <button className="dropdown-item" onClick={handleImportImagesToPanel}>
                    <strong>Images → Imported Images Panel (Multi-select, up to 8K)</strong>
                    <span>Load textures into the Images panel to reuse on any channel, mask, alpha, or HDRI</span>
                  </button>
                  <button className="dropdown-item" onClick={() => handleImportImageAsLayer('color')}>
                    <strong>Image → Base Color Layer</strong>
                    <span>PNG, JPG, GIF, TGA, TIFF, EXR, HDR, WEBP, BMP, SVG</span>
                  </button>
                  <button className="dropdown-item" onClick={() => handleImportImageAsLayer('roughness')}>
                    <strong>Image → Roughness Layer</strong>
                    <span>Import grayscale roughness map</span>
                  </button>
                  <button className="dropdown-item" onClick={() => handleImportImageAsLayer('metallic')}>
                    <strong>Image → Metallic Layer</strong>
                    <span>Import grayscale metallic map</span>
                  </button>
                  <button className="dropdown-item" onClick={() => handleImportImageAsLayer('height')}>
                    <strong>Image → Height / Bump Layer</strong>
                    <span>Import displacement / bump map (auto-computes Normal)</span>
                  </button>
                  <button className="dropdown-item" onClick={handleImportImageAsMask}>
                    <strong>Image → Active Layer Mask</strong>
                    <span>Load grayscale image into selected layer mask</span>
                  </button>
                  <div className="dropdown-sep" />
                  <button className="dropdown-item" onClick={handleImportBrushAlpha}>
                    <strong>Custom Brush Alpha / Stencil</strong>
                    <span>PNG, TGA, TIFF, SVG, JPG brush stamp</span>
                  </button>
                  <button className="dropdown-item" onClick={handleImportHDRI}>
                    <strong>Custom HDRI Environment</strong>
                    <span>HDR, EXR, PNG, JPG 360° studio lighting</span>
                  </button>
                </div>
              </>
            )}
          </div>
          <button
            className="top-btn accent"
            onClick={() => { setExportTab('textures'); setExportOpen(true); }}
            title="Export PBR Textures or 3D Mesh (Ctrl+Shift+E)"
          >
            <Download size={14} /> <span>Export</span>
          </button>
        </div>

        <div className="top-center-controls">
          <button className="icon-btn" onClick={handleUndo} title="Undo (Ctrl+Z)">
            <Undo2 size={14} />
          </button>
          <button className="icon-btn" onClick={handleRedo} title="Redo (Ctrl+Y)">
            <Redo2 size={14} />
          </button>
          <div className="top-sep" />
          <div className="inline-brush-stat" title="Brush Size ([ / ])">
            <span>Size</span>
            <strong>{brush.size}px</strong>
          </div>
          <div className="inline-brush-stat" title="Brush Flow">
            <span>Flow</span>
            <strong>{Math.round(brush.flow * 100)}%</strong>
          </div>
          <button
            className={`pill-toggle ${symmetryX ? 'active' : ''}`}
            onClick={() => setSymmetryX((s) => !s)}
            title="Toggle X-Axis Symmetry (L)"
          >
            <FlipHorizontal2 size={13} /> <span>Sym X</span>
          </button>
        </div>

        <div className="top-right-controls">
          <select
            className="studio-select channel-select"
            value={displayChannel}
            onChange={(e) => setDisplayChannel(e.target.value)}
            title="Viewport Channel (M = Material, C = Cycle Solo Channels)"
          >
            <option value="material">Material (PBR)</option>
            <option value="color">Base Color</option>
            <option value="roughness">Roughness</option>
            <option value="metallic">Metallic</option>
            <option value="height">Height</option>
            <option value="normal">Normal</option>
            <option value="ao">Mesh AO</option>
            <option value="curvature">Mesh Curvature</option>
            <option value="mask">Active Mask</option>
          </select>

          <div className="layout-switch">
            <button
              className={`icon-btn ${layoutMode === 'split' ? 'active' : ''}`}
              onClick={() => setLayoutMode('split')}
              title="3D | 2D Split View (F1)"
            >
              <Columns2 size={14} />
            </button>
            <button
              className={`icon-btn ${layoutMode === '3d' ? 'active' : ''}`}
              onClick={() => setLayoutMode('3d')}
              title="3D Viewport Only (F2)"
            >
              <Box size={14} />
            </button>
            <button
              className={`icon-btn ${layoutMode === '2d' ? 'active' : ''}`}
              onClick={() => setLayoutMode('2d')}
              title="2D UV View Only (F3)"
            >
              <Maximize2 size={14} />
            </button>
          </div>

          <button
            className={`icon-btn ${showWireframe ? 'active' : ''}`}
            onClick={() => setShowWireframe((w) => !w)}
            title="Toggle 3D Wireframe"
          >
            <Grid size={14} />
          </button>
          <button
            className="icon-btn"
            onClick={() => setResetCameraSignal((n) => n + 1)}
            title="Frame / Reset 3D Camera (F)"
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </header>

      {/* MAIN STUDIO WORKSPACE */}
      <div className="workspace-main">
        {/* LEFT TOOL RAIL */}
        <aside className="tool-rail">
          <button
            className={`tool-btn ${activeTool === 'brush' ? 'active' : ''}`}
            onClick={() => setActiveTool('brush')}
            title="Paint Brush (B)"
          >
            <Paintbrush size={18} />
          </button>
          <button
            className={`tool-btn ${activeTool === 'eraser' ? 'active' : ''}`}
            onClick={() => setActiveTool('eraser')}
            title="Eraser (E)"
          >
            <Eraser size={18} />
          </button>
          <button
            className={`tool-btn ${activeTool === 'fill' ? 'active' : ''}`}
            onClick={() => setActiveTool('fill')}
            title="Flood Fill Layer (G)"
          >
            <PaintBucket size={18} />
          </button>
          <button
            className={`tool-btn ${activeTool === 'picker' ? 'active' : ''}`}
            onClick={() => setActiveTool('picker')}
            title="Material / Color Picker (P)"
          >
            <Pipette size={18} />
          </button>

          <div className="tool-rail-sep" />

          <button
            className={`tool-btn ${symmetryX ? 'active-sym' : ''}`}
            onClick={() => setSymmetryX((s) => !s)}
            title="Mirror Symmetry X (L)"
          >
            <FlipHorizontal2 size={18} />
          </button>

          <div className="tool-rail-spacer" />

          <div
            className="active-color-chip"
            style={{ backgroundColor: brush.baseColor }}
            title={`Active Brush Color: ${brush.baseColor}`}
          />
        </aside>

        {/* CENTER VIEWPORT + BOTTOM SHELF COLUMN */}
        <div className="center-column">
          <div className={`viewports-area mode-${layoutMode}`}>
            {layoutMode !== '2d' && (
              <Viewport3D
                engine={engine}
                meshParts={meshParts}
                meshName={meshName}
                bakedMaps={bakedMaps}
                activeTool={activeTool}
                brush={brush}
                activeLayerId={activeLayerId}
                editTarget={editTarget}
                displayChannel={displayChannel}
                showWireframe={showWireframe}
                showEnvBackground={showEnvBackground}
                envPreset={envPreset}
                envRotation={envRotation}
                envExposure={envExposure}
                onEnvRotationChange={setEnvRotation}
                symmetryX={symmetryX}
                onPickMaterial={handlePickMaterial}
                onStrokeEnd={syncLayers}
                onStatusHint={showToast}
                resetCameraSignal={resetCameraSignal}
                onShowAllMeshes={handleShowAllMeshes}
                onHideAllMeshes={handleHideAllMeshes}
                onClearAllMeshes={handleClearAllMeshes}
                onImportMesh={() => handleImportMesh(false)}
              />
            )}
            {layoutMode !== '3d' && (
              <Viewport2D
                engine={engine}
                bakedMaps={bakedMaps}
                activeTool={activeTool}
                brush={brush}
                activeLayerId={activeLayerId}
                editTarget={editTarget}
                displayChannel={displayChannel}
                showUVWireframe={showUVWireframe}
                onPickMaterial={handlePickMaterial}
                onStrokeEnd={syncLayers}
                onStatusHint={showToast}
              />
            )}
          </div>

          {/* COLLAPSIBLE BOTTOM ASSET SHELF */}
          <div className={`shelf-dock ${shelfOpen ? 'open' : 'collapsed'}`}>
            <div className="shelf-dock-header" onClick={() => setShelfOpen((o) => !o)}>
              <div className="shelf-dock-title">
                <Layers size={13} />
                <span>ASSETS SHELF</span>
              </div>
              <button className="icon-btn">
                {shelfOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
              </button>
            </div>
            {shelfOpen && (
              <AssetShelf
                onApplyMaterialToBrush={handleApplyMaterialToBrush}
                onAddMaterialAsFill={handleAddMaterialAsFill}
                onApplySmartMaterial={handleApplySmartMaterial}
                onSelectBrushPreset={handleSelectBrushPreset}
                activeBrushAlpha={brush.alpha}
                customAlphas={customAlphas}
                onImportBrushAlpha={handleImportBrushAlpha}
                envPreset={envPreset}
                customEnvs={customEnvs}
                onSelectEnv={setEnvPreset}
                onImportHDRI={handleImportHDRI}
                activeMeshId={activeMeshId}
                onSelectStarterMesh={loadStarterMesh}
                onImportMesh={() => handleImportMesh(false)}
                importedImages={importedImages}
                onImportImages={handleImportImagesToPanel}
                onUseImageAsLayer={handleUseImportedImageAsLayer}
                onOpenImagesPanel={() => setInspectorTab('images')}
              />
            )}
          </div>
        </div>

        {/* RIGHT STUDIO INSPECTOR DOCK (LAYERS + PROPERTIES) */}
        <aside className="right-dock">
          <LayerStackPanel
            layers={layers}
            activeLayerId={activeLayerId}
            editTarget={editTarget}
            onSelectLayer={(id, target) => {
              setActiveLayerId(id);
              setEditTarget(target);
            }}
            onAddPaintLayer={handleAddPaintLayer}
            onAddFillLayer={() => handleAddFillLayer()}
            onDeleteLayer={handleDeleteLayer}
            onDuplicateLayer={handleDuplicateLayer}
            onMoveLayer={handleMoveLayer}
            onUpdateLayer={handleUpdateLayer}
            onAddMask={handleAddMask}
            onRemoveMask={handleRemoveMask}
            onInvertMask={handleInvertMask}
          />

          <PropertiesPanel
            activeTool={activeTool}
            brush={brush}
            onBrushChange={setBrush}
            activeLayer={activeLayer}
            editTarget={editTarget}
            onUpdateLayer={handleUpdateLayer}
            onApplyMaskGenerator={handleApplyMaskGenerator}
            resolution={resolution}
            onResolutionChange={(r) => {
              if (r >= 4096) {
                showToast(`Resizing Texture Set to ${r} × ${r} (${r === 8192 ? '8K' : '4K'})...`, 'loading');
                setTimeout(() => {
                  setResolution(r);
                  engine.setResolution(r);
                  showToast(`Texture Set resolution switched to ${r} × ${r}px (${r === 8192 ? '8K' : '4K'}).`, 'ok');
                }, 30);
              } else {
                setResolution(r);
                engine.setResolution(r);
                showToast(`Texture Set resolution switched to ${r} × ${r}px.`);
              }
            }}
            normalStrength={normalStrength}
            onNormalStrengthChange={(v) => {
              setNormalStrength(v);
              engine.setNormalStrength(v);
            }}
            envPreset={envPreset}
            onEnvPresetChange={setEnvPreset}
            envRotation={envRotation}
            onEnvRotationChange={setEnvRotation}
            envExposure={envExposure}
            onEnvExposureChange={setEnvExposure}
            showEnvBackground={showEnvBackground}
            onShowEnvBackgroundChange={setShowEnvBackground}
            showWireframe={showWireframe}
            onShowWireframeChange={setShowWireframe}
            showUVWireframe={showUVWireframe}
            onShowUVWireframeChange={setShowUVWireframe}
            importedImages={importedImages}
            onImportImages={handleImportImagesToPanel}
            onSelectGifFrame={handleSelectGifFrame}
            onUseImageAsLayer={handleUseImportedImageAsLayer}
            onUseImageAsMask={handleUseImportedImageAsMask}
            onUseImageAsAlpha={handleUseImportedImageAsAlpha}
            onUseImageAsHDRI={handleUseImportedImageAsHDRI}
            onRemoveImportedImage={handleRemoveImportedImage}
            meshParts={meshParts}
            onToggleMeshVisible={handleToggleMeshPartVisible}
            onSoloMeshPart={handleSoloMeshPart}
            onRemoveMeshPart={handleRemoveMeshPart}
            onShowAllMeshes={handleShowAllMeshes}
            onHideAllMeshes={handleHideAllMeshes}
            onClearAllMeshes={handleClearAllMeshes}
            onImportReplaceMesh={() => handleImportMesh(false)}
            onImportAppendMesh={() => handleImportMesh(true)}
            activeInspectorTab={inspectorTab}
            onInspectorTabChange={setInspectorTab}
          />
        </aside>
      </div>

      {/* BOTTOM STATUS BAR */}
      <footer className="status-bar">
        <span className="status-msg">{toast}</span>
        <div className="status-right">
          <span>{resolution}×{resolution} PBR</span>
          <span>•</span>
          <span>{layers.length} Layers</span>
          <span>•</span>
          <span>Target: {editTarget === 'mask' ? 'Layer Mask' : activeLayer?.name || 'None'}</span>
        </div>
      </footer>

      {/* EXPORT PBR, 3D MESH & 360° TURNTABLE GIF MODAL */}
      <ExportModal
        isOpen={exportOpen}
        initialTab={exportTab}
        onClose={() => setExportOpen(false)}
        engine={engine}
        meshParts={meshParts}
        meshName={meshName}
        envPreset={envPreset}
        envExposure={envExposure}
        showEnvBackground={showEnvBackground}
        onExportSuccess={(res) => showToast(`Exported ${res.count} file(s) to ${res.dir}`, 'ok')}
      />
    </div>
  );
}
