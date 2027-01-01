import React, { useState } from 'react';
import {
  Palette,
  Sparkles,
  Paintbrush,
  Sun,
  Box,
  Search,
  Upload,
  Plus,
  Image as ImageIcon
} from 'lucide-react';
import {
  MATERIAL_PRESETS,
  SMART_MATERIALS,
  BRUSH_PRESETS,
  ENVIRONMENT_PRESETS,
  STARTER_MESHES
} from '../data/presets.js';

export default function AssetShelf({
  onApplyMaterialToBrush,
  onAddMaterialAsFill,
  onApplySmartMaterial,
  onSelectBrushPreset,
  activeBrushAlpha,
  customAlphas = [],
  onImportBrushAlpha,
  envPreset,
  customEnvs = [],
  onSelectEnv,
  onImportHDRI,
  activeMeshId,
  onSelectStarterMesh,
  onImportMesh,
  importedImages = [],
  onImportImages,
  onUseImageAsLayer,
  onOpenImagesPanel
}) {
  const [tab, setTab] = useState('materials');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();

  return (
    <div className="asset-shelf">
      <div className="shelf-sidebar">
        <button
          className={`shelf-nav ${tab === 'materials' ? 'active' : ''}`}
          onClick={() => setTab('materials')}
        >
          <Palette size={14} /> <span>Materials</span>
        </button>
        <button
          className={`shelf-nav ${tab === 'smart' ? 'active' : ''}`}
          onClick={() => setTab('smart')}
        >
          <Sparkles size={14} /> <span>Smart Materials</span>
        </button>
        <button
          className={`shelf-nav ${tab === 'brushes' ? 'active' : ''}`}
          onClick={() => setTab('brushes')}
        >
          <Paintbrush size={14} /> <span>Brushes</span>
        </button>
        <button
          className={`shelf-nav ${tab === 'environments' ? 'active' : ''}`}
          onClick={() => setTab('environments')}
        >
          <Sun size={14} /> <span>Environments</span>
        </button>
        <button
          className={`shelf-nav ${tab === 'meshes' ? 'active' : ''}`}
          onClick={() => setTab('meshes')}
        >
          <Box size={14} /> <span>Meshes</span>
        </button>
        <button
          className={`shelf-nav ${tab === 'images' ? 'active' : ''}`}
          onClick={() => setTab('images')}
        >
          <ImageIcon size={14} /> <span>Images{importedImages.length ? ` (${importedImages.length})` : ''}</span>
        </button>
      </div>

      <div className="shelf-body">
        <div className="shelf-toolbar">
          <div className="shelf-search">
            <Search size={13} />
            <input
              type="text"
              placeholder={`Search ${tab}...`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <span className="shelf-tip">
            {tab === 'materials' && 'Click sphere to load into Brush • Click +Fill to add as Fill Layer'}
            {tab === 'smart' && 'Click a Smart Material to add its full multi-layer stack with procedural masks'}
            {tab === 'brushes' && 'Pick a brush preset or import custom PNG/TGA/TIFF/SVG brush alphas'}
            {tab === 'environments' && 'Switch HDRI lighting or import custom .HDR / .EXR studio environments'}
            {tab === 'meshes' && 'Import .FBX .OBJ .GLB .GLTF .DAE .STL .PLY .USDZ .3DS .3MF .WRL .AMF .SVG .BLEND'}
            {tab === 'images' && 'Click an imported image to apply as Base Color, or manage channels/masks/alphas in the Images panel'}
          </span>
        </div>

        <div className="shelf-grid">
          {tab === 'materials' &&
            MATERIAL_PRESETS.filter(
              (m) => !q || m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)
            ).map((mat) => (
              <div
                key={mat.id}
                className="asset-card"
                onClick={() => onApplyMaterialToBrush(mat)}
                title={`Load ${mat.name} into Brush`}
              >
                <div className="material-orb" style={{ background: mat.previewGradient }} />
                <button
                  className="card-add-fill-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddMaterialAsFill(mat);
                  }}
                  title={`Add ${mat.name} as Fill Layer`}
                >
                  <Plus size={10} /> Fill
                </button>
                <div className="asset-name">{mat.name}</div>
              </div>
            ))}

          {tab === 'smart' &&
            SMART_MATERIALS.filter(
              (sm) => !q || sm.name.toLowerCase().includes(q) || sm.description.toLowerCase().includes(q)
            ).map((sm) => (
              <div
                key={sm.id}
                className="asset-card smart-card"
                onClick={() => onApplySmartMaterial(sm)}
                title={sm.description}
              >
                <div className="material-orb smart-orb" style={{ background: sm.previewGradient }}>
                  <Sparkles size={16} className="smart-badge-icon" />
                </div>
                <div className="asset-name">{sm.name}</div>
                <div className="asset-sub">{sm.layers.length} layers</div>
              </div>
            ))}

          {tab === 'brushes' && (
            <>
              <div className="asset-card import-card" onClick={onImportBrushAlpha} title="Import PNG, TGA, TIFF, SVG, JPG as Brush Alpha">
                <div className="import-icon-box">
                  <Upload size={20} />
                </div>
                <div className="asset-name">Import Alpha</div>
              </div>
              {customAlphas
                .filter((a) => !q || a.name.toLowerCase().includes(q))
                .map((ca) => (
                  <div
                    key={ca.id}
                    className={`asset-card ${activeBrushAlpha === ca.id ? 'active-card' : ''}`}
                    onClick={() =>
                      onSelectBrushPreset({
                        name: ca.name,
                        alpha: ca.id,
                        size: 42,
                        hardness: 0.8,
                        flow: 0.9,
                        spacing: 0.25,
                        jitter: 0
                      })
                    }
                  >
                    <div className="brush-preview-box">
                      <img src={ca.preview} alt={ca.name} className="custom-alpha-img" />
                    </div>
                    <div className="asset-name">{ca.name}</div>
                  </div>
                ))}
              {BRUSH_PRESETS.filter((b) => !q || b.name.toLowerCase().includes(q)).map((b) => (
                <div
                  key={b.id}
                  className={`asset-card ${activeBrushAlpha === b.alpha ? 'active-card' : ''}`}
                  onClick={() => onSelectBrushPreset(b)}
                >
                  <div className="brush-preview-box">
                    <div
                      className={`brush-dot shape-${b.alpha}`}
                      style={{ opacity: Math.max(0.45, b.flow) }}
                    />
                  </div>
                  <div className="asset-name">{b.name}</div>
                </div>
              ))}
            </>
          )}

          {tab === 'environments' && (
            <>
              <div className="asset-card import-card" onClick={onImportHDRI} title="Import .HDR, .EXR, .PNG, .JPG equirectangular HDRI">
                <div className="import-icon-box">
                  <Upload size={20} />
                </div>
                <div className="asset-name">Import HDRI</div>
              </div>
              {customEnvs
                .filter((e) => !q || e.name.toLowerCase().includes(q))
                .map((env) => (
                  <div
                    key={env.id}
                    className={`asset-card env-card ${envPreset === env.id ? 'active-card' : ''}`}
                    onClick={() => onSelectEnv(env.id)}
                  >
                    <img src={env.preview} alt={env.name} className="env-preview-img" />
                    <div className="asset-name">{env.name}</div>
                  </div>
                ))}
              {ENVIRONMENT_PRESETS.filter((e) => !q || e.name.toLowerCase().includes(q)).map((env) => (
                <div
                  key={env.id}
                  className={`asset-card env-card ${envPreset === env.id ? 'active-card' : ''}`}
                  onClick={() => onSelectEnv(env.id)}
                >
                  <div
                    className="env-preview"
                    style={{
                      background: `linear-gradient(180deg, ${env.skyTop} 0%, ${env.skyMid} 52%, ${env.skyBottom} 100%)`
                    }}
                  >
                    <div className="env-sun" style={{ background: env.keyColor }} />
                  </div>
                  <div className="asset-name">{env.name}</div>
                </div>
              ))}
            </>
          )}

          {tab === 'meshes' && (
            <>
              <div className="asset-card import-card" onClick={onImportMesh} title="Import FBX, OBJ, GLB, GLTF, DAE, STL, PLY, USDZ, 3DS, 3MF, WRL, AMF, SVG, BLEND">
                <div className="import-icon-box">
                  <Upload size={22} />
                </div>
                <div className="asset-name">Import 3D Mesh</div>
              </div>
              {STARTER_MESHES.filter((m) => !q || m.name.toLowerCase().includes(q)).map((m) => (
                <div
                  key={m.id}
                  className={`asset-card ${activeMeshId === m.id ? 'active-card' : ''}`}
                  onClick={() => onSelectStarterMesh(m.id)}
                  title={m.subtitle}
                >
                  <div className="mesh-icon-box">
                    <Box size={22} />
                  </div>
                  <div className="asset-name">{m.name}</div>
                </div>
              ))}
            </>
          )}

          {tab === 'images' && (
            <>
              <div className="asset-card import-card" onClick={onImportImages} title="Import one or multiple textures (up to 8K)">
                <div className="import-icon-box">
                  <Upload size={20} />
                </div>
                <div className="asset-name">Import Images</div>
              </div>
              {importedImages
                .filter((im) => !q || im.name.toLowerCase().includes(q))
                .map((im) => (
                  <div
                    key={im.id}
                    className="asset-card"
                    onClick={() => {
                      onUseImageAsLayer && onUseImageAsLayer(im, 'color');
                      onOpenImagesPanel && onOpenImagesPanel();
                    }}
                    title={`${im.name} (${im.width}×${im.height}) — click to apply as Base Color layer`}
                  >
                    <img src={im.preview} alt={im.name} className="shelf-img-thumb" />
                    <div className="asset-name">{im.name}</div>
                    <div className="asset-sub">{im.width}×{im.height}</div>
                  </div>
                ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
