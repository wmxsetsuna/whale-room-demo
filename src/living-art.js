import { ensureCropSheet, matureCropViewBox } from './farm-crop-view.js';
import { propFrontEdge } from './farm-occlusion.js';

export const LIVING_PREFS_KEY = 'whale-room.living-prefs.v1';
const ambientModes = ['auto', 'on', 'off'];
const projections = ['off', 'whale-sea', 'shenzhen-bay', 'manor-album'];
const defaults = { ambientLight: 'auto', projection: 'off' };

export function isAmbientActive(mode, period) {
  return mode === 'on' || (mode === 'auto' && (period === 'dusk' || period === 'dawn'));
}

export function nextProjection(mode) {
  return projections[(projections.indexOf(mode) + 1) % projections.length];
}

function validatedPreferences(value, fallback) {
  return {
    ambientLight: ambientModes.includes(value?.ambientLight) ? value.ambientLight : fallback.ambientLight,
    projection: projections.includes(value?.projection) ? value.projection : fallback.projection,
  };
}

export function createLivingPreferences(storage) {
  let current = { ...defaults };
  const get = () => ({ ...current });
  function reload() {
    if (storage) {
      try {
        current = validatedPreferences(JSON.parse(storage.getItem(LIVING_PREFS_KEY)), defaults);
      } catch {
        // Retain the last usable settings if storage is corrupt or inaccessible.
      }
    }
    return get();
  }
  function set(patch) {
    current = validatedPreferences(patch, reload());
    try {
      storage?.setItem(LIVING_PREFS_KEY, JSON.stringify(current));
    } catch {
      storage = null;
    }
    return get();
  }
  reload();
  return { get, set, reload };
}

export function selectTeaCrops(warehouse) {
  // Legacy harvest records have no date. Ties retain catalog order.
  return warehouse.filter(crop => crop.count > 0).sort((a, b) =>
    (b.lastHarvestAt ?? -1) - (a.lastHarvestAt ?? -1) || b.count - a.count
  ).slice(0, 3);
}

function append(parent, tag, attrs = {}) {
  const node = parent.ownerDocument.createElementNS(parent.namespaceURI, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  parent.append(node);
  return node;
}

const points = polygon => polygon.map(point => point.join(',')).join(' ');
const clipUrl = id => `url(#living-clip-${id})`;
function clipPolygon(defs, id, polygon) {
  const clip = append(defs, 'clipPath', { id: 'living-clip-' + id, clipPathUnits: 'userSpaceOnUse' });
  append(clip, 'polygon', { points: points(polygon) });
}

// Fit both pairs of opposite edges. The painted screen is 2 px out of
// parallel, so this centers its affine image to within half a pixel at
// every corner. The outer clip follows the measured quadrilateral exactly.
function placeOnPlane(parent, id, [tl, tr, br, bl], width, height) {
  const edge = append(parent, 'g', { 'clip-path': clipUrl(id) });
  const across = tl.map((v, i) => (tr[i] - v + br[i] - bl[i]) / (2 * width));
  const down = tl.map((v, i) => (bl[i] - v + br[i] - tr[i]) / (2 * height));
  const origin = tl.map((v, i) => (3 * v + tr[i] + bl[i] - br[i]) / 4);
  const matrix = [...across, ...down, ...origin];
  return append(edge, 'g', { transform: `matrix(${matrix.join(' ')})` });
}

function boundsOf(polygon) {
  const xs = polygon.map(p => p[0]), ys = polygon.map(p => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

function cropSprite(parent, crop, x, y, width, height) {
  const frame = append(parent, 'svg', {
    x, y, width, height, overflow: 'hidden', viewBox: matureCropViewBox(crop.icon, crop.id),
  });
  append(frame, 'use', { href: '#farm-growth-sheet' });
}

function installArtDefs(defs) {
  const palette = append(defs, 'defs');
  palette.innerHTML = `
    <linearGradient id="living-sea" x2=".25" y2="1" gradientUnits="objectBoundingBox">
      <stop stop-color="#122e60"/><stop offset=".52" stop-color="#205478"/><stop offset="1" stop-color="#497f90"/>
    </linearGradient>
    <linearGradient id="living-bay" x2=".12" y2="1" gradientUnits="objectBoundingBox">
      <stop stop-color="#8a87af"/><stop offset=".49" stop-color="#e9aaa2"/><stop offset=".69" stop-color="#ffda9e"/>
      <stop offset=".7" stop-color="#dca5a3"/><stop offset="1" stop-color="#8d9eb7"/>
    </linearGradient>
    <radialGradient id="living-honey"><stop stop-color="#fff2b3" stop-opacity=".87"/>
      <stop offset=".38" stop-color="#ffd77e" stop-opacity=".46"/><stop offset="1" stop-color="#f4b356" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="living-hearth-light" cx=".52" cy=".96" r=".85">
      <stop stop-color="#fff2ad"/><stop offset=".36" stop-color="#f8b251" stop-opacity=".86"/>
      <stop offset="1" stop-color="#ed845c" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="living-off-shade">
      <stop stop-color="#33374b" stop-opacity=".46"/><stop offset="1" stop-color="#33374b" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="living-china" x2=".32" y2="1" gradientUnits="objectBoundingBox">
      <stop stop-color="white"/><stop offset=".62" stop-color="#e4f0f7"/><stop offset="1" stop-color="#a6c2d7"/>
    </linearGradient>
    <g id="living-whale">
      <path d="M5 18C10 4 24 1 39 4c13 2 21 11 29 10 7-1 10-6 11-11 3 2 4 6 3 9l10-4c-1 8-7 14-16 14-6 11-18 16-32 16C26 38 12 31 5 22c-2-2-2-3 0-4Z" fill="currentColor"/>
      <path d="M13 24q16 14 38 8-6 1-13-2-13 3-25-6Z" fill="#fff5dc" opacity=".64"/>
      <path d="M42 27q6 8 16 7-2-7-9-10Z" fill="currentColor"/>
      <circle cx="17" cy="18" r="1.6" fill="#23475e"/>
    </g>
    <g id="living-fish">
      <path d="M-12 0q8-10 18-5l5 3 6-5-1 7 1 7-7-4Q-4 10-12 1Z" fill="currentColor"/>
      <path d="M-7 2q7 5 15-1-5 7-15 3Z" fill="#d9f6ff" opacity=".8"/>
      <circle cx="-7.5" cy="-.8" r="1" fill="#284e75"/>
    </g>
    <path id="living-star" d="M0-4l1.1 2.9L4 0 1.1 1.1 0 4l-1.1-2.9L-4 0l2.9-1.1Z"/>
  `;
  // Static poses are authored in the SVG, so reduced motion also works when
  // the system preference changes while a projection or record is running.
  append(defs, 'style').textContent = `
    @media (prefers-reduced-motion: no-preference) {
      #living-art .living-glide { animation: living-glide 14s ease-in-out infinite alternate; }
      #living-art .living-swim { animation: living-swim var(--duration,17s) linear var(--delay,0s) infinite; }
      #living-art .living-rise { animation: living-rise var(--duration,5s) ease-out var(--delay,0s) infinite; }
      #living-art .living-flicker { animation: living-flicker 2.3s ease-in-out infinite alternate; }
      #living-art .living-twinkle { animation: living-twinkle 3.6s ease-in-out var(--delay,0s) infinite alternate; }
    }
    @keyframes living-glide { from { transform:translate(-12px,2px) } to { transform:translate(12px,-3px) } }
    @keyframes living-swim { from { transform:translateX(285px) } to { transform:translateX(-25px) } }
    @keyframes living-rise {
      0% { opacity:0; transform:translate(0,0) }
      20% { opacity:.82 }
      80% { opacity:.62 }
      100% { opacity:0; transform:translate(var(--drift,4px),var(--rise,-25px)) }
    }
    @keyframes living-twinkle { from { opacity:.4 } to { opacity:.94 } }
    @keyframes living-flicker { 0%,65% { opacity:.77 } 30%,100% { opacity:1 } }
    @media (prefers-reduced-motion: reduce) { .living-notes text ~ text { display:none } }
  `;
}

function makeAquarium(parent, quad) {
  const plane = placeOnPlane(parent, 'aquarium', quad, 240, 140);
  plane.innerHTML = `
    <g stroke="#d8fff8" stroke-width="1.7" fill="none" opacity=".48">
      <path class="living-glide" d="M-25 19q27-9 51-2t50-2 51-1 50 1 80-3M54 25q19-5 32-3m54-1q17 5 32 0"/>
    </g>`;
  for (const [x, y, s, color, duration, delay, reverse] of [
    [76, 55, .9, '#548ab5', 21, -6, false], [41, 66, .63, '#87b6cc', 21, -3.4, false],
    [158, 91, .77, '#668eb9', 24, -15, true],
  ]) {
    const lane = append(plane, 'g', { transform: reverse ? `translate(240 ${y}) scale(-1 1)` : `translate(0 ${y})` });
    const fish = append(lane, 'g', { transform: `translate(${x} 0)`, class: 'living-swim',
      style: `--duration:${duration}s;--delay:${delay}s` });
    append(fish, 'use', { href: '#living-fish', transform: `scale(${s})`, color });
  }
  for (const [x, y, r, delay] of [[27,115,3,-2], [31,97,1.8,-5], [198,114,2.5,-.6], [204,99,2,-3.8]]) {
    append(plane, 'circle', { cx: x, cy: y, r, class: 'living-rise',
      style: `--rise:-81px;--duration:6s;--delay:${delay}s`, opacity: .68,
      fill: '#ccfff7', 'fill-opacity': .18, stroke: '#e8ffff', 'stroke-width': 1.2 });
  }
}

function makeTea(parent, { center, bounds }) {
  // Normalized tabletop coordinates keep the pot, saucer and harvest on
  // the porcelain inset. Steam is allowed to rise above its rim.
  const scale = bounds.width / 180;
  const baseline = Math.min(center.y, bounds.y + bounds.height - 19 * scale);
  const tea = append(parent, 'g', { transform: `translate(${center.x} ${baseline}) scale(${scale})` });
  tea.innerHTML = `
    <ellipse cx="-30" cy="8" rx="36" ry="6" fill="#698ba7" opacity=".22"/>
    <g fill="url(#living-china)" stroke="#7296b0" stroke-width="1.8" stroke-linejoin="round">
      <path d="M-49-10q-10-3-13-12l-6 1q2 12 16 22Z"/>
      <path d="M-19-14c20-12 24 10 4 12l-1-4c13-1 11-14-1-6Z"/>
      <path d="M-48-14q-12 8-9 16t22 9q17 0 20-8 4-9-9-17Z"/>
      <path d="M-51-14q13-12 28 0-13 6-28 0Z"/><ellipse cx="-37" cy="-22" rx="3.8" ry="2.8"/>
      <path d="M-51 1q8 4 12 0t13 1" fill="none" stroke="#638bb3" stroke-width="1.7"/>
      <g transform="translate(-43 -5) scale(.18)" stroke="none" color="#6799b5"><use href="#living-whale"/></g>
      <ellipse cx="-1" cy="15" rx="16" ry="4"/>
      <path d="M7 2q10-4 8 2-2 5-8 4"/><path d="M-13 0q0 15 10 15T9 0Z"/>
      <ellipse cx="-2" cy="0" rx="10.7" ry="3" fill="#e5bf87"/>
    </g>
    <g fill="none" stroke="#fffaf1" stroke-width="2.6" stroke-linecap="round" opacity=".9">
      <path class="living-rise" style="--duration:4.4s;--rise:-14px" d="M-2-4q-4-5 0-8t-1-9"/>
      <path class="living-rise" style="--duration:4.8s;--delay:-2s;--rise:-17px" d="M-55-19q-6-5-2-10t-1-7"/>
    </g>`;
  return append(tea, 'g');
}

function drawTeaSelection(group, crops) {
  group.replaceChildren();
  if (crops.length) {
    const slots = [[38, -8], [62, -3], [43, 8]];
    crops.forEach((crop, i) => cropSprite(group, crop, slots[i][0] - 19, slots[i][1] - 17, 38, 27));
    return;
  }
  // Butter biscuits with browned rims and little sugar dimples.
  for (const [x, y, angle] of [[32, 3, 13], [52, -5, -14], [57, 9, 4]]) {
    const biscuit = append(group, 'g', { transform: `translate(${x} ${y}) rotate(${angle})` });
    append(biscuit, 'ellipse', { rx: 10, ry: 5.3, fill: '#ddb884', stroke: '#b79165', 'stroke-width': 1.2 });
    for (const cx of [-3, 2.5]) append(biscuit, 'circle', { cx, cy: cx / 4, r: 1, fill: '#a77e52' });
  }
}

function makeWarmLights(parent, zones) {
  const light = append(parent, 'g');
  const dim = append(parent, 'g');
  const hearth = boundsOf(zones.fireplaceHearth);
  const shade = zones.floorLampShade;
  const rim = boundsOf(shade.opening);
  const cx = rim.x + rim.width / 2, cy = rim.y + rim.height / 2;
  const { x, y, rx, ry } = shade.floorGlow;
  append(light, 'ellipse', { cx: x, cy: y, rx, ry, fill: 'url(#living-honey)', opacity: .68 });
  append(light, 'ellipse', { cx, cy, rx: rim.width * .98, ry: rim.width * .85, fill: 'url(#living-honey)', opacity: .58 });
  append(light, 'polygon', { points: points(shade.shade), fill: '#ffe794', opacity: .25 });
  append(light, 'polygon', { points: points(shade.opening), fill: 'url(#living-honey)' });

  const aperture = append(light, 'g', { 'clip-path': clipUrl('hearth') });
  // Work in the plane of the logs. The front sill descends to the right:
  // an upright bounding-box drawing would bury the flame bases below it.
  const sillY = x => Math.max(...zones.fireplaceHearth.filter(point => point[0] === x).map(point => point[1]));
  const slope = (sillY(hearth.x + hearth.width) - sillY(hearth.x)) / hearth.width;
  const levels = zones.fireplaceHearth.map(([px, py]) => py - slope * (px - hearth.x));
  const top = Math.min(...levels);
  const fireMatrix = [hearth.width / 100, hearth.width * slope / 100,
    0, (Math.max(...levels) - top) / 100, hearth.x, top];
  const fire = append(aperture, 'g', {
    transform: `matrix(${fireMatrix.join(' ')})`,
  });
  fire.innerHTML = `
    <rect width="100" height="100" fill="url(#living-hearth-light)" class="living-flicker"/>
    <g class="living-flicker">
      <path d="M21 87c0-8 7-15 5-23 6 4 4 10 7 12 2-12 13-18 9-34 12 11 8 23 11 27 6-7 8-13 8-21 11 12 3 21 9 23l6-12q11 18-2 31c-12 8-40 8-53-3Z" fill="#ffb85b" opacity=".94"/>
      <path d="M35 89c1-5 7-13 6-19l6 7q6-10 6-18 7 8 4 20l7-6q4 13-6 19-13 4-23-3Z" fill="#ffe393"/>
      <path d="M29 94q20-7 44-2" fill="none" stroke="#ffd27e" stroke-width="2.2" stroke-linecap="round"/>
    </g>`;
  for (const [px, py, r, delay] of [[33,62,1.1,-1], [48,65,1.2,-2.6], [62,53,.9,-1.7], [70,70,1.1,-.3]]) {
    append(fire, 'circle', { cx: px, cy: py, r, class: 'living-rise', style: `--rise:-31px;--duration:3.4s;--delay:${delay}s`, fill: '#ffe8aa' });
  }
  append(dim, 'polygon', { points: points(zones.fireplaceHearth), fill: '#282b40', opacity: .44 });
  append(dim, 'polygon', { points: points(shade.shade), fill: '#54576a', opacity: .43 });
  append(dim, 'ellipse', { cx, cy, rx: rim.width * .6, ry: rim.width * .67,
    fill: 'url(#living-off-shade)', opacity: .46 });
  return { light, dim };
}

function makeProjection(parent, quad) {
  const screen = placeOnPlane(parent, 'screen', quad, 320, 180);
  const sea = append(screen, 'g');
  sea.innerHTML = `
    <rect x="-8" y="-6" width="336" height="196" fill="url(#living-sea)"/>
    <path d="M-8 127 Q34 117 93 128T202 128t134-4 M-8 151q31-10 74-3t104-1 83 2 83-3"
          fill="none" stroke="#9ddcd9" stroke-width="1" opacity=".28"/>
    <g color="#9dd9df" transform="translate(66 53) rotate(-7) scale(1.12)">
      <g class="living-glide"><use href="#living-whale"/><path d="M23 0q0-9-5-10m5 10q4-6 7-6" fill="none" stroke="#9dd9df" stroke-width="1.4"/></g>
    </g>
    <g color="#dcebe3" transform="translate(197 114) scale(.61)"><g class="living-glide" style="animation-delay:-7s"><use href="#living-whale"/></g></g>
    <g color="#97c8cd" transform="translate(261 124) scale(.38)"><g class="living-glide" style="animation-delay:-2s"><use href="#living-whale"/></g></g>`;
  for (const [x, y, scale] of [[18,22,.66], [46,50,.47], [88,25,.8], [121,41,.5], [172,19,.42],
    [199,37,.7], [238,61,.45], [272,30,.87], [295,94,.55], [46,112,.48], [157,142,.5]]) {
    append(sea, 'use', { href: '#living-star', transform: `translate(${x} ${y}) scale(${scale})`, fill: '#f7e7b8',
      class: 'living-twinkle', style: `--delay:-${x % 4}s` });
  }

  const bay = append(screen, 'g');
  bay.innerHTML = `
    <rect x="-8" y="-6" width="336" height="196" fill="url(#living-bay)"/>
    <circle cx="93" cy="98" r="18" fill="#ffe6ae"/>
    <path d="M-8 118l23-11 9 3 17-10 26 12 17-5 16 3 34-16 31 17 18-8 22 8 23-15 26 10 31-19 26 15 27-8v22H-8Z" fill="#a294ac"/>
    <path d="M-8 126l25-9 38-1 17 4 28-4 33 2 16-7 20 4 14-4 14 5 31 3 32-8 21 3 21-10 28 8v16H-8Z" fill="#78899f"/>
    <g transform="translate(246 118)">
      <path d="M-4 1l2-24h4L5 1Z" fill="#f4e2c1"/><path d="M-3-11h6l.5 4h-7Z" fill="#b87770"/>
      <path d="M-5-23h10v-6H-5Zm-1-6 6-5 6 5Z" fill="#586e83"/><path d="M-2-24h4v-4h-4Z" fill="#fff0b6"/>
      <path class="living-twinkle" d="M-1-26l-38 3 36-7Z" fill="#ffe6a3" fill-opacity=".55"/>
    </g>
    <g fill="none" stroke-linecap="round">
      <path class="living-glide" d="M29 136q21-3 44 0m10 5q18-2 44 0m-54 8q15 2 27 0m-60 8q22-1 43 1m85-19q20-2 38 1m26 11q18-1 36 1" stroke="#ffe4b4" stroke-width="2.3" opacity=".78"/>
      <path d="M-8 169q32-6 68-3t66 1m64-2q20-3 43-2m37-2 69-2" stroke="#9d8fa4" stroke-width="1.5"/>
    </g>`;

  const album = append(screen, 'g');
  album.innerHTML = `
    <rect x="-8" y="-6" width="336" height="196" fill="#c3d4dc"/>
    <path d="M12 19q67-11 148 0 72-13 148-2v143q-75 0-148 9-77-10-148-3Z" fill="#54718f"/>
    <path d="M17 15q68-8 143 3 74-13 143-4v142q-69-6-143 7-73-11-143-2Z" fill="#f8efd8"/>
    <path d="M160 18v143" fill="none" stroke="#cebfa5" stroke-width="2"/>
    <path d="M23 23q66-6 130 3m15-1q69-10 128-4M23 151q66-4 130 3m16 0q64-11 127-5" fill="none" stroke="#c7bda9" stroke-width="1.3" stroke-dasharray="3 3"/>
    <path d="M251 12v26l6-5 6 5V12Z" fill="#b87c7a"/>`;
  return {
    groups: { 'whale-sea': sea, 'shenzhen-bay': bay, 'manor-album': album },
    albumContents: append(album, 'g'),
  };
}

function drawAlbum(group, crops) {
  group.replaceChildren();
  if (!crops.length) {
    append(group, 'use', { href: '#living-whale', color: '#7cabc3', transform: 'translate(49 68) rotate(-6) scale(.93)' });
    const tide = append(group, 'g', { fill: 'none', stroke: '#9ab9c7', 'stroke-width': 2, 'stroke-linecap': 'round' });
    append(tide, 'path', { d: 'M47 114q15-4 27-1t25 1m84-13q14-7 31-2t36-3m-60 18q19-4 32-2' });
    append(group, 'use', { href: '#living-star', transform: 'translate(225 66) scale(2)', fill: '#d3ae72' });
    return;
  }
  const layouts = crops.length === 1 ? [[160, 87, -4, 1.25]]
    : crops.length === 2 ? [[89, 86, -6, 1], [228, 87, 5, 1]]
    : [[90, 87, -6, 1.1], [214, 65, 5, .77], [247, 117, -5, .69]];
  crops.forEach((crop, index) => {
    const [x,y,angle,scale] = layouts[index];
    const stamp = append(group, 'g', { transform: `translate(${x} ${y}) rotate(${angle}) scale(${scale})` });
    append(stamp, 'rect', { x: -46, y: -33, width: 92, height: 69, rx: 2, fill: '#cdbfa9' });
    append(stamp, 'rect', { x: -47, y: -35, width: 92, height: 69, rx: 2, fill: '#fffaf0' });
    append(stamp, 'rect', { x: -42, y: -30, width: 82, height: 54, fill: '#e3ebd9' });
    cropSprite(stamp, crop, -41, -29, 80, 54);
    append(stamp, 'path', { d: 'M-25-37l26 1-2 9-26-1Z', fill: '#dfbf7c', opacity: .74 });
  });
}

function makeNotes(parent, { x, y }) {
  const group = append(parent, 'g', { class: 'living-notes', transform: `translate(${x} ${y})`, fill: '#557a9e',
    stroke: '#fcf4df', 'stroke-width': 1.7, 'paint-order': 'stroke', 'font-family': 'Georgia, serif' });
  for (const [note, nx, ny, size, delay] of [['♪',-3,-4,33,-1.5], ['♫',19,-27,26,-.25], ['♪',5,-49,21,-3]]) {
    append(group, 'text', { x: nx, y: ny, 'font-size': size, class: 'living-rise', opacity: .82,
      style: `--duration:4.1s;--drift:16px;--rise:-42px;--delay:${delay}s` }).textContent = note;
  }
  return group;
}

export function initLivingArt(scene, living, images) {
  const defs = scene.querySelector('defs'), art = scene.querySelector('#living-art');
  const mask = scene.querySelector('#living-occlusion');
  const { width, height, zones, anchors } = living;
  ensureCropSheet(scene, images['farm/crop-sprites.png']);
  installArtDefs(defs);
  clipPolygon(defs, 'screen', zones.projectionScreen);
  clipPolygon(defs, 'aquarium', zones.aquariumGlass);
  clipPolygon(defs, 'hearth', zones.fireplaceHearth);

  const base = append(art, 'image', { id: 'living-image', width, height });
  const blend = append(art, 'image', { id: 'living-blend', width, height, opacity: 0 });
  const effects = append(art, 'g', { id: 'living-effects', 'pointer-events': 'none' });
  const screen = makeProjection(effects, zones.projectionScreen);
  makeAquarium(effects, zones.aquariumGlass);
  const { light, dim } = makeWarmLights(effects, zones);
  const tea = makeTea(effects, zones.teaTray);
  const notes = makeNotes(effects, anchors.phonographHorn);
  const masks = living.furniture.map(({ id, file, x, y, width, height }) => {
    const footprint = living.navigation.obstacles.find(obstacle => obstacle.id === id);
    const node = append(mask, 'image', { x, y, width, height, href: images['living/' + file],
      filter: 'url(#black-alpha)', visibility: 'hidden' });
    return { id, node, frontAt: propFrontEdge(footprint.polygon), visible: false };
  });

  let lastFrom, lastTo;
  function setLighting(from, to, mix) {
    if (from !== lastFrom) base.setAttribute('href', images[`living/${from}.png`]);
    if (to !== from && to !== lastTo) {
      blend.setAttribute('href', images[`living/${to}.png`]);
      lastTo = to;
    }
    blend.setAttribute('opacity', to === from ? 0 : mix);
    lastFrom = from;
  }

  function setState({ ambientLight, projection, period, playing }) {
    light.toggleAttribute('hidden', !isAmbientActive(ambientLight, period));
    dim.toggleAttribute('hidden', ambientLight !== 'off' || period === 'day');
    for (const [mode, node] of Object.entries(screen.groups)) node.toggleAttribute('hidden', mode !== projection);
    notes.toggleAttribute('hidden', !playing);
  }

  let selectionKey;
  function setWarehouse(warehouse) {
    const crops = selectTeaCrops(warehouse);
    const key = JSON.stringify(crops.map(crop => [crop.id, crop.icon]));
    if (key !== selectionKey) {
      drawTeaSelection(tea, crops);
      drawAlbum(screen.albumContents, crops);
      selectionKey = key;
    }
  }

  let lastX, lastY, lastSeated;
  function update({ x, y }, sofaSeated = false) {
    if (x === lastX && y === lastY && sofaSeated === lastSeated) return;
    for (const part of masks) {
      const visible = !(sofaSeated && part.id === 'sofa') && y < part.frontAt(x);
      if (part.visible !== visible) part.node.setAttribute('visibility', visible ? 'visible' : 'hidden');
      part.visible = visible;
    }
    lastX = x;
    lastY = y;
    lastSeated = sofaSeated;
  }
  setWarehouse([]);
  setState({ ...defaults, period: 'day', playing: false });
  const occludedBy = () => masks.filter(part => part.visible).map(part => part.id);
  return { setLighting, setState, setWarehouse, update, occludedBy };
}
