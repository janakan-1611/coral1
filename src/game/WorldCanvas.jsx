import { useCallback, useEffect, useRef, useState } from 'react';
import {
  playBlockedSound,
  playBoostSound,
  playCollectSound,
  playPearlSound,
  playRestoreSound
} from './sound.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const INTERACT_RANGE = 62;
const CORAL_COLORS = ['#ff997f', '#f4bd75', '#d69ce8', '#78f0d4'];

function createSeededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function generateLayout(level, runId) {
  const rand = createSeededRandom(level.id * 977 + runId * 131 + 17);
  const items = [];
  const types = [
    ...Array.from({ length: level.target }, () => 'coral'),
    ...Array.from({ length: level.pearls || 0 }, () => 'pearl'),
    ...Array.from({ length: level.shells || 3 }, () => 'shell')
  ];

  const isTooClose = (nx, ny) => {
    if (Math.hypot(nx - 0.11, ny - 0.5) < 0.16) return true;
    return items.some((it) => Math.hypot(it.nx - nx, it.ny - ny) < 0.145);
  };

  types.forEach((type, idx) => {
    let nx = 0.22 + (idx / Math.max(1, types.length - 1)) * 0.64;
    let ny = type === 'coral' ? 0.56 : 0.34;
    for (let attempt = 0; attempt < 60; attempt++) {
      const candX = 0.18 + rand() * 0.69;
      const candY = type === 'coral' ? 0.36 + rand() * 0.41 : 0.2 + rand() * 0.54;
      if (!isTooClose(candX, candY)) {
        nx = candX;
        ny = candY;
        break;
      }
    }
    items.push({
      id: idx,
      nx,
      ny,
      x: 0,
      y: 0,
      type,
      done: false,
      restoredAt: 0,
      phase: rand() * Math.PI * 2
    });
  });

  return items;
}

export default function WorldCanvas({
  level,
  runId,
  state,
  resources,
  health = 60,
  onCollect,
  onRestore,
  onPearl,
  onBlocked,
  onTogglePause,
  soundOn
}) {
  const canvasRef = useRef(null);
  const worldRef = useRef(null);
  const keysRef = useRef({});
  const touchDirRef = useRef({ dx: 0, dy: 0 });
  const pointerTargetRef = useRef(null);
  const reducedMotionRef = useRef(
    typeof window !== 'undefined' &&
      Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  );
  const [nearbyPrompt, setNearbyPrompt] = useState(null);
  const [activePad, setActivePad] = useState(null);

  const propsRef = useRef({
    level,
    state,
    resources,
    health,
    onCollect,
    onRestore,
    onPearl,
    onBlocked,
    onTogglePause,
    soundOn
  });
  propsRef.current = {
    level,
    state,
    resources,
    health,
    onCollect,
    onRestore,
    onPearl,
    onBlocked,
    onTogglePause,
    soundOn
  };

  const spawnBurst = useCallback((x, y, color, count = 14) => {
    const world = worldRef.current;
    if (!world) return;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 0.8 + Math.random() * 2.1;
      world.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.6,
        r: 2 + Math.random() * 3.2,
        life: 1,
        color
      });
    }
  }, []);

  const spawnFloatText = useCallback((x, y, text, color) => {
    const world = worldRef.current;
    if (!world) return;
    world.floatTexts.push({ x, y: y - 18, text, color, life: 1 });
  }, []);

  const interact = useCallback(() => {
    const world = worldRef.current;
    const {
      state: curState,
      resources: curResources,
      soundOn: sfx,
      onCollect: collectCb,
      onRestore: restoreCb,
      onPearl: pearlCb,
      onBlocked: blockedCb
    } = propsRef.current;

    if (!world || curState !== 'playing') return;

    const p = world.player;
    let nearest = null;
    let bestDist = INTERACT_RANGE;

    world.items.forEach((it) => {
      if (it.done) return;
      const d = Math.hypot(it.x - p.x, it.y - p.y);
      if (d < bestDist) {
        bestDist = d;
        nearest = it;
      }
    });

    if (!nearest) return;

    if (nearest.type === 'coral') {
      if (curResources < 1) {
        playBlockedSound(sfx);
        spawnBurst(nearest.x, nearest.y, '#ffb380', 8);
        spawnFloatText(nearest.x, nearest.y, 'Need supply!', '#ffcb92');
        blockedCb();
        return;
      }
      nearest.done = true;
      nearest.restoredAt = world.tick;
      playRestoreSound(sfx);
      spawnBurst(nearest.x, nearest.y, CORAL_COLORS[nearest.id % CORAL_COLORS.length], 18);
      spawnFloatText(nearest.x, nearest.y, '+150 Restored!', '#88f3dd');
      restoreCb();
    } else if (nearest.type === 'pearl') {
      nearest.done = true;
      playPearlSound(sfx);
      spawnBurst(nearest.x, nearest.y, '#dfd7ff', 16);
      spawnFloatText(nearest.x, nearest.y, '+80 Pearl', '#e8ddff');
      pearlCb();
    } else {
      nearest.done = true;
      playCollectSound(sfx);
      spawnBurst(nearest.x, nearest.y, '#ffe29c', 12);
      spawnFloatText(nearest.x, nearest.y, '+1 Supply', '#ffe7a6');
      collectCb();
    }
  }, [spawnBurst, spawnFloatText]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = 900;
    let height = 490;
    let raf = 0;
    let last = 0;
    let lastPromptKey = '';

    const items = generateLayout(level, runId);
    const world = (worldRef.current = {
      player: { nx: 0.11, ny: 0.5, x: 100, y: 245, r: 17, facing: 1, tilt: 0, boost: 100, boosting: false },
      items,
      bubbles: Array.from({ length: 34 }, () => ({
        nx: Math.random(),
        ny: Math.random(),
        r: 2 + Math.random() * 4.5,
        s: 0.25 + Math.random() * 0.65
      })),
      fish: Array.from({ length: 9 }, (_, i) => ({
        nx: Math.random(),
        ny: 0.14 + Math.random() * 0.66,
        s: 0.00035 + Math.random() * 0.00055,
        dir: i % 2 ? 1 : -1,
        hue: i % 3 === 0 ? 'rgba(164, 240, 224, 0.72)' : 'rgba(255, 205, 142, 0.78)'
      })),
      particles: [],
      floatTexts: [],
      tick: 0
    });

    const syncPositions = () => {
      world.player.x = clamp(world.player.nx * width, 26, width - 26);
      world.player.y = clamp(world.player.ny * height, 46, height - 44);
      world.items.forEach((it) => {
        it.x = clamp(it.nx * width, 36, width - 36);
        it.y = clamp(it.ny * height, 56, height - 56);
      });
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(320, rect.width);
      height = Math.max(300, rect.height);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      syncPositions();
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const drawCoral = (it, bob, isNear, tick, hasSupplies) => {
      const color = it.done ? CORAL_COLORS[it.id % CORAL_COLORS.length] : '#76919c';
      const age = it.done ? Math.min(1, (tick - it.restoredAt) / 22) : 1;
      const scale = it.done ? 0.85 + Math.sin(age * Math.PI * 0.5) * 0.22 : 0.94;

      ctx.save();
      ctx.translate(it.x, it.y + bob * (it.done ? 0.45 : 0.75));
      ctx.scale(scale, scale);

      if (it.done) {
        const glow = ctx.createRadialGradient(0, -4, 4, 0, -4, 34);
        glow.addColorStop(0, `${color}55`);
        glow.addColorStop(1, `${color}00`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, -4, 34, 0, Math.PI * 2);
        ctx.fill();
      } else if (isNear) {
        ctx.strokeStyle = hasSupplies ? 'rgba(131, 223, 207, 0.85)' : 'rgba(255, 196, 138, 0.85)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(0, -2, 28 + Math.sin(tick * 0.12) * 2.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = it.done ? 8.5 : 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 18);
      ctx.lineTo(0, -6);
      ctx.moveTo(0, 4);
      ctx.lineTo(-14, -9);
      ctx.moveTo(0, 0);
      ctx.lineTo(14, -14);
      ctx.moveTo(-14, -9);
      ctx.lineTo(-17, -20);
      ctx.moveTo(14, -14);
      ctx.lineTo(18, -23);
      ctx.stroke();

      if (it.done) {
        ctx.fillStyle = '#eafffa';
        [
          [0, -9],
          [-17, -21],
          [18, -24],
          [-10, -5],
          [11, -10]
        ].forEach(([px, py], idx) => {
          ctx.beginPath();
          ctx.arc(px, py + Math.sin(tick * 0.08 + idx) * 1.2, 2.6, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      ctx.restore();
    };

    const drawShell = (it, bob, isNear, tick) => {
      const y = it.y + bob;
      ctx.save();
      ctx.translate(it.x, y);

      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
      glow.addColorStop(0, 'rgba(255, 222, 138, 0.5)');
      glow.addColorStop(1, 'rgba(255, 222, 138, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();

      if (isNear) {
        ctx.strokeStyle = 'rgba(255, 228, 150, 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 19 + Math.sin(tick * 0.14) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Scalloped golden shell
      ctx.fillStyle = '#f6cf7e';
      ctx.beginPath();
      ctx.moveTo(0, 10);
      ctx.quadraticCurveTo(-15, 4, -11, -7);
      ctx.quadraticCurveTo(0, -14, 11, -7);
      ctx.quadraticCurveTo(15, 4, 0, 10);
      ctx.fill();

      ctx.strokeStyle = '#fff1c4';
      ctx.lineWidth = 1.4;
      [-5, 0, 5].forEach((ox) => {
        ctx.beginPath();
        ctx.moveTo(0, 8);
        ctx.lineTo(ox, -7);
        ctx.stroke();
      });

      const shimmerAlpha = reducedMotionRef.current ? 0.45 : 0.35 + Math.sin(tick * 0.1 + it.phase) * 0.3;
      ctx.fillStyle = `rgba(255, 250, 220, ${shimmerAlpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(-4, -3, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawPearl = (it, bob, isNear, tick) => {
      const y = it.y + bob;
      ctx.save();
      ctx.translate(it.x, y);

      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
      glow.addColorStop(0, 'rgba(196, 182, 255, 0.62)');
      glow.addColorStop(1, 'rgba(161, 139, 232, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();

      if (isNear) {
        ctx.strokeStyle = 'rgba(220, 206, 255, 0.92)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 20 + Math.sin(tick * 0.14) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Open clam cradle
      ctx.fillStyle = '#53629e';
      ctx.beginPath();
      ctx.ellipse(0, 6, 13, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Iridescent pearl
      const pearlGrad = ctx.createRadialGradient(-3, -4, 1, 0, -1, 9);
      pearlGrad.addColorStop(0, '#ffffff');
      pearlGrad.addColorStop(0.6, '#e5dcff');
      pearlGrad.addColorStop(1, '#a99be8');
      ctx.fillStyle = pearlGrad;
      ctx.beginPath();
      ctx.arc(0, -1, 8, 0, Math.PI * 2);
      ctx.fill();

      const ringR = reducedMotionRef.current ? 13 : 11 + ((tick * 0.16) % 7);
      ctx.strokeStyle = 'rgba(229, 220, 255, 0.38)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, -1, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };

    const drawPromptTag = (it, resourcesCount) => {
      const label =
        it.type === 'coral' && resourcesCount < 1
          ? 'Need 1 supply'
          : it.type === 'coral'
            ? '[E] Restore coral'
            : it.type === 'pearl'
              ? '[E] Collect pearl'
              : '[E] Collect shell';

      ctx.save();
      ctx.font = '600 11px system-ui, sans-serif';
      const textW = ctx.measureText(label).width;
      const boxW = textW + 18;
      const boxX = clamp(it.x - boxW / 2, 10, width - boxW - 10);
      const boxY = Math.max(12, it.y - 48);

      ctx.fillStyle = 'rgba(4, 24, 40, 0.84)';
      ctx.strokeStyle =
        it.type === 'coral' && resourcesCount < 1
          ? 'rgba(255, 196, 138, 0.7)'
          : 'rgba(131, 223, 207, 0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, 22, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = it.type === 'coral' && resourcesCount < 1 ? '#ffd09c' : '#e8fff9';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, boxX + boxW / 2, boxY + 11.5);
      ctx.restore();
    };

    const draw = (time) => {
      const { level: curLevel, state: curState, resources: curResources, health: curHealth } = propsRef.current;
      const dt = Math.min((time - last) / 16.67 || 1, 2);
      last = time;
      if (curState === 'playing') {
        world.tick += dt;
      }

      const p = world.player;
      const k = keysRef.current;
      const touch = touchDirRef.current;

      if (curState === 'playing') {
        let dx =
          (k.ArrowRight || k.d || k.D ? 1 : 0) -
          (k.ArrowLeft || k.a || k.A ? 1 : 0) +
          touch.dx;
        let dy =
          (k.ArrowDown || k.s || k.S ? 1 : 0) -
          (k.ArrowUp || k.w || k.W ? 1 : 0) +
          touch.dy;

        if (Math.hypot(dx, dy) > 0.05) {
          pointerTargetRef.current = null;
        } else if (pointerTargetRef.current) {
          const tx = pointerTargetRef.current.x - p.x;
          const ty = pointerTargetRef.current.y - p.y;
          const dist = Math.hypot(tx, ty);
          if (dist < 10) {
            pointerTargetRef.current = null;
          } else {
            dx = tx / dist;
            dy = ty / dist;
          }
        }

        const mag = Math.hypot(dx, dy);
        const wantsBoost = Boolean(k.Shift) && mag > 0.05 && p.boost > 2;
        if (wantsBoost && !p.boosting) {
          playBoostSound(propsRef.current.soundOn);
        }
        p.boosting = wantsBoost;
        if (wantsBoost) {
          p.boost = Math.max(0, p.boost - 1.15 * dt);
        } else {
          p.boost = Math.min(100, p.boost + 0.55 * dt);
        }
        if (mag > 0.05) {
          const speed = (wantsBoost ? 5.35 : 3.25) * dt;
          const vx = (dx / mag) * speed;
          const vy = (dy / mag) * speed;
          p.x = clamp(p.x + vx, 26, width - 26);
          p.y = clamp(p.y + vy, 46, height - 44);
          p.nx = p.x / width;
          p.ny = p.y / height;
          if (Math.abs(vx) > 0.1) p.facing = vx >= 0 ? 1 : -1;
          p.tilt = clamp(vy * 0.08, -0.25, 0.25);

          if (Math.random() < (wantsBoost ? 0.5 : 0.16) * dt) {
            world.particles.push({
              x: p.x - p.facing * 12,
              y: p.y + (Math.random() - 0.5) * 6,
              vx: -p.facing * (wantsBoost ? 1.1 : 0.4),
              vy: -0.6 - Math.random() * 0.5,
              r: (wantsBoost ? 2.2 : 1.5) + Math.random() * 2,
              life: wantsBoost ? 0.9 : 0.75,
              color: wantsBoost ? '#83dfcf' : '#bff7f0'
            });
          }
        } else {
          p.tilt *= 0.85;
        }
      }

      // Ocean background gradient
      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, curLevel.palette[0]);
      bg.addColorStop(0.65, curLevel.palette[1] + '44');
      bg.addColorStop(1, '#031d3c');
      ctx.fillStyle = curLevel.palette[0];
      ctx.fillRect(0, 0, width, height);
      const depthGrad = ctx.createLinearGradient(0, 0, 0, height);
      depthGrad.addColorStop(0, 'rgba(6, 40, 62, 0.08)');
      depthGrad.addColorStop(1, '#031d3c');
      ctx.fillStyle = depthGrad;
      ctx.fillRect(0, 0, width, height);

      // Sunlit caustic rays (brighten as reef health recovers)
      const motionScale = reducedMotionRef.current ? 0 : 1;
      ctx.save();
      ctx.globalAlpha = 0.07 + clamp(curHealth / 100, 0, 1) * 0.09;
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = '#a5fff0';
        ctx.beginPath();
        ctx.ellipse(
          ((i * 177 + world.tick * 0.25 * motionScale) % (width + 160)) - 70,
          20,
          26,
          height * 0.65,
          Math.PI / 8,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.restore();

      // Distant reef ridge silhouette
      ctx.fillStyle = 'rgba(3, 29, 50, 0.48)';
      ctx.beginPath();
      ctx.moveTo(0, height - 30);
      for (let x = 0; x <= width; x += 40) {
        ctx.lineTo(x, height - 74 - Math.sin(x * 0.015 + curLevel.id) * 20);
      }
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.fill();

      // Bubbles
      world.bubbles.forEach((b) => {
        if (curState === 'playing' && !reducedMotionRef.current) {
          b.ny -= (b.s * dt) / height;
          if (b.ny < -0.02) {
            b.ny = 1.02;
            b.nx = Math.random();
          }
        }
        ctx.strokeStyle = 'rgba(194, 248, 255, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(b.nx * width, b.ny * height, b.r, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Fish (more fish appear as reef health recovers)
      const activeFish = Math.max(3, Math.round((clamp(curHealth, 25, 100) / 100) * world.fish.length));
      world.fish.slice(0, activeFish).forEach((f) => {
        if (curState === 'playing') {
          f.nx += f.s * f.dir * dt;
          if (f.nx < -0.05) f.nx = 1.05;
          if (f.nx > 1.05) f.nx = -0.05;
        }
        const fx = f.nx * width + Math.sin(world.tick * 0.025 + f.ny * 10) * 5;
        const fy = f.ny * height + Math.cos(world.tick * 0.03 + f.nx * 8) * 3;
        const wag = Math.sin(world.tick * 0.22 + f.ny * 20) * 3;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.scale(f.dir, 1);
        ctx.fillStyle = f.hue;
        ctx.beginPath();
        ctx.ellipse(0, 0, 12, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(-19, -6 + wag);
        ctx.lineTo(-19, 6 + wag);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#062638';
        ctx.beginPath();
        ctx.arc(6, -1.5, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // Seabed and swaying sea grass
      ctx.fillStyle = '#073b50';
      ctx.beginPath();
      ctx.moveTo(0, height - 32);
      for (let x = 0; x <= width; x += 35) {
        ctx.lineTo(x, height - 34 + Math.sin(x * 0.025 + world.tick * 0.02) * 8);
      }
      ctx.lineTo(width, height);
      ctx.lineTo(0, height);
      ctx.fill();

      for (let i = 0; i < 19; i++) {
        const x = (i * width) / 18;
        ctx.strokeStyle = i % 2 ? '#168d83' : '#35a98c';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, height - 30);
        ctx.quadraticCurveTo(
          x + Math.sin(world.tick * 0.03 + i) * 16,
          height - 68,
          x + Math.sin(world.tick * 0.03 + i + 1) * 20,
          height - 92 - (i % 3) * 10
        );
        ctx.stroke();
      }

      // Find nearest interactable item
      let nearestItem = null;
      let nearestDist = INTERACT_RANGE;
      world.items.forEach((it) => {
        if (it.done) return;
        const d = Math.hypot(it.x - p.x, it.y - p.y);
        if (d < nearestDist) {
          nearestDist = d;
          nearestItem = it;
        }
      });

      // Update React prompt state only when target/status changes
      const promptKey = nearestItem
        ? `${nearestItem.id}:${nearestItem.type}:${curResources < 1 ? 'empty' : 'ok'}`
        : '';
      if (promptKey !== lastPromptKey) {
        lastPromptKey = promptKey;
        if (!nearestItem) {
          setNearbyPrompt(null);
        } else if (nearestItem.type === 'coral') {
          setNearbyPrompt(curResources < 1 ? 'Need supply' : 'Restore coral');
        } else if (nearestItem.type === 'pearl') {
          setNearbyPrompt('Collect pearl');
        } else {
          setNearbyPrompt('Collect shell');
        }
      }

      // Render items (restored corals remain vibrant on the reef!)
      world.items.forEach((it) => {
        if (it.done && it.type !== 'coral') return;
        const bob = reducedMotionRef.current ? 0 : Math.sin(world.tick * 0.04 + it.phase) * 4;
        const isNear = nearestItem && nearestItem.id === it.id;
        if (it.type === 'coral') {
          drawCoral(it, bob, isNear, world.tick, curResources >= 1);
        } else if (it.type === 'pearl') {
          drawPearl(it, bob, isNear, world.tick);
        } else {
          drawShell(it, bob, isNear, world.tick);
        }
      });

      // Explorer diver
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.facing, 1);
      ctx.rotate(p.tilt);

      if (curLevel.id >= 3 || p.boosting) {
        const beam = ctx.createRadialGradient(14, -14, 2, 42, -8, p.boosting ? 72 : 65);
        beam.addColorStop(0, p.boosting ? 'rgba(131, 223, 207, 0.34)' : 'rgba(186, 250, 240, 0.25)');
        beam.addColorStop(1, 'rgba(186, 250, 240, 0)');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.arc(38, -10, p.boosting ? 68 : 62, 0, Math.PI * 2);
        ctx.fill();
      }

      if (p.boosting) {
        ctx.strokeStyle = 'rgba(131, 223, 207, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(-18, 0, 10 + (world.tick % 6), Math.PI * 0.6, Math.PI * 1.4);
        ctx.stroke();
      }

      const finSwing = Math.sin(world.tick * 0.25) * 3;
      // Scuba tank
      ctx.fillStyle = '#5bb8b2';
      ctx.beginPath();
      ctx.roundRect(-14, -10, 8, 16, 4);
      ctx.fill();

      // Swim fins
      ctx.fillStyle = '#d5fff4';
      ctx.fillRect(-19, -4 + finSwing * 0.4, 9, 7);
      ctx.fillRect(10, -4 - finSwing * 0.4, 9, 7);

      // Suit torso
      ctx.fillStyle = '#f2a66f';
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 12, 0, 0, Math.PI * 2);
      ctx.fill();

      // Helmet / head
      ctx.fillStyle = '#ffcf91';
      ctx.beginPath();
      ctx.arc(0, -17, 9, 0, Math.PI * 2);
      ctx.fill();

      // Visor
      ctx.fillStyle = '#b9f4ed';
      ctx.beginPath();
      ctx.arc(6, -18, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Subtle swim boost meter under diver when below full
      if (p.boost < 99) {
        ctx.save();
        ctx.fillStyle = 'rgba(4, 24, 40, 0.7)';
        ctx.fillRect(p.x - 16, p.y + 20, 32, 4);
        ctx.fillStyle = p.boosting ? '#83dfcf' : '#bff7f0';
        ctx.fillRect(p.x - 16, p.y + 20, (p.boost / 100) * 32, 4);
        ctx.restore();
      }

      // Prompt badge on top of diver/item
      if (nearestItem && curState === 'playing') {
        drawPromptTag(nearestItem, curResources);
      } else if (curState === 'playing') {
        const candidates = world.items.filter((it) => !it.done && (curResources > 0 || it.type !== 'coral'));
        const pool = candidates.length > 0 ? candidates : world.items.filter((it) => !it.done);
        let guide = null;
        let guideDist = Infinity;
        pool.forEach((it) => {
          const d = Math.hypot(it.x - p.x, it.y - p.y);
          if (d < guideDist) {
            guideDist = d;
            guide = it;
          }
        });
        if (guide && guideDist > INTERACT_RANGE) {
          const angle = Math.atan2(guide.y - p.y, guide.x - p.x);
          const gx = p.x + Math.cos(angle) * 32;
          const gy = p.y + Math.sin(angle) * 32;
          ctx.save();
          ctx.translate(gx, gy);
          ctx.rotate(angle);
          ctx.fillStyle = guide.type === 'pearl' ? '#dfd7ff' : guide.type === 'shell' ? '#ffe29c' : '#83dfcf';
          ctx.globalAlpha = 0.78;
          ctx.beginPath();
          ctx.moveTo(6, 0);
          ctx.lineTo(-4, -4);
          ctx.lineTo(-4, 4);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // Particles
      for (let i = world.particles.length - 1; i >= 0; i--) {
        const pt = world.particles[i];
        if (curState === 'playing') {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= 0.028 * dt;
        }
        if (pt.life <= 0) {
          world.particles.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = clamp(pt.life, 0, 1);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Floating feedback text
      for (let i = world.floatTexts.length - 1; i >= 0; i--) {
        const ft = world.floatTexts[i];
        if (curState === 'playing') {
          ft.y -= 0.55 * dt;
          ft.life -= 0.02 * dt;
        }
        if (ft.life <= 0) {
          world.floatTexts.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = clamp(ft.life, 0, 1);
        ctx.font = '700 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      // Canvas badge
      ctx.fillStyle = 'rgba(3, 25, 48, 0.52)';
      ctx.beginPath();
      ctx.roundRect(14, 14, 198, 28, 4);
      ctx.fill();
      ctx.fillStyle = '#d8fff6';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`✦  ${curLevel.biome}`, 26, 28);

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        propsRef.current.onTogglePause();
        return;
      }
      if (propsRef.current.state !== 'playing') return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }
      keysRef.current[e.key] = true;
      if (e.key.toLowerCase() === 'e' || e.key === ' ') {
        interact();
      }
    };

    const onKeyUp = (e) => {
      keysRef.current[e.key] = false;
    };

    const clearInputsAndPause = () => {
      keysRef.current = {};
      touchDirRef.current = { dx: 0, dy: 0 };
      pointerTargetRef.current = null;
      if (propsRef.current.state === 'playing') {
        propsRef.current.onTogglePause();
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) clearInputsAndPause();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInputsAndPause);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInputsAndPause);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [level, runId, interact]);

  const handleCanvasPointer = (e) => {
    if (propsRef.current.state !== 'playing') return;
    const canvas = canvasRef.current;
    const world = worldRef.current;
    if (!canvas || !world) return;

    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    // If clicking directly on a nearby item already in range, interact right away
    const p = world.player;
    const clickedNearItem = world.items.find(
      (it) => !it.done && Math.hypot(it.x - cx, it.y - cy) < 34 && Math.hypot(it.x - p.x, it.y - p.y) < INTERACT_RANGE
    );
    if (clickedNearItem) {
      interact();
      return;
    }

    pointerTargetRef.current = { x: cx, y: cy };
  };

  const setTouchDir = (dx, dy, dirName = null) => {
    touchDirRef.current = { dx, dy };
    setActivePad(dirName);
  };

  return (
    <div className="canvas-stage">
      <canvas
        className="game-canvas"
        ref={canvasRef}
        onPointerDown={handleCanvasPointer}
        aria-label="Interactive underwater reef game. Use arrow keys, WASD, or click to swim and press E to interact."
      />
      <div className="touch-hud" aria-label="Touch and pointer controls">
        <div className="dpad" role="group" aria-label="Directional swim controls">
          <button
            type="button"
            className={`pad-btn up ${activePad === 'up' ? 'pressed' : ''}`}
            onPointerDown={() => setTouchDir(0, -1, 'up')}
            onPointerUp={() => setTouchDir(0, 0)}
            onPointerLeave={() => setTouchDir(0, 0)}
            onPointerCancel={() => setTouchDir(0, 0)}
            aria-label="Swim up"
            aria-pressed={activePad === 'up'}
          >
            ▲
          </button>
          <button
            type="button"
            className={`pad-btn left ${activePad === 'left' ? 'pressed' : ''}`}
            onPointerDown={() => setTouchDir(-1, 0, 'left')}
            onPointerUp={() => setTouchDir(0, 0)}
            onPointerLeave={() => setTouchDir(0, 0)}
            onPointerCancel={() => setTouchDir(0, 0)}
            aria-label="Swim left"
            aria-pressed={activePad === 'left'}
          >
            ◀
          </button>
          <button
            type="button"
            className={`pad-btn down ${activePad === 'down' ? 'pressed' : ''}`}
            onPointerDown={() => setTouchDir(0, 1, 'down')}
            onPointerUp={() => setTouchDir(0, 0)}
            onPointerLeave={() => setTouchDir(0, 0)}
            onPointerCancel={() => setTouchDir(0, 0)}
            aria-label="Swim down"
            aria-pressed={activePad === 'down'}
          >
            ▼
          </button>
          <button
            type="button"
            className={`pad-btn right ${activePad === 'right' ? 'pressed' : ''}`}
            onPointerDown={() => setTouchDir(1, 0, 'right')}
            onPointerUp={() => setTouchDir(0, 0)}
            onPointerLeave={() => setTouchDir(0, 0)}
            onPointerCancel={() => setTouchDir(0, 0)}
            aria-label="Swim right"
            aria-pressed={activePad === 'right'}
          >
            ▶
          </button>
        </div>
        <button
          type="button"
          className={`interact-btn ${nearbyPrompt ? 'active' : ''}`}
          onClick={interact}
          disabled={!nearbyPrompt}
        >
          {nearbyPrompt || 'Swim near object'}
        </button>
      </div>
    </div>
  );
}
