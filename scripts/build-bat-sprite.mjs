/**
 * Generates Brai.la's original 8-frame pixel-art bat sprite sheet
 * (`src/styles/bat-sprite.png`) in the moonlit nocturnal forest palette.
 *
 * Run: `node scripts/build-bat-sprite.mjs`
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PNG } from 'pngjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PNG = join(__dirname, '..', 'src', 'styles', 'bat-sprite.png');

const FRAME_W = 36;
const FRAME_H = 28;
const PIXEL_SCALE = 5; // 36x28 -> 180x140 per frame (1440x140 total for 8 frames)

// Palette harmonized with src/background/night-forest.webp
const PALETTE = {
  K: [9, 17, 36, 255],      // #091124 deep midnight outline
  D: [22, 39, 74, 255],     // #16274a dark navy body / underwing shadow
  F: [31, 56, 102, 255],    // #1f3866 wing membrane fold shadow
  M: [45, 78, 128, 255],    // #2d4e80 steel-blue midtone
  B: [84, 128, 182, 255],   // #5480b6 moonlit blue highlight
  L: [158, 203, 255, 255],  // #9ecbff silver moonlight rim
  W: [238, 247, 255, 255],  // #eef7ff glowing eyes & specular glint
  S: [158, 203, 255, 165],  // translucent moon-dust sparkle
};

function createGrid(w, h) {
  return Array.from({ length: h }, () => Array(w).fill(null));
}

function setPx(grid, x, y, ch) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || ix >= FRAME_W || iy < 0 || iy >= FRAME_H) return;
  grid[iy][ix] = ch;
}

function setSym(grid, dx, y, ch) {
  // Center axis lies between x=17 and x=18 (even width 36 -> perfect bilateral symmetry)
  setPx(grid, 17 - dx, y, ch);
  setPx(grid, 18 + dx, y, ch);
}

function drawOutline(grid) {
  const copy = grid.map((row) => row.slice());
  for (let y = 0; y < FRAME_H; y++) {
    for (let x = 0; x < FRAME_W; x++) {
      if (copy[y][x] !== null) continue;
      let touchesBody = false;
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nx = x + ox;
        const ny = y + oy;
        if (nx >= 0 && nx < FRAME_W && ny >= 0 && ny < FRAME_H) {
          const v = copy[ny][nx];
          if (v && v !== 'S' && v !== 'K') {
            touchesBody = true;
            break;
          }
        }
      }
      if (touchesBody) {
        grid[y][x] = 'K';
      }
    }
  }
}

/**
 * Draws one symmetric half of the gothic scalloped bat wing (mirrored across x=17|18)
 * using 3 articulated wing-bone control points: shoulder -> wrist -> wingtip,
 * plus 2 trailing scalloped finger arches.
 */
function drawWing(grid, cfg) {
  const {
    shoulderY,
    wristX,
    wristY,
    tipX,
    tipY,
    innerDipX,
    innerDipY,
    outerDipX,
    outerDipY,
    bodyJoinY,
    rimTop = true,
  } = cfg;

  // Rasterize wing membrane column-by-column from dx=3 out to tipX
  const maxX = Math.round(tipX);
  for (let dx = 3; dx <= maxX; dx++) {
    // Upper leading edge: shoulder (3, shoulderY) -> wrist -> tip
    let topY;
    if (dx <= wristX) {
      const t = (dx - 3) / Math.max(1, wristX - 3);
      topY = shoulderY + (wristY - shoulderY) * t - Math.sin(t * Math.PI) * 0.7;
    } else {
      const t = (dx - wristX) / Math.max(1, tipX - wristX);
      topY = wristY + (tipY - wristY) * t - Math.sin(t * Math.PI) * 0.8;
    }

    // Lower trailing scalloped edge: bodyJoin -> innerDip -> outerDip -> tip
    let botY;
    if (dx <= innerDipX) {
      const t = (dx - 3) / Math.max(1, innerDipX - 3);
      // Concave gothic scallop arch between body and inner finger
      const arch = Math.sin(t * Math.PI) * 1.6;
      botY = bodyJoinY + (innerDipY - bodyJoinY) * t - arch;
    } else if (dx <= outerDipX) {
      const t = (dx - innerDipX) / Math.max(1, outerDipX - innerDipX);
      const arch = Math.sin(t * Math.PI) * 1.7;
      botY = innerDipY + (outerDipY - innerDipY) * t - arch;
    } else {
      const t = (dx - outerDipX) / Math.max(1, tipX - outerDipX);
      const arch = Math.sin(t * Math.PI) * 1.4;
      botY = outerDipY + (tipY - outerDipY) * t - arch;
    }

    const yStart = Math.round(Math.min(topY, botY));
    const yEnd = Math.round(Math.max(topY, botY));

    for (let y = yStart; y <= yEnd; y++) {
      let color = 'M';
      if (y === yStart) {
        color = rimTop ? (dx <= wristX + 2 ? 'L' : 'B') : 'B';
      } else if (y === yStart + 1) {
        color = 'B';
      } else if (y >= yEnd - 1) {
        color = 'D';
      } else if (Math.abs(dx - innerDipX) <= 0.6 || Math.abs(dx - outerDipX) <= 0.6) {
        // Subtle darker finger-rib line inside the membrane
        color = 'F';
      }
      setSym(grid, dx, y, color);
    }
  }

  // Crisp wrist knuckle glint
  setSym(grid, Math.round(wristX), Math.round(wristY), 'L');
}

function drawBody(grid, bobY, blink = false) {
  const cy = 13 + bobY;

  // Pointed bat ears (with bright moonlight inner/top edge)
  setSym(grid, 2, cy - 5, 'L');
  setSym(grid, 2, cy - 4, 'B');
  setSym(grid, 3, cy - 4, 'M');
  setSym(grid, 1, cy - 3, 'B');
  setSym(grid, 2, cy - 3, 'M');
  setSym(grid, 3, cy - 3, 'D');

  // Crown & head
  for (let dx = 0; dx <= 2; dx++) setSym(grid, dx, cy - 2, dx === 0 ? 'B' : 'M');
  for (let dx = 0; dx <= 3; dx++) setSym(grid, dx, cy - 1, dx <= 1 ? 'B' : 'M');
  for (let dx = 0; dx <= 3; dx++) setSym(grid, dx, cy, dx === 3 ? 'D' : 'M');
  for (let dx = 0; dx <= 3; dx++) setSym(grid, dx, cy + 1, dx === 3 ? 'D' : 'M');

  // Chest & fuzzy belly
  for (let dx = 0; dx <= 2; dx++) setSym(grid, dx, cy + 2, dx === 0 ? 'M' : 'D');
  for (let dx = 0; dx <= 2; dx++) setSym(grid, dx, cy + 3, 'D');
  setSym(grid, 0, cy + 4, 'D');
  setSym(grid, 1, cy + 4, 'D');

  // Tiny tucked feet
  setSym(grid, 1, cy + 5, 'F');

  // Expressive glowing moonlight eyes + subtle snout/fangs
  setSym(grid, 1, cy - 1, 'W');
  setSym(grid, 1, cy, 'W');
  setSym(grid, 0, cy + 1, 'D');
  setSym(grid, 1, cy + 2, 'B'); // subtle tiny vampire fang glint
}

function drawSparkles(grid, motes) {
  for (const [x, y, ch] of motes) {
    setPx(grid, x, y, ch);
  }
}

// 8-frame smooth flapping & bobbing animation cycle
const FRAME_SPECS = [
  // Frame 0: High upstroke peak
  {
    bobY: 2,
    wing: {
      shoulderY: 13,
      wristX: 9,
      wristY: 5,
      tipX: 15,
      tipY: 2,
      innerDipX: 7,
      innerDipY: 15,
      outerDipX: 12,
      outerDipY: 12,
      bodyJoinY: 17,
      rimTop: true,
    },
    sparkles: [[4, 18, 'S'], [31, 19, 'S'], [8, 22, 'L']],
  },
  // Frame 1: Upper-mid downstroke
  {
    bobY: 1,
    wing: {
      shoulderY: 13,
      wristX: 10,
      wristY: 7,
      tipX: 16,
      tipY: 6,
      innerDipX: 8,
      innerDipY: 15,
      outerDipX: 13,
      outerDipY: 13,
      bodyJoinY: 17,
      rimTop: true,
    },
    sparkles: [[3, 19, 'S'], [32, 18, 'S'], [28, 23, 'S']],
  },
  // Frame 2: Wide majestic horizontal spread
  {
    bobY: 0,
    wing: {
      shoulderY: 12,
      wristX: 10,
      wristY: 10,
      tipX: 16,
      tipY: 11,
      innerDipX: 8,
      innerDipY: 17,
      outerDipX: 13,
      outerDipY: 17,
      bodyJoinY: 16,
      rimTop: true,
    },
    sparkles: [[2, 14, 'S'], [33, 15, 'S'], [7, 21, 'S']],
  },
  // Frame 3: Lower-mid downstroke
  {
    bobY: -1,
    wing: {
      shoulderY: 11,
      wristX: 9,
      wristY: 13,
      tipX: 15,
      tipY: 17,
      innerDipX: 7,
      innerDipY: 18,
      outerDipX: 12,
      outerDipY: 20,
      bodyJoinY: 15,
      rimTop: true,
    },
    sparkles: [[5, 8, 'S'], [30, 9, 'S'], [29, 22, 'L']],
  },
  // Frame 4: Low downstroke peak (cloak sweep)
  {
    bobY: -2,
    wing: {
      shoulderY: 10,
      wristX: 8,
      wristY: 13,
      tipX: 13,
      tipY: 23,
      innerDipX: 6,
      innerDipY: 20,
      outerDipX: 10,
      outerDipY: 23,
      bodyJoinY: 14,
      rimTop: true,
    },
    sparkles: [[4, 7, 'L'], [31, 6, 'S'], [10, 25, 'S']],
  },
  // Frame 5: Upstroke recovery (slightly tucked)
  {
    bobY: -1,
    wing: {
      shoulderY: 11,
      wristX: 8,
      wristY: 12,
      tipX: 13,
      tipY: 18,
      innerDipX: 6,
      innerDipY: 17,
      outerDipX: 10,
      outerDipY: 19,
      bodyJoinY: 15,
      rimTop: true,
    },
    sparkles: [[6, 6, 'S'], [29, 7, 'S'], [26, 24, 'S']],
  },
  // Frame 6: Mid upstroke unfolding
  {
    bobY: 0,
    wing: {
      shoulderY: 12,
      wristX: 9,
      wristY: 9,
      tipX: 15,
      tipY: 11,
      innerDipX: 7,
      innerDipY: 16,
      outerDipX: 12,
      outerDipY: 15,
      bodyJoinY: 16,
      rimTop: true,
    },
    sparkles: [[3, 11, 'S'], [32, 12, 'L'], [9, 22, 'S']],
  },
  // Frame 7: High anticipation (subtle blink on 1 frame? Keep eyes bright for crisp loop)
  {
    bobY: 1,
    wing: {
      shoulderY: 13,
      wristX: 9,
      wristY: 6,
      tipX: 15,
      tipY: 4,
      innerDipX: 7,
      innerDipY: 15,
      outerDipX: 12,
      outerDipY: 12,
      bodyJoinY: 17,
      rimTop: true,
    },
    sparkles: [[5, 16, 'S'], [30, 17, 'S'], [27, 21, 'S']],
  },
];

const cellW = FRAME_W * PIXEL_SCALE;
const cellH = FRAME_H * PIXEL_SCALE;
const png = new PNG({ width: cellW * FRAME_SPECS.length, height: cellH });
png.data.fill(0);

FRAME_SPECS.forEach((spec, frameIndex) => {
  const grid = createGrid(FRAME_W, FRAME_H);
  drawWing(grid, spec.wing);
  drawBody(grid, spec.bobY);
  drawOutline(grid);
  drawSparkles(grid, spec.sparkles);

  const offsetX = frameIndex * cellW;
  for (let y = 0; y < FRAME_H; y++) {
    for (let x = 0; x < FRAME_W; x++) {
      const ch = grid[y][x];
      if (!ch) continue;
      const [r, g, b, a] = PALETTE[ch];
      const px0 = offsetX + x * PIXEL_SCALE;
      const py0 = y * PIXEL_SCALE;
      for (let dy = 0; dy < PIXEL_SCALE; dy++) {
        for (let dx = 0; dx < PIXEL_SCALE; dx++) {
          const idx = ((py0 + dy) * png.width + (px0 + dx)) * 4;
          png.data[idx] = r;
          png.data[idx + 1] = g;
          png.data[idx + 2] = b;
          png.data[idx + 3] = a;
        }
      }
    }
  }
});

writeFileSync(OUT_PNG, PNG.sync.write(png));
console.log(`Wrote ${OUT_PNG}`);
console.log(`Frames: ${FRAME_SPECS.length}, cell: ${cellW}x${cellH}, sheet: ${png.width}x${png.height}`);
