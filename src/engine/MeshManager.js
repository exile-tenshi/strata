import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { USDZLoader } from 'three/examples/jsm/loaders/USDZLoader.js';
import { TDSLoader } from 'three/examples/jsm/loaders/TDSLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { VRMLLoader } from 'three/examples/jsm/loaders/VRMLLoader.js';
import { AMFLoader } from 'three/examples/jsm/loaders/AMFLoader.js';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';

import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { PLYExporter } from 'three/examples/jsm/exporters/PLYExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js';
import { uint8ToBase64, encodeCanvasToFormat, resizeCanvasTo } from './ImageCodec.js';

/**
 * Generates clean box-projected UVs for any BufferGeometry missing UV coordinates
 */
function ensureUVs(geo) {
  if (geo.attributes.uv && geo.attributes.uv.count > 0) return geo;
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.computeVertexNormals();
  g.computeBoundingBox();
  const pos = g.attributes.position;
  const norm = g.attributes.normal;
  const bb = g.boundingBox;
  const size = new THREE.Vector3();
  bb.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = (pos.getX(i) - bb.min.x) / maxDim;
    const y = (pos.getY(i) - bb.min.y) / maxDim;
    const z = (pos.getZ(i) - bb.min.z) / maxDim;
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    let u = 0;
    let v = 0;
    if (nx >= ny && nx >= nz) {
      u = z;
      v = y;
    } else if (ny >= nx && ny >= nz) {
      u = x;
      v = z;
    } else {
      u = x;
      v = y;
    }
    uvs[i * 2] = Math.max(0.01, Math.min(0.99, u * 0.96 + 0.02));
    uvs[i * 2 + 1] = Math.max(0.01, Math.min(0.99, v * 0.96 + 0.02));
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return g;
}

/**
 * Bulletproof geometry sanitizer & merger:
 * - Strips morphAttributes, skinning, groups, interleaved buffers, and mismatched attributes
 * - Filters out any NaN / Infinity triangles
 * - Preserves outward triangle winding even for negative-scale / mirrored FBX submeshes
 * - Guarantees clean Float32 position(3), normal(3), uv(2) attributes and NEVER returns null
 */
function safeMergeGeometries(geometries) {
  let totalVerts = 0;
  const prepared = [];

  for (const raw of geometries) {
    if (!raw || !raw.attributes?.position || raw.attributes.position.count < 3) continue;
    let g = raw.index ? raw.toNonIndexed() : raw;
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    if (!g.attributes.uv || g.attributes.uv.count < g.attributes.position.count) {
      g = ensureUVs(g);
    }

    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    const triCount = Math.floor(pos.count / 3);
    if (triCount <= 0) continue;

    // Count finite triangles only
    const validTris = [];
    for (let t = 0; t < triCount; t++) {
      const i0 = t * 3;
      const i1 = i0 + 1;
      const i2 = i0 + 2;
      const ok =
        Number.isFinite(pos.getX(i0)) && Number.isFinite(pos.getY(i0)) && Number.isFinite(pos.getZ(i0)) &&
        Number.isFinite(pos.getX(i1)) && Number.isFinite(pos.getY(i1)) && Number.isFinite(pos.getZ(i1)) &&
        Number.isFinite(pos.getX(i2)) && Number.isFinite(pos.getY(i2)) && Number.isFinite(pos.getZ(i2));
      if (ok) validTris.push(t);
    }
    if (validTris.length === 0) continue;
    prepared.push({ pos, norm, uv, validTris });
    totalVerts += validTris.length * 3;
  }

  if (totalVerts === 0) {
    throw new Error('No valid finite 3D triangle geometry was found in the file.');
  }

  const outPos = new Float32Array(totalVerts * 3);
  const outNorm = new Float32Array(totalVerts * 3);
  const outUv = new Float32Array(totalVerts * 2);

  let vCursor = 0;
  for (const { pos, norm, uv, validTris } of prepared) {
    for (let ti = 0; ti < validTris.length; ti++) {
      const base = validTris[ti] * 3;
      for (let k = 0; k < 3; k++) {
        const src = base + k;
        const p3 = vCursor * 3;
        const p2 = vCursor * 2;
        outPos[p3] = pos.getX(src);
        outPos[p3 + 1] = pos.getY(src);
        outPos[p3 + 2] = pos.getZ(src);

        const nx = norm && Number.isFinite(norm.getX(src)) ? norm.getX(src) : 0;
        const ny = norm && Number.isFinite(norm.getY(src)) ? norm.getY(src) : 1;
        const nz = norm && Number.isFinite(norm.getZ(src)) ? norm.getZ(src) : 0;
        outNorm[p3] = nx;
        outNorm[p3 + 1] = ny;
        outNorm[p3 + 2] = nz;

        const u = uv && Number.isFinite(uv.getX(src)) ? uv.getX(src) : 0;
        const v = uv && Number.isFinite(uv.getY(src)) ? uv.getY(src) : 0;
        outUv[p2] = u;
        outUv[p2 + 1] = v;
        vCursor++;
      }
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  return merged;
}

let meshPartCounter = 1;
function makePartId() {
  return `mp_${Date.now().toString(36)}_${meshPartCounter++}`;
}

/**
 * Normalizes a list of submesh parts together as one coherent 3D assembly
 * so every submesh keeps its exact relative position and scale while fitting the viewport.
 */
function normalizeMeshParts(rawParts) {
  const sanitized = [];
  const globalBox = new THREE.Box3();

  for (let i = 0; i < rawParts.length; i++) {
    const item = rawParts[i];
    try {
      const g = safeMergeGeometries([item.geometry]);
      g.computeBoundingBox();
      if (g.boundingBox && !g.boundingBox.isEmpty()) {
        globalBox.union(g.boundingBox);
      }
      sanitized.push({
        id: makePartId(),
        name: (item.name || `Mesh ${i + 1}`).trim() || `Mesh ${i + 1}`,
        geometry: g,
        visible: true,
        triCount: Math.floor(g.attributes.position.count / 3)
      });
    } catch {
      // Skip empty/degenerate submesh cleanly
    }
  }

  if (sanitized.length === 0) {
    throw new Error('No valid finite 3D triangle geometry was found in the file.');
  }

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  globalBox.getCenter(center);
  globalBox.getSize(size);
  const maxAxis = Math.max(size.x, size.y, size.z);
  const scale = Number.isFinite(maxAxis) && maxAxis > 1e-6 ? 2.4 / maxAxis : 1.0;

  for (const part of sanitized) {
    if (Number.isFinite(center.x) && Number.isFinite(center.y) && Number.isFinite(center.z)) {
      part.geometry.translate(-center.x, -center.y, -center.z);
    }
    part.geometry.scale(scale, scale, scale);
    part.geometry.computeVertexNormals();
    part.geometry.computeBoundingBox();
    part.geometry.computeBoundingSphere();
  }

  return sanitized;
}

/**
 * Merges currently visible mesh parts into a single BufferGeometry for baking, export, or turntable rendering
 */
export function mergeVisiblePartsGeometry(parts) {
  const visibleGeos = (parts || [])
    .filter((p) => p.visible && p.geometry)
    .map((p) => p.geometry);
  if (visibleGeos.length === 0) return null;
  const merged = safeMergeGeometries(visibleGeos);
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Normalizes geometry: centers to origin, scales uniformly to fit viewport, computes clean bounds
 */
function normalizeGeometry(rawGeo) {
  const g = safeMergeGeometries([rawGeo]);

  g.computeBoundingBox();
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  g.boundingBox.getCenter(center);
  g.boundingBox.getSize(size);
  const maxAxis = Math.max(size.x, size.y, size.z);
  const scale = Number.isFinite(maxAxis) && maxAxis > 1e-6 ? 2.4 / maxAxis : 1.0;

  if (Number.isFinite(center.x) && Number.isFinite(center.y) && Number.isFinite(center.z)) {
    g.translate(-center.x, -center.y, -center.z);
  }
  g.scale(scale, scale, scale);
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function remapUVRect(geo, u0, v0, u1, v1) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, u0 + u * (u1 - u0), v0 + v * (v1 - v0));
  }
  uv.needsUpdate = true;
  return geo;
}

function createBeveledBoxGeometry() {
  const shape = new THREE.Shape();
  const s = 0.85;
  const r = 0.14;
  shape.moveTo(-s + r, -s);
  shape.lineTo(s - r, -s);
  shape.quadraticCurveTo(s, -s, s, -s + r);
  shape.lineTo(s, s - r);
  shape.quadraticCurveTo(s, s, s - r, s);
  shape.lineTo(-s + r, s);
  shape.quadraticCurveTo(-s, s, -s, s - r);
  shape.lineTo(-s, -s + r);
  shape.quadraticCurveTo(-s, -s, -s + r, -s);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.45,
    bevelEnabled: true,
    bevelSegments: 5,
    steps: 2,
    bevelSize: 0.14,
    bevelThickness: 0.14
  });
  geo.center();
  geo.deleteAttribute('uv');
  return normalizeGeometry(geo);
}

function createShaderOrbParts() {
  const sphere = new THREE.SphereGeometry(0.96, 64, 48).toNonIndexed();
  sphere.translate(0, 0.22, 0);
  remapUVRect(sphere, 0.02, 0.34, 0.98, 0.98);

  const collar = new THREE.TorusGeometry(0.84, 0.13, 24, 64).toNonIndexed();
  collar.rotateX(Math.PI / 2);
  collar.translate(0, -0.34, 0);
  remapUVRect(collar, 0.02, 0.18, 0.98, 0.32);

  const base = new THREE.CylinderGeometry(0.92, 1.06, 0.36, 56, 2).toNonIndexed();
  base.translate(0, -0.68, 0);
  remapUVRect(base, 0.02, 0.02, 0.98, 0.16);

  const crown = new THREE.TorusGeometry(0.36, 0.08, 18, 48).toNonIndexed();
  crown.rotateX(Math.PI / 2);
  crown.translate(0, 1.12, 0);
  remapUVRect(crown, 0.55, 0.18, 0.98, 0.32);

  return normalizeMeshParts([
    { name: 'Orb_Shell', geometry: sphere },
    { name: 'Orb_Collar', geometry: collar },
    { name: 'Pedestal_Base', geometry: base },
    { name: 'Top_Crown', geometry: crown }
  ]);
}

function createBarrelParts() {
  const body = new THREE.CylinderGeometry(0.75, 0.75, 1.9, 56, 12).toNonIndexed();
  remapUVRect(body, 0.02, 0.24, 0.98, 0.98);

  const parts = [{ name: 'Barrel_Body', geometry: body }];
  const ribLabels = ['Lower_Rib', 'Center_Rib', 'Upper_Rib'];
  [-0.55, 0.0, 0.55].forEach((yPos, idx) => {
    const rib = new THREE.TorusGeometry(0.77, 0.055, 14, 56).toNonIndexed();
    rib.rotateX(Math.PI / 2);
    rib.translate(0, yPos, 0);
    remapUVRect(rib, 0.02, 0.04, 0.98, 0.20);
    parts.push({ name: ribLabels[idx], geometry: rib });
  });

  return normalizeMeshParts(parts);
}

export function createStarterMeshParts(meshId) {
  switch (meshId) {
    case 'sphere':
      return normalizeMeshParts([{ name: 'Sphere', geometry: new THREE.SphereGeometry(1.1, 64, 48) }]);
    case 'rounded-box':
      return normalizeMeshParts([{ name: 'Beveled_Cube', geometry: createBeveledBoxGeometry() }]);
    case 'torus-knot':
      return normalizeMeshParts([
        { name: 'Torus_Knot', geometry: new THREE.TorusKnotGeometry(0.75, 0.26, 160, 28) }
      ]);
    case 'sci-fi-crate':
      return createBarrelParts();
    case 'shader-orb':
    default:
      return createShaderOrbParts();
  }
}

export function createStarterMeshGeometry(meshId) {
  return mergeVisiblePartsGeometry(createStarterMeshParts(meshId));
}

/**
 * Universal 3D Mesh Importer supporting Blender & Substance Painter formats:
 * .fbx, .obj, .glb, .gltf, .dae, .stl, .ply, .usdz, .3ds, .3mf, .wrl, .amf, .svg
 */
export async function loadCustomMeshFromBuffer(name, ext, arrayBuffer) {
  const lowerExt = ext.toLowerCase();
  const collected = [];

  // Silent LoadingManager prevents external relative texture URLs inside FBX/OBJ/DAE from failing in file:// Electron
  const silentManager = new THREE.LoadingManager();
  silentManager.setURLModifier(() =>
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
  );

  const flipTriangleWinding = (g) => {
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    for (let i = 0; i + 2 < pos.count; i += 3) {
      // Swap vertex i+1 and i+2
      const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
      pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
      pos.setXYZ(i + 2, x1, y1, z1);
      if (norm) {
        const nx1 = norm.getX(i + 1), ny1 = norm.getY(i + 1), nz1 = norm.getZ(i + 1);
        norm.setXYZ(i + 1, norm.getX(i + 2), norm.getY(i + 2), norm.getZ(i + 2));
        norm.setXYZ(i + 2, nx1, ny1, nz1);
      }
      if (uv) {
        const u1 = uv.getX(i + 1), v1 = uv.getY(i + 1);
        uv.setXY(i + 1, uv.getX(i + 2), uv.getY(i + 2));
        uv.setXY(i + 2, u1, v1);
      }
    }
  };

  const pushGeometry = (rawGeo, matrix = null, partName = '') => {
    if (!rawGeo || !rawGeo.attributes?.position || rawGeo.attributes.position.count < 3) return;
    // Strip morphTargets / groups / skinning immediately before cloning/transforming
    let g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
    g.morphAttributes = {};
    g.clearGroups();

    if (matrix) {
      const det = matrix.determinant();
      if (Number.isFinite(det) && Math.abs(det) > 1e-12) {
        g.applyMatrix4(matrix);
        if (det < 0) {
          flipTriangleWinding(g);
        }
      }
    }
    g = ensureUVs(g);
    g.computeVertexNormals();
    const fallbackName = `${name.replace(/\.[^.]+$/, '')}_${collected.length + 1}`;
    collected.push({
      name: partName || fallbackName,
      geometry: g
    });
  };

  const extractMeshes = (root) => {
    if (!root) return;
    root.updateMatrixWorld(true);
    root.traverse((child) => {
      if ((child.isMesh || child.isSkinnedMesh) && child.geometry) {
        pushGeometry(child.geometry, child.matrixWorld, child.name || child.parent?.name || '');
      }
    });
  };

  if (lowerExt === '.obj') {
    const text = new TextDecoder('utf-8').decode(arrayBuffer);
    const obj = new OBJLoader(silentManager).parse(text);
    extractMeshes(obj);
  } else if (lowerExt === '.glb' || lowerExt === '.gltf') {
    const loader = new GLTFLoader(silentManager);
    const gltf = await new Promise((resolve, reject) => {
      loader.parse(arrayBuffer, '', resolve, reject);
    });
    extractMeshes(gltf.scene);
  } else if (lowerExt === '.fbx') {
    const loader = new FBXLoader(silentManager);
    const fbx = loader.parse(arrayBuffer, '');
    extractMeshes(fbx);
  } else if (lowerExt === '.dae') {
    const text = new TextDecoder('utf-8').decode(arrayBuffer);
    const collada = new ColladaLoader(silentManager).parse(text, '');
    extractMeshes(collada.scene);
  } else if (lowerExt === '.stl') {
    const geo = new STLLoader(silentManager).parse(arrayBuffer);
    pushGeometry(geo);
  } else if (lowerExt === '.ply') {
    const geo = new PLYLoader(silentManager).parse(arrayBuffer);
    pushGeometry(geo);
  } else if (lowerExt === '.usdz') {
    const group = new USDZLoader(silentManager).parse(arrayBuffer);
    extractMeshes(group);
  } else if (lowerExt === '.3ds') {
    const group = new TDSLoader(silentManager).parse(arrayBuffer, '');
    extractMeshes(group);
  } else if (lowerExt === '.3mf') {
    const group = new ThreeMFLoader(silentManager).parse(arrayBuffer);
    extractMeshes(group);
  } else if (lowerExt === '.wrl') {
    const text = new TextDecoder('utf-8').decode(arrayBuffer);
    const scene = new VRMLLoader(silentManager).parse(text, '');
    extractMeshes(scene);
  } else if (lowerExt === '.amf') {
    const group = new AMFLoader(silentManager).parse(arrayBuffer);
    extractMeshes(group);
  } else if (lowerExt === '.svg') {
    const text = new TextDecoder('utf-8').decode(arrayBuffer);
    const svgData = new SVGLoader(silentManager).parse(text);
    for (const path of svgData.paths) {
      const shapes = SVGLoader.createShapes(path);
      for (const shape of shapes) {
        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: 12,
          bevelEnabled: true,
          bevelThickness: 2,
          bevelSize: 1.5,
          bevelSegments: 2
        });
        geo.scale(1, -1, 1);
        geo.deleteAttribute('uv');
        pushGeometry(geo);
      }
    }
  } else {
    throw new Error(`Unsupported 3D mesh format: ${ext}`);
  }

  if (collected.length === 0) {
    throw new Error('No paintable 3D mesh geometry was found in the file (it may only contain cameras, lights, or armatures).');
  }

  const parts = normalizeMeshParts(collected);
  return {
    name,
    parts,
    geometry: mergeVisiblePartsGeometry(parts)
  };
}

/**
 * Generates clean COLLADA 1.4.1 (.dae) XML with geometry, normals, UVs, and material
 */
function buildColladaXML(geometry, assetName, colorFilename) {
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  const vCount = pos.count;
  const triCount = Math.floor(vCount / 3);

  const posArr = [];
  const normArr = [];
  const uvArr = [];
  const pArr = [];

  for (let i = 0; i < vCount; i++) {
    posArr.push(pos.getX(i).toFixed(5), pos.getY(i).toFixed(5), pos.getZ(i).toFixed(5));
    normArr.push(norm.getX(i).toFixed(5), norm.getY(i).toFixed(5), norm.getZ(i).toFixed(5));
    uvArr.push(uv.getX(i).toFixed(5), uv.getY(i).toFixed(5));
    pArr.push(i, i, i);
  }

  const safeId = assetName.replace(/[^a-zA-Z0-9_]/g, '_') || 'StrataMesh';

  return `<?xml version="1.0" encoding="utf-8"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
  <asset>
    <contributor><authoring_tool>Strata 3D PBR Painter</authoring_tool></contributor>
    <created>${new Date().toISOString()}</created>
    <modified>${new Date().toISOString()}</modified>
    <up_axis>Y_UP</up_axis>
  </asset>
  <library_images>
    <image id="${safeId}_albedo_img" name="${safeId}_albedo_img">
      <init_from>${colorFilename}</init_from>
    </image>
  </library_images>
  <library_effects>
    <effect id="${safeId}_effect">
      <profile_COMMON>
        <newparam sid="${safeId}_surface"><surface type="2D"><init_from>${safeId}_albedo_img</init_from></surface></newparam>
        <newparam sid="${safeId}_sampler"><sampler2D><source>${safeId}_surface</source></sampler2D></newparam>
        <technique sid="common">
          <phong>
            <diffuse><texture texture="${safeId}_sampler" texcoord="UVMap"/></diffuse>
          </phong>
        </technique>
      </profile_COMMON>
    </effect>
  </library_effects>
  <library_materials>
    <material id="${safeId}_mat" name="${safeId}_Material">
      <instance_effect url="#${safeId}_effect"/>
    </material>
  </library_materials>
  <library_geometries>
    <geometry id="${safeId}_geom" name="${safeId}">
      <mesh>
        <source id="${safeId}_pos">
          <float_array id="${safeId}_pos_arr" count="${vCount * 3}">${posArr.join(' ')}</float_array>
          <technique_common><accessor source="#${safeId}_pos_arr" count="${vCount}" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common>
        </source>
        <source id="${safeId}_norm">
          <float_array id="${safeId}_norm_arr" count="${vCount * 3}">${normArr.join(' ')}</float_array>
          <technique_common><accessor source="#${safeId}_norm_arr" count="${vCount}" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common>
        </source>
        <source id="${safeId}_uv">
          <float_array id="${safeId}_uv_arr" count="${vCount * 2}">${uvArr.join(' ')}</float_array>
          <technique_common><accessor source="#${safeId}_uv_arr" count="${vCount}" stride="2"><param name="S" type="float"/><param name="T" type="float"/></accessor></technique_common>
        </source>
        <vertices id="${safeId}_verts"><input semantic="POSITION" source="#${safeId}_pos"/></vertices>
        <triangles material="MaterialSymbol" count="${triCount}">
          <input semantic="VERTEX" source="#${safeId}_verts" offset="0"/>
          <input semantic="NORMAL" source="#${safeId}_norm" offset="1"/>
          <input semantic="TEXCOORD" source="#${safeId}_uv" offset="2" set="0"/>
          <p>${pArr.join(' ')}</p>
        </triangles>
      </mesh>
    </geometry>
  </library_geometries>
  <library_visual_scenes>
    <visual_scene id="Scene" name="Scene">
      <node id="${safeId}_node" name="${safeId}">
        <instance_geometry url="#${safeId}_geom">
          <bind_material><technique_common><instance_material symbol="MaterialSymbol" target="#${safeId}_mat"><bind_vertex_input semantic="UVMap" input_semantic="TEXCOORD" input_set="0"/></instance_material></technique_common></bind_material>
        </instance_geometry>
      </node>
    </visual_scene>
  </library_visual_scenes>
  <scene><instance_visual_scene url="#Scene"/></scene>
</COLLADA>`;
}

/**
 * Universal 3D Mesh + PBR Material Exporter
 * Supports: glb, gltf, usdz, obj (+mtl +textures), dae (+textures), ply, stl, blend (via Blender bridge)
 */
export async function exportMeshWithMaterial(geometry, engine, options = {}) {
  const {
    format = 'glb',
    baseName = 'Strata_Asset',
    textureResolution = engine.resolution,
    binary = true,
    includeTextures = true
  } = options;

  const safeName = (baseName || 'Strata_Asset').replace(/[^a-zA-Z0-9_-]/g, '_');
  const fmt = format.toLowerCase();

  // Build Three.js Mesh with live PBR CanvasTextures for embedded-material formats (GLB, GLTF, USDZ)
  const buildTexturedScene = () => {
    const colorCanvas = resizeCanvasTo(engine.outputs.color, textureResolution);
    const ormCanvas = engine.buildORMCanvas(textureResolution);
    const normalCanvas = resizeCanvasTo(engine.outputs.normal, textureResolution);

    const colorTex = new THREE.CanvasTexture(colorCanvas);
    colorTex.colorSpace = THREE.SRGBColorSpace;
    colorTex.flipY = false;

    const mrTex = new THREE.CanvasTexture(ormCanvas);
    mrTex.flipY = false;

    const normTex = new THREE.CanvasTexture(normalCanvas);
    normTex.flipY = false;

    // Flip UV.y on a cloned geometry for glTF/USDZ standard flipY=false CanvasTexture export
    const exportGeo = geometry.clone();
    const uv = exportGeo.attributes.uv;
    if (uv) {
      for (let i = 0; i < uv.count; i++) {
        uv.setY(i, 1 - uv.getY(i));
      }
      uv.needsUpdate = true;
    }

    const mat = new THREE.MeshStandardMaterial({
      name: `${safeName}_Material`,
      map: includeTextures ? colorTex : null,
      roughnessMap: includeTextures ? mrTex : null,
      metalnessMap: includeTextures ? mrTex : null,
      aoMap: includeTextures ? mrTex : null,
      normalMap: includeTextures ? normTex : null,
      roughness: 1.0,
      metalness: 1.0
    });

    const mesh = new THREE.Mesh(exportGeo, mat);
    mesh.name = safeName;
    const scene = new THREE.Scene();
    scene.name = `${safeName}_Scene`;
    scene.add(mesh);

    return {
      scene,
      mesh,
      dispose: () => {
        exportGeo.dispose();
        mat.dispose();
        colorTex.dispose();
        mrTex.dispose();
        normTex.dispose();
      }
    };
  };

  if (fmt === 'glb' || fmt === 'gltf' || fmt === 'blend') {
    const bundle = buildTexturedScene();
    try {
      const exporter = new GLTFExporter();
      const isBinary = fmt === 'glb' || fmt === 'blend';
      const result = await exporter.parseAsync(bundle.scene, { binary: isBinary });
      if (isBinary) {
        const bytes = new Uint8Array(result);
        return {
          ext: fmt,
          suggestedName: `${safeName}.${fmt}`,
          primaryBase64: uint8ToBase64(bytes),
          convertToBlend: fmt === 'blend',
          sidecarFiles: []
        };
      }
      return {
        ext: 'gltf',
        suggestedName: `${safeName}.gltf`,
        primaryText: JSON.stringify(result, null, 2),
        sidecarFiles: []
      };
    } finally {
      bundle.dispose();
    }
  }

  if (fmt === 'usdz') {
    const bundle = buildTexturedScene();
    try {
      const exporter = new USDZExporter();
      const usdzBytes = await exporter.parseAsync(bundle.scene);
      return {
        ext: 'usdz',
        suggestedName: `${safeName}.usdz`,
        primaryBase64: uint8ToBase64(usdzBytes),
        sidecarFiles: []
      };
    } finally {
      bundle.dispose();
    }
  }

  if (fmt === 'obj') {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name: `${safeName}_Mat` }));
    mesh.name = safeName;
    const rawObj = new OBJExporter().parse(mesh);
    const mtlName = `${safeName}.mtl`;
    const objWithMtl = `mtllib ${mtlName}\nusemtl ${safeName}_Mat\n${rawObj}`;

    const sidecarFiles = [];
    if (includeTextures) {
      const cEnc = await encodeCanvasToFormat(resizeCanvasTo(engine.outputs.color, textureResolution), 'png');
      const rEnc = await encodeCanvasToFormat(resizeCanvasTo(engine.outputs.roughness, textureResolution), 'png');
      const mEnc = await encodeCanvasToFormat(resizeCanvasTo(engine.outputs.metallic, textureResolution), 'png');
      const nEnc = await encodeCanvasToFormat(resizeCanvasTo(engine.outputs.normal, textureResolution), 'png');
      const hEnc = await encodeCanvasToFormat(resizeCanvasTo(engine.outputs.height, textureResolution), 'png');

      const mtlText = [
        `# Exported by Strata 3D PBR Painter`,
        `newmtl ${safeName}_Mat`,
        `Kd 1.000 1.000 1.000`,
        `Pr 1.000`,
        `Pm 1.000`,
        `map_Kd ${safeName}_BaseColor.png`,
        `map_Pr ${safeName}_Roughness.png`,
        `map_Pm ${safeName}_Metallic.png`,
        `norm ${safeName}_Normal.png`,
        `map_Bump ${safeName}_Normal.png`,
        `disp ${safeName}_Height.png`
      ].join('\n');

      sidecarFiles.push(
        { filename: mtlName, text: mtlText },
        { filename: `${safeName}_BaseColor.png`, base64: cEnc.base64 },
        { filename: `${safeName}_Roughness.png`, base64: rEnc.base64 },
        { filename: `${safeName}_Metallic.png`, base64: mEnc.base64 },
        { filename: `${safeName}_Normal.png`, base64: nEnc.base64 },
        { filename: `${safeName}_Height.png`, base64: hEnc.base64 }
      );
    }

    return {
      ext: 'obj',
      suggestedName: `${safeName}.obj`,
      primaryText: objWithMtl,
      sidecarFiles
    };
  }

  if (fmt === 'dae') {
    const colorFilename = `${safeName}_BaseColor.png`;
    const daeXml = buildColladaXML(geometry, safeName, colorFilename);
    const sidecarFiles = [];
    if (includeTextures) {
      const cEnc = await encodeCanvasToFormat(resizeCanvasTo(engine.outputs.color, textureResolution), 'png');
      sidecarFiles.push({ filename: colorFilename, base64: cEnc.base64 });
    }
    return {
      ext: 'dae',
      suggestedName: `${safeName}.dae`,
      primaryText: daeXml,
      sidecarFiles
    };
  }

  if (fmt === 'ply') {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    const exporter = new PLYExporter();
    const res = await new Promise((resolve) => {
      exporter.parse(mesh, resolve, { binary });
    });
    if (binary) {
      return {
        ext: 'ply',
        suggestedName: `${safeName}.ply`,
        primaryBase64: uint8ToBase64(new Uint8Array(res)),
        sidecarFiles: []
      };
    }
    return {
      ext: 'ply',
      suggestedName: `${safeName}.ply`,
      primaryText: res,
      sidecarFiles: []
    };
  }

  if (fmt === 'stl') {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    const exporter = new STLExporter();
    const res = exporter.parse(mesh, { binary });
    if (binary) {
      const bytes = new Uint8Array(res.buffer, res.byteOffset, res.byteLength);
      return {
        ext: 'stl',
        suggestedName: `${safeName}.stl`,
        primaryBase64: uint8ToBase64(bytes),
        sidecarFiles: []
      };
    }
    return {
      ext: 'stl',
      suggestedName: `${safeName}.stl`,
      primaryText: res,
      sidecarFiles: []
    };
  }

  throw new Error(`Unsupported export format: ${format}`);
}

/**
 * Bakes fast Curvature, Ambient Occlusion (AO), and UV Wireframe maps directly from the 3D geometry
 * Handles UDIM/tiled UVs, very high-poly FBX meshes, and never throws.
 */
export function bakeMeshMaps(geometry, mapSize = 512) {
  const makeSolidCanvas = (sz, fill) => {
    const c = document.createElement('canvas');
    c.width = sz;
    c.height = sz;
    const ctx = c.getContext('2d');
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, sz, sz);
    return c;
  };

  try {
    const pos = geometry.attributes.position;
    const norm = geometry.attributes.normal;
    const uv = geometry.attributes.uv;
    const vertCount = pos.count;
    const triCount = Math.floor(vertCount / 3);

    // Scale bake resolution gently on dense high-poly FBX meshes so import stays snappy
    const effMapSize = triCount > 80000 ? 256 : mapSize;
    const wrap01 = (v) => ((v % 1) + 1) % 1;

    // 3. Render crisp UV Wireframe overlay canvas (capped stride for huge meshes)
    const uvSize = 1024;
    const uvCanvas = document.createElement('canvas');
    uvCanvas.width = uvSize;
    uvCanvas.height = uvSize;
    const uCtx = uvCanvas.getContext('2d');
    uCtx.clearRect(0, 0, uvSize, uvSize);
    uCtx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    uCtx.lineWidth = 1;
    const uvStride = triCount > 120000 ? Math.ceil(triCount / 120000) : 1;
    uCtx.beginPath();
    for (let t = 0; t < triCount; t += uvStride) {
      const i0 = t * 3;
      const i1 = i0 + 1;
      const i2 = i0 + 2;
      const ax = wrap01(uv.getX(i0)) * uvSize;
      const ay = (1 - wrap01(uv.getY(i0))) * uvSize;
      const bx = wrap01(uv.getX(i1)) * uvSize;
      const by = (1 - wrap01(uv.getY(i1))) * uvSize;
      const cx = wrap01(uv.getX(i2)) * uvSize;
      const cy = (1 - wrap01(uv.getY(i2))) * uvSize;
      // Skip seam-wrapping lines spanning > 70% of UV tile
      if (Math.abs(ax - bx) > uvSize * 0.7 || Math.abs(bx - cx) > uvSize * 0.7 || Math.abs(cx - ax) > uvSize * 0.7) {
        continue;
      }
      uCtx.moveTo(ax, ay);
      uCtx.lineTo(bx, by);
      uCtx.lineTo(cx, cy);
      uCtx.lineTo(ax, ay);
    }
    uCtx.stroke();

    // Fast path for extremely dense sculpted FBX meshes (>150k tris) so UI never stalls
    if (triCount > 150000) {
      return {
        curvature: makeSolidCanvas(effMapSize, '#808080'),
        ao: makeSolidCanvas(effMapSize, '#d8d8d8'),
        uvWireframe: uvCanvas
      };
    }

    const spatialMap = new Map();
    const keyOf = (x, y, z) =>
      `${Math.round(x * 160)},${Math.round(y * 160)},${Math.round(z * 160)}`;

    const groups = [];
    const vertGroupIdx = new Int32Array(vertCount);

    for (let i = 0; i < vertCount; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const k = keyOf(x, y, z);
      let gi = spatialMap.get(k);
      if (gi === undefined) {
        gi = groups.length;
        spatialMap.set(k, gi);
        groups.push({ x, y, z, nx: 0, ny: 0, nz: 0, count: 0, neighbors: new Set() });
      }
      const grp = groups[gi];
      grp.nx += norm.getX(i);
      grp.ny += norm.getY(i);
      grp.nz += norm.getZ(i);
      grp.count++;
      vertGroupIdx[i] = gi;
    }

    for (const grp of groups) {
      const len = Math.hypot(grp.nx, grp.ny, grp.nz) || 1;
      grp.nx /= len;
      grp.ny /= len;
      grp.nz /= len;
    }

    for (let t = 0; t < triCount; t++) {
      const g0 = vertGroupIdx[t * 3];
      const g1 = vertGroupIdx[t * 3 + 1];
      const g2 = vertGroupIdx[t * 3 + 2];
      if (g0 !== g1) { groups[g0].neighbors.add(g1); groups[g1].neighbors.add(g0); }
      if (g1 !== g2) { groups[g1].neighbors.add(g2); groups[g2].neighbors.add(g1); }
      if (g2 !== g0) { groups[g2].neighbors.add(g0); groups[g0].neighbors.add(g2); }
    }

    const groupCurv = new Float32Array(groups.length);
    const groupAO = new Float32Array(groups.length);

    for (let gi = 0; gi < groups.length; gi++) {
      const g = groups[gi];
      let curvSum = 0;
      let cnt = 0;
      for (const ni of g.neighbors) {
        const nb = groups[ni];
        const dx = nb.x - g.x;
        const dy = nb.y - g.y;
        const dz = nb.z - g.z;
        const dist = Math.hypot(dx, dy, dz) || 1;
        const dot = (g.nx * dx + g.ny * dy + g.nz * dz) / dist;
        const nDiff = 1 - (g.nx * nb.nx + g.ny * nb.ny + g.nz * nb.nz);
        curvSum += -dot * 2.2 + (dot < 0 ? nDiff * 0.8 : -nDiff * 0.8);
        cnt++;
      }
      const avgCurv = cnt > 0 ? curvSum / cnt : 0;
      groupCurv[gi] = Math.max(0, Math.min(1, 0.5 + avgCurv * 0.85));

      const upward = g.ny * 0.2 + 0.8;
      const concavePenalty = avgCurv < 0 ? Math.min(0.65, -avgCurv * 1.4) : 0;
      const heightBias = Math.max(0, Math.min(1, (g.y + 1.2) / 2.4)) * 0.22 + 0.78;
      groupAO[gi] = Math.max(0.08, Math.min(1, upward * heightBias - concavePenalty));
    }

    const curvBuf = new Float32Array(effMapSize * effMapSize).fill(-1);
    const aoBuf = new Float32Array(effMapSize * effMapSize).fill(-1);
    const edgeFn = (ax, ay, bx, by, cx, cy) => (cx - ax) * (by - ay) - (cy - ay) * (bx - ax);

    for (let t = 0; t < triCount; t++) {
      const i0 = t * 3;
      const i1 = i0 + 1;
      const i2 = i0 + 2;

      const x0 = wrap01(uv.getX(i0)) * effMapSize;
      const y0 = (1 - wrap01(uv.getY(i0))) * effMapSize;
      const x1 = wrap01(uv.getX(i1)) * effMapSize;
      const y1 = (1 - wrap01(uv.getY(i1))) * effMapSize;
      const x2 = wrap01(uv.getX(i2)) * effMapSize;
      const y2 = (1 - wrap01(uv.getY(i2))) * effMapSize;

      const area = edgeFn(x0, y0, x1, y1, x2, y2);
      if (Math.abs(area) < 1e-4) continue;

      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxX = Math.min(effMapSize - 1, Math.ceil(Math.max(x0, x1, x2)));
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxY = Math.min(effMapSize - 1, Math.ceil(Math.max(y0, y1, y2)));

      // Skip huge seam-wrapping triangles
      if (maxX - minX > effMapSize * 0.75 || maxY - minY > effMapSize * 0.75) continue;

      const c0 = groupCurv[vertGroupIdx[i0]];
      const c1 = groupCurv[vertGroupIdx[i1]];
      const c2 = groupCurv[vertGroupIdx[i2]];

      const a0 = groupAO[vertGroupIdx[i0]];
      const a1 = groupAO[vertGroupIdx[i1]];
      const a2 = groupAO[vertGroupIdx[i2]];

      const invArea = 1 / area;
      const sign = area > 0 ? 1 : -1;

      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const w0 = edgeFn(x1, y1, x2, y2, px + 0.5, py + 0.5) * sign;
          const w1 = edgeFn(x2, y2, x0, y0, px + 0.5, py + 0.5) * sign;
          const w2 = edgeFn(x0, y0, x1, y1, px + 0.5, py + 0.5) * sign;
          if (w0 >= -0.001 && w1 >= -0.001 && w2 >= -0.001) {
            const b0 = w0 * sign * invArea;
            const b1 = w1 * sign * invArea;
            const b2 = w2 * sign * invArea;
            const idx = py * effMapSize + px;
            curvBuf[idx] = b0 * c0 + b1 * c1 + b2 * c2;
            aoBuf[idx] = b0 * a0 + b1 * a1 + b2 * a2;
          }
        }
      }
    }

    const bufToCanvas = (buf, defaultVal) => {
      const canvas = document.createElement('canvas');
      canvas.width = effMapSize;
      canvas.height = effMapSize;
      const ctx = canvas.getContext('2d');
      const img = ctx.createImageData(effMapSize, effMapSize);
      for (let i = 0; i < buf.length; i++) {
        const v = buf[i] < 0 ? defaultVal : buf[i];
        const byte = Math.max(0, Math.min(255, Math.round(v * 255)));
        img.data[i * 4] = byte;
        img.data[i * 4 + 1] = byte;
        img.data[i * 4 + 2] = byte;
        img.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    };

    return {
      curvature: bufToCanvas(curvBuf, 0.5),
      ao: bufToCanvas(aoBuf, 0.85),
      uvWireframe: uvCanvas
    };
  } catch (err) {
    console.warn('Mesh map baking fell back to neutral maps:', err);
    return {
      curvature: makeSolidCanvas(256, '#808080'),
      ao: makeSolidCanvas(256, '#d8d8d8'),
      uvWireframe: makeSolidCanvas(256, 'rgba(0,0,0,0)')
    };
  }
}
