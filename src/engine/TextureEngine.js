import {
  renderFillLayerCanvases,
  generateProceduralMask,
  getBrushAlphaCanvas,
  rgbToHex
} from './ProceduralTextures.js';
import { encodeCanvasToFormat, resizeCanvasTo } from './ImageCodec.js';

let idCounter = 1;
function makeId(prefix = 'layer') {
  return `${prefix}_${Date.now().toString(36)}_${idCounter++}`;
}

function createCanvas(size, fillStyle = null) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  if (fillStyle !== null) {
    const ctx = c.getContext('2d');
    ctx.fillStyle = fillStyle;
    ctx.fillRect(0, 0, size, size);
  }
  return c;
}

function cloneCanvas(src) {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}

function mapBlendMode(mode) {
  switch (mode) {
    case 'multiply': return 'multiply';
    case 'screen': return 'screen';
    case 'overlay': return 'overlay';
    case 'add': return 'lighter';
    case 'soft-light': return 'soft-light';
    case 'normal':
    default: return 'source-over';
  }
}

/**
 * Real-time non-destructive multi-channel PBR Layer Stack & Compositor Engine
 */
export class TextureEngine {
  constructor(resolution = 1024) {
    this.resolution = resolution;
    this.normalStrength = 2.4;
    this.bakedMaps = { curvature: null, ao: null, uvWireframe: null };

    // Final composited PBR output canvases
    this.outputs = {
      color: createCanvas(resolution, '#8c8f94'),
      roughness: createCanvas(resolution, '#808080'),
      metallic: createCanvas(resolution, '#000000'),
      height: createCanvas(resolution, '#808080'),
      normal: createCanvas(resolution, '#8080ff')
    };

    // Reusable scratch canvases for masked compositing & brush stamping
    this._scratch = createCanvas(resolution);
    this._stampCanvas = createCanvas(256);
    this._maskScratch = createCanvas(resolution);

    this.layers = [];
    this.undoStack = [];
    this.redoStack = [];
    this.maxHistory = 20;

    this._normalTimer = null;
    this.onCompositeListeners = new Set();

    // Initialize default starter stack: Base Fill Layer + Empty Paint Layer
    this.initDefaultStack();
  }

  subscribe(fn) {
    this.onCompositeListeners.add(fn);
    return () => this.onCompositeListeners.delete(fn);
  }

  notify(normalUpdated = true) {
    for (const fn of this.onCompositeListeners) {
      fn({ normalUpdated, outputs: this.outputs });
    }
  }

  setBakedMaps(bakedMaps) {
    this.bakedMaps = bakedMaps || {};
    // Regenerate any procedural masks that depend on curvature/AO
    let dirty = false;
    for (const layer of this.layers) {
      if (layer.hasMask && layer.maskGenerator) {
        layer.maskCanvas = generateProceduralMask(
          layer.maskGenerator.type,
          layer.maskGenerator,
          this.resolution,
          this.bakedMaps
        );
        dirty = true;
      }
    }
    if (dirty) {
      this.compositeAll(true);
    }
  }

  initDefaultStack() {
    this.layers = [];
    this.undoStack = [];
    this.redoStack = [];

    const baseFill = this.createFillLayer({
      name: 'Base Material',
      baseColor: '#506478',
      secondaryColor: '#394857',
      roughness: 0.42,
      metallic: 0.25,
      height: 0.5,
      fillPattern: 'noise',
      uvScale: 4,
      patternIntensity: 0.25
    });

    const paintLayer = this.createPaintLayer({
      name: 'Paint Layer 1'
    });

    // Bottom to top order in array: index 0 = bottom, last index = top
    this.layers.push(baseFill, paintLayer);
    this.compositeAll(true);
  }

  createPaintLayer(opts = {}) {
    const s = this.resolution;
    const layer = {
      id: opts.id || makeId('paint'),
      name: opts.name || `Paint Layer ${this.layers.length + 1}`,
      type: 'paint',
      visible: opts.visible ?? true,
      opacity: opts.opacity ?? 1.0,
      blendMode: opts.blendMode || 'normal',
      channels: {
        color: opts.channels?.color ?? true,
        roughness: opts.channels?.roughness ?? true,
        metallic: opts.channels?.metallic ?? true,
        height: opts.channels?.height ?? true
      },
      hasMask: opts.hasMask ?? false,
      maskEnabled: opts.maskEnabled ?? true,
      maskGenerator: opts.maskGenerator || null,
      maskCanvas: opts.hasMask ? createCanvas(s, '#ffffff') : null,
      // Transparent offscreen canvases (alpha carries stroke coverage!)
      canvases: {
        color: createCanvas(s),
        roughness: createCanvas(s),
        metallic: createCanvas(s),
        height: createCanvas(s)
      }
    };
    return layer;
  }

  createFillLayer(opts = {}) {
    const s = this.resolution;
    const layer = {
      id: opts.id || makeId('fill'),
      name: opts.name || `Fill Layer ${this.layers.length + 1}`,
      type: 'fill',
      visible: opts.visible ?? true,
      opacity: opts.opacity ?? 1.0,
      blendMode: opts.blendMode || 'normal',
      baseColor: opts.baseColor || '#708090',
      secondaryColor: opts.secondaryColor || '#3c4652',
      roughness: opts.roughness ?? 0.45,
      metallic: opts.metallic ?? 0.0,
      height: opts.height ?? 0.5,
      fillPattern: opts.fillPattern || 'solid',
      uvScale: opts.uvScale ?? 4,
      uvRotation: opts.uvRotation ?? 0,
      patternIntensity: opts.patternIntensity ?? 0.65,
      seed: opts.seed ?? Math.floor(Math.random() * 9000 + 100),
      channels: {
        color: opts.channels?.color ?? true,
        roughness: opts.channels?.roughness ?? true,
        metallic: opts.channels?.metallic ?? true,
        height: opts.channels?.height ?? true
      },
      hasMask: opts.hasMask ?? Boolean(opts.maskGenerator),
      maskEnabled: opts.maskEnabled ?? true,
      maskGenerator: opts.maskGenerator || null,
      maskCanvas: null,
      canvases: null
    };

    this.rebuildFillLayer(layer);

    if (layer.hasMask) {
      if (layer.maskGenerator) {
        layer.maskCanvas = generateProceduralMask(
          layer.maskGenerator.type,
          layer.maskGenerator,
          s,
          this.bakedMaps
        );
      } else {
        layer.maskCanvas = createCanvas(s, opts.maskDefault === 'black' ? '#000000' : '#ffffff');
      }
    }

    return layer;
  }

  rebuildFillLayer(layer) {
    if (layer.type !== 'fill') return;
    const rendered = renderFillLayerCanvases(layer, this.resolution);
    layer.canvases = {
      color: rendered.colorCanvas,
      roughness: rendered.roughCanvas,
      metallic: rendered.metalCanvas,
      height: rendered.heightCanvas
    };
  }

  getLayer(id) {
    return this.layers.find((l) => l.id === id) || null;
  }

  getLayersMetadata() {
    // Return top-to-bottom UI friendly snapshot
    return this.layers.map((l) => ({
      id: l.id,
      name: l.name,
      type: l.type,
      visible: l.visible,
      opacity: l.opacity,
      blendMode: l.blendMode,
      baseColor: l.baseColor,
      secondaryColor: l.secondaryColor,
      roughness: l.roughness,
      metallic: l.metallic,
      height: l.height,
      fillPattern: l.fillPattern,
      uvScale: l.uvScale,
      uvRotation: l.uvRotation,
      patternIntensity: l.patternIntensity,
      seed: l.seed,
      channels: { ...l.channels },
      hasMask: l.hasMask,
      maskEnabled: l.maskEnabled,
      maskGenerator: l.maskGenerator ? { ...l.maskGenerator } : null
    }));
  }

  // --- History (Undo / Redo) ---
  _captureLayerSnapshot() {
    return this.layers.map((l) => ({
      ...l,
      channels: { ...l.channels },
      maskGenerator: l.maskGenerator ? { ...l.maskGenerator } : null,
      maskCanvas: l.maskCanvas ? cloneCanvas(l.maskCanvas) : null,
      canvases: {
        color: cloneCanvas(l.canvases.color),
        roughness: cloneCanvas(l.canvases.roughness),
        metallic: cloneCanvas(l.canvases.metallic),
        height: cloneCanvas(l.canvases.height)
      }
    }));
  }

  pushUndo() {
    this.undoStack.push(this._captureLayerSnapshot());
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  undo() {
    if (this.undoStack.length === 0) return false;
    this.redoStack.push(this._captureLayerSnapshot());
    this.layers = this.undoStack.pop();
    this.compositeAll(true);
    return true;
  }

  redo() {
    if (this.redoStack.length === 0) return false;
    this.undoStack.push(this._captureLayerSnapshot());
    this.layers = this.redoStack.pop();
    this.compositeAll(true);
    return true;
  }

  // --- Layer Operations ---
  addPaintLayer(name) {
    this.pushUndo();
    const layer = this.createPaintLayer({ name });
    this.layers.push(layer);
    this.compositeAll(true);
    return layer.id;
  }

  /**
   * Imports an external texture image directly onto a new Paint Layer (Color, Roughness, Metallic, or Height)
   */
  addImageLayer(name, srcCanvas, targetChannel = 'color') {
    this.pushUndo();
    const s = this.resolution;
    const layer = this.createPaintLayer({
      name: name || 'Imported Texture',
      channels: {
        color: targetChannel === 'color',
        roughness: targetChannel === 'roughness',
        metallic: targetChannel === 'metallic',
        height: targetChannel === 'height'
      }
    });
    const ctx = layer.canvases[targetChannel].getContext('2d');
    ctx.drawImage(srcCanvas, 0, 0, s, s);
    this.layers.push(layer);
    this.compositeAll(true);
    return layer.id;
  }

  /**
   * Imports an external grayscale/RGBA image directly into a layer's Mask
   */
  applyImageAsMask(layerId, srcCanvas) {
    const layer = this.getLayer(layerId);
    if (!layer) return false;
    this.pushUndo();
    const s = this.resolution;
    layer.hasMask = true;
    layer.maskEnabled = true;
    layer.maskGenerator = null;
    const mc = createCanvas(s, '#000000');
    const ctx = mc.getContext('2d');
    ctx.drawImage(srcCanvas, 0, 0, s, s);
    // Normalize RGB to luminance grayscale mask
    const img = ctx.getImageData(0, 0, s, s);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = Math.round(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
      d[i] = d[i + 1] = d[i + 2] = lum;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    layer.maskCanvas = mc;
    this.compositeAll(true);
    return true;
  }

  addFillLayer(preset = {}) {
    this.pushUndo();
    const layer = this.createFillLayer(preset);
    this.layers.push(layer);
    this.compositeAll(true);
    return layer.id;
  }

  addSmartMaterial(smartMat) {
    this.pushUndo();
    let lastId = null;
    for (const def of smartMat.layers) {
      const layer = this.createFillLayer({
        ...def,
        hasMask: Boolean(def.maskGenerator)
      });
      this.layers.push(layer);
      lastId = layer.id;
    }
    this.compositeAll(true);
    return lastId;
  }

  deleteLayer(id) {
    if (this.layers.length <= 1) return false;
    const idx = this.layers.findIndex((l) => l.id === id);
    if (idx === -1) return false;
    this.pushUndo();
    this.layers.splice(idx, 1);
    this.compositeAll(true);
    return true;
  }

  duplicateLayer(id) {
    const src = this.getLayer(id);
    if (!src) return null;
    this.pushUndo();
    const copy = {
      ...src,
      id: makeId(src.type),
      name: `${src.name} Copy`,
      channels: { ...src.channels },
      maskGenerator: src.maskGenerator ? { ...src.maskGenerator } : null,
      maskCanvas: src.maskCanvas ? cloneCanvas(src.maskCanvas) : null,
      canvases: {
        color: cloneCanvas(src.canvases.color),
        roughness: cloneCanvas(src.canvases.roughness),
        metallic: cloneCanvas(src.canvases.metallic),
        height: cloneCanvas(src.canvases.height)
      }
    };
    const idx = this.layers.findIndex((l) => l.id === id);
    this.layers.splice(idx + 1, 0, copy);
    this.compositeAll(true);
    return copy.id;
  }

  moveLayer(id, direction) {
    // direction: 'up' (towards top = higher index) or 'down' (lower index)
    const idx = this.layers.findIndex((l) => l.id === id);
    if (idx === -1) return false;
    const target = direction === 'up' ? idx + 1 : idx - 1;
    if (target < 0 || target >= this.layers.length) return false;
    this.pushUndo();
    const [item] = this.layers.splice(idx, 1);
    this.layers.splice(target, 0, item);
    this.compositeAll(true);
    return true;
  }

  updateLayer(id, patch, recordUndo = false) {
    const layer = this.getLayer(id);
    if (!layer) return;
    if (recordUndo) this.pushUndo();

    const needsFillRebuild =
      layer.type === 'fill' &&
      ('baseColor' in patch ||
        'secondaryColor' in patch ||
        'roughness' in patch ||
        'metallic' in patch ||
        'height' in patch ||
        'fillPattern' in patch ||
        'uvScale' in patch ||
        'uvRotation' in patch ||
        'patternIntensity' in patch ||
        'seed' in patch);

    Object.assign(layer, patch);
    if (patch.channels) {
      layer.channels = { ...layer.channels, ...patch.channels };
    }

    if (needsFillRebuild) {
      this.rebuildFillLayer(layer);
    }

    this.compositeAll(true);
  }

  addMaskToLayer(id, mode = 'white') {
    const layer = this.getLayer(id);
    if (!layer) return;
    this.pushUndo();
    layer.hasMask = true;
    layer.maskEnabled = true;
    layer.maskGenerator = null;
    layer.maskCanvas = createCanvas(this.resolution, mode === 'black' ? '#000000' : '#ffffff');
    this.compositeAll(true);
  }

  removeMaskFromLayer(id) {
    const layer = this.getLayer(id);
    if (!layer || !layer.hasMask) return;
    this.pushUndo();
    layer.hasMask = false;
    layer.maskGenerator = null;
    layer.maskCanvas = null;
    this.compositeAll(true);
  }

  invertLayerMask(id) {
    const layer = this.getLayer(id);
    if (!layer || !layer.hasMask || !layer.maskCanvas) return;
    this.pushUndo();
    const ctx = layer.maskCanvas.getContext('2d');
    const img = ctx.getImageData(0, 0, this.resolution, this.resolution);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = 255 - d[i];
      d[i + 1] = 255 - d[i + 1];
      d[i + 2] = 255 - d[i + 2];
    }
    ctx.putImageData(img, 0, 0);
    if (layer.maskGenerator) {
      layer.maskGenerator.invert = !layer.maskGenerator.invert;
    }
    this.compositeAll(true);
  }

  applyMaskGenerator(id, genConfig) {
    const layer = this.getLayer(id);
    if (!layer) return;
    layer.hasMask = true;
    layer.maskEnabled = true;
    layer.maskGenerator = { ...genConfig };
    layer.maskCanvas = generateProceduralMask(
      genConfig.type,
      genConfig,
      this.resolution,
      this.bakedMaps
    );
    this.compositeAll(true);
  }

  // --- Painting & Tools ---
  _prepareTintedStamp(alphaCanvas, fillStyle) {
    const sz = alphaCanvas.width;
    if (this._stampCanvas.width !== sz) {
      this._stampCanvas.width = sz;
      this._stampCanvas.height = sz;
    }
    const ctx = this._stampCanvas.getContext('2d');
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, sz, sz);
    ctx.fillStyle = fillStyle;
    ctx.fillRect(0, 0, sz, sz);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(alphaCanvas, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    return this._stampCanvas;
  }

  paintDab(u, v, brush, tool, layerId, editTarget = 'layer') {
    const layer = this.getLayer(layerId);
    if (!layer) return false;

    const s = this.resolution;
    const cx = u * s;
    const cy = (1 - v) * s;
    const radius = Math.max(1, (brush.size / 1024) * s);
    const diam = radius * 2;
    const alphaCanvas = getBrushAlphaCanvas(brush.alpha || 'softRound', brush.hardness ?? 0.6);

    const effAlpha = Math.max(0.01, Math.min(1, (brush.flow ?? 0.85) * (brush.opacity ?? 1.0)));
    const angleRad =
      (((brush.angle ?? 0) + (brush.jitter ? (Math.random() - 0.5) * 360 * brush.jitter : 0)) *
        Math.PI) /
      180;

    // Mask painting mode
    if (editTarget === 'mask') {
      if (!layer.hasMask || !layer.maskCanvas) return false;
      const mCtx = layer.maskCanvas.getContext('2d');
      const maskVal = tool === 'eraser' ? 0 : Math.round((brush.maskValue ?? 1) * 255);
      const stamp = this._prepareTintedStamp(alphaCanvas, `rgb(${maskVal},${maskVal},${maskVal})`);
      mCtx.save();
      mCtx.globalAlpha = effAlpha;
      mCtx.translate(cx, cy);
      mCtx.rotate(angleRad);
      mCtx.drawImage(stamp, -radius, -radius, diam, diam);
      mCtx.restore();
      return true;
    }

    // Can only paint onto Paint layers (if user tries painting on a Fill layer without mask, ignore cleanly)
    if (layer.type !== 'paint') return false;

    const drawStamp = (ctx, fillStyle, erase = false) => {
      ctx.save();
      ctx.globalAlpha = effAlpha;
      ctx.translate(cx, cy);
      ctx.rotate(angleRad);
      if (erase) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(alphaCanvas, -radius, -radius, diam, diam);
      } else {
        const stamp = this._prepareTintedStamp(alphaCanvas, fillStyle);
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(stamp, -radius, -radius, diam, diam);
      }
      ctx.restore();
    };

    const isErase = tool === 'eraser';
    if (brush.channels.color) {
      drawStamp(layer.canvases.color.getContext('2d'), brush.baseColor || '#ffffff', isErase);
    }
    if (brush.channels.roughness) {
      const rv = Math.round((brush.roughness ?? 0.4) * 255);
      drawStamp(layer.canvases.roughness.getContext('2d'), `rgb(${rv},${rv},${rv})`, isErase);
    }
    if (brush.channels.metallic) {
      const mv = Math.round((brush.metallic ?? 0.0) * 255);
      drawStamp(layer.canvases.metallic.getContext('2d'), `rgb(${mv},${mv},${mv})`, isErase);
    }
    if (brush.channels.height) {
      const hv = Math.round((brush.height ?? 0.5) * 255);
      drawStamp(layer.canvases.height.getContext('2d'), `rgb(${hv},${hv},${hv})`, isErase);
    }

    return true;
  }

  paintStrokeSegment(uvStart, uvEnd, brush, tool, layerId, editTarget = 'layer') {
    const s = this.resolution;
    const dx = (uvEnd.u - uvStart.u) * s;
    const dy = (uvEnd.v - uvStart.v) * s;
    const dist = Math.hypot(dx, dy);

    // Avoid smearing across UV island seam jumps (> 22% of canvas in a single pointer move)
    if (dist > s * 0.22) {
      const ok = this.paintDab(uvEnd.u, uvEnd.v, brush, tool, layerId, editTarget);
      if (ok) this.compositeAll(false);
      return ok;
    }

    const stepPx = Math.max(1.5, ((brush.size / 1024) * s) * Math.max(0.08, brush.spacing ?? 0.18));
    const steps = Math.max(1, Math.ceil(dist / stepPx));
    let anyPainted = false;

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const u = uvStart.u + (uvEnd.u - uvStart.u) * t;
      const v = uvStart.v + (uvEnd.v - uvStart.v) * t;
      if (this.paintDab(u, v, brush, tool, layerId, editTarget)) {
        anyPainted = true;
      }
    }

    if (anyPainted) {
      this.compositeAll(false);
    }
    return anyPainted;
  }

  floodFillLayer(layerId, brush, editTarget = 'layer') {
    const layer = this.getLayer(layerId);
    if (!layer) return false;
    const s = this.resolution;

    if (editTarget === 'mask') {
      if (!layer.hasMask || !layer.maskCanvas) return false;
      this.pushUndo();
      const mv = Math.round((brush.maskValue ?? 1) * 255);
      const ctx = layer.maskCanvas.getContext('2d');
      ctx.fillStyle = `rgb(${mv},${mv},${mv})`;
      ctx.fillRect(0, 0, s, s);
      this.compositeAll(true);
      return true;
    }

    if (layer.type !== 'paint') return false;
    this.pushUndo();

    if (brush.channels.color) {
      const ctx = layer.canvases.color.getContext('2d');
      ctx.fillStyle = brush.baseColor;
      ctx.fillRect(0, 0, s, s);
    }
    if (brush.channels.roughness) {
      const rv = Math.round(brush.roughness * 255);
      const ctx = layer.canvases.roughness.getContext('2d');
      ctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      ctx.fillRect(0, 0, s, s);
    }
    if (brush.channels.metallic) {
      const mv = Math.round(brush.metallic * 255);
      const ctx = layer.canvases.metallic.getContext('2d');
      ctx.fillStyle = `rgb(${mv},${mv},${mv})`;
      ctx.fillRect(0, 0, s, s);
    }
    if (brush.channels.height) {
      const hv = Math.round(brush.height * 255);
      const ctx = layer.canvases.height.getContext('2d');
      ctx.fillStyle = `rgb(${hv},${hv},${hv})`;
      ctx.fillRect(0, 0, s, s);
    }

    this.compositeAll(true);
    return true;
  }

  sampleAtUV(u, v) {
    const s = this.resolution;
    const x = Math.max(0, Math.min(s - 1, Math.floor(u * s)));
    const y = Math.max(0, Math.min(s - 1, Math.floor((1 - v) * s)));

    const c = this.outputs.color.getContext('2d').getImageData(x, y, 1, 1).data;
    const r = this.outputs.roughness.getContext('2d').getImageData(x, y, 1, 1).data;
    const m = this.outputs.metallic.getContext('2d').getImageData(x, y, 1, 1).data;
    const h = this.outputs.height.getContext('2d').getImageData(x, y, 1, 1).data;

    return {
      baseColor: rgbToHex(c[0], c[1], c[2]),
      roughness: +(r[0] / 255).toFixed(2),
      metallic: +(m[0] / 255).toFixed(2),
      height: +(h[0] / 255).toFixed(2)
    };
  }

  // --- Compositing Pipeline ---
  _applyMaskToLayerCanvas(sourceCanvas, maskCanvas) {
    const s = this.resolution;
    const mCtx = this._maskScratch.getContext('2d');
    const sCtx = this._scratch.getContext('2d');

    // Convert grayscale luminance mask into alpha channel
    mCtx.clearRect(0, 0, s, s);
    mCtx.drawImage(maskCanvas, 0, 0, s, s);
    const maskImg = mCtx.getImageData(0, 0, s, s);
    const md = maskImg.data;
    for (let i = 0; i < md.length; i += 4) {
      md[i + 3] = md[i]; // R luminance -> alpha
    }
    mCtx.putImageData(maskImg, 0, 0);

    sCtx.globalCompositeOperation = 'source-over';
    sCtx.clearRect(0, 0, s, s);
    sCtx.drawImage(sourceCanvas, 0, 0, s, s);
    sCtx.globalCompositeOperation = 'destination-in';
    sCtx.drawImage(this._maskScratch, 0, 0, s, s);
    sCtx.globalCompositeOperation = 'source-over';
    return this._scratch;
  }

  compositeAll(immediateNormal = true) {
    const s = this.resolution;
    const defaults = {
      color: '#5a5f66',
      roughness: '#808080',
      metallic: '#000000',
      height: '#808080'
    };

    const channels = ['color', 'roughness', 'metallic', 'height'];

    for (const ch of channels) {
      const ctx = this.outputs[ch].getContext('2d');
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1.0;
      ctx.fillStyle = defaults[ch];
      ctx.fillRect(0, 0, s, s);

      for (const layer of this.layers) {
        if (!layer.visible || layer.opacity <= 0) continue;
        if (!layer.channels[ch]) continue;

        let src = layer.canvases[ch];
        if (layer.hasMask && layer.maskEnabled && layer.maskCanvas) {
          src = this._applyMaskToLayerCanvas(src, layer.maskCanvas);
        }

        ctx.save();
        ctx.globalAlpha = layer.opacity;
        ctx.globalCompositeOperation = ch === 'color' ? mapBlendMode(layer.blendMode) : 'source-over';
        ctx.drawImage(src, 0, 0, s, s);
        ctx.restore();
      }
    }

    if (immediateNormal) {
      if (this._normalTimer) {
        clearTimeout(this._normalTimer);
        this._normalTimer = null;
      }
      this.recomputeNormalMap(false);
      this.notify(true);
    } else {
      // During continuous brush stroke, update PBR maps instantly and debounce Sobel normal recalculation
      this.notify(false);
      if (!this._normalTimer) {
        const delay = this.resolution >= 8192 ? 320 : this.resolution >= 4096 ? 140 : 45;
        this._normalTimer = setTimeout(() => {
          this._normalTimer = null;
          this.recomputeNormalMap(false);
          this.notify(true);
        }, delay);
      }
    }
  }

  recomputeNormalMap(flipGreen = false, targetCanvas = null) {
    const s = this.resolution;
    const out = targetCanvas || this.outputs.normal;
    const hData = this.outputs.height.getContext('2d').getImageData(0, 0, s, s).data;
    const nCtx = out.getContext('2d');
    const nImg = nCtx.createImageData(s, s);
    const nd = nImg.data;
    const strength = this.normalStrength / 255;
    const ySign = flipGreen ? -strength : strength;
    const maxI = s - 1;

    for (let y = 0; y < s; y++) {
      const ym1 = (y > 0 ? y - 1 : 0) * s;
      const y0 = y * s;
      const yp1 = (y < maxI ? y + 1 : maxI) * s;
      for (let x = 0; x < s; x++) {
        const xm1 = x > 0 ? x - 1 : 0;
        const xp1 = x < maxI ? x + 1 : maxI;

        const tl = hData[(ym1 + xm1) << 2];
        const t = hData[(ym1 + x) << 2];
        const tr = hData[(ym1 + xp1) << 2];
        const l = hData[(y0 + xm1) << 2];
        const r = hData[(y0 + xp1) << 2];
        const bl = hData[(yp1 + xm1) << 2];
        const b = hData[(yp1 + x) << 2];
        const br = hData[(yp1 + xp1) << 2];

        const dX = (tr + (r << 1) + br) - (tl + (l << 1) + bl);
        const dY = (bl + (b << 1) + br) - (tl + (t << 1) + tr);

        const nx = -dX * strength;
        const ny = dY * ySign;
        const invLen = 1 / (Math.sqrt(nx * nx + ny * ny + 1.0) || 1);

        const idx = (y0 + x) << 2;
        nd[idx] = ((nx * invLen * 0.5 + 0.5) * 255) | 0;
        nd[idx + 1] = ((ny * invLen * 0.5 + 0.5) * 255) | 0;
        nd[idx + 2] = ((invLen * 0.5 + 0.5) * 255) | 0;
        nd[idx + 3] = 255;
      }
    }
    nCtx.putImageData(nImg, 0, 0);
  }

  setNormalStrength(val) {
    this.normalStrength = val;
    this.recomputeNormalMap(false);
    this.notify(true);
  }

  setResolution(newRes) {
    if (newRes === this.resolution) return;
    const oldRes = this.resolution;
    this.resolution = newRes;
    // Keep undo history memory-safe at 4K / 8K resolutions
    this.maxHistory = newRes >= 8192 ? 2 : newRes >= 4096 ? 5 : 20;

    const resizeCanvas = (oldC) => {
      const nc = createCanvas(newRes);
      nc.getContext('2d').drawImage(oldC, 0, 0, oldRes, oldRes, 0, 0, newRes, newRes);
      return nc;
    };

    for (const key of Object.keys(this.outputs)) {
      this.outputs[key] = createCanvas(newRes);
    }
    this._scratch = createCanvas(newRes);
    this._maskScratch = createCanvas(newRes);

    for (const layer of this.layers) {
      if (layer.type === 'fill') {
        this.rebuildFillLayer(layer);
      } else {
        layer.canvases.color = resizeCanvas(layer.canvases.color);
        layer.canvases.roughness = resizeCanvas(layer.canvases.roughness);
        layer.canvases.metallic = resizeCanvas(layer.canvases.metallic);
        layer.canvases.height = resizeCanvas(layer.canvases.height);
      }
      if (layer.hasMask && layer.maskCanvas) {
        if (layer.maskGenerator) {
          layer.maskCanvas = generateProceduralMask(
            layer.maskGenerator.type,
            layer.maskGenerator,
            newRes,
            this.bakedMaps
          );
        } else {
          layer.maskCanvas = resizeCanvas(layer.maskCanvas);
        }
      }
    }

    this.undoStack = [];
    this.redoStack = [];
    this.compositeAll(true);
  }

  // --- Channel Packing Helpers for Unreal / Unity / Blender / SpecGloss ---
  buildORMCanvas(targetSize = this.resolution) {
    const s = targetSize;
    const ormCanvas = createCanvas(s);
    const ctx = ormCanvas.getContext('2d');
    const outImg = ctx.createImageData(s, s);
    const od = outImg.data;

    let aoData = null;
    if (this.bakedMaps.ao) {
      const tmp = resizeCanvasTo(this.bakedMaps.ao, s);
      aoData = tmp.getContext('2d').getImageData(0, 0, s, s).data;
    }
    const rData = resizeCanvasTo(this.outputs.roughness, s).getContext('2d').getImageData(0, 0, s, s).data;
    const mData = resizeCanvasTo(this.outputs.metallic, s).getContext('2d').getImageData(0, 0, s, s).data;

    for (let i = 0; i < od.length; i += 4) {
      od[i] = aoData ? aoData[i] : 255;
      od[i + 1] = rData[i];
      od[i + 2] = mData[i];
      od[i + 3] = 255;
    }
    ctx.putImageData(outImg, 0, 0);
    return ormCanvas;
  }

  buildUnityMetallicSmoothnessCanvas(targetSize = this.resolution, hdrpMask = false) {
    const s = targetSize;
    const outC = createCanvas(s);
    const ctx = outC.getContext('2d');
    const outImg = ctx.createImageData(s, s);
    const od = outImg.data;

    let aoData = null;
    if (this.bakedMaps.ao) {
      aoData = resizeCanvasTo(this.bakedMaps.ao, s).getContext('2d').getImageData(0, 0, s, s).data;
    }
    const rData = resizeCanvasTo(this.outputs.roughness, s).getContext('2d').getImageData(0, 0, s, s).data;
    const mData = resizeCanvasTo(this.outputs.metallic, s).getContext('2d').getImageData(0, 0, s, s).data;

    for (let i = 0; i < od.length; i += 4) {
      const metal = mData[i];
      const smooth = 255 - rData[i];
      if (hdrpMask) {
        // Unity HDRP MaskMap: R = Metallic, G = AO, B = Detail (0), A = Smoothness
        od[i] = metal;
        od[i + 1] = aoData ? aoData[i] : 255;
        od[i + 2] = 0;
        od[i + 3] = smooth;
      } else {
        // Unity URP / Standard MetallicSmoothness: RGB = Metallic, A = Smoothness
        od[i] = metal;
        od[i + 1] = metal;
        od[i + 2] = metal;
        od[i + 3] = smooth;
      }
    }
    ctx.putImageData(outImg, 0, 0);
    return outC;
  }

  buildSpecGlossCanvases(targetSize = this.resolution) {
    const s = targetSize;
    const cData = resizeCanvasTo(this.outputs.color, s).getContext('2d').getImageData(0, 0, s, s).data;
    const rData = resizeCanvasTo(this.outputs.roughness, s).getContext('2d').getImageData(0, 0, s, s).data;
    const mData = resizeCanvasTo(this.outputs.metallic, s).getContext('2d').getImageData(0, 0, s, s).data;

    const diffC = createCanvas(s);
    const specC = createCanvas(s);
    const glossC = createCanvas(s);

    const dImg = diffC.getContext('2d').createImageData(s, s);
    const sImg = specC.getContext('2d').createImageData(s, s);
    const gImg = glossC.getContext('2d').createImageData(s, s);

    for (let i = 0; i < cData.length; i += 4) {
      const m = mData[i] / 255;
      const r = cData[i];
      const g = cData[i + 1];
      const b = cData[i + 2];

      // Diffuse = BaseColor * (1 - Metallic)
      dImg.data[i] = Math.round(r * (1 - m));
      dImg.data[i + 1] = Math.round(g * (1 - m));
      dImg.data[i + 2] = Math.round(b * (1 - m));
      dImg.data[i + 3] = 255;

      // Specular = lerp(0.04 dielectric F0, BaseColor, Metallic)
      const f0 = 10; // ~0.04 * 255
      sImg.data[i] = Math.round(f0 * (1 - m) + r * m);
      sImg.data[i + 1] = Math.round(f0 * (1 - m) + g * m);
      sImg.data[i + 2] = Math.round(f0 * (1 - m) + b * m);
      sImg.data[i + 3] = 255;

      // Glossiness = 1 - Roughness
      const gl = 255 - rData[i];
      gImg.data[i] = gImg.data[i + 1] = gImg.data[i + 2] = gl;
      gImg.data[i + 3] = 255;
    }

    diffC.getContext('2d').putImageData(dImg, 0, 0);
    specC.getContext('2d').putImageData(sImg, 0, 0);
    glossC.getContext('2d').putImageData(gImg, 0, 0);
    return { diffuse: diffC, specular: specC, glossiness: glossC };
  }

  // --- Export PBR Texture Maps (All Blender & Substance Painter Templates + Image Formats) ---
  async generateExportFiles(baseName, options = {}) {
    const {
      preset = 'blender-principled',
      imageFormat = 'png', // 'png' | 'jpg' | 'webp' | 'tga' | 'bmp' | 'tif' | 'exr'
      exportResolution = this.resolution,
      normalFormat = 'opengl', // 'opengl' | 'directx'
      includeBlenderScript = true,
      maps = {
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
      }
    } = options;

    const files = [];
    const safeName = (baseName || 'Strata_Asset').replace(/[^a-zA-Z0-9_-]/g, '_');
    const s = exportResolution || this.resolution;

    const pushCanvas = async (suffix, canvas, isLinear = false) => {
      const scaled = resizeCanvasTo(canvas, s);
      const encoded = await encodeCanvasToFormat(scaled, imageFormat, isLinear);
      const filename = `${safeName}_${suffix}.${encoded.ext}`;
      files.push({ filename, base64: encoded.base64, mime: encoded.mime });
      return filename;
    };

    const exportedMapNames = {};

    if (maps.color) {
      exportedMapNames.color = await pushCanvas('BaseColor', this.outputs.color, false);
    }
    if (maps.roughness) {
      exportedMapNames.roughness = await pushCanvas('Roughness', this.outputs.roughness, true);
    }
    if (maps.metallic) {
      exportedMapNames.metallic = await pushCanvas('Metallic', this.outputs.metallic, true);
    }
    if (maps.normal) {
      const nCanvas = createCanvas(this.resolution);
      this.recomputeNormalMap(normalFormat === 'directx', nCanvas);
      const tag = normalFormat === 'directx' ? 'Normal_DX' : 'Normal_GL';
      exportedMapNames.normal = await pushCanvas(tag, nCanvas, true);
    }
    if (maps.height) {
      exportedMapNames.height = await pushCanvas('Height', this.outputs.height, true);
    }
    if (maps.ao && this.bakedMaps.ao) {
      exportedMapNames.ao = await pushCanvas('AmbientOcclusion', this.bakedMaps.ao, true);
    }
    if (maps.curvature && this.bakedMaps.curvature) {
      exportedMapNames.curvature = await pushCanvas('Curvature', this.bakedMaps.curvature, true);
    }
    if (maps.orm) {
      const ormC = this.buildORMCanvas(s);
      exportedMapNames.orm = await pushCanvas('OcclusionRoughnessMetallic', ormC, true);
    }
    if (maps.unityMetalSmooth) {
      const msC = this.buildUnityMetallicSmoothnessCanvas(s, false);
      exportedMapNames.unityMetalSmooth = await pushCanvas('MetallicSmoothness', msC, true);
    }
    if (maps.unityHdrpMask) {
      const hmC = this.buildUnityMetallicSmoothnessCanvas(s, true);
      exportedMapNames.unityHdrpMask = await pushCanvas('MaskMap', hmC, true);
    }
    if (maps.specGloss) {
      const sg = this.buildSpecGlossCanvases(s);
      await pushCanvas('Diffuse', sg.diffuse, false);
      await pushCanvas('Specular', sg.specular, false);
      await pushCanvas('Glossiness', sg.glossiness, true);
    }

    // Optional one-click Blender Python Principled BSDF Node Graph generator script!
    if (preset === 'blender-principled' && includeBlenderScript) {
      const pyScript = `# Strata -> Blender Principled BSDF Auto-Material Script
# In Blender: Scripting tab -> Open this file -> Run Script (Alt+P)
import bpy, os

tex_dir = os.path.dirname(os.path.abspath(__file__))
mat_name = "${safeName}_Material"
mat = bpy.data.materials.get(mat_name) or bpy.data.materials.new(name=mat_name)
mat.use_nodes = True
nodes = mat.node_tree.nodes
links = mat.node_tree.links
nodes.clear()

bsdf = nodes.new("ShaderNodeBsdfPrincipled")
bsdf.location = (200, 0)
out = nodes.new("ShaderNodeOutputMaterial")
out.location = (520, 0)
links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

def load_tex(filename, colorspace, loc):
    if not filename:
        return None
    full = os.path.join(tex_dir, filename)
    if not os.path.exists(full):
        return None
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(full, check_existing=True)
    tex.image.colorspace_settings.name = colorspace
    tex.location = loc
    return tex

t_col = load_tex("${exportedMapNames.color || ''}", "sRGB", (-450, 320))
t_ao = load_tex("${exportedMapNames.ao || ''}", "Non-Color", (-450, 600))
if t_col and t_ao:
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs["Factor"].default_value = 0.65
    mix.location = (-120, 360)
    links.new(t_col.outputs["Color"], mix.inputs["A"])
    links.new(t_ao.outputs["Color"], mix.inputs["B"])
    links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
elif t_col:
    links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])

t_met = load_tex("${exportedMapNames.metallic || ''}", "Non-Color", (-450, 40))
if t_met:
    links.new(t_met.outputs["Color"], bsdf.inputs["Metallic"])

t_rgh = load_tex("${exportedMapNames.roughness || ''}", "Non-Color", (-450, -240))
if t_rgh:
    links.new(t_rgh.outputs["Color"], bsdf.inputs["Roughness"])

t_nrm = load_tex("${exportedMapNames.normal || ''}", "Non-Color", (-450, -520))
if t_nrm:
    nmap = nodes.new("ShaderNodeNormalMap")
    nmap.location = (-120, -480)
    links.new(t_nrm.outputs["Color"], nmap.inputs["Color"])
    links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

t_hgt = load_tex("${exportedMapNames.height || ''}", "Non-Color", (-450, -800))
if t_hgt:
    disp = nodes.new("ShaderNodeDisplacement")
    disp.inputs["Scale"].default_value = 0.08
    disp.location = (200, -420)
    links.new(t_hgt.outputs["Color"], disp.inputs["Height"])
    links.new(disp.outputs["Displacement"], out.inputs["Displacement"])

if bpy.context.active_object and bpy.context.active_object.type == 'MESH':
    obj = bpy.context.active_object
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)
print("Strata material '${safeName}_Material' configured cleanly in Blender!")
`;
      files.push({
        filename: `${safeName}_BlenderSetup.py`,
        text: pyScript
      });
    }

    return files;
  }

  // --- Project Save / Load ---
  exportProjectJSON(meshMeta) {
    const serializedLayers = this.layers.map((l) => {
      const entry = {
        id: l.id,
        name: l.name,
        type: l.type,
        visible: l.visible,
        opacity: l.opacity,
        blendMode: l.blendMode,
        channels: l.channels,
        hasMask: l.hasMask,
        maskEnabled: l.maskEnabled,
        maskGenerator: l.maskGenerator,
        maskDataUrl: l.hasMask && l.maskCanvas ? l.maskCanvas.toDataURL('image/png') : null
      };
      if (l.type === 'fill') {
        Object.assign(entry, {
          baseColor: l.baseColor,
          secondaryColor: l.secondaryColor,
          roughness: l.roughness,
          metallic: l.metallic,
          height: l.height,
          fillPattern: l.fillPattern,
          uvScale: l.uvScale,
          uvRotation: l.uvRotation,
          patternIntensity: l.patternIntensity,
          seed: l.seed
        });
      } else {
        entry.paintData = {
          color: l.canvases.color.toDataURL('image/png'),
          roughness: l.canvases.roughness.toDataURL('image/png'),
          metallic: l.canvases.metallic.toDataURL('image/png'),
          height: l.canvases.height.toDataURL('image/png')
        };
      }
      return entry;
    });

    return JSON.stringify({
      format: 'materialforge-project',
      version: 1,
      resolution: this.resolution,
      normalStrength: this.normalStrength,
      meshMeta,
      layers: serializedLayers
    });
  }

  async importProjectJSON(jsonString) {
    const data = JSON.parse(jsonString);
    if (data.format !== 'materialforge-project') {
      throw new Error('Not a valid MaterialForge Painter (.mfp) project file.');
    }

    const loadImgToCanvas = (dataUrl, size) =>
      new Promise((resolve) => {
        const c = createCanvas(size);
        if (!dataUrl) return resolve(c);
        const img = new Image();
        img.onload = () => {
          c.getContext('2d').drawImage(img, 0, 0, size, size);
          resolve(c);
        };
        img.onerror = () => resolve(c);
        img.src = dataUrl;
      });

    this.resolution = data.resolution || 1024;
    this.normalStrength = data.normalStrength ?? 2.4;
    for (const key of Object.keys(this.outputs)) {
      this.outputs[key] = createCanvas(this.resolution);
    }
    this._scratch = createCanvas(this.resolution);
    this._maskScratch = createCanvas(this.resolution);

    const restored = [];
    for (const entry of data.layers) {
      let layer;
      if (entry.type === 'fill') {
        layer = this.createFillLayer(entry);
      } else {
        layer = this.createPaintLayer(entry);
        if (entry.paintData) {
          layer.canvases.color = await loadImgToCanvas(entry.paintData.color, this.resolution);
          layer.canvases.roughness = await loadImgToCanvas(entry.paintData.roughness, this.resolution);
          layer.canvases.metallic = await loadImgToCanvas(entry.paintData.metallic, this.resolution);
          layer.canvases.height = await loadImgToCanvas(entry.paintData.height, this.resolution);
        }
      }
      if (entry.hasMask && entry.maskDataUrl) {
        layer.maskCanvas = await loadImgToCanvas(entry.maskDataUrl, this.resolution);
      }
      restored.push(layer);
    }

    this.layers = restored;
    this.undoStack = [];
    this.redoStack = [];
    this.compositeAll(true);
    return data.meshMeta || null;
  }
}
