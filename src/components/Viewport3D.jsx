import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Eye, EyeOff, Trash2 } from 'lucide-react';
import { buildProceduralEnvironment } from '../engine/EnvironmentFactory.js';

export default function Viewport3D({
  engine,
  meshParts = [],
  meshName,
  bakedMaps,
  activeTool,
  brush,
  activeLayerId,
  editTarget,
  displayChannel,
  showWireframe,
  showEnvBackground,
  envPreset,
  envRotation,
  envExposure,
  onEnvRotationChange,
  symmetryX,
  onPickMaterial,
  onStrokeEnd,
  onStatusHint,
  resetCameraSignal,
  onShowAllMeshes,
  onHideAllMeshes,
  onClearAllMeshes,
  onImportMesh
}) {
  const containerRef = useRef(null);
  const stateRef = useRef({
    activeTool,
    brush,
    activeLayerId,
    editTarget,
    symmetryX,
    envRotation,
    onPickMaterial,
    onStrokeEnd,
    onEnvRotationChange,
    onStatusHint
  });
  stateRef.current = {
    activeTool,
    brush,
    activeLayerId,
    editTarget,
    symmetryX,
    envRotation,
    onPickMaterial,
    onStrokeEnd,
    onEnvRotationChange,
    onStatusHint
  };

  const sceneRefs = useRef(null);
  const [hoverInfo, setHoverInfo] = useState(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = envExposure;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#1f2228');

    const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 100);

    const camState = {
      theta: 0.65,
      phi: 1.25,
      radius: 3.7,
      target: new THREE.Vector3(0, 0, 0)
    };

    const updateCamera = () => {
      const sinPhi = Math.sin(camState.phi);
      camera.position.set(
        camState.target.x + camState.radius * sinPhi * Math.sin(camState.theta),
        camState.target.y + camState.radius * Math.cos(camState.phi),
        camState.target.z + camState.radius * sinPhi * Math.cos(camState.theta)
      );
      camera.lookAt(camState.target);
    };
    updateCamera();

    const keyLight = new THREE.DirectionalLight('#fff8ee', 1.15);
    keyLight.position.set(4, 5, 4);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#9ec5ff', 0.45);
    rimLight.position.set(-4, 2, -4);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(6, 16, '#363b45', '#282c34');
    grid.position.y = -1.25;
    scene.add(grid);

    const makeTex = (canvas, isColor = false) => {
      const t = new THREE.CanvasTexture(canvas);
      t.flipY = true;
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      t.needsUpdate = true;
      return t;
    };

    const textures = {
      color: makeTex(engine.outputs.color, true),
      roughness: makeTex(engine.outputs.roughness, false),
      metallic: makeTex(engine.outputs.metallic, false),
      height: makeTex(engine.outputs.height, false),
      normal: makeTex(engine.outputs.normal, false),
      ao: null,
      curvature: null,
      mask: null
    };

    const pbrMaterial = new THREE.MeshStandardMaterial({
      map: textures.color,
      roughnessMap: textures.roughness,
      metalnessMap: textures.metallic,
      normalMap: textures.normal,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.15,
      side: THREE.DoubleSide
    });

    const soloMaterial = new THREE.MeshBasicMaterial({
      map: textures.color,
      side: THREE.DoubleSide
    });

    const wireMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      wireframe: true,
      transparent: true,
      opacity: 0.14,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });

    const meshGroup = new THREE.Group();
    const wireGroup = new THREE.Group();
    wireGroup.visible = showWireframe;
    scene.add(meshGroup);
    scene.add(wireGroup);

    const activeMatRef = { current: pbrMaterial };

    const createCursorRing = (color) => {
      const ringGeo = new THREE.RingGeometry(0.86, 1.0, 36);
      const ringMat = new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        depthTest: false,
        transparent: true,
        opacity: 0.9
      });
      const r = new THREE.Mesh(ringGeo, ringMat);
      r.renderOrder = 999;
      r.visible = false;
      scene.add(r);
      return r;
    };
    const cursorRing = createCursorRing('#4ec3ff');
    const symCursorRing = createCursorRing('#ff9f43');

    let envBundle = buildProceduralEnvironment(renderer, envPreset);
    scene.environment = envBundle.envMap;
    if (showEnvBackground) {
      scene.background = envBundle.backgroundTexture;
      scene.backgroundBlurriness = 0.35;
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let mode = null;
    let lastClientX = 0;
    let lastClientY = 0;
    let lastUV = null;
    let lastSymUV = null;
    let strokePainted = false;

    const getNDC = (e) => {
      const rect = renderer.domElement.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
        y: -((e.clientY - rect.top) / rect.height) * 2 + 1
      };
    };

    const getVisibleMeshes = () => meshGroup.children.filter((m) => m.visible);

    const raycastMesh = (e) => {
      const targets = getVisibleMeshes();
      if (targets.length === 0) return null;
      const ndc = getNDC(e);
      pointer.set(ndc.x, ndc.y);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(targets, false);
      return hits.length > 0 ? hits[0] : null;
    };

    const raycastMirrored = (hit) => {
      const targets = getVisibleMeshes();
      if (targets.length === 0 || !hit.face) return null;
      const mp = hit.point.clone();
      mp.x = -mp.x;
      const mn = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
      mn.x = -mn.x;

      const origin = mp.clone().addScaledVector(mn, 0.25);
      const dir = mn.clone().negate();
      raycaster.set(origin, dir);
      const hits = raycaster.intersectObjects(targets, false);
      return hits.length > 0 ? hits[0] : null;
    };

    const positionRing = (ring, hit, brushSize) => {
      if (!hit || !hit.face) {
        ring.visible = false;
        return;
      }
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
      ring.position.copy(hit.point).addScaledVector(n, 0.008);
      ring.lookAt(hit.point.clone().add(n));
      const worldRadius = Math.max(0.015, (brushSize / 1024) * 3.1);
      ring.scale.set(worldRadius, worldRadius, 1);
      ring.visible = true;
    };

    const onPointerDown = (e) => {
      const st = stateRef.current;
      renderer.domElement.setPointerCapture(e.pointerId);
      lastClientX = e.clientX;
      lastClientY = e.clientY;

      if (e.shiftKey && e.button === 2) { mode = 'env'; return; }
      if (e.altKey && e.button === 2) { mode = 'zoom'; return; }
      if (e.button === 1) { mode = 'pan'; return; }
      if (e.button === 2 || (e.altKey && e.button === 0)) { mode = 'orbit'; return; }

      if (e.button === 0) {
        const hit = raycastMesh(e);
        if (!hit || !hit.uv) {
          mode = 'orbit';
          return;
        }

        if (st.activeTool === 'picker') {
          const sampled = engine.sampleAtUV(hit.uv.x, hit.uv.y);
          st.onPickMaterial && st.onPickMaterial(sampled);
          return;
        }

        if (st.activeTool === 'fill') {
          const ok = engine.floodFillLayer(st.activeLayerId, st.brush, st.editTarget);
          if (!ok && st.onStatusHint) {
            st.onStatusHint('Select a Paint Layer (or a Layer Mask) to paint or fill.');
          } else {
            st.onStrokeEnd && st.onStrokeEnd();
          }
          return;
        }

        const layer = engine.getLayer(st.activeLayerId);
        if (!layer) return;
        if (st.editTarget === 'layer' && layer.type !== 'paint') {
          st.onStatusHint &&
            st.onStatusHint('Active layer is a Fill Layer — select a Paint Layer or add a Mask to paint.');
          return;
        }
        if (st.editTarget === 'mask' && !layer.hasMask) {
          st.onStatusHint && st.onStatusHint('Add a mask to this layer before painting into its mask.');
          return;
        }

        mode = 'paint';
        engine.pushUndo();
        strokePainted = true;

        const uv = { u: hit.uv.x, v: hit.uv.y };
        lastUV = uv;
        engine.paintDab(uv.u, uv.v, st.brush, st.activeTool, st.activeLayerId, st.editTarget);

        if (st.symmetryX) {
          const symHit = raycastMirrored(hit);
          if (symHit && symHit.uv) {
            lastSymUV = { u: symHit.uv.x, v: symHit.uv.y };
            engine.paintDab(lastSymUV.u, lastSymUV.v, st.brush, st.activeTool, st.activeLayerId, st.editTarget);
          } else {
            lastSymUV = null;
          }
        }
        engine.compositeAll(false);
      }
    };

    const onPointerMove = (e) => {
      const st = stateRef.current;
      const dx = e.clientX - lastClientX;
      const dy = e.clientY - lastClientY;
      lastClientX = e.clientX;
      lastClientY = e.clientY;

      if (mode === 'orbit') {
        camState.theta -= dx * 0.0075;
        camState.phi = Math.max(0.08, Math.min(Math.PI - 0.08, camState.phi - dy * 0.0075));
        updateCamera();
        return;
      }

      if (mode === 'pan') {
        const panSpeed = camState.radius * 0.0014;
        const right = new THREE.Vector3();
        const up = new THREE.Vector3();
        camera.matrix.extractBasis(right, up, new THREE.Vector3());
        camState.target.addScaledVector(right, -dx * panSpeed);
        camState.target.addScaledVector(up, dy * panSpeed);
        updateCamera();
        return;
      }

      if (mode === 'zoom') {
        camState.radius = Math.max(1.1, Math.min(14, camState.radius * (1 + dy * 0.005)));
        updateCamera();
        return;
      }

      if (mode === 'env') {
        const nextRot = ((st.envRotation + dx * 0.6) % 360 + 360) % 360;
        st.onEnvRotationChange && st.onEnvRotationChange(Math.round(nextRot));
        return;
      }

      const hit = raycastMesh(e);
      if (hit && hit.uv) {
        positionRing(cursorRing, hit, st.brush.size);
        setHoverInfo({ u: hit.uv.x.toFixed(3), v: hit.uv.y.toFixed(3), part: hit.object.name || '' });
        if (st.symmetryX) {
          const symHit = raycastMirrored(hit);
          positionRing(symCursorRing, symHit, st.brush.size);
        } else {
          symCursorRing.visible = false;
        }
      } else {
        cursorRing.visible = false;
        symCursorRing.visible = false;
        setHoverInfo(null);
      }

      if (mode === 'paint' && hit && hit.uv) {
        const uv = { u: hit.uv.x, v: hit.uv.y };
        if (lastUV) {
          engine.paintStrokeSegment(lastUV, uv, st.brush, st.activeTool, st.activeLayerId, st.editTarget);
        } else {
          engine.paintDab(uv.u, uv.v, st.brush, st.activeTool, st.activeLayerId, st.editTarget);
          engine.compositeAll(false);
        }
        lastUV = uv;

        if (st.symmetryX) {
          const symHit = raycastMirrored(hit);
          if (symHit && symHit.uv) {
            const symUV = { u: symHit.uv.x, v: symHit.uv.y };
            if (lastSymUV) {
              engine.paintStrokeSegment(lastSymUV, symUV, st.brush, st.activeTool, st.activeLayerId, st.editTarget);
            } else {
              engine.paintDab(symUV.u, symUV.v, st.brush, st.activeTool, st.activeLayerId, st.editTarget);
              engine.compositeAll(false);
            }
            lastSymUV = symUV;
          } else {
            lastSymUV = null;
          }
        }
      } else if (mode === 'paint' && !hit) {
        lastUV = null;
        lastSymUV = null;
      }
    };

    const onPointerUp = (e) => {
      try { renderer.domElement.releasePointerCapture(e.pointerId); } catch {}
      if (mode === 'paint' && strokePainted) {
        engine.compositeAll(true);
        stateRef.current.onStrokeEnd && stateRef.current.onStrokeEnd();
      }
      mode = null;
      lastUV = null;
      lastSymUV = null;
      strokePainted = false;
    };

    const onWheel = (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.09 : 0.92;
      camState.radius = Math.max(1.1, Math.min(14, camState.radius * factor));
      updateCamera();
    };

    const onContextMenu = (e) => e.preventDefault();

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    const unsubscribe = engine.subscribe(({ normalUpdated }) => {
      if (textures.color.image !== engine.outputs.color) {
        textures.color.image = engine.outputs.color;
        textures.roughness.image = engine.outputs.roughness;
        textures.metallic.image = engine.outputs.metallic;
        textures.height.image = engine.outputs.height;
        textures.normal.image = engine.outputs.normal;
      }
      textures.color.needsUpdate = true;
      textures.roughness.needsUpdate = true;
      textures.metallic.needsUpdate = true;
      textures.height.needsUpdate = true;
      if (normalUpdated) textures.normal.needsUpdate = true;
      if (textures.mask) textures.mask.needsUpdate = true;
    });

    const handleResize = () => {
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);
    handleResize();

    let animId = 0;
    const renderLoop = () => {
      animId = requestAnimationFrame(renderLoop);
      renderer.render(scene, camera);
    };
    renderLoop();

    sceneRefs.current = {
      renderer,
      scene,
      camera,
      camState,
      updateCamera,
      meshGroup,
      wireGroup,
      pbrMaterial,
      soloMaterial,
      wireMat,
      activeMatRef,
      textures,
      keyLight,
      setEnvBundle: (nextBundle) => {
        if (envBundle) envBundle.dispose();
        envBundle = nextBundle;
      }
    };

    return () => {
      cancelAnimationFrame(animId);
      resizeObs.disconnect();
      unsubscribe();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      if (envBundle) envBundle.dispose();
      Object.values(textures).forEach((t) => t && t.dispose());
      pbrMaterial.dispose();
      soloMaterial.dispose();
      wireMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRefs.current = null;
    };
  }, [engine]);

  // Sync multi-part meshes & visibility into Three.js meshGroup / wireGroup
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;

    while (refs.meshGroup.children.length > 0) {
      refs.meshGroup.remove(refs.meshGroup.children[0]);
    }
    while (refs.wireGroup.children.length > 0) {
      refs.wireGroup.remove(refs.wireGroup.children[0]);
    }

    for (const part of meshParts) {
      if (!part.geometry) continue;
      const m = new THREE.Mesh(part.geometry, refs.activeMatRef.current);
      m.name = part.name;
      m.visible = Boolean(part.visible);
      m.frustumCulled = false;
      refs.meshGroup.add(m);

      const wm = new THREE.Mesh(part.geometry, refs.wireMat);
      wm.name = `${part.name}_wire`;
      wm.visible = Boolean(part.visible);
      wm.frustumCulled = false;
      refs.wireGroup.add(wm);
    }
  }, [meshParts]);

  // Update baked AO & Curvature textures
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs || !bakedMaps) return;
    if (refs.textures.ao) refs.textures.ao.dispose();
    if (refs.textures.curvature) refs.textures.curvature.dispose();

    if (bakedMaps.ao) {
      const t = new THREE.CanvasTexture(bakedMaps.ao);
      t.flipY = true;
      t.colorSpace = THREE.NoColorSpace;
      t.needsUpdate = true;
      refs.textures.ao = t;
    }
    if (bakedMaps.curvature) {
      const t = new THREE.CanvasTexture(bakedMaps.curvature);
      t.flipY = true;
      t.colorSpace = THREE.NoColorSpace;
      t.needsUpdate = true;
      refs.textures.curvature = t;
    }
  }, [bakedMaps]);

  // Update display channel across all mesh parts
  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;

    let mat = refs.pbrMaterial;
    if (displayChannel !== 'material') {
      let tex = refs.textures.color;
      if (displayChannel === 'roughness') tex = refs.textures.roughness;
      else if (displayChannel === 'metallic') tex = refs.textures.metallic;
      else if (displayChannel === 'height') tex = refs.textures.height;
      else if (displayChannel === 'normal') tex = refs.textures.normal;
      else if (displayChannel === 'ao' && refs.textures.ao) tex = refs.textures.ao;
      else if (displayChannel === 'curvature' && refs.textures.curvature) tex = refs.textures.curvature;
      else if (displayChannel === 'mask') {
        const active = engine.getLayer(activeLayerId);
        if (active && active.hasMask && active.maskCanvas) {
          if (refs.textures.mask) refs.textures.mask.dispose();
          const mt = new THREE.CanvasTexture(active.maskCanvas);
          mt.flipY = true;
          mt.needsUpdate = true;
          refs.textures.mask = mt;
          tex = mt;
        }
      }
      refs.soloMaterial.map = tex;
      refs.soloMaterial.needsUpdate = true;
      mat = refs.soloMaterial;
    }

    refs.activeMatRef.current = mat;
    for (const child of refs.meshGroup.children) {
      child.material = mat;
    }
  }, [displayChannel, activeLayerId, engine]);

  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    refs.wireGroup.visible = showWireframe;
  }, [showWireframe]);

  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    const bundle = buildProceduralEnvironment(refs.renderer, envPreset);
    refs.setEnvBundle(bundle);
    refs.scene.environment = bundle.envMap;
    if (showEnvBackground) {
      refs.scene.background = bundle.backgroundTexture;
      refs.scene.backgroundBlurriness = 0.35;
    } else {
      refs.scene.background = new THREE.Color('#1f2228');
    }
  }, [envPreset, showEnvBackground]);

  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    const rad = (envRotation * Math.PI) / 180;
    if (refs.scene.environmentRotation) refs.scene.environmentRotation.y = rad;
    if (refs.scene.backgroundRotation) refs.scene.backgroundRotation.y = rad;
    refs.keyLight.position.set(Math.cos(rad) * 5.2, 4.8, Math.sin(rad) * 5.2);
    refs.renderer.toneMappingExposure = envExposure;
  }, [envRotation, envExposure]);

  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs || resetCameraSignal === 0) return;
    refs.camState.theta = 0.65;
    refs.camState.phi = 1.25;
    refs.camState.radius = 3.7;
    refs.camState.target.set(0, 0, 0);
    refs.updateCamera();
  }, [resetCameraSignal]);

  const visibleCount = meshParts.filter((p) => p.visible).length;
  const visibleTris = meshParts.reduce((acc, p) => acc + (p.visible ? p.triCount : 0), 0);

  return (
    <div className="viewport-pane viewport-3d" ref={containerRef}>
      <div className="viewport-badge">
        <span>3D VIEW</span>
        <span className="badge-sep">•</span>
        <span className="badge-accent">{displayChannel.toUpperCase()}</span>
        {meshParts.length > 0 && (
          <>
            <span className="badge-sep">•</span>
            <span>
              {meshName} ({visibleCount}/{meshParts.length} parts, {visibleTris.toLocaleString()} tris)
            </span>
          </>
        )}
        {symmetryX && <span className="badge-pill">SYM X</span>}
      </div>

      {/* Quick Hide/Show & Clear Mesh HUD buttons */}
      {meshParts.length > 0 && (
        <div className="viewport-mesh-hud">
          <button
            className="viewport-hud-btn"
            onClick={visibleCount > 0 ? onHideAllMeshes : onShowAllMeshes}
            title={visibleCount > 0 ? 'Hide All Meshes' : 'Show All Meshes'}
          >
            {visibleCount > 0 ? <EyeOff size={12} /> : <Eye size={12} />}
            <span>{visibleCount > 0 ? 'Hide Mesh' : 'Show Mesh'}</span>
          </button>
          <button
            className="viewport-hud-btn danger"
            onClick={onClearAllMeshes}
            title="Remove All Meshes from Scene"
          >
            <Trash2 size={12} />
            <span>Remove</span>
          </button>
        </div>
      )}

      {/* Clean center overlay when scene is empty or all meshes are hidden */}
      {meshParts.length === 0 ? (
        <div className="viewport-empty-overlay">
          <div className="viewport-empty-card">
            <strong>No Mesh in Scene</strong>
            <span>Import a 3D mesh or pick a starter mesh from the Meshes shelf below.</span>
            <button className="btn-primary" onClick={onImportMesh}>
              Import 3D Mesh
            </button>
          </div>
        </div>
      ) : visibleCount === 0 ? (
        <div className="viewport-empty-overlay">
          <div className="viewport-empty-card">
            <strong>All Meshes Hidden ({meshParts.length})</strong>
            <span>Toggle visibility in the Meshes panel or click below to unhide.</span>
            <button className="btn-primary" onClick={onShowAllMeshes}>
              Show All Meshes
            </button>
          </div>
        </div>
      ) : null}

      <div className="viewport-controls-hint">
        LMB: Paint &nbsp;|&nbsp; RMB / Alt+LMB: Orbit &nbsp;|&nbsp; MMB: Pan &nbsp;|&nbsp; Shift+RMB: Rotate Light &nbsp;|&nbsp; F: Frame
        {hoverInfo && (
          <span className="uv-readout">
            {hoverInfo.part ? `${hoverInfo.part}  ` : ''}UV ({hoverInfo.u}, {hoverInfo.v})
          </span>
        )}
      </div>
    </div>
  );
}
