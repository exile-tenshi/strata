import React, { useEffect, useRef, useState } from 'react';

export default function Viewport2D({
  engine,
  bakedMaps,
  activeTool,
  brush,
  activeLayerId,
  editTarget,
  displayChannel,
  showUVWireframe,
  onPickMaterial,
  onStrokeEnd,
  onStatusHint
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);

  const viewRef = useRef({ zoom: 0.88, panX: 0, panY: 0 });
  const dragRef = useRef({ mode: null, lastX: 0, lastY: 0, lastUV: null, painted: false });
  const [cursorPos, setCursorPos] = useState(null);

  const draw = () => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#181a1f';
    ctx.fillRect(0, 0, w, h);

    const { zoom, panX, panY } = viewRef.current;
    const tileSize = Math.min(w, h) * zoom;
    const ox = (w - tileSize) / 2 + panX;
    const oy = (h - tileSize) / 2 + panY;

    // Pick which canvas to show in 2D UV view
    let src = engine.outputs.color;
    if (displayChannel === 'roughness') src = engine.outputs.roughness;
    else if (displayChannel === 'metallic') src = engine.outputs.metallic;
    else if (displayChannel === 'height') src = engine.outputs.height;
    else if (displayChannel === 'normal') src = engine.outputs.normal;
    else if (displayChannel === 'ao' && bakedMaps?.ao) src = bakedMaps.ao;
    else if (displayChannel === 'curvature' && bakedMaps?.curvature) src = bakedMaps.curvature;
    else if (displayChannel === 'mask' || editTarget === 'mask') {
      const layer = engine.getLayer(activeLayerId);
      if (layer && layer.hasMask && layer.maskCanvas) {
        src = layer.maskCanvas;
      }
    }

    // Tile border shadow
    ctx.fillStyle = '#101216';
    ctx.fillRect(ox - 2, oy - 2, tileSize + 4, tileSize + 4);

    ctx.imageSmoothingEnabled = zoom < 2.2;
    ctx.drawImage(src, ox, oy, tileSize, tileSize);

    // Optional UV Wireframe overlay
    if (showUVWireframe && bakedMaps?.uvWireframe) {
      ctx.drawImage(bakedMaps.uvWireframe, ox, oy, tileSize, tileSize);
    }

    // Tile outline + UV axis labels
    ctx.strokeStyle = '#3f4654';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox, oy, tileSize, tileSize);

    ctx.fillStyle = '#7c8699';
    ctx.font = '10px monospace';
    ctx.fillText('1001', ox + 6, oy + 14);
  };

  useEffect(() => {
    const unsub = engine.subscribe(() => draw());
    const obs = new ResizeObserver(() => draw());
    if (containerRef.current) obs.observe(containerRef.current);
    draw();
    return () => {
      unsub();
      obs.disconnect();
    };
  }, [engine, bakedMaps, displayChannel, showUVWireframe, activeLayerId, editTarget]);

  const screenToUV = (clientX, clientY) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const { zoom, panX, panY } = viewRef.current;
    const tileSize = Math.min(rect.width, rect.height) * zoom;
    const ox = (rect.width - tileSize) / 2 + panX;
    const oy = (rect.height - tileSize) / 2 + panY;

    const u = (x - ox) / tileSize;
    const v = 1 - (y - oy) / tileSize;
    return { u, v, tileSize, inside: u >= 0 && u <= 1 && v >= 0 && v <= 1 };
  };

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;

    if (e.button === 1 || e.button === 2 || e.altKey) {
      dragRef.current.mode = 'pan';
      return;
    }

    if (e.button === 0) {
      const hit = screenToUV(e.clientX, e.clientY);
      if (!hit || !hit.inside) {
        dragRef.current.mode = 'pan';
        return;
      }

      if (activeTool === 'picker') {
        onPickMaterial && onPickMaterial(engine.sampleAtUV(hit.u, hit.v));
        return;
      }

      if (activeTool === 'fill') {
        const ok = engine.floodFillLayer(activeLayerId, brush, editTarget);
        if (!ok && onStatusHint) {
          onStatusHint('Select a Paint Layer (or a Layer Mask) to paint or fill.');
        } else {
          onStrokeEnd && onStrokeEnd();
        }
        return;
      }

      const layer = engine.getLayer(activeLayerId);
      if (!layer) return;
      if (editTarget === 'layer' && layer.type !== 'paint') {
        onStatusHint && onStatusHint('Active layer is a Fill Layer — select a Paint Layer or a Mask to paint.');
        return;
      }
      if (editTarget === 'mask' && !layer.hasMask) {
        onStatusHint && onStatusHint('Add a mask to this layer before painting into its mask.');
        return;
      }

      dragRef.current.mode = 'paint';
      dragRef.current.painted = true;
      dragRef.current.lastUV = { u: hit.u, v: hit.v };
      engine.pushUndo();
      engine.paintDab(hit.u, hit.v, brush, activeTool, activeLayerId, editTarget);
      engine.compositeAll(false);
    }
  };

  const onPointerMove = (e) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (rect) {
      const hit = screenToUV(e.clientX, e.clientY);
      const radiusPx = hit ? Math.max(2, (brush.size / 1024) * hit.tileSize) : 8;
      setCursorPos({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        r: radiusPx
      });
    }

    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;

    if (dragRef.current.mode === 'pan') {
      viewRef.current.panX += dx;
      viewRef.current.panY += dy;
      draw();
      return;
    }

    if (dragRef.current.mode === 'paint') {
      const hit = screenToUV(e.clientX, e.clientY);
      if (!hit) return;
      const uv = { u: hit.u, v: hit.v };
      if (dragRef.current.lastUV) {
        engine.paintStrokeSegment(dragRef.current.lastUV, uv, brush, activeTool, activeLayerId, editTarget);
      }
      dragRef.current.lastUV = uv;
    }
  };

  const onPointerUp = (e) => {
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    if (dragRef.current.mode === 'paint' && dragRef.current.painted) {
      engine.compositeAll(true);
      onStrokeEnd && onStrokeEnd();
    }
    dragRef.current.mode = null;
    dragRef.current.lastUV = null;
    dragRef.current.painted = false;
  };

  const onWheel = (e) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.9 : 1.11;
    viewRef.current.zoom = Math.max(0.25, Math.min(8, viewRef.current.zoom * factor));
    draw();
  };

  const reset2DView = () => {
    viewRef.current = { zoom: 0.88, panX: 0, panY: 0 };
    draw();
  };

  const label =
    editTarget === 'mask'
      ? 'ACTIVE MASK'
      : displayChannel === 'material'
      ? 'BASE COLOR'
      : displayChannel.toUpperCase();

  return (
    <div
      className="viewport-pane viewport-2d"
      ref={containerRef}
      onMouseLeave={() => setCursorPos(null)}
    >
      <canvas
        ref={canvasRef}
        className="uv-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
        onContextMenu={(e) => e.preventDefault()}
      />
      {cursorPos && (activeTool === 'brush' || activeTool === 'eraser') && (
        <div
          className="cursor-2d"
          style={{
            left: cursorPos.x,
            top: cursorPos.y,
            width: cursorPos.r * 2,
            height: cursorPos.r * 2
          }}
        />
      )}
      <div className="viewport-badge">
        <span>2D UV VIEW</span>
        <span className="badge-sep">•</span>
        <span className="badge-accent">{label}</span>
      </div>
      <button className="viewport-mini-btn" onClick={reset2DView} title="Reset 2D View">
        Fit UV
      </button>
    </div>
  );
}
