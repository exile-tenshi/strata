import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  Paintbrush,
  PaintBucket,
  Copy,
  Trash2,
  ArrowUp,
  ArrowDown,
  Square,
  Contrast,
  Sparkles,
  X
} from 'lucide-react';

const BLEND_MODES = [
  { value: 'normal', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'add', label: 'Linear Dodge (Add)' },
  { value: 'soft-light', label: 'Soft Light' }
];

export default function LayerStackPanel({
  layers,
  activeLayerId,
  editTarget,
  onSelectLayer,
  onAddPaintLayer,
  onAddFillLayer,
  onDeleteLayer,
  onDuplicateLayer,
  onMoveLayer,
  onUpdateLayer,
  onAddMask,
  onRemoveMask,
  onInvertMask
}) {
  const [renamingId, setRenamingId] = useState(null);
  const [renameText, setRenameText] = useState('');

  const activeLayer = layers.find((l) => l.id === activeLayerId) || null;
  // Display top-to-bottom (highest index first)
  const displayLayers = [...layers].reverse();

  const startRename = (layer) => {
    setRenamingId(layer.id);
    setRenameText(layer.name);
  };

  const commitRename = (id) => {
    if (renameText.trim()) {
      onUpdateLayer(id, { name: renameText.trim() });
    }
    setRenamingId(null);
  };

  return (
    <div className="panel panel-layers">
      <div className="panel-header">
        <span className="panel-title">LAYERS</span>
        <div className="panel-actions">
          <button
            className="icon-btn"
            onClick={onAddPaintLayer}
            title="Add Paint Layer"
          >
            <Paintbrush size={14} />
          </button>
          <button
            className="icon-btn"
            onClick={onAddFillLayer}
            title="Add Fill Layer"
          >
            <PaintBucket size={14} />
          </button>
          <button
            className="icon-btn"
            onClick={() => activeLayer && onAddMask(activeLayer.id, 'black')}
            title="Add Black Mask to Active Layer"
            disabled={!activeLayer}
          >
            <Square size={14} fill="#111" />
          </button>
          <button
            className="icon-btn"
            onClick={() => activeLayer && onAddMask(activeLayer.id, 'white')}
            title="Add White Mask to Active Layer"
            disabled={!activeLayer}
          >
            <Square size={14} fill="#eee" />
          </button>
          <div className="action-divider" />
          <button
            className="icon-btn"
            onClick={() => activeLayer && onMoveLayer(activeLayer.id, 'up')}
            title="Move Layer Up"
            disabled={!activeLayer}
          >
            <ArrowUp size={14} />
          </button>
          <button
            className="icon-btn"
            onClick={() => activeLayer && onMoveLayer(activeLayer.id, 'down')}
            title="Move Layer Down"
            disabled={!activeLayer}
          >
            <ArrowDown size={14} />
          </button>
          <button
            className="icon-btn"
            onClick={() => activeLayer && onDuplicateLayer(activeLayer.id)}
            title="Duplicate Layer"
            disabled={!activeLayer}
          >
            <Copy size={14} />
          </button>
          <button
            className="icon-btn danger"
            onClick={() => activeLayer && onDeleteLayer(activeLayer.id)}
            title="Delete Selected Layer (Del)"
            disabled={!activeLayer}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* Blend mode & Opacity strip for active layer */}
      {activeLayer && (
        <div className="layer-blend-bar">
          <select
            className="studio-select"
            value={activeLayer.blendMode}
            onChange={(e) => onUpdateLayer(activeLayer.id, { blendMode: e.target.value })}
          >
            {BLEND_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <div className="opacity-slider-wrap">
            <span className="mini-label">Op</span>
            <input
              type="range"
              min="0"
              max="100"
              value={Math.round(activeLayer.opacity * 100)}
              onChange={(e) =>
                onUpdateLayer(activeLayer.id, { opacity: Number(e.target.value) / 100 })
              }
            />
            <span className="mini-value">{Math.round(activeLayer.opacity * 100)}%</span>
          </div>
        </div>
      )}

      {/* Layer Stack List */}
      <div className="layer-list">
        {displayLayers.length === 0 && (
          <div className="layer-empty-state">
            <span>No layers in stack</span>
            <div className="layer-empty-btns">
              <button className="tiny-btn" onClick={onAddPaintLayer}>
                <Paintbrush size={11} /> + Paint
              </button>
              <button className="tiny-btn" onClick={onAddFillLayer}>
                <PaintBucket size={11} /> + Fill
              </button>
            </div>
          </div>
        )}
        {displayLayers.map((layer) => {
          const isSelected = layer.id === activeLayerId;
          const isEditingMask = isSelected && editTarget === 'mask';
          const isEditingLayer = isSelected && editTarget === 'layer';

          return (
            <div
              key={layer.id}
              className={`layer-row ${isSelected ? 'selected' : ''} ${!layer.visible ? 'hidden-layer' : ''}`}
              onClick={() => onSelectLayer(layer.id, 'layer')}
            >
              <button
                className="layer-eye-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateLayer(layer.id, { visible: !layer.visible });
                }}
                title={layer.visible ? 'Hide Layer' : 'Show Layer'}
              >
                {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>

              {/* Layer Thumbnail */}
              <div
                className={`layer-thumb ${isEditingLayer ? 'active-target' : ''}`}
                style={{
                  background:
                    layer.type === 'fill'
                      ? `linear-gradient(135deg, ${layer.baseColor || '#708090'}, ${layer.secondaryColor || '#3c4652'})`
                      : 'repeating-conic-gradient(#2d323b 0% 25%, #20242b 0% 50%) 50% / 10px 10px'
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectLayer(layer.id, 'layer');
                }}
                title={layer.type === 'fill' ? 'Fill Layer (click to edit)' : 'Paint Layer (click to paint)'}
              >
                {layer.type === 'paint' ? (
                  <Paintbrush size={12} className="thumb-icon" />
                ) : (
                  <PaintBucket size={12} className="thumb-icon" />
                )}
              </div>

              {/* Mask Thumbnail */}
              {layer.hasMask && (
                <div
                  className={`mask-thumb ${isEditingMask ? 'active-target' : ''} ${!layer.maskEnabled ? 'mask-disabled' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectLayer(layer.id, 'mask');
                  }}
                  title="Layer Mask (click to paint or edit mask generator)"
                >
                  {layer.maskGenerator ? <Sparkles size={11} /> : <Contrast size={11} />}
                </div>
              )}

              {/* Layer Name & Tags */}
              <div className="layer-meta">
                {renamingId === layer.id ? (
                  <input
                    className="rename-input"
                    value={renameText}
                    autoFocus
                    onChange={(e) => setRenameText(e.target.value)}
                    onBlur={() => commitRename(layer.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename(layer.id);
                      if (e.key === 'Escape') setRenamingId(null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                  />
                ) : (
                  <div
                    className="layer-name"
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      startRename(layer);
                    }}
                    title="Double-click to rename"
                  >
                    {layer.name}
                  </div>
                )}
                <div className="layer-sub">
                  <span className={`layer-tag ${layer.type}`}>
                    {layer.type === 'fill' ? layer.fillPattern || 'fill' : 'paint'}
                  </span>
                  {layer.hasMask && (
                    <span className="layer-tag mask">
                      {layer.maskGenerator ? `mask:${layer.maskGenerator.type}` : 'mask'}
                    </span>
                  )}
                </div>
              </div>

              <div className="layer-row-actions" onClick={(e) => e.stopPropagation()}>
                {layer.hasMask && isSelected && (
                  <>
                    <button
                      className="tiny-btn"
                      onClick={() => onInvertMask(layer.id)}
                      title="Invert Mask"
                    >
                      Inv
                    </button>
                    <button
                      className="tiny-btn danger"
                      onClick={() => onRemoveMask(layer.id)}
                      title="Remove Mask"
                    >
                      <X size={11} />
                    </button>
                  </>
                )}
                <button
                  className="layer-delete-btn"
                  onClick={() => onDeleteLayer(layer.id)}
                  title={`Delete "${layer.name}"`}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
