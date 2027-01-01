// Built-in PBR Materials, Smart Materials, Brushes, Environments, and Starter Meshes

export const MATERIAL_PRESETS = [
  {
    id: 'painted-steel',
    name: 'Painted Steel',
    category: 'Metal',
    baseColor: '#3a668c',
    secondaryColor: '#2a4d6b',
    roughness: 0.36,
    metallic: 0.15,
    height: 0.5,
    fillPattern: 'solid',
    previewGradient: 'radial-gradient(circle at 32% 28%, #6aa4d6, #3a668c 55%, #1d354b)'
  },
  {
    id: 'brushed-aluminum',
    name: 'Brushed Aluminum',
    category: 'Metal',
    baseColor: '#cfd5dc',
    secondaryColor: '#98a3b0',
    roughness: 0.28,
    metallic: 0.96,
    height: 0.5,
    fillPattern: 'brushed',
    uvScale: 4,
    patternIntensity: 0.65,
    previewGradient: 'radial-gradient(circle at 30% 25%, #ffffff, #c8d0d8 48%, #5e6773)'
  },
  {
    id: 'polished-gold',
    name: 'Polished Gold',
    category: 'Metal',
    baseColor: '#f2c14e',
    secondaryColor: '#c98f22',
    roughness: 0.16,
    metallic: 1.0,
    height: 0.5,
    fillPattern: 'solid',
    previewGradient: 'radial-gradient(circle at 32% 26%, #fff5cc, #f2c14e 45%, #7a5208)'
  },
  {
    id: 'hammered-iron',
    name: 'Hammered Iron',
    category: 'Metal',
    baseColor: '#4e545c',
    secondaryColor: '#2d3138',
    roughness: 0.44,
    metallic: 0.92,
    height: 0.5,
    fillPattern: 'hammered',
    uvScale: 5,
    patternIntensity: 0.85,
    previewGradient: 'radial-gradient(circle at 30% 28%, #8f99a6, #4e545c 50%, #1c1f24)'
  },
  {
    id: 'oxidized-copper',
    name: 'Oxidized Copper',
    category: 'Metal',
    baseColor: '#c8734b',
    secondaryColor: '#4e9b86',
    roughness: 0.35,
    metallic: 0.88,
    height: 0.5,
    fillPattern: 'rust',
    uvScale: 4,
    patternIntensity: 0.7,
    previewGradient: 'radial-gradient(circle at 32% 28%, #f0a47f, #4e9b86 58%, #3c261c)'
  },
  {
    id: 'rust-heavy',
    name: 'Heavy Rust',
    category: 'Damage',
    baseColor: '#6b361f',
    secondaryColor: '#a64d24',
    roughness: 0.86,
    metallic: 0.08,
    height: 0.56,
    fillPattern: 'rust',
    uvScale: 5,
    patternIntensity: 0.9,
    previewGradient: 'radial-gradient(circle at 35% 30%, #c46435, #7d3a1c 55%, #36180b)'
  },
  {
    id: 'carbon-fiber',
    name: 'Carbon Fiber',
    category: 'Tech',
    baseColor: '#25282e',
    secondaryColor: '#111317',
    roughness: 0.28,
    metallic: 0.35,
    height: 0.5,
    fillPattern: 'carbon',
    uvScale: 5,
    patternIntensity: 0.8,
    previewGradient: 'radial-gradient(circle at 32% 26%, #59606e, #202329 52%, #090a0d)'
  },
  {
    id: 'car-paint-red',
    name: 'Crimson Car Paint',
    category: 'Coat',
    baseColor: '#b81d2a',
    secondaryColor: '#750c14',
    roughness: 0.12,
    metallic: 0.45,
    height: 0.5,
    fillPattern: 'solid',
    previewGradient: 'radial-gradient(circle at 30% 25%, #ff707c, #b81d2a 48%, #47050a)'
  },
  {
    id: 'matte-rubber',
    name: 'Tactical Rubber',
    category: 'Rubber',
    baseColor: '#26292e',
    secondaryColor: '#1b1d21',
    roughness: 0.84,
    metallic: 0.0,
    height: 0.5,
    fillPattern: 'noise',
    uvScale: 8,
    patternIntensity: 0.35,
    previewGradient: 'radial-gradient(circle at 34% 30%, #484d57, #26292e 56%, #111214)'
  },
  {
    id: 'worn-leather',
    name: 'Worn Leather',
    category: 'Organic',
    baseColor: '#694028',
    secondaryColor: '#3d2112',
    roughness: 0.62,
    metallic: 0.0,
    height: 0.5,
    fillPattern: 'leather',
    uvScale: 4,
    patternIntensity: 0.8,
    previewGradient: 'radial-gradient(circle at 32% 28%, #9c6543, #694028 54%, #2b160b)'
  },
  {
    id: 'oak-wood',
    name: 'Oak Wood',
    category: 'Organic',
    baseColor: '#9c6f44',
    secondaryColor: '#5c3c1e',
    roughness: 0.68,
    metallic: 0.0,
    height: 0.5,
    fillPattern: 'wood',
    uvScale: 4,
    patternIntensity: 0.75,
    previewGradient: 'radial-gradient(circle at 32% 28%, #c79a6b, #875a31 55%, #3d2511)'
  },
  {
    id: 'raw-concrete',
    name: 'Raw Concrete',
    category: 'Stone',
    baseColor: '#8d9094',
    secondaryColor: '#5d6066',
    roughness: 0.88,
    metallic: 0.0,
    height: 0.5,
    fillPattern: 'concrete',
    uvScale: 4,
    patternIntensity: 0.85,
    previewGradient: 'radial-gradient(circle at 32% 28%, #b6bac0, #80848a 58%, #474a4f)'
  },
  {
    id: 'ceramic-tiles',
    name: 'Ceramic Tile',
    category: 'Stone',
    baseColor: '#e4e8ec',
    secondaryColor: '#7b8087',
    roughness: 0.18,
    metallic: 0.0,
    height: 0.52,
    fillPattern: 'tiles',
    uvScale: 4,
    patternIntensity: 0.9,
    previewGradient: 'radial-gradient(circle at 30% 26%, #ffffff, #cfd6de 55%, #757c85)'
  },
  {
    id: 'hex-armor',
    name: 'Sci-Fi Hex Armor',
    category: 'Tech',
    baseColor: '#364352',
    secondaryColor: '#1a2028',
    roughness: 0.34,
    metallic: 0.72,
    height: 0.54,
    fillPattern: 'hex',
    uvScale: 5,
    patternIntensity: 0.9,
    previewGradient: 'radial-gradient(circle at 30% 26%, #6a829e, #364352 54%, #12171f)'
  },
  {
    id: 'titanium',
    name: 'Satin Titanium',
    category: 'Metal',
    baseColor: '#8c949e',
    secondaryColor: '#666e78',
    roughness: 0.32,
    metallic: 0.95,
    height: 0.5,
    fillPattern: 'brushed',
    uvScale: 6,
    patternIntensity: 0.45,
    previewGradient: 'radial-gradient(circle at 30% 26%, #dce3eb, #8c949e 50%, #3a4047)'
  },
  {
    id: 'hazard-yellow',
    name: 'Industrial Yellow',
    category: 'Coat',
    baseColor: '#e0a519',
    secondaryColor: '#b37b0c',
    roughness: 0.38,
    metallic: 0.05,
    height: 0.5,
    fillPattern: 'solid',
    previewGradient: 'radial-gradient(circle at 32% 28%, #ffe07d, #e0a519 52%, #7d5204)'
  }
];

export const SMART_MATERIALS = [
  {
    id: 'sm-worn-painted-metal',
    name: 'Steel Painted Worn',
    description: 'Brushed steel base with chipped industrial paint & edge wear',
    previewGradient: 'linear-gradient(135deg, #b8c2cc 0%, #3a668c 35%, #284b69 70%, #d4dce3 100%)',
    layers: [
      {
        name: 'Base Brushed Steel',
        type: 'fill',
        baseColor: '#c2cad4',
        secondaryColor: '#8e98a6',
        roughness: 0.3,
        metallic: 0.95,
        height: 0.48,
        fillPattern: 'brushed',
        uvScale: 5,
        patternIntensity: 0.6
      },
      {
        name: 'Industrial Paint Coat',
        type: 'fill',
        baseColor: '#2d638a',
        secondaryColor: '#1f4969',
        roughness: 0.4,
        metallic: 0.1,
        height: 0.56,
        fillPattern: 'noise',
        uvScale: 4,
        patternIntensity: 0.3,
        maskGenerator: { type: 'edgeWear', balance: 0.62, contrast: 0.65, scale: 5, invert: true }
      },
      {
        name: 'Cavity Dirt',
        type: 'fill',
        baseColor: '#2e241c',
        secondaryColor: '#1c1510',
        roughness: 0.9,
        metallic: 0.0,
        height: 0.52,
        fillPattern: 'concrete',
        uvScale: 6,
        patternIntensity: 0.5,
        opacity: 0.65,
        maskGenerator: { type: 'cavityDirt', balance: 0.42, contrast: 0.55, scale: 5, invert: false }
      }
    ]
  },
  {
    id: 'sm-rusted-machinery',
    name: 'Rusted Machinery',
    description: 'Hammered iron with creeping rust patches and yellow paint',
    previewGradient: 'linear-gradient(135deg, #e0a519 0%, #8f4321 50%, #3e434a 100%)',
    layers: [
      {
        name: 'Hammered Iron',
        type: 'fill',
        baseColor: '#565c66',
        secondaryColor: '#31363d',
        roughness: 0.45,
        metallic: 0.9,
        height: 0.48,
        fillPattern: 'hammered',
        uvScale: 5,
        patternIntensity: 0.8
      },
      {
        name: 'Hazard Yellow Coat',
        type: 'fill',
        baseColor: '#dba018',
        secondaryColor: '#b0790b',
        roughness: 0.42,
        metallic: 0.05,
        height: 0.55,
        fillPattern: 'noise',
        uvScale: 4,
        patternIntensity: 0.25,
        maskGenerator: { type: 'edgeWear', balance: 0.6, contrast: 0.6, scale: 5, invert: true }
      },
      {
        name: 'Heavy Corrosion',
        type: 'fill',
        baseColor: '#78381c',
        secondaryColor: '#a84d22',
        roughness: 0.88,
        metallic: 0.05,
        height: 0.6,
        fillPattern: 'rust',
        uvScale: 5,
        patternIntensity: 0.9,
        opacity: 0.88,
        maskGenerator: { type: 'grunge', balance: 0.44, contrast: 0.55, scale: 4, invert: false }
      }
    ]
  },
  {
    id: 'sm-gold-ornate',
    name: 'Gold Antique Tarnished',
    description: 'Polished gold with darkened cavity patina and micro scratches',
    previewGradient: 'linear-gradient(135deg, #ffe999 0%, #d49c2a 55%, #3d2b0b 100%)',
    layers: [
      {
        name: 'Polished Gold',
        type: 'fill',
        baseColor: '#f0be4a',
        secondaryColor: '#c48e21',
        roughness: 0.18,
        metallic: 1.0,
        height: 0.52,
        fillPattern: 'scratches',
        uvScale: 4,
        patternIntensity: 0.4
      },
      {
        name: 'Antique Tarnish',
        type: 'fill',
        baseColor: '#362712',
        secondaryColor: '#1f160a',
        roughness: 0.78,
        metallic: 0.35,
        height: 0.48,
        fillPattern: 'concrete',
        uvScale: 6,
        patternIntensity: 0.5,
        opacity: 0.82,
        maskGenerator: { type: 'cavityDirt', balance: 0.48, contrast: 0.6, scale: 5, invert: false }
      }
    ]
  },
  {
    id: 'sm-scifi-carbon',
    name: 'Sci-Fi Carbon Chassis',
    description: 'Woven carbon fiber base with satin titanium worn edges',
    previewGradient: 'linear-gradient(135deg, #8f9ba8 0%, #242830 50%, #0f1117 100%)',
    layers: [
      {
        name: 'Carbon Weave',
        type: 'fill',
        baseColor: '#252930',
        secondaryColor: '#12141a',
        roughness: 0.28,
        metallic: 0.35,
        height: 0.5,
        fillPattern: 'carbon',
        uvScale: 6,
        patternIntensity: 0.85
      },
      {
        name: 'Titanium Edge Wear',
        type: 'fill',
        baseColor: '#9aa4b0',
        secondaryColor: '#747e8a',
        roughness: 0.26,
        metallic: 0.96,
        height: 0.54,
        fillPattern: 'brushed',
        uvScale: 6,
        patternIntensity: 0.5,
        maskGenerator: { type: 'edgeWear', balance: 0.45, contrast: 0.7, scale: 6, invert: false }
      }
    ]
  }
];

export const BRUSH_PRESETS = [
  { id: 'soft-round', name: 'Basic Soft', alpha: 'softRound', size: 32, hardness: 0.4, flow: 0.85, spacing: 0.15, jitter: 0 },
  { id: 'hard-round', name: 'Basic Hard', alpha: 'hardRound', size: 24, hardness: 0.95, flow: 1.0, spacing: 0.12, jitter: 0 },
  { id: 'airbrush', name: 'Airbrush', alpha: 'softRound', size: 68, hardness: 0.05, flow: 0.28, spacing: 0.18, jitter: 0 },
  { id: 'chisel', name: 'Square Chisel', alpha: 'square', size: 28, hardness: 0.8, flow: 0.9, spacing: 0.15, jitter: 0 },
  { id: 'grunge-dab', name: 'Grunge Dab', alpha: 'grunge', size: 54, hardness: 0.5, flow: 0.75, spacing: 0.35, jitter: 0.8 },
  { id: 'splatter', name: 'Paint Splatter', alpha: 'splatter', size: 60, hardness: 0.7, flow: 0.85, spacing: 0.55, jitter: 1.0 },
  { id: 'bristle', name: 'Dry Bristle', alpha: 'bristle', size: 42, hardness: 0.5, flow: 0.65, spacing: 0.2, jitter: 0.25 },
  { id: 'scratches', name: 'Metal Scratches', alpha: 'scratches', size: 46, hardness: 0.8, flow: 0.8, spacing: 0.45, jitter: 0.9 },
  { id: 'rivet', name: 'Rivet / Bolt', alpha: 'rivet', size: 26, hardness: 0.9, flow: 1.0, spacing: 1.15, jitter: 0 },
  { id: 'hex-stamp', name: 'Hex Panel', alpha: 'hexStamp', size: 36, hardness: 0.85, flow: 0.95, spacing: 0.95, jitter: 0 }
];

export const ENVIRONMENT_PRESETS = [
  { id: 'studio', name: 'Studio Softbox', skyTop: '#3e4654', skyMid: '#242933', skyBottom: '#15171c', keyColor: '#fff8ee', fillColor: '#7fb5ff', rimColor: '#ffd4a3', intensity: 1.2 },
  { id: 'sunset', name: 'Warm Sunset', skyTop: '#354873', skyMid: '#d97a4a', skyBottom: '#2b1c19', keyColor: '#ffae66', fillColor: '#6d94db', rimColor: '#ff6e40', intensity: 1.3 },
  { id: 'warehouse', name: 'Industrial Loft', skyTop: '#2c3138', skyMid: '#484d54', skyBottom: '#1c1d21', keyColor: '#e8f1ff', fillColor: '#ffd99e', rimColor: '#8ec4ff', intensity: 1.15 },
  { id: 'outdoor', name: 'Clear Daylight', skyTop: '#4c86d6', skyMid: '#9dc4eb', skyBottom: '#4a4d47', keyColor: '#fffbe8', fillColor: '#99c7ff', rimColor: '#e8f2ff', intensity: 1.35 },
  { id: 'neon', name: 'Cyber Rim', skyTop: '#161129', skyMid: '#261447', skyBottom: '#0b0c14', keyColor: '#3bf0ff', fillColor: '#ff3b9a', rimColor: '#a259ff', intensity: 1.4 }
];

export const STARTER_MESHES = [
  { id: 'shader-orb', name: 'Shader Orb (MeetMat)', subtitle: 'Material preview sphere with core & base' },
  { id: 'sphere', name: 'Subdivided Sphere', subtitle: 'Clean spherical UV layout' },
  { id: 'rounded-box', name: 'Beveled Cube', subtitle: 'Hard-surface chamfered box' },
  { id: 'torus-knot', name: 'Torus Knot', subtitle: 'Curved organic silhouette' },
  { id: 'sci-fi-crate', name: 'Industrial Barrel', subtitle: 'Cylindrical hard-surface asset' }
];
