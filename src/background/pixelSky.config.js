export const SCENE_WIDTH = 1344;
export const SCENE_HEIGHT = 756;

export const MOON = { x: 1052, y: 141, r: 46 };

export const UI_QUIET_ZONE = { x: 540, y: 95, w: 264, h: 255 };

export const STAR_ZONES = [
  { x: 515, y: 14, w: 465, h: 305, count: 34 },
  { x: 405, y: 18, w: 120, h: 175, count: 7 },
  { x: 1120, y: 12, w: 205, h: 82, count: 7 },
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

export const FIREFLY_ZONES = [
  { x: 25, y: 545, w: 375, h: 185, count: 8 },
  { x: 405, y: 565, w: 205, h: 115, count: 4 },
  { x: 890, y: 550, w: 425, h: 185, count: 9 },
];

export const PATH_GLINT_COUNT = 22;

export const MIST_BANDS = [
  { x: 160, y: 542, w: 150, speed: 6, alpha: 0.14 },
  { x: 470, y: 556, w: 190, speed: 5, alpha: 0.12 },
  { x: 760, y: 538, w: 170, speed: 4.5, alpha: 0.11 },
  { x: 980, y: 562, w: 160, speed: 5.5, alpha: 0.1 },
  { x: 310, y: 575, w: 140, speed: 7, alpha: 0.1 },
];

// Two-frame pixel-art bat silhouette (7x3 pixels)
export const BAT_FRAMES = [
  [[0, 0], [1, 1], [2, 1], [3, 2], [4, 1], [5, 1], [6, 0]],
  [[0, 2], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 2]],
];

export const PALETTE = {
  star: '#e6f0ff',
  starWarm: '#fff2cc',
  shootingStar: '#f2f7ff',
  glint: '#cde6ff',
  smoke: '#8aa8cc',
  bat: '#091024',
  batHighlight: '#365278',
  fly: '#eaffaa',
  flyGlow: '218, 255, 165',
  windowGlow: '255, 220, 148',
  moonGlow: '186, 218, 255',
  ripple: '#b8dcff',
  sparkle: '#e8f4ff',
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
