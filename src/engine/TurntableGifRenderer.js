import * as THREE from 'three';
import { buildProceduralEnvironment } from './EnvironmentFactory.js';
import { encodeGIF89a } from './GifEncoder.js';

/**
 * Renders a smooth 360° spinning PBR turntable of the active 3D mesh into an animated GIF89a Uint8Array
 */
export async function renderTurntableGIF({
  geometry,
  engine,
  envPreset = 'studio',
  envExposure = 1.15,
  showEnvBackground = true,
  size = 480,
  frameCount = 36,
  fps = 18,
  spinMode = 'mesh', // 'mesh' | 'light'
  cameraElevation = 18,
  onProgress
}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = envExposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1f2228');

  const envBundle = buildProceduralEnvironment(renderer, envPreset);
  scene.environment = envBundle.envMap;
  if (showEnvBackground) {
    scene.background = envBundle.backgroundTexture;
    scene.backgroundBlurriness = 0.38;
  }

  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 100);
  const elevRad = (cameraElevation * Math.PI) / 180;
  const dist = 3.55;
  camera.position.set(0, Math.sin(elevRad) * dist, Math.cos(elevRad) * dist);
  camera.lookAt(0, 0, 0);

  const keyLight = new THREE.DirectionalLight('#fff8ee', 1.15);
  keyLight.position.set(4, 5, 4);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight('#9ec5ff', 0.45);
  rimLight.position.set(-4, 2, -4);
  scene.add(rimLight);

  const makeTex = (canvas, isColor = false) => {
    const t = new THREE.CanvasTexture(canvas);
    t.flipY = true;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };

  const cTex = makeTex(engine.outputs.color, true);
  const rTex = makeTex(engine.outputs.roughness, false);
  const mTex = makeTex(engine.outputs.metallic, false);
  const nTex = makeTex(engine.outputs.normal, false);

  const material = new THREE.MeshStandardMaterial({
    map: cTex,
    roughnessMap: rTex,
    metalnessMap: mTex,
    normalMap: nTex,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.15,
    side: THREE.DoubleSide
  });

  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);

  const captureCanvas = document.createElement('canvas');
  captureCanvas.width = size;
  captureCanvas.height = size;
  const captureCtx = captureCanvas.getContext('2d', { willReadFrequently: true });

  const rgbaFrames = [];

  try {
    for (let i = 0; i < frameCount; i++) {
      const angle = (i / frameCount) * Math.PI * 2;
      if (spinMode === 'light') {
        if (scene.environmentRotation) scene.environmentRotation.y = angle;
        if (scene.backgroundRotation) scene.backgroundRotation.y = angle;
        keyLight.position.set(Math.cos(angle) * 5.2, 4.8, Math.sin(angle) * 5.2);
      } else {
        mesh.rotation.y = angle;
      }

      renderer.render(scene, camera);
      captureCtx.drawImage(renderer.domElement, 0, 0, size, size);
      rgbaFrames.push(captureCtx.getImageData(0, 0, size, size).data);

      if (onProgress) {
        onProgress(Math.round(((i + 1) / frameCount) * 75));
      }
      // Yield periodically so UI progress bar stays responsive
      if (i % 4 === 3) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    if (onProgress) onProgress(82);
    await new Promise((r) => setTimeout(r, 10));

    const delayCs = Math.max(2, Math.round(100 / Math.max(4, fps)));
    const gifBytes = encodeGIF89a(rgbaFrames, size, size, delayCs);
    if (onProgress) onProgress(100);
    return gifBytes;
  } finally {
    envBundle.dispose();
    cTex.dispose();
    rTex.dispose();
    mTex.dispose();
    nTex.dispose();
    material.dispose();
    renderer.dispose();
  }
}
