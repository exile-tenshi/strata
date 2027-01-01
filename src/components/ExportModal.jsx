import React, { useEffect, useState } from 'react';
import { X, Download, CheckCircle2, AlertCircle, Box, Image as ImageIcon, Film } from 'lucide-react';
import { exportMeshWithMaterial, mergeVisiblePartsGeometry } from '../engine/MeshManager.js';
import { renderTurntableGIF } from '../engine/TurntableGifRenderer.js';

const TEXTURE_TEMPLATES = [
  { id: 'blender-principled', label: 'Blender Principled BSDF (+ Auto .py Material Script)' },
  { id: 'pbr-mr', label: 'Substance PBR Metallic Roughness (Standard)' },
  { id: 'pbr-specgloss', label: 'Substance PBR Specular Glossiness (Diffuse/Spec/Gloss)' },
  { id: 'unreal-orm', label: 'Unreal Engine 5 (ORM Packed + DirectX Normal)' },
  { id: 'unity-urp', label: 'Unity URP / Standard (MetallicSmoothness)' },
  { id: 'unity-hdrp', label: 'Unity HDRP (MaskMap R:Met G:AO A:Smooth)' },
  { id: 'gltf', label: 'glTF 2.0 PBR (ORM + OpenGL Normal)' },
  { id: 'baked-maps', label: 'Baked Mesh Maps Only (AO + Curvature)' }
];

const IMAGE_FORMATS = [
  { id: 'png', label: 'PNG' },
  { id: 'gif', label: 'GIF' },
  { id: 'tga', label: 'TGA' },
  { id: 'tif', label: 'TIFF' },
  { id: 'exr', label: 'EXR' },
  { id: 'jpg', label: 'JPG' },
  { id: 'webp', label: 'WEBP' },
  { id: 'bmp', label: 'BMP' }
];

const MESH_FORMATS = [
  { id: 'glb', label: 'GLB (Binary glTF 2.0 — Blender & Substance PBR)', hasTex: true },
  { id: 'gltf', label: 'GLTF (JSON glTF 2.0 — Blender & Substance PBR)', hasTex: true },
  { id: 'usdz', label: 'USDZ (Universal Scene Description — Embedded PBR)', hasTex: true },
  { id: 'obj', label: 'OBJ + MTL (Wavefront Mesh + Sidecar PBR Textures)', hasTex: true },
  { id: 'dae', label: 'DAE (COLLADA 1.4.1 XML — Blender & Substance)', hasTex: true },
  { id: 'ply', label: 'PLY (Stanford Polygon — Binary / ASCII)', hasTex: false, hasBinary: true },
  { id: 'stl', label: 'STL (Stereolithography — Binary / ASCII)', hasTex: false, hasBinary: true },
  { id: 'blend', label: 'BLEND (Native Blender Project — Requires Blender Installed)', hasTex: true }
];

export default function ExportModal({
  isOpen,
  initialTab = 'textures',
  onClose,
  engine,
  meshParts = [],
  meshName,
  envPreset = 'studio',
  envExposure = 1.15,
  showEnvBackground = true,
  onExportSuccess
}) {
  const [tab, setTab] = useState(initialTab);
  const [baseName, setBaseName] = useState('Strata_Asset');

  // Texture Export State
  const [preset, setPreset] = useState('blender-principled');
  const [imageFormat, setImageFormat] = useState('png');
  const [exportRes, setExportRes] = useState(1024);
  const [normalFormat, setNormalFormat] = useState('opengl');
  const [includeBlenderScript, setIncludeBlenderScript] = useState(true);
  const [maps, setMaps] = useState({
    color: true,
    roughness: true,
    metallic: true,
    normal: true,
    height: true,
    ao: true,
    curvature: false,
    orm: false,
    unityMetalSmooth: false,
    unityHdrpMask: false,
    specGloss: false
  });

  // Mesh Export State
  const [meshFormat, setMeshFormat] = useState('glb');
  const [meshTexRes, setMeshTexRes] = useState(1024);
  const [includeMeshTextures, setIncludeMeshTextures] = useState(true);
  const [binaryMesh, setBinaryMesh] = useState(true);

  // Turntable Animated GIF Export State
  const [gifSize, setGifSize] = useState(480);
  const [gifFrames, setGifFrames] = useState(36);
  const [gifFps, setGifFps] = useState(18);
  const [gifSpinMode, setGifSpinMode] = useState('mesh');
  const [gifElevation, setGifElevation] = useState(18);
  const [gifProgress, setGifProgress] = useState(0);

  const [previews, setPreviews] = useState({});
  const [busy, setBusy] = useState(false);
  const [exportStatus, setExportStatus] = useState(null);

  useEffect(() => {
    if (!isOpen || !engine) return;
    setTab(initialTab);
    setBaseName((meshName || 'Strata_Asset').replace(/\.[^.]+$/, ''));
    setExportRes(engine.resolution);
    setMeshTexRes(Math.min(engine.resolution, 2048));
    setExportStatus(null);
    setPreviews({
      color: engine.outputs.color.toDataURL('image/png'),
      roughness: engine.outputs.roughness.toDataURL('image/png'),
      metallic: engine.outputs.metallic.toDataURL('image/png'),
      normal: engine.outputs.normal.toDataURL('image/png'),
      height: engine.outputs.height.toDataURL('image/png')
    });
  }, [isOpen, initialTab, engine, meshName]);

  if (!isOpen) return null;

  const handlePresetChange = (nextPreset) => {
    setPreset(nextPreset);
    const blank = {
      color: false,
      roughness: false,
      metallic: false,
      normal: false,
      height: false,
      ao: false,
      curvature: false,
      orm: false,
      unityMetalSmooth: false,
      unityHdrpMask: false,
      specGloss: false
    };

    if (nextPreset === 'blender-principled') {
      setNormalFormat('opengl');
      setMaps({ ...blank, color: true, roughness: true, metallic: true, normal: true, height: true, ao: true });
    } else if (nextPreset === 'pbr-mr') {
      setNormalFormat('opengl');
      setMaps({ ...blank, color: true, roughness: true, metallic: true, normal: true, height: true, ao: true, curvature: true });
    } else if (nextPreset === 'pbr-specgloss') {
      setNormalFormat('opengl');
      setMaps({ ...blank, specGloss: true, normal: true, height: true, ao: true });
    } else if (nextPreset === 'unreal-orm') {
      setNormalFormat('directx');
      setMaps({ ...blank, color: true, orm: true, normal: true });
    } else if (nextPreset === 'unity-urp') {
      setNormalFormat('opengl');
      setMaps({ ...blank, color: true, unityMetalSmooth: true, normal: true, ao: true });
    } else if (nextPreset === 'unity-hdrp') {
      setNormalFormat('opengl');
      setMaps({ ...blank, color: true, unityHdrpMask: true, normal: true });
    } else if (nextPreset === 'gltf') {
      setNormalFormat('opengl');
      setMaps({ ...blank, color: true, orm: true, normal: true });
    } else if (nextPreset === 'baked-maps') {
      setMaps({ ...blank, ao: true, curvature: true });
    }
  };

  const handleExportTextures = async () => {
    setBusy(true);
    setExportStatus(null);
    try {
      const files = await engine.generateExportFiles(baseName, {
        preset,
        imageFormat,
        exportResolution: exportRes,
        normalFormat,
        includeBlenderScript,
        maps
      });
      if (files.length === 0) {
        setExportStatus({ error: 'Select at least one texture map to export.' });
        return;
      }

      if (window.materialForgeAPI?.exportTextures) {
        const res = await window.materialForgeAPI.exportTextures({ files, defaultName: baseName });
        if (res && !res.canceled) {
          setExportStatus({
            ok: true,
            message: `Exported ${res.count} file(s) (${imageFormat.toUpperCase()} @ ${exportRes}px) to ${res.dir}`
          });
          onExportSuccess && onExportSuccess(res);
        }
      } else {
        for (const f of files) {
          const a = document.createElement('a');
          if (typeof f.text === 'string') {
            a.href = URL.createObjectURL(new Blob([f.text], { type: 'text/plain' }));
          } else {
            a.href = `data:${f.mime || 'application/octet-stream'};base64,${f.base64}`;
          }
          a.download = f.filename;
          a.click();
        }
        setExportStatus({ ok: true, message: `Downloaded ${files.length} file(s).` });
      }
    } catch (err) {
      setExportStatus({ error: `Texture export failed: ${err.message}` });
    } finally {
      setBusy(false);
    }
  };

  const handleExportMesh = async () => {
    const visibleGeo = mergeVisiblePartsGeometry(meshParts);
    if (!visibleGeo) {
      setExportStatus({ error: 'No visible 3D mesh in scene — unhide or import a mesh first.' });
      return;
    }
    setBusy(true);
    setExportStatus(null);
    try {
      const payload = await exportMeshWithMaterial(visibleGeo, engine, {
        format: meshFormat,
        baseName,
        textureResolution: meshTexRes,
        binary: binaryMesh,
        includeTextures: includeMeshTextures
      });

      if (window.materialForgeAPI?.exportMesh) {
        const res = await window.materialForgeAPI.exportMesh(payload);
        if (res?.error) {
          setExportStatus({ error: res.error });
        } else if (res && !res.canceled) {
          setExportStatus({
            ok: true,
            message: `Exported ${res.count} file(s) to ${res.filePath}`
          });
          onExportSuccess && onExportSuccess({ count: res.count, dir: res.filePath });
        }
      } else {
        const blob = payload.primaryText
          ? new Blob([payload.primaryText], { type: 'text/plain' })
          : new Blob([Uint8Array.from(atob(payload.primaryBase64), (c) => c.charCodeAt(0))]);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = payload.suggestedName;
        a.click();
        URL.revokeObjectURL(url);
        setExportStatus({ ok: true, message: `Downloaded ${payload.suggestedName}.` });
      }
    } catch (err) {
      setExportStatus({ error: `Mesh export failed: ${err.message}` });
    } finally {
      visibleGeo.dispose();
      setBusy(false);
    }
  };

  const handleExportTurntableGif = async () => {
    const visibleGeo = mergeVisiblePartsGeometry(meshParts);
    if (!visibleGeo) {
      setExportStatus({ error: 'No visible 3D mesh in scene — unhide or import a mesh first.' });
      return;
    }
    setBusy(true);
    setGifProgress(0);
    setExportStatus(null);
    try {
      const gifBytes = await renderTurntableGIF({
        geometry: visibleGeo,
        engine,
        envPreset,
        envExposure,
        showEnvBackground,
        size: gifSize,
        frameCount: gifFrames,
        fps: gifFps,
        spinMode: gifSpinMode,
        cameraElevation: gifElevation,
        onProgress: setGifProgress
      });

      const safeName = (baseName || 'Strata_Turntable').replace(/[^a-zA-Z0-9_-]/g, '_');
      if (window.materialForgeAPI?.saveGif) {
        const res = await window.materialForgeAPI.saveGif({
          bytes: gifBytes,
          suggestedName: `${safeName}_Turntable.gif`
        });
        if (res && !res.canceled) {
          setExportStatus({
            ok: true,
            message: `Exported ${gifFrames}-frame animated 360° GIF (${gifSize}×${gifSize}px) to ${res.filePath}`
          });
          onExportSuccess && onExportSuccess({ count: 1, dir: res.filePath });
        }
      } else {
        const blob = new Blob([gifBytes], { type: 'image/gif' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeName}_Turntable.gif`;
        a.click();
        URL.revokeObjectURL(url);
        setExportStatus({ ok: true, message: `Downloaded ${safeName}_Turntable.gif.` });
      }
    } catch (err) {
      setExportStatus({ error: `GIF export failed: ${err.message}` });
    } finally {
      visibleGeo.dispose();
      setBusy(false);
    }
  };

  const activeMeshFmt = MESH_FORMATS.find((f) => f.id === meshFormat) || MESH_FORMATS[0];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-dialog modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Strata Export Studio — Blender & Substance Workflows</span>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-tabs">
          <button
            className={`modal-tab ${tab === 'textures' ? 'active' : ''}`}
            onClick={() => { setTab('textures'); setExportStatus(null); }}
          >
            <ImageIcon size={14} /> <span>PBR Textures (PNG / GIF / TGA / TIFF / EXR)</span>
          </button>
          <button
            className={`modal-tab ${tab === 'mesh' ? 'active' : ''}`}
            onClick={() => { setTab('mesh'); setExportStatus(null); }}
          >
            <Box size={14} /> <span>3D Mesh + Material</span>
          </button>
          <button
            className={`modal-tab ${tab === 'turntable' ? 'active' : ''}`}
            onClick={() => { setTab('turntable'); setExportStatus(null); }}
          >
            <Film size={14} /> <span>360° Turntable GIF</span>
          </button>
        </div>

        <div className="modal-body">
          {tab === 'textures' ? (
            <>
              <div className="export-preview-strip">
                {['color', 'roughness', 'metallic', 'normal', 'height'].map((ch) => (
                  <div key={ch} className="export-thumb">
                    {previews[ch] && <img src={previews[ch]} alt={ch} />}
                    <span>{ch}</span>
                  </div>
                ))}
              </div>

              <div className="form-grid">
                <label className="form-label">Output Base Name</label>
                <input
                  className="studio-input"
                  value={baseName}
                  onChange={(e) => setBaseName(e.target.value)}
                />

                <label className="form-label">Output Template</label>
                <select
                  className="studio-select full"
                  value={preset}
                  onChange={(e) => handlePresetChange(e.target.value)}
                >
                  {TEXTURE_TEMPLATES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>

                <label className="form-label">Image File Format</label>
                <div className="seg-buttons">
                  {IMAGE_FORMATS.map((f) => (
                    <button
                      key={f.id}
                      className={`seg-btn ${imageFormat === f.id ? 'active' : ''}`}
                      onClick={() => setImageFormat(f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <label className="form-label">Export Resolution</label>
                <div className="seg-buttons">
                  {[
                    [512, '512'],
                    [1024, '1K'],
                    [2048, '2K'],
                    [4096, '4K'],
                    [8192, '8K']
                  ].map(([r, label]) => (
                    <button
                      key={r}
                      className={`seg-btn ${exportRes === r ? 'active' : ''}`}
                      onClick={() => setExportRes(r)}
                      title={`${r} × ${r} pixels`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <label className="form-label">Normal Map Format</label>
                <div className="seg-buttons">
                  <button
                    className={`seg-btn ${normalFormat === 'opengl' ? 'active' : ''}`}
                    onClick={() => setNormalFormat('opengl')}
                  >
                    OpenGL (+Y — Blender / Unity / glTF)
                  </button>
                  <button
                    className={`seg-btn ${normalFormat === 'directx' ? 'active' : ''}`}
                    onClick={() => setNormalFormat('directx')}
                  >
                    DirectX (-Y — Unreal / Substance)
                  </button>
                </div>

                <label className="form-label">Output Maps</label>
                <div className="export-map-checks">
                  {[
                    ['color', 'Base Color (sRGB)'],
                    ['roughness', 'Roughness'],
                    ['metallic', 'Metallic'],
                    ['normal', 'Normal Map'],
                    ['height', 'Height / Displacement'],
                    ['ao', 'Baked Ambient Occlusion'],
                    ['curvature', 'Baked Curvature'],
                    ['orm', 'Packed ORM (R:AO G:Rgh B:Met)'],
                    ['unityMetalSmooth', 'Unity MetallicSmoothness'],
                    ['unityHdrpMask', 'Unity HDRP MaskMap'],
                    ['specGloss', 'Spec/Gloss (Diff + Spec + Gloss)']
                  ].map(([k, label]) => (
                    <label key={k} className="check-row">
                      <input
                        type="checkbox"
                        checked={maps[k]}
                        onChange={(e) => setMaps({ ...maps, [k]: e.target.checked })}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>

                {preset === 'blender-principled' && (
                  <>
                    <label className="form-label">Blender Helper</label>
                    <label className="check-row">
                      <input
                        type="checkbox"
                        checked={includeBlenderScript}
                        onChange={(e) => setIncludeBlenderScript(e.target.checked)}
                      />
                      <span>Include one-click Blender Principled BSDF setup script (.py)</span>
                    </label>
                  </>
                )}
              </div>
            </>
          ) : tab === 'mesh' ? (
            <div className="form-grid">
              <label className="form-label">Export File Name</label>
              <input
                className="studio-input"
                value={baseName}
                onChange={(e) => setBaseName(e.target.value)}
              />

              <label className="form-label">3D Mesh Format</label>
              <select
                className="studio-select full"
                value={meshFormat}
                onChange={(e) => setMeshFormat(e.target.value)}
              >
                {MESH_FORMATS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>

              {activeMeshFmt.hasTex && (
                <>
                  <label className="form-label">PBR Textures</label>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={includeMeshTextures}
                      onChange={(e) => setIncludeMeshTextures(e.target.checked)}
                    />
                    <span>Embed / export painted PBR textures & material</span>
                  </label>

                  {includeMeshTextures && (
                    <>
                      <label className="form-label">Texture Size</label>
                      <div className="seg-buttons">
                        {[
                          [512, '512'],
                          [1024, '1K'],
                          [2048, '2K'],
                          [4096, '4K'],
                          [8192, '8K']
                        ].map(([r, label]) => (
                          <button
                            key={r}
                            className={`seg-btn ${meshTexRes === r ? 'active' : ''}`}
                            onClick={() => setMeshTexRes(r)}
                            title={`${r} × ${r} pixels`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </>
              )}

              {activeMeshFmt.hasBinary && (
                <>
                  <label className="form-label">Encoding</label>
                  <div className="seg-buttons">
                    <button
                      className={`seg-btn ${binaryMesh ? 'active' : ''}`}
                      onClick={() => setBinaryMesh(true)}
                    >
                      Binary (Compact & Fast)
                    </button>
                    <button
                      className={`seg-btn ${!binaryMesh ? 'active' : ''}`}
                      onClick={() => setBinaryMesh(false)}
                    >
                      ASCII (Human-Readable)
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="form-grid">
              <label className="form-label">GIF File Name</label>
              <input
                className="studio-input"
                value={baseName}
                onChange={(e) => setBaseName(e.target.value)}
              />

              <label className="form-label">GIF Resolution</label>
              <div className="seg-buttons">
                {[320, 480, 640, 720].map((s) => (
                  <button
                    key={s}
                    className={`seg-btn ${gifSize === s ? 'active' : ''}`}
                    onClick={() => setGifSize(s)}
                  >
                    {s}×{s}
                  </button>
                ))}
              </div>

              <label className="form-label">Animation Frames</label>
              <div className="seg-buttons">
                {[18, 24, 36, 48].map((n) => (
                  <button
                    key={n}
                    className={`seg-btn ${gifFrames === n ? 'active' : ''}`}
                    onClick={() => setGifFrames(n)}
                  >
                    {n} frames
                  </button>
                ))}
              </div>

              <label className="form-label">Playback Speed</label>
              <div className="seg-buttons">
                {[12, 15, 18, 24].map((f) => (
                  <button
                    key={f}
                    className={`seg-btn ${gifFps === f ? 'active' : ''}`}
                    onClick={() => setGifFps(f)}
                  >
                    {f} FPS
                  </button>
                ))}
              </div>

              <label className="form-label">Turntable Mode</label>
              <div className="seg-buttons">
                <button
                  className={`seg-btn ${gifSpinMode === 'mesh' ? 'active' : ''}`}
                  onClick={() => setGifSpinMode('mesh')}
                >
                  Spin 3D Model 360°
                </button>
                <button
                  className={`seg-btn ${gifSpinMode === 'light' ? 'active' : ''}`}
                  onClick={() => setGifSpinMode('light')}
                >
                  Spin HDRI Light 360°
                </button>
              </div>

              <label className="form-label">Camera Elevation</label>
              <div className="opacity-slider-wrap">
                <input
                  type="range"
                  min="-20"
                  max="55"
                  value={gifElevation}
                  onChange={(e) => setGifElevation(Number(e.target.value))}
                />
                <span className="mini-value">{gifElevation}°</span>
              </div>

              {busy && (
                <>
                  <label className="form-label">Progress</label>
                  <div className="gif-progress-bar">
                    <div className="gif-progress-fill" style={{ width: `${gifProgress}%` }} />
                    <span>{gifProgress}%</span>
                  </div>
                </>
              )}
            </div>
          )}

          {exportStatus && (
            <div className={`export-status ${exportStatus.error ? 'err' : 'ok'}`}>
              {exportStatus.ok ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
              <span>{exportStatus.error || exportStatus.message}</span>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>
            Close
          </button>
          <button
            className="btn-primary"
            disabled={busy}
            onClick={
              tab === 'textures'
                ? handleExportTextures
                : tab === 'mesh'
                ? handleExportMesh
                : handleExportTurntableGif
            }
          >
            <Download size={14} />
            {busy
              ? tab === 'turntable'
                ? `Rendering GIF (${gifProgress}%)...`
                : 'Encoding...'
              : tab === 'textures'
              ? `Export ${imageFormat.toUpperCase()} Textures...`
              : tab === 'mesh'
              ? `Export .${meshFormat.toUpperCase()} Mesh...`
              : 'Render & Export 360° .GIF...'}
          </button>
        </div>
      </div>
    </div>
  );
}
