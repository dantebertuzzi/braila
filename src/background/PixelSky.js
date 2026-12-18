import {
  BAT_FRAMES,
  CABIN_BOUNDS,
  CABIN_WINDOWS,
  CHIMNEY,
  FIREFLY_ZONES,
  MIST_BANDS,
  MOON,
  PALETTE,
  PATH_GLINT_COUNT,
  SCENE_HEIGHT,
  SCENE_WIDTH,
  STAR_ZONES,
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
          plus: rand() < 0.28 && !inBox(pt, UI_QUIET_ZONE),
          warm: rand() < 0.18,
          speed: 0.6 + 1.5 * rand(),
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
          y: zone.y + rand() * zone.h * 0.85,
        };
        return {
          home,
          at: { ...home },
          phase: rand() * 100,
          speed: 0.28 + 0.45 * rand(),
          pull: 0,
        };
      }),
    );

    const mistRibbons = MIST_BANDS.map((band, idx) => ({
      ...band,
      phase: idx * 1.7,
    }));

    let viewW = 0;
    let viewH = 0;
    let rect = { x: 0, y: 0, w: SCENE_WIDTH, h: SCENE_HEIGHT };
    let px = 2;
    let py = 2;
    let lastTs = 0;
    let elapsed = 0;
    let nextSmokeAt = 0;
    let nextMeteorAt = 5;
    let nextBatAt = 4;
    let lastRippleAt = 0;
    let houseGlow = 0;

    const pointer = {
      at: null,
      tilt: { x: 0, y: 0 },
      aim: { x: 0, y: 0 },
      overHouse: false,
    };

    const smokePuffs = [];
    const meteors = [];
    const ripples = [];
    const sparkles = [];
    const batFlocks = [];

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
          x: 480 + Math.random() * 560,
          y: 25 + Math.random() * 145,
        });
      meteors.push({
        born: elapsed,
        from: start,
        dir: { x: goingLeft ? -0.88 : 0.88, y: 0.48 },
      });
    };

    const spawnBatFlock = () => {
      batFlocks.push({
        born: elapsed,
        y: 85 + Math.random() * 155,
        leftward: Math.random() < 0.5,
        duration: 12 + Math.random() * 6,
        count: 2 + Math.floor(Math.random() * 2),
      });
    };

    const render = (t, dt) => {
      ctx.clearRect(0, 0, viewW, viewH);

      pointer.tilt.x += (pointer.aim.x - pointer.tilt.x) * Math.min(1, 3 * dt);
      pointer.tilt.y += (pointer.aim.y - pointer.tilt.y) * Math.min(1, 3 * dt);
      const parallax = (strength) => ({
        x: pointer.tilt.x * strength,
        y: pointer.tilt.y * strength,
      });

      // 1. Subtle breathing moonlight halo
      ctx.globalCompositeOperation = 'lighter';
      const moonPulse = 0.5 + 0.5 * Math.sin(t * 0.7);
      drawGlow(
        toScreen(MOON),
        (MOON.r * 2.5 + moonPulse * 8) * scaleX(),
        PALETTE.moonGlow,
        0.1 + 0.04 * moonPulse,
      );
      ctx.globalCompositeOperation = 'source-over';

      // 2. Twinkling pixel stars
      const starShift = parallax(-4);
      for (const star of stars) {
        const wave = 0.5 + 0.5 * Math.sin(t * star.speed + star.phase);
        ctx.fillStyle = star.warm ? PALETTE.starWarm : PALETTE.star;
        ctx.globalAlpha = 0.2 + 0.78 * wave * wave;
        const pos = toScreen(star);
        pos.x += starShift.x;
        pos.y += starShift.y;
        plot(pos);

        if (star.plus && wave > 0.58) {
          for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            plot({ x: pos.x + dx * px, y: pos.y + dy * py });
          }
        }
      }
      ctx.globalAlpha = 1;

      // 3. Shooting stars
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        const progress = (t - m.born) / 0.85;
        if (progress >= 1) {
          meteors.splice(i, 1);
          continue;
        }
        const head = 38 * progress * px;
        ctx.fillStyle = PALETTE.shootingStar;
        for (let seg = 0; seg < 10; seg++) {
          const dist = head - seg * px;
          if (dist < 0) break;
          const tailFade = 1 - seg / 10;
          const endFade = progress > 0.7 ? (1 - progress) / 0.3 : 1;
          ctx.globalAlpha = tailFade * endFade;
          plot({
            x: m.from.x + m.dir.x * dist,
            y: m.from.y + m.dir.y * dist,
          });
        }
      }
      ctx.globalAlpha = 1;

      // 4. Distant flapping pixel-art bats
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
          const baseX = flock.leftward
            ? viewW + 14 * px - progress * travel
            : -14 * px + progress * travel;
          const offsetX = (flock.leftward ? 1 : -1) * b * 10 * px;
          const baseY =
            toScreen({ x: 0, y: flock.y }).y +
            [0, -4, 3][b % 3] * py +
            Math.sin(2.4 * t + b * 1.4) * py;
          const frame = BAT_FRAMES[Math.floor(5 * t + b * 0.7) % BAT_FRAMES.length];

          ctx.fillStyle = PALETTE.bat;
          ctx.globalAlpha = 0.85;
          for (const [bx, by] of frame) {
            plot({
              x: baseX + offsetX + bx * px + batShift.x,
              y: baseY + by * py + batShift.y,
            });
          }
        }
      }
      ctx.globalAlpha = 1;

      // 5. Chimney smoke rising from the cabin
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

      // 6. Warm flickering candlelight in cabin windows (brightens on hover)
      houseGlow += ((pointer.overHouse ? 1 : 0) - houseGlow) * Math.min(1, 4 * dt);
      ctx.globalCompositeOperation = 'lighter';
      const flicker = 0.5 + 0.25 * Math.sin(6.7 * t) + 0.25 * Math.sin(11.9 * t + 1.3);
      for (const win of CABIN_WINDOWS) {
        drawGlow(
          toScreen(win),
          (14 + 14 * houseGlow) * scaleX(),
          PALETTE.windowGlow,
          0.16 + 0.06 * flicker + 0.28 * houseGlow,
        );
      }
      ctx.globalCompositeOperation = 'source-over';

      // 7. Subtle low pixel mist drifting along the treeline
      ctx.fillStyle = PALETTE.mist;
      for (const ribbon of mistRibbons) {
        const driftX = ((ribbon.x + t * ribbon.speed) % (SCENE_WIDTH + ribbon.w)) - ribbon.w;
        const start = snap(toScreen({ x: driftX, y: ribbon.y }));
        const widthPx = Math.max(px * 4, Math.round((ribbon.w * scaleX()) / px) * px);
        const wave = 0.7 + 0.3 * Math.sin(t * 0.4 + ribbon.phase);
        ctx.globalAlpha = ribbon.alpha * wave;
        ctx.fillRect(start.x, start.y, widthPx, py);
        ctx.globalAlpha = ribbon.alpha * 0.55 * wave;
        ctx.fillRect(start.x + px * 2, start.y + py, Math.max(px * 2, widthPx - px * 4), py);
      }
      ctx.globalAlpha = 1;

      // 8. Moonlight glints on the cobblestone path
      ctx.fillStyle = PALETTE.glint;
      for (const glint of pathGlints) {
        const shine = Math.max(0, Math.sin(t * glint.speed + glint.phase));
        if (shine < 0.08) continue;
        ctx.globalAlpha = shine * shine * shine * 0.65;
        const pos = toScreen(glint);
        for (let k = 0; k < glint.length; k++) {
          plot({ x: pos.x + k * px, y: pos.y });
        }
      }
      ctx.globalAlpha = 1;

      // 9. Interactive moonlight ripples on the cobblestone path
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
        ctx.globalAlpha = (rip.big ? 0.7 : 0.45) * (1 - progress);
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

      // 10. Interactive nocturnal fireflies in foreground bushes
      const flyShift = parallax(-8);
      const pointerScene = pointer.at ? toScene(pointer.at) : null;
      for (const fly of fireflies) {
        const wander = {
          x:
            fly.home.x +
            22 * Math.sin(t * fly.speed + fly.phase) +
            8 * Math.sin(t * fly.speed * 2.2 + fly.phase),
          y: fly.home.y + 14 * Math.cos(t * fly.speed * 0.8 + fly.phase),
        };
        const nearPointer =
          pointerScene && Math.hypot(pointerScene.x - fly.home.x, pointerScene.y - fly.home.y) < 240;
        fly.pull += ((nearPointer ? 1 : 0) - fly.pull) * Math.min(1, 2 * dt);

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
        drawGlow(pos, 3.6 * px, PALETTE.flyGlow, 0.16 + 0.28 * pulse);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.35 + 0.65 * pulse;
        ctx.fillStyle = PALETTE.fly;
        plot(pos);
      }
      ctx.globalAlpha = 1;

      // 11. Click pixel sparkles
      for (let i = sparkles.length - 1; i >= 0; i--) {
        const sp = sparkles[i];
        const progress = (t - sp.born) / 0.55;
        if (progress >= 1) {
          sparkles.splice(i, 1);
          continue;
        }
        ctx.fillStyle = PALETTE.sparkle;
        ctx.globalAlpha = 1 - progress;
        const spread = 1 + 4.5 * progress;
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
        nextSmokeAt = elapsed + (pointer.overHouse ? 0.38 : 0.6);
      }
      if (elapsed >= nextMeteorAt) {
        spawnMeteor();
        nextMeteorAt = elapsed + 8 + Math.random() * 10;
      }
      if (elapsed >= nextBatAt) {
        spawnBatFlock();
        nextBatAt = elapsed + 16 + Math.random() * 14;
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
      if (isOnPath(scenePt) && elapsed - lastRippleAt > 0.16) {
        lastRippleAt = elapsed;
        ripples.push({ born: elapsed, at: snap(pt), big: false });
      }
    };

    const onPointerLeave = () => {
      pointer.at = null;
      pointer.aim = { x: 0, y: 0 };
      pointer.overHouse = false;
    };

    const onPointerDown = (e) => {
      if (reducedMotion.matches || e.target?.closest?.(INTERACTIVE_SELECTOR)) return;
      const pt = localPoint(e);
      const scenePt = toScene(pt);
      if (isOnPath(scenePt)) {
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
