export const SCENE_WIDTH = 1344;
export const SCENE_HEIGHT = 756;

export const MOON = { x: 1052, y: 141, r: 46 };

export const UI_QUIET_ZONE = { x: 540, y: 95, w: 264, h: 255 };

export const STAR_ZONES = [
  { x: 515, y: 14, w: 465, h: 315, count: 42 },
  { x: 400, y: 18, w: 125, h: 180, count: 9 },
  { x: 1120, y: 12, w: 205, h: 86, count: 9 },
];

// Delicate constellations in the open sky (nodes + edge index pairs)
export const CONSTELLATIONS = [
  {
    nodes: [
      { x: 552, y: 52 },
      { x: 594, y: 76 },
      { x: 642, y: 60 },
      { x: 688, y: 90 },
      { x: 650, y: 122 },
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 1]],
  },
  {
    nodes: [
      { x: 835, y: 42 },
      { x: 878, y: 66 },
      { x: 924, y: 54 },
      { x: 952, y: 88 },
    ],
    edges: [[0, 1], [1, 2], [2, 3]],
  },
];

export const CHIMNEY = { x: 339, y: 382 };

export const CABIN_BOUNDS = { x: 210, y: 390, w: 245, h: 175 };

export const CABIN_WINDOWS = [
  { x: 291, y: 458 },
  { x: 249, y: 495 },
  { x: 288, y: 495 },
  { x: 311, y: 495 },
  { x: 286, y: 530 },
  { x: 307, y: 530 },
  { x: 353, y: 496 },
  { x: 396, y: 490 },
  { x: 423, y: 490 },
  { x: 369, y: 525 },
  { x: 398, y: 525 },
  { x: 421, y: 525 },
];

export const TREE_LEAF_SPAWN = { x: 80, y: 36, w: 460, h: 210 };

export const FOREST_EYE_SPOTS = [
  { x: 64, y: 565, color: '#ffd97d' },
  { x: 145, y: 485, color: '#c4b5fd' },
  { x: 965, y: 545, color: '#ffd97d' },
  { x: 1138, y: 515, color: '#a5f3fc' },
  { x: 1250, y: 560, color: '#ffd97d' },
];

export const FIREFLY_ZONES = [
  { x: 25, y: 540, w: 380, h: 195, count: 11 },
  { x: 405, y: 560, w: 215, h: 125, count: 6 },
  { x: 885, y: 545, w: 435, h: 190, count: 12 },
];

export const PATH_GLINT_COUNT = 28;

export const MIST_BANDS = [
  { x: 120, y: 528, w: 185, speed: 6.5, alpha: 0.14 },
  { x: 430, y: 548, w: 220, speed: 5.0, alpha: 0.13 },
  { x: 740, y: 534, w: 195, speed: 4.4, alpha: 0.12 },
  { x: 960, y: 558, w: 185, speed: 5.8, alpha: 0.11 },
  { x: 260, y: 572, w: 175, speed: 7.4, alpha: 0.11 },
  { x: 590, y: 584, w: 210, speed: 4.0, alpha: 0.1 },
  { x: 1050, y: 522, w: 155, speed: 5.2, alpha: 0.1 },
];

// Two-frame pixel-art bat silhouette (7x3 pixels)
export const BAT_FRAMES = [
  [[0, 0], [1, 1], [2, 1], [3, 2], [4, 1], [5, 1], [6, 0]],
  [[0, 2], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 2]],
];

export const PALETTE = {
  star: '#e6f0ff',
  starWarm: '#fff2cc',
  constellation: '#8cb8eb',
  shootingStarHead: '#ffffff',
  shootingStarTail: '#b8dcff',
  glint: '#cde6ff',
  smoke: '#8aa8cc',
  ember: '#ffbe6b',
  emberGlow: '255, 178, 86',
  leafDark: '#355680',
  leafLight: '#7da5d4',
  bat: '#091024',
  fly: '#eaffaa',
  flyGlow: '218, 255, 165',
  flyBreak: '#86efac',
  flyBreakGlow: '110, 231, 183',
  windowGlow: '255, 220, 148',
  moonGlow: '186, 218, 255',
  moonRay: '175, 214, 255',
  ripple: '#b8dcff',
  sparkle: '#e8f4ff',
  trail: '#c4b5fd',
  trailAlt: '#b8dcff',
  mist: '#8fb4db',
};

const PATH_SLICES = [
  { y: 605, xMin: 665, xMax: 765 },
  { y: 645, xMin: 715, xMax: 835 },
  { y: 690, xMin: 620, xMax: 845 },
  { y: 730, xMin: 435, xMax: 815 },
  { y: 755, xMin: 315, xMax: 795 },
];

export function getPathRange(y) {
  const first = PATH_SLICES[0];
  const last = PATH_SLICES[PATH_SLICES.length - 1];
  if (y < first.y || y > last.y) return null;

  for (let i = 0; i < PATH_SLICES.length - 1; i++) {
    const a = PATH_SLICES[i];
    const b = PATH_SLICES[i + 1];
    if (y >= a.y && y <= b.y) {
      const t = (y - a.y) / (b.y - a.y);
      return {
        xMin: a.xMin + (b.xMin - a.xMin) * t,
        xMax: a.xMax + (b.xMax - a.xMax) * t,
      };
    }
  }
  return null;
}

export function isOnPath(pt) {
  const range = getPathRange(pt.y);
  return range !== null && pt.x >= range.xMin && pt.x <= range.xMax;
}

export function samplePathPoint(rand) {
  const y = 612 + rand() * 136;
  const range = getPathRange(y);
  const spread = (rand() + rand()) / 2;
  return {
    x: range.xMin + spread * (range.xMax - range.xMin),
    y,
  };
}
