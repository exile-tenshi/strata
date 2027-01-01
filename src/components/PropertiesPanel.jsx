import React, { useState } from 'react';
import { Sliders, Sparkles, Monitor, Shuffle, Image as ImageIcon, Box } from 'lucide-react';
import { ENVIRONMENT_PRESETS } from '../data/presets.js';
import ImportedImagesPanel from './ImportedImagesPanel.jsx';
import MeshesPanel from './MeshesPanel.jsx';

const ALPHA_SHAPES = [
  { id: 'softRound', label: 'Soft' },
  { id: 'hardRound', label: 'Hard' },
  { id: 'square', label: 'Square' },
  { id: 'grunge', label: 'Grunge' },
  { id: 'splatter', label: 'Splatter' },
  { id: 'bristle', label: 'Bristle' },
  { id: 'scratches', label: 'Scratch' },
  { id: 'rivet', label: 'Rivet' },
  { id: 'hexStamp', label: 'Hex' }
];

const FILL_PATTERNS = [
  { value: 'solid', label: 'Uniform Solid' },
  { value: 'brushed', label: 'Brushed Metal' },
  { value: 'carbon', label: 'Carbon Fiber Weave' },
  { value: 'hammered', label: 'Hammered Metal' },
  { value: 'rust', label: 'Corrosion / Rust' },
  { value: 'noise', label: 'Organic FBM Noise' },
  { value: 'concrete', label: 'Concrete / Pitted' },
  { value: 'wood', label: 'Wood Grain' },
  { value: 'leather', label: 'Leather Crease' },
  { value: 'tiles', label: 'Ceramic Tiles' },
  { value: 'hex', label: 'Sci-Fi Hex Grid' },
  { value: 'scratches', label: 'Fine Scratches' },
  { value: 'checker', label: 'Checkerboard' }
];

const MASK_GENERATORS = [
  { id: 'edgeWear', label: 'Metal Edge Wear (Curvature)' },
  { id: 'cavityDirt', label: 'Cavity Dirt (AO)' },
  { id: 'grunge', label: 'Grunge Breakup' },
  { id: 'drips', label: 'Dripping Streaks' },
  { id: 'verticalGradient', label: 'Vertical Gradient' },
  { id: 'noise', label: 'Cloud Noise' }
];

const QUICK_SWATCHES = [
  '#e6e8eb', '#9da5b0', '#3a404a', '#15171c',
  '#c93338', '#e07a24', '#e0b024', '#398f5c',
  '#2c6da3', '#6648b0', '#7a4b2a', '#c99738'
];

function SliderRow({ label, value, min, max, step = 0.01, display, onChange }) {
  return (
    <div className="prop-row">
      <div className="prop-row-head">
        <span className="prop-label">{label}</span>
        <span className="prop-val">{display !== undefined ? display : value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

export default function PropertiesPanel({
  activeTool,
  brush,
  onBrushChange,
  activeLayer,
  editTarget,
  onUpdateLayer,
  onApplyMaskGenerator,
  resolution,
  onResolutionChange,
  normalStrength,
  onNormalStrengthChange,
  envPreset,
  onEnvPresetChange,
  envRotation,
  onEnvRotationChange,
  envExposure,
  onEnvExposureChange,
  showEnvBackground,
  onShowEnvBackgroundChange,
  showWireframe,
  onShowWireframeChange,
  showUVWireframe,
  onShowUVWireframeChange,
  importedImages = [],
  onImportImages,
  onSelectGifFrame,
  onUseImageAsLayer,
  onUseImageAsMask,
  onUseImageAsAlpha,
  onUseImageAsHDRI,
  onRemoveImportedImage,
  meshParts = [],
  onToggleMeshVisible,
  onSoloMeshPart,
  onRemoveMeshPart,
  onShowAllMeshes,
  onHideAllMeshes,
  onClearAllMeshes,
  onImportReplaceMesh,
  onImportAppendMesh,
  activeInspectorTab,
  onInspectorTabChange
}) {
  const [localTab, setLocalTab] = useState('properties');
  const tab = activeInspectorTab || localTab;
  const setTab = (next) => {
    setLocalTab(next);
    onInspectorTabChange && onInspectorTabChange(next);
  };

  const toggleBrushChannel = (ch) => {
    onBrushChange({
      ...brush,
      channels: { ...brush.channels, [ch]: !brush.channels[ch] }
    });
  };

  const toggleLayerChannel = (ch) => {
    if (!activeLayer) return;
    onUpdateLayer(activeLayer.id, {
      channels: { ...activeLayer.channels, [ch]: !activeLayer.channels[ch] }
    });
  };

  const currentGen = activeLayer?.maskGenerator || {
    type: 'edgeWear',
    balance: 0.5,
    contrast: 0.6,
    scale: 4,
    invert: false,
    seed: 303
  };

  return (
    <div className="panel panel-properties">
      <div className="panel-tabs">
        <button
          className={`panel-tab ${tab === 'properties' ? 'active' : ''}`}
          onClick={() => setTab('properties')}
        >
          <Sliders size={13} />
          <span>
            {editTarget === 'mask'
              ? 'Mask'
              : activeLayer?.type === 'fill'
              ? 'Fill'
              : 'Brush'}
          </span>
        </button>
        <button
          className={`panel-tab ${tab === 'images' ? 'active' : ''}`}
          onClick={() => setTab('images')}
        >
          <ImageIcon size={13} />
          <span>Images{importedImages.length > 0 ? ` (${importedImages.length})` : ''}</span>
        </button>
        <button
          className={`panel-tab ${tab === 'meshes' ? 'active' : ''}`}
          onClick={() => setTab('meshes')}
        >
          <Box size={13} />
          <span>Meshes ({meshParts.length})</span>
        </button>
        <button
          className={`panel-tab ${tab === 'display' ? 'active' : ''}`}
          onClick={() => setTab('display')}
        >
          <Monitor size={13} />
          <span>Scene</span>
        </button>
      </div>

      <div className="panel-scroll">
        {tab === 'meshes' ? (
          <MeshesPanel
            meshParts={meshParts}
            onToggleVisible={onToggleMeshVisible}
            onSoloPart={onSoloMeshPart}
            onRemovePart={onRemoveMeshPart}
            onShowAll={onShowAllMeshes}
            onHideAll={onHideAllMeshes}
            onClearAll={onClearAllMeshes}
            onImportReplace={onImportReplaceMesh}
            onImportAppend={onImportAppendMesh}
          />
        ) : tab === 'images' ? (
          <ImportedImagesPanel
            images={importedImages}
            onImportImages={onImportImages}
            onSelectGifFrame={onSelectGifFrame}
            onUseAsLayer={onUseImageAsLayer}
            onUseAsMask={onUseImageAsMask}
            onUseAsAlpha={onUseImageAsAlpha}
            onUseAsHDRI={onUseImageAsHDRI}
            onRemoveImage={onRemoveImportedImage}
          />
        ) : tab === 'display' ? (
          <div className="prop-section-group">
            <div className="prop-group">
              <div className="prop-group-title">TEXTURE SET SETTINGS</div>
              <div className="prop-row">
                <div className="prop-row-head">
                  <span className="prop-label">Texture Resolution (up to 8K)</span>
                </div>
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
                      className={`seg-btn ${resolution === r ? 'active' : ''}`}
                      onClick={() => onResolutionChange(r)}
                      title={`${r} × ${r} pixels`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {resolution >= 4096 && (
                  <span className="prop-hint">
                    {resolution === 8192
                      ? '8K (8192×8192) active — high VRAM/RAM mode (2 undo steps).'
                      : '4K (4096×4096) active — high-detail mode (5 undo steps).'}
                  </span>
                )}
              </div>
              <SliderRow
                label="Height → Normal Strength"
                value={normalStrength}
                min={0}
                max={8}
                step={0.1}
                display={normalStrength.toFixed(1)}
                onChange={onNormalStrengthChange}
              />
            </div>

            <div className="prop-group">
              <div className="prop-group-title">ENVIRONMENT & LIGHTING</div>
              <div className="prop-row">
                <span className="prop-label">Studio HDRI</span>
                <select
                  className="studio-select full"
                  value={envPreset}
                  onChange={(e) => onEnvPresetChange(e.target.value)}
                >
                  {ENVIRONMENT_PRESETS.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </div>
              <SliderRow
                label="Environment Rotation"
                value={envRotation}
                min={0}
                max={360}
                step={1}
                display={`${envRotation}°`}
                onChange={onEnvRotationChange}
              />
              <SliderRow
                label="Camera Exposure"
                value={envExposure}
                min={0.3}
                max={2.4}
                step={0.05}
                display={envExposure.toFixed(2)}
                onChange={onEnvExposureChange}
              />
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={showEnvBackground}
                  onChange={(e) => onShowEnvBackgroundChange(e.target.checked)}
                />
                <span>Show Environment Backdrop</span>
              </label>
            </div>

            <div className="prop-group">
              <div className="prop-group-title">VIEWPORT OVERLAYS</div>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={showWireframe}
                  onChange={(e) => onShowWireframeChange(e.target.checked)}
                />
                <span>3D Mesh Wireframe</span>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={showUVWireframe}
                  onChange={(e) => onShowUVWireframeChange(e.target.checked)}
                />
                <span>2D UV Wireframe</span>
              </label>
            </div>
          </div>
        ) : editTarget === 'mask' && activeLayer?.hasMask ? (
          /* MASK EDITING PROPERTIES */
          <div className="prop-section-group">
            <div className="prop-group">
              <div className="prop-group-title">MASK PAINTING BRUSH</div>
              <SliderRow
                label="Grayscale Value (Black=Hide, White=Reveal)"
                value={brush.maskValue ?? 1}
                min={0}
                max={1}
                step={0.01}
                display={(brush.maskValue ?? 1).toFixed(2)}
                onChange={(v) => onBrushChange({ ...brush, maskValue: v })}
              />
              <div className="seg-buttons">
                <button
                  className={`seg-btn ${(brush.maskValue ?? 1) > 0.5 ? 'active' : ''}`}
                  onClick={() => onBrushChange({ ...brush, maskValue: 1 })}
                >
                  White (Reveal)
                </button>
                <button
                  className={`seg-btn ${(brush.maskValue ?? 1) <= 0.5 ? 'active' : ''}`}
                  onClick={() => onBrushChange({ ...brush, maskValue: 0 })}
                >
                  Black (Hide)
                </button>
              </div>
              <SliderRow
                label="Brush Size"
                value={brush.size}
                min={2}
                max={180}
                step={1}
                display={`${brush.size}px`}
                onChange={(v) => onBrushChange({ ...brush, size: v })}
              />
              <SliderRow
                label="Flow"
                value={brush.flow}
                min={0.05}
                max={1}
                step={0.01}
                display={`${Math.round(brush.flow * 100)}%`}
                onChange={(v) => onBrushChange({ ...brush, flow: v })}
              />
              <SliderRow
                label="Hardness"
                value={brush.hardness}
                min={0}
                max={1}
                step={0.02}
                display={`${Math.round(brush.hardness * 100)}%`}
                onChange={(v) => onBrushChange({ ...brush, hardness: v })}
              />
            </div>

            <div className="prop-group">
              <div className="prop-group-title">
                <Sparkles size={12} /> SMART MASK GENERATOR
              </div>
              <div className="prop-row">
                <span className="prop-label">Generator Type</span>
                <select
                  className="studio-select full"
                  value={currentGen.type}
                  onChange={(e) =>
                    onApplyMaskGenerator(activeLayer.id, { ...currentGen, type: e.target.value })
                  }
                >
                  {MASK_GENERATORS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>
              <SliderRow
                label="Balance"
                value={currentGen.balance}
                min={0.05}
                max={0.95}
                step={0.01}
                display={currentGen.balance.toFixed(2)}
                onChange={(v) =>
                  onApplyMaskGenerator(activeLayer.id, { ...currentGen, balance: v })
                }
              />
              <SliderRow
                label="Contrast"
                value={currentGen.contrast}
                min={0}
                max={1}
                step={0.02}
                display={currentGen.contrast.toFixed(2)}
                onChange={(v) =>
                  onApplyMaskGenerator(activeLayer.id, { ...currentGen, contrast: v })
                }
              />
              <SliderRow
                label="Breakup Scale"
                value={currentGen.scale}
                min={1}
                max={12}
                step={0.5}
                display={currentGen.scale.toFixed(1)}
                onChange={(v) =>
                  onApplyMaskGenerator(activeLayer.id, { ...currentGen, scale: v })
                }
              />
              <div className="prop-inline-actions">
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={!!currentGen.invert}
                    onChange={(e) =>
                      onApplyMaskGenerator(activeLayer.id, {
                        ...currentGen,
                        invert: e.target.checked
                      })
                    }
                  />
                  <span>Invert Mask</span>
                </label>
                <button
                  className="mini-action-btn"
                  onClick={() =>
                    onApplyMaskGenerator(activeLayer.id, {
                      ...currentGen,
                      seed: Math.floor(Math.random() * 9000 + 100)
                    })
                  }
                >
                  <Shuffle size={12} /> Re-Seed
                </button>
              </div>
            </div>
          </div>
        ) : activeLayer?.type === 'fill' ? (
          /* FILL LAYER PROPERTIES */
          <div className="prop-section-group">
            <div className="prop-group">
              <div className="prop-group-title">PROCEDURAL FILL PATTERN</div>
              <div className="prop-row">
                <select
                  className="studio-select full"
                  value={activeLayer.fillPattern || 'solid'}
                  onChange={(e) =>
                    onUpdateLayer(activeLayer.id, { fillPattern: e.target.value })
                  }
                >
                  {FILL_PATTERNS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              {activeLayer.fillPattern !== 'solid' && (
                <>
                  <SliderRow
                    label="UV Scale"
                    value={activeLayer.uvScale ?? 4}
                    min={1}
                    max={14}
                    step={0.5}
                    display={(activeLayer.uvScale ?? 4).toFixed(1)}
                    onChange={(v) => onUpdateLayer(activeLayer.id, { uvScale: v })}
                  />
                  <SliderRow
                    label="UV Rotation"
                    value={activeLayer.uvRotation ?? 0}
                    min={0}
                    max={360}
                    step={5}
                    display={`${activeLayer.uvRotation ?? 0}°`}
                    onChange={(v) => onUpdateLayer(activeLayer.id, { uvRotation: v })}
                  />
                  <SliderRow
                    label="Pattern Relief"
                    value={activeLayer.patternIntensity ?? 0.65}
                    min={0}
                    max={1.5}
                    step={0.05}
                    display={(activeLayer.patternIntensity ?? 0.65).toFixed(2)}
                    onChange={(v) => onUpdateLayer(activeLayer.id, { patternIntensity: v })}
                  />
                </>
              )}
            </div>

            <div className="prop-group">
              <div className="prop-group-title">MATERIAL CHANNELS</div>
              <div className="channel-pills">
                {[
                  ['color', 'color'],
                  ['roughness', 'rough'],
                  ['metallic', 'metal'],
                  ['height', 'height']
                ].map(([key, label]) => (
                  <button
                    key={key}
                    className={`channel-pill ${activeLayer.channels[key] ? 'active' : ''}`}
                    onClick={() => toggleLayerChannel(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {activeLayer.channels.color && (
                <div className="color-dual-row">
                  <div className="color-field">
                    <span className="prop-label">Base Color</span>
                    <div className="color-input-wrap">
                      <input
                        type="color"
                        value={activeLayer.baseColor || '#708090'}
                        onChange={(e) =>
                          onUpdateLayer(activeLayer.id, { baseColor: e.target.value })
                        }
                      />
                      <span className="hex-code">{activeLayer.baseColor}</span>
                    </div>
                  </div>
                  {activeLayer.fillPattern !== 'solid' && (
                    <div className="color-field">
                      <span className="prop-label">Accent</span>
                      <div className="color-input-wrap">
                        <input
                          type="color"
                          value={activeLayer.secondaryColor || '#3c4652'}
                          onChange={(e) =>
                            onUpdateLayer(activeLayer.id, { secondaryColor: e.target.value })
                          }
                        />
                        <span className="hex-code">{activeLayer.secondaryColor}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeLayer.channels.roughness && (
                <SliderRow
                  label="Roughness"
                  value={activeLayer.roughness ?? 0.45}
                  min={0.02}
                  max={1}
                  step={0.01}
                  display={(activeLayer.roughness ?? 0.45).toFixed(2)}
                  onChange={(v) => onUpdateLayer(activeLayer.id, { roughness: v })}
                />
              )}
              {activeLayer.channels.metallic && (
                <SliderRow
                  label="Metallic"
                  value={activeLayer.metallic ?? 0}
                  min={0}
                  max={1}
                  step={0.01}
                  display={(activeLayer.metallic ?? 0).toFixed(2)}
                  onChange={(v) => onUpdateLayer(activeLayer.id, { metallic: v })}
                />
              )}
              {activeLayer.channels.height && (
                <SliderRow
                  label="Height"
                  value={activeLayer.height ?? 0.5}
                  min={0}
                  max={1}
                  step={0.01}
                  display={((activeLayer.height ?? 0.5) * 2 - 1).toFixed(2)}
                  onChange={(v) => onUpdateLayer(activeLayer.id, { height: v })}
                />
              )}
            </div>
          </div>
        ) : (
          /* BRUSH & PAINT LAYER PROPERTIES */
          <div className="prop-section-group">
            <div className="prop-group">
              <div className="prop-group-title">
                BRUSH ({activeTool.toUpperCase()})
              </div>
              <SliderRow
                label="Size  ( [ / ] )"
                value={brush.size}
                min={2}
                max={180}
                step={1}
                display={`${brush.size}px`}
                onChange={(v) => onBrushChange({ ...brush, size: v })}
              />
              <SliderRow
                label="Flow"
                value={brush.flow}
                min={0.05}
                max={1}
                step={0.01}
                display={`${Math.round(brush.flow * 100)}%`}
                onChange={(v) => onBrushChange({ ...brush, flow: v })}
              />
              <SliderRow
                label="Stroke Opacity"
                value={brush.opacity}
                min={0.05}
                max={1}
                step={0.01}
                display={`${Math.round(brush.opacity * 100)}%`}
                onChange={(v) => onBrushChange({ ...brush, opacity: v })}
              />
              <SliderRow
                label="Hardness"
                value={brush.hardness}
                min={0}
                max={1}
                step={0.02}
                display={`${Math.round(brush.hardness * 100)}%`}
                onChange={(v) => onBrushChange({ ...brush, hardness: v })}
              />
              <SliderRow
                label="Spacing"
                value={brush.spacing}
                min={0.08}
                max={1.5}
                step={0.02}
                display={`${Math.round(brush.spacing * 100)}%`}
                onChange={(v) => onBrushChange({ ...brush, spacing: v })}
              />
              <SliderRow
                label="Angle Jitter"
                value={brush.jitter}
                min={0}
                max={1}
                step={0.05}
                display={`${Math.round(brush.jitter * 100)}%`}
                onChange={(v) => onBrushChange({ ...brush, jitter: v })}
              />

              <div className="prop-row">
                <span className="prop-label">Brush Alpha</span>
                <div className="alpha-grid">
                  {ALPHA_SHAPES.map((a) => (
                    <button
                      key={a.id}
                      className={`alpha-chip ${brush.alpha === a.id ? 'active' : ''}`}
                      onClick={() => onBrushChange({ ...brush, alpha: a.id })}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="prop-group">
              <div className="prop-group-title">MATERIAL CHANNELS</div>
              <div className="channel-pills">
                {[
                  ['color', 'color'],
                  ['roughness', 'rough'],
                  ['metallic', 'metal'],
                  ['height', 'height']
                ].map(([key, label]) => (
                  <button
                    key={key}
                    className={`channel-pill ${brush.channels[key] ? 'active' : ''}`}
                    onClick={() => toggleBrushChannel(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {brush.channels.color && (
                <>
                  <div className="color-input-wrap full">
                    <input
                      type="color"
                      value={brush.baseColor}
                      onChange={(e) => onBrushChange({ ...brush, baseColor: e.target.value })}
                    />
                    <span className="hex-code">{brush.baseColor.toUpperCase()}</span>
                  </div>
                  <div className="quick-swatches">
                    {QUICK_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        className={`swatch-dot ${brush.baseColor.toLowerCase() === hex ? 'active' : ''}`}
                        style={{ backgroundColor: hex }}
                        onClick={() => onBrushChange({ ...brush, baseColor: hex })}
                        title={hex}
                      />
                    ))}
                  </div>
                </>
              )}

              {brush.channels.roughness && (
                <SliderRow
                  label="Roughness"
                  value={brush.roughness}
                  min={0.02}
                  max={1}
                  step={0.01}
                  display={brush.roughness.toFixed(2)}
                  onChange={(v) => onBrushChange({ ...brush, roughness: v })}
                />
              )}
              {brush.channels.metallic && (
                <SliderRow
                  label="Metallic"
                  value={brush.metallic}
                  min={0}
                  max={1}
                  step={0.01}
                  display={brush.metallic.toFixed(2)}
                  onChange={(v) => onBrushChange({ ...brush, metallic: v })}
                />
              )}
              {brush.channels.height && (
                <SliderRow
                  label="Height (Bump)"
                  value={brush.height}
                  min={0}
                  max={1}
                  step={0.01}
                  display={(brush.height * 2 - 1).toFixed(2)}
                  onChange={(v) => onBrushChange({ ...brush, height: v })}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
