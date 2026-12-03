const spriteRows = ['carrot', 'tomato', 'cabbage', 'strawberry', 'pumpkin', 'blueberry'];
// Each cell in the supplied atlas is 224 × 160. Roots share a baseline
// except for the full cabbage, which sits lower in its frame.
const cellWidth = 224, cellHeight = 160;
const stageScales = [.86, .65, .55];
const plantingOffsets = [
  [],
  [[0, 3]],
  [[32, -13], [-32, 14]],
  [[46, -9], [-45, -5], [2, 23]],
];

function cropFrame(icon, seedId, stage) {
  let row = spriteRows.indexOf(icon);
  if (row < 0) row = spriteRows.indexOf(seedId);
  // Unillustrated varieties mature into a larger version of the leafy rosette.
  const genericMature = row < 0 && stage === 3;
  if (row < 0) row = spriteRows.indexOf('cabbage');
  const column = genericMature ? 1 : stage - 1;
  return {
    viewBox: [column * cellWidth, row * cellHeight, cellWidth, cellHeight].join(' '),
    scale: genericMature ? .94 : stageScales[stage - 1],
    baseline: row === 2 && column === 2 ? 149 : 138,
  };
}

export function matureCropSVG(icon, seedId) {
  const { viewBox } = cropFrame(icon, seedId, 3);
  // Clip the atlas cell before fitting the illustration into a card or detail panel.
  return `<svg class="warehouse-crop-art" aria-hidden="true" viewBox="0 0 ${cellWidth} ${cellHeight}">
    <svg width="${cellWidth}" height="${cellHeight}" viewBox="${viewBox}" overflow="hidden">
      <use href="#farm-growth-sheet"/>
    </svg>
  </svg>`;
}

// The farm and living room can be visited in either order. Both use the
// original atlas in the scene's always-visible defs, including journal cards.
export function ensureCropSheet(scene, spriteSheet) {
  const defs = scene.querySelector('defs');
  if (defs.querySelector('#farm-growth-sheet')) return;
  const sheet = scene.ownerDocument.createElementNS(scene.namespaceURI, 'image');
  sheet.id = 'farm-growth-sheet';
  sheet.setAttribute('width', cellWidth * 3);
  sheet.setAttribute('height', cellHeight * spriteRows.length);
  sheet.setAttribute('href', spriteSheet);
  defs.append(sheet);
}

export function matureCropViewBox(icon, seedId) {
  return cropFrame(icon, seedId, 3).viewBox;
}

export function initFarmCropView(scene, plots, spriteSheet) {
  function append(parent, tag, attrs = {}) {
    const node = scene.ownerDocument.createElementNS(scene.namespaceURI, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    parent.append(node);
    return node;
  }

  const defs = scene.querySelector('defs');
  ensureCropSheet(scene, spriteSheet);
  const crops = append(defs, 'g', { id: 'farm-crops', 'pointer-events': 'none' });
  const shadows = append(crops, 'g', { fill: '#524b39', opacity: .19 });
  const leaves = append(crops, 'g');
  const mask = append(scene.querySelector('#farm-occlusion'), 'g', { filter: 'url(#black-alpha)' });
  const centers = new Map(plots.map(plot => [plot.id, plot.center]));
  let occluders = [], footY;

  function setCrops(planted) {
    const plants = [];
    for (const { plotId, icon, seedId, stage, count } of planted) {
      const center = centers.get(plotId);
      if (!center) continue;
      const frame = cropFrame(icon, seedId, stage);
      for (const [dx, dy] of plantingOffsets[count]) {
        plants.push({ plotId, seedId, stage, ...frame, x: center.x + dx, y: center.y + dy });
      }
    }
    plants.sort((a, b) => a.y - b.y);
    shadows.replaceChildren();
    leaves.replaceChildren();
    mask.replaceChildren();
    occluders = plants.map(({ plotId, seedId, stage, viewBox, baseline, scale, x, y }, index) => {
      append(shadows, 'ellipse', { cx: x, cy: y, rx: 8 * stage, ry: 2 * stage });
      const plant = append(leaves, 'g', {
        id: 'farm-plant-' + index,
        'data-crop-plot': plotId, 'data-seed-id': seedId, 'data-stage': stage,
      });
      const frame = append(plant, 'svg', {
        x: x - cellWidth / 2 * scale, y: y - baseline * scale,
        width: cellWidth * scale, height: cellHeight * scale,
        viewBox,
        overflow: 'hidden',
      });
      append(frame, 'use', { href: '#farm-growth-sheet' });
      // Referencing a positioned group preserves its scene coordinates in
      // the character mask, including just the painted alpha of the leaves.
      const silhouette = append(mask, 'use', {
        href: '#' + plant.id, visibility: footY < y ? 'visible' : 'hidden',
      });
      return { silhouette, y };
    });
  }

  function update({ y }) {
    if (y === footY) return;
    for (const part of occluders) {
      if ((footY < part.y) !== (y < part.y)) {
        part.silhouette.setAttribute('visibility', y < part.y ? 'visible' : 'hidden');
      }
    }
    footY = y;
  }

  function addToStack(stack, phase) {
    const use = append(stack, 'use', { href: '#farm-crops' });
    // The background PSDs already include their lighting. Apply matching
    // color to the crops inside each stack so twilight blends both together.
    const tint = {
      dusk: '1.01 0 0 0 .025  0 .83 0 0 .035  0 0 .78 0 .06  0 0 0 1 0',
      dawn: '.5 0 0 0 .025  0 .53 0 0 .03  0 0 .73 0 .09  0 0 0 1 0',
    }[phase];
    if (tint) {
      const id = 'farm-crop-light-' + phase;
      const filter = append(defs, 'filter', { id, 'color-interpolation-filters': 'sRGB' });
      append(filter, 'feColorMatrix', { type: 'matrix', values: tint });
      use.setAttribute('filter', 'url(#' + id + ')');
    }
  }
  return { setCrops, update, addToStack };
}
