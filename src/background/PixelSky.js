import {
  BAT_FRAMES,
  CABIN_BOUNDS,
  CABIN_WINDOWS,
  CHIMNEY,
  CONSTELLATIONS,
  FIREFLY_ZONES,
  FOREST_EYE_SPOTS,
  MIST_BANDS,
  MOON,
  PALETTE,
  PATH_GLINT_COUNT,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  STAR_ZONES,
  TREE_LEAF_SPAWN,
  UI_QUIET_ZONE,
  isOnPath,
  samplePathPoint,
} from './pixelSky.config.js';

const INTERACTIVE_SELECTOR =
  'a, button, input, textarea, select, label, summary, [role="button"], .settings';

const POSITION_KEYWORDS = {
  left: '0%',
  center: '50%',
  right: '100%',
  top: '0%',
  bottom: '100%',
};

function createRng(seed = 1344) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

function inBox(pt, box) {
  return pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h;
}

function isOnMoon(pt, pad = 12) {
  return Math.hypot(pt.x - MOON.x, pt.y - MOON.y) <= MOON.r + pad;
}

function parseLength(token, total) {
  if (!token || token === 'auto') return null;
  const normalized = POSITION_KEYWORDS[token] ?? token;
  if (normalized.endsWith('%')) return (parseFloat(normalized) / 100) * total;
  const val = parseFloat(normalized);
  return Number.isNaN(val) ? null : val;
}

function computeBackgroundRect(el, viewW, viewH) {
  const style = getComputedStyle(el);
  const sizeValue = (style.backgroundSize || 'cover').split(',')[0].trim();
  let w;
  let h;

  if (sizeValue === 'cover' || sizeValue === 'contain') {
    const fn = sizeValue === 'cover' ? Math.max : Math.min;
    const scale = fn(viewW / SCENE_WIDTH, viewH / SCENE_HEIGHT);
    w = SCENE_WIDTH * scale;
    h = SCENE_HEIGHT * scale;
  } else {
    const [rawW, rawH] = sizeValue.split(/\s+/);
    const parsedW = parseLength(rawW, viewW);
    const parsedH = parseLength(rawH, viewH);
    w = parsedW ?? (parsedH !== null ? (SCENE_WIDTH * parsedH) / SCENE_HEIGHT : SCENE_WIDTH);
    h = parsedH ?? (parsedW !== null ? (SCENE_HEIGHT * parsedW) / SCENE_WIDTH : SCENE_HEIGHT);
  }

  const [posX = '50%', posY = '100%'] = (style.backgroundPosition || '50% 100%')
    .split(',')[0]
    .trim()
    .split(/\s+/);

  const x = parseLength(posX, viewW - w) ?? (viewW - w) / 2;
  const y = parseLength(posY, viewH - h) ?? viewH - h;

  return { x, y, w, h };
}

export class PixelSky {
  constructor(container) {
    this.container = container;
    this.canvas = null;
    this.ctx = null;
    this.rafId = 0;
    this.cleanupFns = [];
  }

  mount() {
    if (!this.container) return;

    const canvas = document.createElement('canvas');
    canvas.className = 'pixel-scene-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    this.container.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    this.canvas = canvas;
    this.ctx = ctx;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const rand = createRng(1344);

    const stars = STAR_ZONES.flatMap((zone) =>
      Array.from({ length: zone.count }, () => {
        const pt = {
          x: zone.x + rand() * zone.w,
          y: zone.y + rand() * zone.h,
        };
        return {
          ...pt,
          plus: rand() < 0.3 && !inBox(pt, UI_QUIET_ZONE),
          warm: rand() < 0.2,
          speed: 0.6 + 1.6 * rand(),
          phase: rand() * Math.PI * 2,
        };
      }),
    ).filter((star) => Math.hypot(star.x - MOON.x, star.y - MOON.y) > MOON.r + 18);

    const pathGlints = Array.from({ length: PATH_GLINT_COUNT }, () => ({
      ...samplePathPoint(rand),
      length: 1 + Math.floor(rand() * 3),
      speed: 0.8 + 1.8 * rand(),
      phase: rand() * Math.PI * 2,
    }));

    const fireflies = FIREFLY_ZONES.flatMap((zone) =>
      Array.from({ length: zone.count }, () => {
        const home = {
          x: zone.x + rand() * zone.w,
          y: zone.y + rand() * zone.h * 0.88,
        };
        return {
          home,
          at: { ...home },
          phase: rand() * 100,
          speed: 0.28 + 0.5 * rand(),
          pull: 0,
        };
      }),
    );

    const mistRibbons = MIST_BANDS.map((band, idx) => ({
      ...band,
      phase: idx * 1.4,
    }));

    let viewW = 0;
    let viewH = 0;
    let rect = { x: 0, y: 0, w: SCENE_WIDTH, h: SCENE_HEIGHT };
    let px = 2;
    let py = 2;
    let lastTs = 0;
    let elapsed = 0;
    let nextSmokeAt = 0;
    let nextEmberAt = 1.4;
    let nextMeteorAt = 4;
    let nextBatAt = 3.5;
    let nextLeafAt = 1.2;
    let nextEyesAt = 6;
    let lastRippleAt = 0;
    let lastTrailAt = 0;
    let houseGlow = 0;
    let houseBurst = 0;
    let moonHover = 0;

    const pointer = {
      at: null,
      tilt: { x: 0, y: 0 },
      aim: { x: 0, y: 0 },
      overHouse: false,
      overMoon: false,
    };

    const smokePuffs = [];
    const embers = [];
    const meteors = [];
    const ripples = [];
    const moonRings = [];
    const sparkles = [];
    const cursorTrail = [];
    const batFlocks = [];
    const leaves = [];
    const forestEyes = [];

    const scaleX = () => rect.w / SCENE_WIDTH;
    const scaleY = () => rect.h / SCENE_HEIGHT;

    const toScreen = (pt) => ({
      x: rect.x + pt.x * scaleX(),
      y: rect.y + pt.y * scaleY(),
    });

    const toScene = (pt) => ({
      x: (pt.x - rect.x) / scaleX(),
      y: (pt.y - rect.y) / scaleY(),
    });

    const snap = (pt) => ({
      x: Math.round(rect.x + Math.round((pt.x - rect.x) / px) * px),
      y: Math.round(rect.y + Math.round((pt.y - rect.y) / py) * py),
    });

    const plot = (pt, size = 1) => {
      const snapped = snap(pt);
      const offset = Math.floor(size / 2);
      ctx.fillRect(snapped.x - offset * px, snapped.y - offset * py, px * size, py * size);
    };

    const drawGlow = (center, radius, rgb, alpha) => {
      if (radius <= 0 || alpha <= 0) return;
      const grad = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, radius);
      grad.addColorStop(0, `rgba(${rgb}, ${alpha})`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(center.x - radius, center.y - radius, radius * 2, radius * 2);
    };

    const drawMoonBeams = (t, boost) => {
      const origin = toScreen(MOON);
      const beamSpecs = [
        { angle: 2.18, len: 520, spread: 92, baseAlpha: 0.045 },
        { angle: 2.38, len: 460, spread: 70, baseAlpha: 0.038 },
        { angle: 1.98, len: 420, spread: 64, baseAlpha: 0.032 },
      ];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < beamSpecs.length; i++) {
        const beam = beamSpecs[i];
        const sway = Math.sin(t * 0.35 + i * 2.1) * 0.035;
        const a = beam.angle + sway;
        const len = beam.len * scaleX();
        const spread = beam.spread * scaleX();
        const endX = origin.x + Math.cos(a) * len;
        const endY = origin.y + Math.sin(a) * len;
        const nx = -Math.sin(a) * spread;
        const ny = Math.cos(a) * spread;

        const grad = ctx.createLinearGradient(origin.x, origin.y, endX, endY);
        const alpha = (beam.baseAlpha + boost * 0.035) * (0.85 + 0.15 * Math.sin(t * 0.6 + i));
        grad.addColorStop(0, `rgba(${PALETTE.moonRay}, ${alpha})`);
        grad.addColorStop(0.55, `rgba(${PALETTE.moonRay}, ${alpha * 0.4})`);
        grad.addColorStop(1, `rgba(${PALETTE.moonRay}, 0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(origin.x - nx * 0.2, origin.y - ny * 0.2);
        ctx.lineTo(origin.x + nx * 0.2, origin.y + ny * 0.2);
        ctx.lineTo(endX + nx, endY + ny);
        ctx.lineTo(endX - nx, endY - ny);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    };

    const resize = () => {
      const bounds = this.container.getBoundingClientRect();
      viewW = bounds.width;
      viewH = bounds.height;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rect = computeBackgroundRect(this.container, viewW, viewH);
      px = Math.max(2, Math.round(3.5 * scaleX()));
      py = Math.max(2, Math.round(3.5 * scaleY()));
    };

    const spawnMeteor = (origin) => {
      const goingLeft = origin ? origin.x > viewW / 2 : Math.random() < 0.5;
      const start =
        origin ??
        toScreen({
          x: 470 + Math.random() * 580,
          y: 22 + Math.random() * 145,
        });
      meteors.push({
        born: elapsed,
        from: start,
        dir: { x: goingLeft ? -0.88 : 0.88, y: 0.48 },
      });
    };

    const spawnBatFlock = (fromMoon = false) => {
      batFlocks.push({
        born: elapsed,
        y: fromMoon ? MOON.y - 10 + (Math.random() - 0.5) * 45 : 75 + Math.random() * 165,
        leftward: fromMoon ? true : Math.random() < 0.5,
        duration: fromMoon ? 9 + Math.random() * 4 : 11 + Math.random() * 6,
        count: fromMoon ? 3 + Math.floor(Math.random() * 2) : 2 + Math.floor(Math.random() * 2),
        startX: fromMoon ? toScreen(MOON).x : null,
      });
    };

    const spawnEmber = (burst = false) => {
      embers.push({
        born: elapsed,
        life: 1.8 + Math.random() * 1.4,
        vx: (burst ? (Math.random() - 0.35) * 26 : 5 + Math.random() * 9),
        vy: -(24 + Math.random() * (burst ? 28 : 16)),
        wobble: Math.random() * Math.PI * 2,
      });
    };

    const spawnLeaf = () => {
      leaves.push({
        born: elapsed,
        life: 6 + Math.random() * 5,
        x: TREE_LEAF_SPAWN.x + Math.random() * TREE_LEAF_SPAWN.w,
        y: TREE_LEAF_SPAWN.y + Math.random() * TREE_LEAF_SPAWN.h,
        vx: 16 + Math.random() * 22,
        vy: 18 + Math.random() * 16,
        phase: Math.random() * Math.PI * 2,
        light: Math.random() < 0.45,
      });
    };

    const spawnForestEyes = () => {
      if (forestEyes.length >= 2) return;
      const spot = FOREST_EYE_SPOTS[Math.floor(Math.random() * FOREST_EYE_SPOTS.length)];
      forestEyes.push({
        born: elapsed,
        life: 4 + Math.random() * 3.5,
        blinkAt: 1.6 + Math.random() * 1.5,
        ...spot,
      });
    };

    const render = (t, dt) => {
      ctx.clearRect(0, 0, viewW, viewH);
      const isBreak = document.body?.classList?.contains('finished-background') ?? false;

      pointer.tilt.x += (pointer.aim.x - pointer.tilt.x) * Math.min(1, 3 * dt);
      pointer.tilt.y += (pointer.aim.y - pointer.tilt.y) * Math.min(1, 3 * dt);
      const parallax = (strength) => ({
        x: pointer.tilt.x * strength,
        y: pointer.tilt.y * strength,
      });

      // 1. Moonlight shafts + breathing lunar corona
      moonHover += ((pointer.overMoon ? 1 : 0) - moonHover) * Math.min(1, 3.5 * dt);
      drawMoonBeams(t, moonHover);

      ctx.globalCompositeOperation = 'lighter';
      const moonPulse = 0.5 + 0.5 * Math.sin(t * 0.75);
      drawGlow(
        toScreen(MOON),
        (MOON.r * 2.6 + moonPulse * 10 + moonHover * 28) * scaleX(),
        PALETTE.moonGlow,
        0.11 + 0.04 * moonPulse + moonHover * 0.14,
      );
      ctx.globalCompositeOperation = 'source-over';

      // 2. Subtle shimmering pixel constellations
      const starShift = parallax(-4);
      for (let c = 0; c < CONSTELLATIONS.length; c++) {
        const constellation = CONSTELLATIONS[c];
        const shimmer = 0.12 + 0.14 * (0.5 + 0.5 * Math.sin(t * 0.45 + c * 2.2));
        ctx.fillStyle = PALETTE.constellation;
        ctx.globalAlpha = shimmer;
        for (const [aIdx, bIdx] of constellation.edges) {
          const a = toScreen(constellation.nodes[aIdx]);
          const b = toScreen(constellation.nodes[bIdx]);
          a.x += starShift.x;
          a.y += starShift.y;
          b.x += starShift.x;
          b.y += starShift.y;
          const dist = Math.hypot(b.x - a.x, b.y - a.y);
          const dots = Math.max(4, Math.floor(dist / (px * 4)));
          for (let d = 1; d < dots; d++) {
            const frac = d / dots;
            plot({ x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac });
          }
        }
        ctx.fillStyle = PALETTE.star;
        ctx.globalAlpha = 0.5 + shimmer * 1.5;
        for (const node of constellation.nodes) {
          const pos = toScreen(node);
          pos.x += starShift.x;
          pos.y += starShift.y;
          plot(pos);
        }
      }
      ctx.globalAlpha = 1;

      // 3. Twinkling pixel stars
      for (const star of stars) {
        const wave = 0.5 + 0.5 * Math.sin(t * star.speed + star.phase);
        ctx.fillStyle = star.warm ? PALETTE.starWarm : PALETTE.star;
        ctx.globalAlpha = 0.22 + 0.76 * wave * wave;
        const pos = toScreen(star);
        pos.x += starShift.x;
        pos.y += starShift.y;
        plot(pos);

        if (star.plus && wave > 0.56) {
          for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            plot({ x: pos.x + dx * px, y: pos.y + dy * py });
          }
        }
      }
      ctx.globalAlpha = 1;

      // 4. Shooting stars (dual-tone tail + bright head)
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        const progress = (t - m.born) / 0.85;
        if (progress >= 1) {
          meteors.splice(i, 1);
          continue;
        }
        const head = 42 * progress * px;
        const endFade = progress > 0.7 ? (1 - progress) / 0.3 : 1;
        for (let seg = 0; seg < 12; seg++) {
          const dist = head - seg * px;
          if (dist < 0) break;
          ctx.fillStyle = seg < 2 ? PALETTE.shootingStarHead : PALETTE.shootingStarTail;
          ctx.globalAlpha = (1 - seg / 12) * endFade;
          plot(
            {
              x: m.from.x + m.dir.x * dist,
              y: m.from.y + m.dir.y * dist,
            },
            seg === 0 ? 1 : 1,
          );
        }
      }
      ctx.globalAlpha = 1;

      // 5. Moon click halo rings
      ctx.fillStyle = PALETTE.sparkle;
      for (let i = moonRings.length - 1; i >= 0; i--) {
        const ring = moonRings[i];
        const progress = (t - ring.born) / 1.1;
        if (progress >= 1) {
          moonRings.splice(i, 1);
          continue;
        }
        const center = toScreen(MOON);
        const radius = (MOON.r * 0.9 + progress * 95) * scaleX();
        ctx.globalAlpha = 0.65 * (1 - progress);
        const steps = Math.max(18, Math.round((radius * 2) / px));
        const seen = new Set();
        for (let s = 0; s < steps; s++) {
          const angle = (s / steps) * Math.PI * 2;
          const cell = snap({
            x: center.x + Math.cos(angle) * radius,
            y: center.y + Math.sin(angle) * radius,
          });
          const key = `${cell.x}:${cell.y}`;
          if (!seen.has(key)) {
            seen.add(key);
            ctx.fillRect(cell.x, cell.y, px, py);
          }
        }
      }
      ctx.globalAlpha = 1;

      // 6. Distant flapping pixel-art bats
      const batShift = parallax(-6);
      for (let i = batFlocks.length - 1; i >= 0; i--) {
        const flock = batFlocks[i];
        const progress = (t - flock.born) / flock.duration;
        if (progress >= 1) {
          batFlocks.splice(i, 1);
          continue;
        }
        const travel = viewW + 28 * px;
        for (let b = 0; b < flock.count; b++) {
          const originX =
            flock.startX !== null
              ? flock.startX - progress * (flock.startX + 24 * px)
              : flock.leftward
                ? viewW + 14 * px - progress * travel
                : -14 * px + progress * travel;
          const offsetX = (flock.leftward ? 1 : -1) * b * 10 * px;
          const baseY =
            toScreen({ x: 0, y: flock.y }).y +
            [0, -4, 3, -2][b % 4] * py +
            Math.sin(2.6 * t + b * 1.4) * py;
          const frame = BAT_FRAMES[Math.floor(5.5 * t + b * 0.7) % BAT_FRAMES.length];

          ctx.fillStyle = PALETTE.bat;
          ctx.globalAlpha = 0.88;
          for (const [bx, by] of frame) {
            plot({
              x: originX + offsetX + bx * px + batShift.x,
              y: baseY + by * py + batShift.y,
            });
          }
        }
      }
      ctx.globalAlpha = 1;

      // 7. Falling nocturnal pixel leaves from the gnarled tree
      const leafShift = parallax(-5);
      for (let i = leaves.length - 1; i >= 0; i--) {
        const leaf = leaves[i];
        const age = t - leaf.born;
        if (age >= leaf.life) {
          leaves.splice(i, 1);
          continue;
        }
        const fadeIn = Math.min(1, age * 1.5);
        const fadeOut = Math.min(1, (leaf.life - age) * 1.2);
        const pos = toScreen({
          x: leaf.x + leaf.vx * age + 14 * Math.sin(age * 1.6 + leaf.phase),
          y: leaf.y + leaf.vy * age + 6 * Math.cos(age * 2.1 + leaf.phase),
        });
        pos.x += leafShift.x;
        pos.y += leafShift.y;
        ctx.fillStyle = leaf.light ? PALETTE.leafLight : PALETTE.leafDark;
        ctx.globalAlpha = 0.72 * fadeIn * fadeOut;
        plot(pos);
        if (Math.sin(age * 4 + leaf.phase) > 0) {
          plot({ x: pos.x + px, y: pos.y + py });
        }
      }
      ctx.globalAlpha = 1;

      // 8. Chimney smoke + glowing hearth embers
      for (let i = smokePuffs.length - 1; i >= 0; i--) {
        const puff = smokePuffs[i];
        const age = t - puff.born;
        if (age >= 4.4) {
          smokePuffs.splice(i, 1);
          continue;
        }
        const pos = toScreen({
          x: CHIMNEY.x + 7 * age + 4.5 * Math.sin(1.5 * age + puff.wobble),
          y: CHIMNEY.y - 18 * age,
        });
        ctx.fillStyle = PALETTE.smoke;
        ctx.globalAlpha = 0.48 * (1 - age / 4.4) * Math.min(1, 2.8 * age);
        plot(pos, 1 + Math.min(2, Math.floor(age / 1.45)));
      }
      ctx.globalAlpha = 1;

      for (let i = embers.length - 1; i >= 0; i--) {
        const emb = embers[i];
        const age = t - emb.born;
        if (age >= emb.life) {
          embers.splice(i, 1);
          continue;
        }
        const pos = toScreen({
          x: CHIMNEY.x + emb.vx * age + 5 * Math.sin(age * 4 + emb.wobble),
          y: CHIMNEY.y + emb.vy * age,
        });
        const alpha = (1 - age / emb.life) * Math.min(1, age * 5);
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(pos, 2.4 * px, PALETTE.emberGlow, 0.35 * alpha);
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = PALETTE.ember;
        ctx.globalAlpha = alpha;
        plot(pos);
      }
      ctx.globalAlpha = 1;

      // 9. Warm flickering candlelight in cabin windows (brightens on hover/click)
      houseBurst = Math.max(0, houseBurst - dt * 1.4);
      houseGlow += ((pointer.overHouse ? 1 : 0) - houseGlow) * Math.min(1, 4 * dt);
      const glowLevel = Math.min(1.4, houseGlow + houseBurst);
      ctx.globalCompositeOperation = 'lighter';
      const flicker = 0.5 + 0.25 * Math.sin(6.7 * t) + 0.25 * Math.sin(11.9 * t + 1.3);
      for (const win of CABIN_WINDOWS) {
        drawGlow(
          toScreen(win),
          (14 + 14 * glowLevel) * scaleX(),
          PALETTE.windowGlow,
          0.16 + 0.06 * flicker + 0.28 * glowLevel,
        );
      }
      ctx.globalCompositeOperation = 'source-over';

      // 10. Mysterious glowing blinking eyes peeking from the dark woods
      for (let i = forestEyes.length - 1; i >= 0; i--) {
        const eye = forestEyes[i];
        const age = t - eye.born;
        if (age >= eye.life) {
          forestEyes.splice(i, 1);
          continue;
        }
        const blinking = Math.abs(age - eye.blinkAt) < 0.11;
        if (blinking) continue;
        const fade = Math.min(1, age * 2) * Math.min(1, (eye.life - age) * 1.8);
        const pos = toScreen(eye);
        ctx.fillStyle = eye.color;
        ctx.globalAlpha = 0.82 * fade;
        plot({ x: pos.x - px, y: pos.y });
        plot({ x: pos.x + px, y: pos.y });
      }
      ctx.globalAlpha = 1;

      // 11. Multi-layered pixel mist drifting along the treeline
      ctx.fillStyle = PALETTE.mist;
      for (const ribbon of mistRibbons) {
        const driftX = ((ribbon.x + t * ribbon.speed) % (SCENE_WIDTH + ribbon.w)) - ribbon.w;
        const start = snap(toScreen({ x: driftX, y: ribbon.y }));
        const widthPx = Math.max(px * 4, Math.round((ribbon.w * scaleX()) / px) * px);
        const wave = 0.7 + 0.3 * Math.sin(t * 0.42 + ribbon.phase);
        ctx.globalAlpha = ribbon.alpha * wave;
        ctx.fillRect(start.x, start.y, widthPx, py);
        ctx.globalAlpha = ribbon.alpha * 0.58 * wave;
        ctx.fillRect(start.x + px * 2, start.y + py, Math.max(px * 2, widthPx - px * 4), py);
      }
      ctx.globalAlpha = 1;

      // 12. Moonlight glints on the cobblestone path
      ctx.fillStyle = PALETTE.glint;
      for (const glint of pathGlints) {
        const shine = Math.max(0, Math.sin(t * glint.speed + glint.phase));
        if (shine < 0.08) continue;
        ctx.globalAlpha = shine * shine * shine * 0.7;
        const pos = toScreen(glint);
        for (let k = 0; k < glint.length; k++) {
          plot({ x: pos.x + k * px, y: pos.y });
        }
      }
      ctx.globalAlpha = 1;

      // 13. Interactive moonlight ripples on the cobblestone path
      ctx.fillStyle = PALETTE.ripple;
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rip = ripples[i];
        const duration = rip.big ? 1.6 : 1.05;
        const progress = (t - rip.born) / duration;
        if (progress >= 1) {
          ripples.splice(i, 1);
          continue;
        }
        const rx = (1.5 + progress * (rip.big ? 10 : 5.5)) * px;
        const ry = (rx / 3) * (py / px);
        ctx.globalAlpha = (rip.big ? 0.72 : 0.48) * (1 - progress);
        const steps = Math.max(10, 3 * Math.round(rx / px));
        const seen = new Set();
        for (let s = 0; s < steps; s++) {
          const angle = (s / steps) * Math.PI * 2;
          const cell = snap({
            x: rip.at.x + Math.cos(angle) * rx,
            y: rip.at.y + Math.sin(angle) * ry,
          });
          const key = `${cell.x}:${cell.y}`;
          if (!seen.has(key)) {
            seen.add(key);
            ctx.fillRect(cell.x, cell.y, px, py);
          }
        }
      }
      ctx.globalAlpha = 1;

      // 14. Interactive nocturnal fireflies in foreground bushes
      const flyShift = parallax(-8);
      const pointerScene = pointer.at ? toScene(pointer.at) : null;
      const flyColor = isBreak ? PALETTE.flyBreak : PALETTE.fly;
      const flyGlowRgb = isBreak ? PALETTE.flyBreakGlow : PALETTE.flyGlow;
      for (const fly of fireflies) {
        const wander = {
          x:
            fly.home.x +
            24 * Math.sin(t * fly.speed + fly.phase) +
            8 * Math.sin(t * fly.speed * 2.2 + fly.phase),
          y: fly.home.y + 15 * Math.cos(t * fly.speed * 0.8 + fly.phase),
        };
        const nearPointer =
          pointerScene && Math.hypot(pointerScene.x - fly.home.x, pointerScene.y - fly.home.y) < 250;
        fly.pull += ((nearPointer ? 1 : 0) - fly.pull) * Math.min(1, 2.2 * dt);

        const orbit = pointerScene
          ? {
              x: pointerScene.x + Math.cos(1.6 * t + fly.phase) * (16 + (fly.phase % 1) * 26),
              y: pointerScene.y + Math.sin(1.25 * t + fly.phase) * (11 + (fly.phase % 1) * 18),
            }
          : wander;

        const target = {
          x: wander.x + (orbit.x - wander.x) * fly.pull,
          y: wander.y + (orbit.y - wander.y) * fly.pull,
        };
        const follow = Math.min(1, dt * (1.2 + 1.5 * fly.pull));
        fly.at.x += (target.x - fly.at.x) * follow;
        fly.at.y += (target.y - fly.at.y) * follow;

        const pos = toScreen(fly.at);
        pos.x += flyShift.x;
        pos.y += flyShift.y;

        const pulse = 0.5 + 0.5 * Math.sin(t * (1.4 + 1.9 * fly.speed) + fly.phase);
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(pos, (isBreak ? 4.4 : 3.6) * px, flyGlowRgb, 0.18 + 0.3 * pulse);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.38 + 0.62 * pulse;
        ctx.fillStyle = flyColor;
        plot(pos);
      }
      ctx.globalAlpha = 1;

      // 15. Delicate interactive stardust trail following cursor
      for (let i = cursorTrail.length - 1; i >= 0; i--) {
        const mote = cursorTrail[i];
        const age = t - mote.born;
        if (age >= mote.life) {
          cursorTrail.splice(i, 1);
          continue;
        }
        const progress = age / mote.life;
        ctx.fillStyle = mote.alt ? PALETTE.trailAlt : PALETTE.trail;
        ctx.globalAlpha = 0.65 * (1 - progress);
        plot({
          x: mote.x + mote.vx * age,
          y: mote.y + mote.vy * age,
        });
      }
      ctx.globalAlpha = 1;

      // 16. Click pixel sparkles
      for (let i = sparkles.length - 1; i >= 0; i--) {
        const sp = sparkles[i];
        const progress = (t - sp.born) / 0.58;
        if (progress >= 1) {
          sparkles.splice(i, 1);
          continue;
        }
        ctx.fillStyle = isBreak ? PALETTE.flyBreak : PALETTE.sparkle;
        ctx.globalAlpha = 1 - progress;
        const spread = 1 + 4.8 * progress;
        plot(sp.at);
        for (const [dx, dy] of [
          [-1, 0], [1, 0], [0, -1], [0, 1],
          [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7],
        ]) {
          plot({ x: sp.at.x + dx * spread * px, y: sp.at.y + dy * spread * py });
        }
      }
      ctx.globalAlpha = 1;
    };

    const tick = (ts) => {
      const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0;
      lastTs = ts;
      elapsed += dt;

      if (elapsed >= nextSmokeAt) {
        smokePuffs.push({ born: elapsed, wobble: Math.random() * 6 });
        nextSmokeAt = elapsed + (pointer.overHouse ? 0.34 : 0.58);
      }
      if (elapsed >= nextEmberAt) {
        spawnEmber(false);
        nextEmberAt = elapsed + (pointer.overHouse ? 0.7 : 2.1 + Math.random() * 2.2);
      }
      if (elapsed >= nextMeteorAt) {
        spawnMeteor();
        nextMeteorAt = elapsed + 6 + Math.random() * 9;
      }
      if (elapsed >= nextBatAt) {
        spawnBatFlock(false);
        nextBatAt = elapsed + 13 + Math.random() * 12;
      }
      if (elapsed >= nextLeafAt) {
        spawnLeaf();
        nextLeafAt = elapsed + 1.4 + Math.random() * 2.4;
      }
      if (elapsed >= nextEyesAt) {
        spawnForestEyes();
        nextEyesAt = elapsed + 7 + Math.random() * 8;
      }

      render(elapsed, dt);
      this.rafId = !document.hidden ? requestAnimationFrame(tick) : 0;
    };

    const start = () => {
      if (reducedMotion.matches) {
        render(0, 0);
        return;
      }
      if (this.rafId || document.hidden) return;
      lastTs = 0;
      this.rafId = requestAnimationFrame(tick);
    };

    const stop = () => {
      if (!this.rafId) return;
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    };

    const localPoint = (e) => {
      const bounds = this.container.getBoundingClientRect();
      return { x: e.clientX - bounds.left, y: e.clientY - bounds.top };
    };

    const onPointerMove = (e) => {
      if (reducedMotion.matches) return;
      const pt = localPoint(e);
      pointer.at = pt;
      pointer.aim = {
        x: viewW > 0 ? (pt.x / viewW - 0.5) * 2 : 0,
        y: viewH > 0 ? (pt.y / viewH - 0.5) * 2 : 0,
      };
      const scenePt = toScene(pt);
      pointer.overHouse = inBox(scenePt, CABIN_BOUNDS);
      pointer.overMoon = isOnMoon(scenePt, 14);

      if (elapsed - lastTrailAt > 0.045 && cursorTrail.length < 36) {
        lastTrailAt = elapsed;
        cursorTrail.push({
          born: elapsed,
          life: 0.55 + Math.random() * 0.35,
          x: pt.x + (Math.random() - 0.5) * px * 2,
          y: pt.y + (Math.random() - 0.5) * py * 2,
          vx: (Math.random() - 0.5) * 14,
          vy: -8 - Math.random() * 14,
          alt: Math.random() < 0.5,
        });
      }

      if (isOnPath(scenePt) && elapsed - lastRippleAt > 0.15) {
        lastRippleAt = elapsed;
        ripples.push({ born: elapsed, at: snap(pt), big: false });
      }
    };

    const onPointerLeave = () => {
      pointer.at = null;
      pointer.aim = { x: 0, y: 0 };
      pointer.overHouse = false;
      pointer.overMoon = false;
    };

    const onPointerDown = (e) => {
      if (reducedMotion.matches || e.target?.closest?.(INTERACTIVE_SELECTOR)) return;
      const pt = localPoint(e);
      const scenePt = toScene(pt);

      if (isOnMoon(scenePt, 20)) {
        moonRings.push({ born: elapsed });
        spawnBatFlock(true);
        sparkles.push({ born: elapsed, at: snap(pt) });
      } else if (inBox(scenePt, CABIN_BOUNDS)) {
        houseBurst = 1;
        smokePuffs.push({ born: elapsed, wobble: Math.random() * 6 });
        for (let k = 0; k < 5; k++) spawnEmber(true);
      } else if (isOnPath(scenePt)) {
        ripples.push({ born: elapsed, at: snap(pt), big: true });
      } else {
        sparkles.push({ born: elapsed, at: snap(pt) });
        if (scenePt.y < 460) {
          spawnMeteor(pt);
        }
      }
    };

    const onVisibilityChange = () => (document.hidden ? stop() : start());
    const onMotionChange = () => {
      stop();
      start();
    };

    resize();
    start();

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        resize();
        if (reducedMotion.matches) render(0, 0);
      });
      resizeObserver.observe(this.container);
    }

    const onWindowResize = () => {
      resize();
      if (reducedMotion.matches) render(0, 0);
    };

    window.addEventListener('resize', onWindowResize);
    window.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('visibilitychange', onVisibilityChange);
    reducedMotion.addEventListener('change', onMotionChange);

    this.cleanupFns.push(() => {
      stop();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onWindowResize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reducedMotion.removeEventListener('change', onMotionChange);
    });
  }

  destroy() {
    while (this.cleanupFns.length) {
      this.cleanupFns.pop()();
    }
    this.canvas?.remove();
    this.canvas = null;
    this.ctx = null;
  }
}
