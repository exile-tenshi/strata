import React, { useState } from 'react';
import { Upload, Trash2, Search, Image as ImageIcon } from 'lucide-react';

export default function ImportedImagesPanel({
  images,
  onImportImages,
  onSelectGifFrame,
  onUseAsLayer,
  onUseAsMask,
  onUseAsAlpha,
  onUseAsHDRI,
  onRemoveImage,
  compact = false
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const filtered = images.filter((img) => !q || img.name.toLowerCase().includes(q));

  const resBadge = (w, h) => {
    const m = Math.max(w, h);
    if (m >= 8192) return { text: '8K', cls: 'res-8k' };
    if (m >= 4096) return { text: '4K', cls: 'res-4k' };
    if (m >= 2048) return { text: '2K', cls: 'res-2k' };
    return null;
  };

  return (
    <div className={`imported-images-panel ${compact ? 'compact' : ''}`}>
      <div className="imp-toolbar">
        <button
          className="btn-import-imgs"
          onClick={onImportImages}
          title="Import one or multiple textures (PNG, JPG, GIF, TGA, TIFF, EXR, HDR, WEBP, BMP, SVG up to 8K)"
        >
          <Upload size={13} /> <span>Import Images...</span>
        </button>
        <div className="imp-search">
          <Search size={12} />
          <input
            type="text"
            placeholder="Filter..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {images.length === 0 ? (
        <div className="imp-empty" onClick={onImportImages}>
          <ImageIcon size={28} />
          <strong>No Imported Images Yet</strong>
          <span>
            Click here or drag &amp; drop PNG, JPG, GIF (static or animated), TGA, TIFF, EXR, HDR, WEBP, BMP, or SVG textures (up to 8K) to reuse across layers, masks, brush alphas, and HDRIs.
          </span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="imp-empty-filter">No imported images match &ldquo;{query}&rdquo;.</div>
      ) : (
        <div className="imp-list">
          {filtered.map((item) => {
            const badge = resBadge(item.width, item.height);
            return (
              <div key={item.id} className="imp-card">
                <div className="imp-card-top">
                  <div className="imp-thumb-wrap">
                    <img src={item.preview} alt={item.name} className="imp-thumb" />
                  </div>
                  <div className="imp-meta">
                    <div className="imp-name" title={item.name}>
                      {item.name}
                    </div>
                    <div className="imp-dims">
                      <span>
                        {item.width} × {item.height}
                      </span>
                      {badge && <span className={`res-pill ${badge.cls}`}>{badge.text}</span>}
                      {item.isHDR && <span className="res-pill res-hdr">HDR</span>}
                      {item.frames && item.frames.length > 1 && (
                        <span className="res-pill res-gif">GIF {item.frames.length}f</span>
                      )}
                    </div>
                  </div>
                  <button
                    className="icon-btn danger"
                    onClick={() => onRemoveImage(item.id)}
                    title="Remove from Imported Images"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                {item.frames && item.frames.length > 1 && onSelectGifFrame && (
                  <div className="gif-frame-bar">
                    <span>Frame {(item.activeFrame ?? 0) + 1}/{item.frames.length}</span>
                    <input
                      type="range"
                      min={0}
                      max={item.frames.length - 1}
                      value={item.activeFrame ?? 0}
                      onChange={(e) => onSelectGifFrame(item.id, Number(e.target.value))}
                    />
                  </div>
                )}

                <div className="imp-actions">
                  <button
                    className="imp-act-btn"
                    onClick={() => onUseAsLayer(item, 'color')}
                    title="Add as Base Color Layer"
                  >
                    Color
                  </button>
                  <button
                    className="imp-act-btn"
                    onClick={() => onUseAsLayer(item, 'roughness')}
                    title="Add as Roughness Layer"
                  >
                    Rough
                  </button>
                  <button
                    className="imp-act-btn"
                    onClick={() => onUseAsLayer(item, 'metallic')}
                    title="Add as Metallic Layer"
                  >
                    Metal
                  </button>
                  <button
                    className="imp-act-btn"
                    onClick={() => onUseAsLayer(item, 'height')}
                    title="Add as Height / Bump Layer"
                  >
                    Height
                  </button>
                  <button
                    className="imp-act-btn mask"
                    onClick={() => onUseAsMask(item)}
                    title="Apply into Active Layer Mask"
                  >
                    Mask
                  </button>
                  <button
                    className="imp-act-btn alpha"
                    onClick={() => onUseAsAlpha(item)}
                    title="Use as Active Brush Alpha"
                  >
                    Alpha
                  </button>
                  <button
                    className="imp-act-btn hdri"
                    onClick={() => onUseAsHDRI(item)}
                    title="Use as 3D Viewport HDRI Environment"
                  >
                    HDRI
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
