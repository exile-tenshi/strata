<p align="center">
  <img src="assets/icon.png" alt="Strata Logo" width="112" height="112" />
</p>

<h1 align="center">Strata</h1>

<p align="center">
  <strong>Real-Time 3D PBR Texture Painting Studio for Windows</strong>
</p>

<p align="center">
  <a href="https://github.com/exile-tenshi/strata/releases/latest"><strong>Download Strata Installer (.exe)</strong></a>
</p>

---

## Features

- **3D PBR Viewport + 2D UV Viewport** (`F1` Split / `F2` 3D Only / `F3` 2D Only)
  - Real-time Metallic/Roughness PBR shading with studio HDRI reflections (`Shift + RMB` rotates lighting)
  - Channel solo inspection (`M` Material PBR, `C` cycles Base Color, Roughness, Metallic, Height, Normal, Baked AO, Baked Curvature, Active Mask)
  - Texture sets up to **8K (`8192 × 8192`)**
- **Multi-Channel 3D & 2D Brush Painting**
  - Simultaneous Base Color, Roughness, Metallic, and Height painting with per-channel toggles
  - Brush (`B`), Eraser (`E`), Flood Fill (`G`), Material Picker (`P`), X-Axis Mirror Symmetry (`L`), `[` / `]` brush sizing, custom brush alpha import, and Undo/Redo (`Ctrl+Z` / `Ctrl+Y`)
- **Non-Destructive Layer Stack & Smart Materials**
  - Paint Layers, 13 Procedural Fill Patterns, Blend Modes, Black/White Layer Masks, and Baked Curvature/AO Smart Mask Generators (Edge Wear, Cavity Dirt, Grunge, Drips, Gradient)
  - 16 built-in PBR Materials + 4 multi-layer Smart Materials
- **Multi-Part Mesh Outliner (Hide, Solo, Add, Remove)**
  - Preserves individual named submeshes on import; hide outer meshes to paint underneath, solo parts, append additional meshes, or remove unwanted submeshes
- **Imported Images Panel (up to 8K & Animated GIFs)**
  - Drag & drop or multi-select `PNG`, `JPG`, `GIF` (with frame scrubber for animated GIFs), `TGA`, `TIFF`, `EXR`, `HDR`, `WEBP`, `BMP`, `SVG` to reuse across layers, masks, brush alphas, and HDRIs
- **Blender & Substance Painter Import / Export Suite**
  - **Mesh Import:** `.fbx`, `.obj`, `.glb`, `.gltf`, `.dae`, `.stl`, `.ply`, `.usdz`, `.usd`/`.usda`/`.usdc`, `.abc`, `.3ds`, `.3mf`, `.wrl`, `.amf`, `.svg`, `.blend` (via local Blender CLI bridge when installed)
  - **Mesh Export:** `.glb`, `.gltf`, `.usdz`, `.obj` + `.mtl`, `.dae`, `.ply`, `.stl`, `.blend`
  - **PBR Texture Export (512px – 8K):** `.png`, `.gif`, `.tga`, `.tif`, `.exr`, `.jpg`, `.webp`, `.bmp` with **Blender Principled BSDF** (+ auto `.py` node-setup script), **Substance Metallic/Roughness**, **Spec/Gloss**, **Unreal Engine 5 (ORM)**, **Unity URP / HDRP**, and **glTF 2.0** templates
  - **Animated 360° Turntable GIF Export:** Render looping spinning PBR showcase `.gif` files directly from the 3D viewport

## Installation

1. Download **`Strata-Setup-1.0.0.exe`** from the [Latest Release](https://github.com/exile-tenshi/strata/releases/latest).
2. Run the setup wizard to choose your installation directory and create Desktop & Start Menu shortcuts.

## Development

```bash
npm install
npm run build
npm run electron:dev
```

Build the Windows installer locally:

```bash
npm run dist:installer
```
