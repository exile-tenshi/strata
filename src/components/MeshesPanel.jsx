import React from 'react';
import { Eye, EyeOff, Trash2, Plus, Box, CheckSquare, Square } from 'lucide-react';

export default function MeshesPanel({
  meshParts,
  onToggleVisible,
  onSoloPart,
  onRemovePart,
  onShowAll,
  onHideAll,
  onClearAll,
  onImportReplace,
  onImportAppend
}) {
  const visibleCount = meshParts.filter((p) => p.visible).length;
  const totalTris = meshParts.reduce((acc, p) => acc + (p.visible ? p.triCount : 0), 0);

  return (
    <div className="meshes-panel">
      <div className="meshes-toolbar">
        <button
          className="btn-import-imgs"
          onClick={onImportAppend}
          title="Add another 3D mesh (.FBX, .OBJ, .GLB, .DAE, .STL, .PLY, .USDZ) into the current scene"
        >
          <Plus size={13} /> <span>Add Mesh</span>
        </button>
        <div className="meshes-quick-actions">
          <button
            className="tiny-btn"
            onClick={onShowAll}
            disabled={meshParts.length === 0 || visibleCount === meshParts.length}
            title="Show All Meshes"
          >
            <CheckSquare size={11} /> Show All
          </button>
          <button
            className="tiny-btn"
            onClick={onHideAll}
            disabled={visibleCount === 0}
            title="Hide All Meshes"
          >
            <Square size={11} /> Hide All
          </button>
          <button
            className="tiny-btn danger"
            onClick={onClearAll}
            disabled={meshParts.length === 0}
            title="Remove All Meshes from Scene"
          >
            <Trash2 size={11} /> Clear
          </button>
        </div>
      </div>

      <div className="meshes-summary">
        <span>
          {visibleCount} / {meshParts.length} visible
        </span>
        <span>{totalTris.toLocaleString()} tris</span>
      </div>

      {meshParts.length === 0 ? (
        <div className="imp-empty" onClick={onImportReplace}>
          <Box size={28} />
          <strong>Scene Is Empty</strong>
          <span>
            All meshes have been removed. Click here to import a 3D mesh (.FBX, .OBJ, .GLB, etc.) or pick a starter mesh from the Meshes shelf below.
          </span>
        </div>
      ) : (
        <div className="mesh-part-list">
          {meshParts.map((part) => {
            const isSoloed =
              meshParts.length > 1 && part.visible && visibleCount === 1;
            return (
              <div
                key={part.id}
                className={`mesh-part-row ${!part.visible ? 'hidden-part' : ''}`}
              >
                <button
                  className="layer-eye-btn"
                  onClick={() => onToggleVisible(part.id)}
                  title={part.visible ? 'Hide Mesh Part' : 'Show Mesh Part'}
                >
                  {part.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>

                <div className="mesh-part-meta">
                  <div className="mesh-part-name" title={part.name}>
                    {part.name}
                  </div>
                  <div className="mesh-part-tris">
                    {part.triCount.toLocaleString()} tris
                    {!part.visible && ' • hidden'}
                  </div>
                </div>

                {meshParts.length > 1 && (
                  <button
                    className={`tiny-btn ${isSoloed ? 'solo-active' : ''}`}
                    onClick={() => onSoloPart(part.id)}
                    title={isSoloed ? 'Unsolo (Show All)' : 'Solo this mesh part'}
                  >
                    S
                  </button>
                )}

                <button
                  className="icon-btn danger"
                  onClick={() => onRemovePart(part.id)}
                  title={`Remove "${part.name}" from scene`}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
