import * as THREE from 'three';
import { ENVIRONMENT_PRESETS } from '../data/presets.js';

const customEnvironments = new Map();

export function registerCustomEnvironment(id, { name, canvas, hdrTexture }) {
  customEnvironments.set(id, { id, name, canvas, hdrTexture });
}

/**
 * Generates procedural equirectangular studio HDRI textures OR builds PMREM from an imported .HDR/.EXR/Image
 */
export function buildProceduralEnvironment(renderer, envId = 'studio') {
  if (customEnvironments.has(envId)) {
    const custom = customEnvironments.get(envId);
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    let sourceTex;
    let bgTex;
    if (custom.hdrTexture) {
      sourceTex = custom.hdrTexture;
      sourceTex.mapping = THREE.EquirectangularReflectionMapping;
      bgTex = new THREE.CanvasTexture(custom.canvas);
      bgTex.mapping = THREE.EquirectangularReflectionMapping;
      bgTex.colorSpace = THREE.SRGBColorSpace;
      bgTex.needsUpdate = true;
    } else {
      sourceTex = new THREE.CanvasTexture(custom.canvas);
      sourceTex.mapping = THREE.EquirectangularReflectionMapping;
      sourceTex.colorSpace = THREE.SRGBColorSpace;
      sourceTex.needsUpdate = true;
      bgTex = sourceTex;
    }

    const envRT = pmrem.fromEquirectangular(sourceTex);
    pmrem.dispose();

    return {
      envMap: envRT.texture,
      backgroundTexture: bgTex,
      dispose: () => {
        envRT.dispose();
        if (bgTex && bgTex !== custom.hdrTexture) bgTex.dispose();
      },
      preset: { id: envId, name: custom.name }
    };
  }

  const preset = ENVIRONMENT_PRESETS.find((e) => e.id === envId) || ENVIRONMENT_PRESETS[0];

  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, preset.skyTop);
  grad.addColorStop(0.48, preset.skyMid);
  grad.addColorStop(0.55, preset.skyBottom);
  grad.addColorStop(1.0, '#0c0d10');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const drawSoftbox = (cx, cy, rx, ry, color, alpha = 1) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawSoftbox(w * 0.28, h * 0.26, 74, 42, preset.keyColor, 1.0);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fillRect(w * 0.21, h * 0.19, w * 0.14, h * 0.1);
  drawSoftbox(w * 0.72, h * 0.34, 82, 46, preset.fillColor, 0.9);
  drawSoftbox(w * 0.52, h * 0.22, 60, 26, preset.rimColor, 0.95);
  drawSoftbox(w * 0.12, h * 0.58, 90, 18, preset.fillColor, 0.4);
  drawSoftbox(w * 0.85, h * 0.56, 75, 18, preset.keyColor, 0.35);

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  equirect.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(equirect);
  pmrem.dispose();

  return {
    envMap: envRT.texture,
    backgroundTexture: equirect,
    dispose: () => {
      envRT.dispose();
      equirect.dispose();
    },
    preset
  };
}
