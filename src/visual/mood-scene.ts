import { clampAxis, clampSeed } from '../domain/recipe';
import { hashSeed, mulberry32 } from '../domain/rng';
import type { MoodRecipe, Quality, SceneTheme } from '../domain/types';
import { mixRgb, rgba, sceneRgb, type Rgb } from './palette';

const TAU = Math.PI * 2;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

interface SceneContext {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  unit: number;
  scale: number;
  t: number;
  seed: number;
  energy: number;
  temp: number;
  bright: number;
  weight: number;
  low: boolean;
  horizonY: number;
  topRgb: Rgb;
  bottomRgb: Rgb;
  accentRgb: Rgb;
  fogAlpha: number;
  theme: SceneTheme;
}

/**
 * 기분 장면을 그린다. 캔버스의 실제 픽셀 크기에 맞춰 정규화 좌표로 그리므로
 * 화면용 캔버스와 1080×1350 카드 캔버스에서 그대로 쓸 수 있다.
 * 같은 (레시피, timeSec, quality)는 같은 그림을 만든다.
 */
export function renderScene(
  ctx: CanvasRenderingContext2D,
  recipe: MoodRecipe,
  timeSec: number,
  quality: Quality,
  theme: SceneTheme = 'hill',
): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  if (!W || !H) return;

  const t = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
  const colors = sceneRgb(recipe);
  const info: SceneContext = {
    ctx,
    W,
    H,
    unit: Math.min(W, H),
    scale: Math.max(0.5, Math.min(W, H) / 900),
    t,
    seed: clampSeed(recipe.seed),
    energy: clampAxis(recipe.energy) / 100,
    temp: clampAxis(recipe.temperature) / 100,
    bright: clampAxis(recipe.brightness) / 100,
    weight: clampAxis(recipe.weight) / 100,
    low: quality === 'low',
    horizonY: H * (theme === 'sea' ? 0.54 : 0.64),
    topRgb: colors.topRgb,
    bottomRgb: colors.bottomRgb,
    accentRgb: colors.accentRgb,
    fogAlpha: colors.fogAlpha,
    theme,
  };

  ctx.save();
  ctx.clearRect(0, 0, W, H);

  drawSky(info);
  drawStars(info);
  const orb = drawOrb(info);
  drawClouds(info);
  drawFog(info);
  if (theme === 'sea') {
    drawIslands(info);
    drawWater(info, orb);
    drawReeds(info);
  } else if (theme === 'forest') {
    drawHills(info);
    drawForestBand(info);
    drawWater(info, orb);
    drawForestForeground(info);
  } else if (theme === 'city') {
    drawCity(info);
    drawWater(info, orb);
    drawCityReflections(info);
  } else {
    drawHills(info);
    drawWater(info, orb);
    drawGrass(info);
  }
  drawPrecipitation(info);
  drawVignette(info);

  ctx.restore();
}

/** 바다 테마: 지평선 위 낮은 섬 실루엣 2~3개. */
function drawIslands(s: SceneContext): void {
  const { ctx, W, horizonY, scale, seed, bottomRgb, topRgb } = s;
  const rng = mulberry32(hashSeed(seed, 'island'));
  const color = mixRgb(mixRgb(bottomRgb, topRgb, 0.3), [8, 10, 24], 0.42);
  for (let i = 0; i < 3; i += 1) {
    const cx = W * (0.16 + rng() * 0.68);
    const rx = W * (0.07 + rng() * 0.1);
    const ry = rx * (0.12 + rng() * 0.12);
    ctx.fillStyle = rgba(color, 0.82);
    ctx.beginPath();
    ctx.moveTo(cx - rx, horizonY);
    ctx.quadraticCurveTo(cx, horizonY - Math.max(3 * scale, ry) * 2.1, cx + rx, horizonY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = rgba(mixRgb(bottomRgb, [255, 255, 255], 0.45), 0.24);
  ctx.fillRect(0, horizonY - 0.5 * scale, W, Math.max(1, 1.4 * scale));
}

/** 바다 테마: 화면 아래 양끝의 갈대 실루엣. */
function drawReeds(s: SceneContext): void {
  const { ctx, W, H, scale, seed, energy, bottomRgb, t } = s;
  const rng = mulberry32(hashSeed(seed, 'reeds'));
  ctx.lineCap = 'round';
  for (const side of [0, 1]) {
    for (let i = 0; i < 9; i += 1) {
      const baseX = side === 0 ? -W * 0.02 + rng() * W * 0.22 : W * 1.02 - rng() * W * 0.22;
      const h = H * (0.12 + rng() * 0.15);
      const lean = (side === 0 ? 1 : -1) * W * (0.01 + rng() * 0.02);
      const sway = Math.sin(t * (0.6 + energy * 1.2) + rng() * 6) * W * 0.006;
      ctx.strokeStyle = rgba(mixRgb(bottomRgb, [6, 8, 20], 0.62), 0.86);
      ctx.lineWidth = Math.max(1, (1.2 + rng() * 1.4) * scale);
      ctx.beginPath();
      ctx.moveTo(baseX, H + 4);
      ctx.quadraticCurveTo(baseX + lean * 0.4, H - h * 0.6, baseX + lean + sway, H - h);
      ctx.stroke();
      // 갈대 이삭
      ctx.fillStyle = rgba(mixRgb(bottomRgb, [8, 10, 24], 0.5), 0.9);
      ctx.beginPath();
      ctx.ellipse(baseX + lean + sway, H - h, 2.2 * scale, h * 0.07, lean * 0.002, 0, TAU);
      ctx.fill();
    }
  }
}

/** 숲 테마: 지평선을 따라 겹겹의 침엽수 띠. */
function drawForestBand(s: SceneContext): void {
  const { ctx, W, horizonY, scale, seed, weight, bottomRgb, topRgb } = s;
  for (let layer = 0; layer < 3; layer += 1) {
    const rng = mulberry32(hashSeed(seed, 'forest-band', layer));
    const color = mixRgb(mixRgb(bottomRgb, topRgb, 0.25), [6, 12, 16], 0.42 + layer * 0.14);
    const treeCount = 14 + layer * 5;
    const baseY = horizonY - layer * 3 * scale;
    const heightBase = s.H * (0.05 + layer * 0.022) * (0.8 + weight * 0.45);
    ctx.fillStyle = rgba(color, 0.9);
    for (let i = 0; i < treeCount; i += 1) {
      const x = (i / (treeCount - 1)) * W + (rng() - 0.5) * W * 0.04;
      const h = heightBase * (0.72 + rng() * 0.6);
      const halfW = h * (0.24 + rng() * 0.08);
      ctx.beginPath();
      ctx.moveTo(x, baseY - h);
      ctx.lineTo(x + halfW, baseY + 2);
      ctx.lineTo(x - halfW, baseY + 2);
      ctx.closePath();
      ctx.fill();
    }
  }
}

/** 숲 테마: 화면 앞쪽 가장자리의 큰 나무 실루엣. */
function drawForestForeground(s: SceneContext): void {
  const { ctx, W, H, scale, seed, energy, bottomRgb, t } = s;
  const rng = mulberry32(hashSeed(seed, 'forest-fg'));
  const dark = mixRgb(bottomRgb, [4, 8, 12], 0.72);
  for (const side of [0, 1]) {
    const count = 3;
    for (let i = 0; i < count; i += 1) {
      const x = side === 0 ? W * (0.03 + i * 0.075 + rng() * 0.03) : W * (0.97 - i * 0.075 - rng() * 0.03);
      const topY = H * (0.12 + rng() * 0.2);
      const trunkW = W * (0.014 + rng() * 0.008);
      const sway = Math.sin(t * (0.3 + energy * 0.6) + rng() * 5) * W * 0.002;
      ctx.fillStyle = rgba(dark, 0.94);
      ctx.beginPath();
      ctx.moveTo(x - trunkW / 2, H + 4);
      ctx.lineTo(x - trunkW * 0.32 + sway, topY);
      ctx.lineTo(x + trunkW * 0.32 + sway, topY);
      ctx.lineTo(x + trunkW / 2, H + 4);
      ctx.closePath();
      ctx.fill();
      // 가지 층
      const tiers = 5;
      for (let k = 0; k < tiers; k += 1) {
        const ty = topY + (H - topY) * (0.06 + k * 0.14);
        const half = W * (0.035 + k * 0.014) * (0.8 + rng() * 0.3);
        ctx.beginPath();
        ctx.moveTo(x + sway, ty - H * 0.06);
        ctx.lineTo(x + half + sway, ty + H * 0.035);
        ctx.lineTo(x - half + sway, ty + H * 0.035);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = rgba(mixRgb(bottomRgb, [8, 10, 24], 0.5), 0.5);
      ctx.fillRect(x - 2 * scale, H - H * 0.03, 4 * scale, H * 0.03);
    }
  }
}

/** 도시 밤 테마: 지평선 위 건물 스카이라인과 불 켜진 창. */
function drawCity(s: SceneContext): void {
  const { ctx, W, H, horizonY, scale, seed, bright, energy, low, topRgb, bottomRgb, accentRgb, t } = s;
  const rng = mulberry32(hashSeed(seed, 'city'));
  const baseColor = mixRgb(mixRgb(bottomRgb, topRgb, 0.2), [6, 8, 20], 0.62);
  const buildings = low ? 14 : 22;
  let x = -W * 0.02;
  const warmRgb: Rgb = [255, 216, 140];
  for (let i = 0; i < buildings; i += 1) {
    const w = W * (0.03 + rng() * 0.048);
    const h = H * (0.07 + rng() * 0.19) * (0.7 + (1 - bright) * 0.3);
    const topY = horizonY - h;
    ctx.fillStyle = rgba(baseColor, 0.95);
    ctx.fillRect(x, topY, w + 0.5, h + 1);
    // 옥상 안테나·물탱크
    if (rng() < 0.45) {
      const ax = x + w * (0.25 + rng() * 0.5);
      ctx.fillRect(ax, topY - h * 0.14, Math.max(1, 1.4 * scale), h * 0.14);
    }
    // 창문: 밝기·에너지에 따라 켜진 비율이 달라지고 아주 천천히 깜빡인다.
    const cols = Math.max(2, Math.floor(w / (7 * scale)));
    const rows = Math.max(2, Math.floor(h / (10 * scale)));
    const litBase = 0.18 + bright * 0.32 + energy * 0.1;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const wr = mulberry32(hashSeed(seed, 'win', i, r, c));
        const lit = wr() < litBase;
        const flicker = 0.78 + 0.22 * Math.sin(t * (0.4 + (i % 5) * 0.17) + wr() * 9);
        const wx = x + (c + 0.28) * (w / cols);
        const wy = topY + (r + 0.28) * (h / rows);
        ctx.fillStyle = lit
          ? rgba(mixRgb(warmRgb, accentRgb, 0.15), 0.72 * flicker)
          : rgba(mixRgb(baseColor, [40, 54, 86], 0.45), 0.55);
        ctx.fillRect(wx, wy, Math.max(1, (w / cols) * 0.42), Math.max(1, (h / rows) * 0.42));
      }
    }
    x += w + W * 0.002;
    if (x > W) break;
  }
  // 수평선 도로 불빛
  ctx.fillStyle = rgba(mixRgb(warmRgb, accentRgb, 0.3), 0.18);
  ctx.fillRect(0, horizonY - 2 * scale, W, 2.4 * scale);
}

/** 도시 테마: 수면에 비치는 창 불빛 반사. */
function drawCityReflections(s: SceneContext): void {
  const { ctx, W, H, horizonY, seed, energy, t, accentRgb } = s;
  const rng = mulberry32(hashSeed(seed, 'city-reflect'));
  const count = s.low ? 12 : 24;
  for (let i = 0; i < count; i += 1) {
    const x = rng() * W;
    const y = horizonY + H * (0.02 + rng() * 0.25);
    const len = W * (0.012 + rng() * 0.03);
    const alpha = (0.08 + rng() * 0.14) * (0.65 + 0.35 * Math.sin(t * (0.8 + energy) + i));
    ctx.fillStyle = rgba(mixRgb([255, 214, 140], accentRgb, 0.25), Math.max(0, alpha));
    ctx.fillRect(x, y, len, Math.max(1, 1.5 * s.scale));
  }
}

function drawSky(s: SceneContext): void {
  const { ctx, W, H, topRgb, bottomRgb, accentRgb, horizonY } = s;
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, rgba(mixRgb(topRgb, [4, 6, 16], 0.18), 1));
  sky.addColorStop(0.55, rgba(mixRgb(topRgb, bottomRgb, 0.42), 1));
  sky.addColorStop(1, rgba(mixRgb(bottomRgb, accentRgb, 0.2), 1));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, horizonY + 1);

  const water = ctx.createLinearGradient(0, horizonY, 0, H);
  water.addColorStop(0, rgba(mixRgb(bottomRgb, topRgb, 0.3), 1));
  water.addColorStop(0.45, rgba(mixRgb(bottomRgb, [8, 10, 24], 0.22), 1));
  water.addColorStop(1, rgba(mixRgb(bottomRgb, [6, 8, 20], 0.58), 1));
  ctx.fillStyle = water;
  ctx.fillRect(0, horizonY, W, H - horizonY);
}

function drawStars(s: SceneContext): void {
  const { ctx, W, t, seed, energy, horizonY } = s;
  const darkness = 1 - s.bright;
  if (darkness <= 0.05) return;
  const count = Math.round(120 * Math.pow(darkness, 1.6) * (s.low ? 0.6 : 1));
  if (count <= 0) return;
  const rng = mulberry32(hashSeed(seed, 'stars'));
  const maxY = horizonY * 0.74;
  for (let i = 0; i < count; i += 1) {
    const x = rng() * W;
    const y = rng() * maxY;
    const size = 0.6 + rng() * 1.5;
    const baseAlpha = 0.35 + rng() * 0.6;
    const speed = 0.7 + rng() * 1.9 + energy * 1.2;
    const phase = rng() * TAU;
    const twinkle = 0.62 + 0.38 * Math.sin(t * speed + phase);
    const alpha = Math.min(1, baseAlpha * (0.5 + 0.5 * twinkle) * (0.45 + 0.55 * darkness));
    ctx.fillStyle = rgba([255, 251, 242], alpha);
    const r = size * s.scale;
    if (r < 1.1) {
      ctx.fillRect(x, y, Math.max(1, r * 1.6), Math.max(1, r * 1.6));
    } else {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
  }

  // 큰 별 4~6개는 십자 반짝임
  const sparkles = Math.round(5 * darkness * (s.low ? 0.6 : 1));
  const srng = mulberry32(hashSeed(seed, 'sparkle'));
  ctx.strokeStyle = rgba([255, 253, 245], 0.72);
  ctx.lineWidth = Math.max(1, 1.2 * s.scale);
  ctx.lineCap = 'round';
  for (let i = 0; i < sparkles; i += 1) {
    const x = (0.08 + srng() * 0.84) * W;
    const y = (0.05 + srng() * 0.42) * s.H;
    const len = (7 + srng() * 10) * s.scale;
    const pulse = 0.75 + 0.25 * Math.sin(t * (1.2 + energy * 1.6) + i * 1.9);
    ctx.globalAlpha = pulse * (0.35 + 0.65 * darkness);
    ctx.beginPath();
    ctx.moveTo(x - len, y);
    ctx.lineTo(x + len, y);
    ctx.moveTo(x, y - len);
    ctx.lineTo(x, y + len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

interface OrbInfo {
  x: number;
  y: number;
  radius: number;
  bodyRgb: Rgb;
  sunAmount: number;
}

function drawOrb(s: SceneContext): OrbInfo {
  const { ctx, W, H, unit, bright, temp, seed } = s;
  const sunAmount = smoothstep(0.28, 0.82, bright * 0.72 + temp * 0.28);
  const x = W * 0.735;
  const y = H * 0.225;
  const radius = unit * 0.066;

  const moonRgb: Rgb = [232, 238, 255];
  const sunLow: Rgb = [255, 226, 158];
  const sunHigh: Rgb = [255, 166, 124];
  const sunRgb = mixRgb(sunLow, sunHigh, temp);
  const bodyRgb = mixRgb(moonRgb, sunRgb, sunAmount);
  const glowRgb = mixRgb(mixRgb(bodyRgb, s.accentRgb, 0.3), [255, 255, 255], 0.2);

  // 바깥 글로우
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(x, y, radius * 0.4, x, y, radius * 4.6);
  const glowStrength = 0.12 + 0.26 * sunAmount + 0.08 * (1 - bright) * 0.4;
  glow.addColorStop(0, rgba(glowRgb, glowStrength));
  glow.addColorStop(0.4, rgba(glowRgb, glowStrength * 0.42));
  glow.addColorStop(1, rgba(glowRgb, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, radius * 4.6, 0, TAU);
  ctx.fill();
  ctx.restore();

  // 원판
  const disc = ctx.createRadialGradient(
    x - radius * 0.35,
    y - radius * 0.38,
    radius * 0.1,
    x,
    y,
    radius * 1.05,
  );
  disc.addColorStop(0, rgba(mixRgb(bodyRgb, [255, 255, 255], 0.55), 1));
  disc.addColorStop(0.6, rgba(bodyRgb, 1));
  disc.addColorStop(1, rgba(mixRgb(bodyRgb, [120, 100, 110], 0.3), 1));
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();

  // 달 초승달 느낌: 어두울수록 살짝 가려 준다.
  const crescent = Math.max(0, 1 - sunAmount * 1.8);
  if (crescent > 0.02) {
    const skyApprox = mixRgb(mixRgb(s.topRgb, s.bottomRgb, 0.45), s.accentRgb, 0.08);
    ctx.fillStyle = rgba(skyApprox, 0.86 * crescent);
    ctx.beginPath();
    ctx.arc(x + radius * 0.42, y - radius * 0.16, radius * 0.92, 0, TAU);
    ctx.fill();
  }

  // 달 표면의 은은한 얼룩(시드)
  if (sunAmount < 0.5) {
    const rng = mulberry32(hashSeed(seed, 'moon'));
    ctx.save();
    ctx.globalAlpha = 0.12 * (1 - sunAmount * 2);
    ctx.fillStyle = rgba([120, 130, 170], 1);
    for (let i = 0; i < 3; i += 1) {
      const a = rng() * TAU;
      const d = rng() * radius * 0.42;
      const r = radius * (0.1 + rng() * 0.14);
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  return { x, y, radius: radius * (0.9 + sunAmount * 0.16), bodyRgb, sunAmount };
}

function drawClouds(s: SceneContext): void {
  const {
    ctx,
    W,
    H,
    unit,
    t,
    seed,
    energy,
    weight,
    bright,
    temp,
    horizonY,
    topRgb,
    bottomRgb,
    accentRgb,
    low,
  } = s;
  const count = 3 + Math.round(weight * 4) + Math.round((1 - bright) * 2);
  const puffs = low ? 3 : 5;
  const cloudBase = mixRgb(mixRgb(bottomRgb, [255, 255, 255], 0.42), accentRgb, 0.28);
  const cloudShade = mixRgb(mixRgb(topRgb, [255, 255, 255], 0.3), cloudBase, 0.35);
  const alphaBase = 0.1 + weight * 0.2 + (1 - bright) * 0.12 + (1 - temp) * 0.04;

  for (let i = 0; i < count; i += 1) {
    const rng = mulberry32(hashSeed(seed, 'cloud', i));
    const cw = unit * (0.11 + rng() * 0.1) * (0.8 + weight * 0.55);
    const ch = cw * (0.26 + rng() * 0.08);
    const baseX = rng() * W;
    const cy = H * (0.07 + rng() * 0.36) + (i % 2) * H * 0.045;
    const speed = W * (0.004 + energy * 0.024 + (i % 3) * 0.002);
    const span = W + cw * 3;
    const drift = (((baseX + t * speed) % span) + span) % span;
    const cx = drift - cw * 1.5;
    const alpha = Math.min(0.62, alphaBase * (0.72 + rng() * 0.5));
    const color = mixRgb(cloudShade, cloudBase, 0.35 + rng() * 0.45);

    ctx.save();
    ctx.globalAlpha = alpha;
    for (let p = 0; p < puffs; p += 1) {
      const prng = mulberry32(hashSeed(seed, 'puff', i, p));
      const offset = (p - (puffs - 1) / 2) * cw * 0.27 + (prng() - 0.5) * cw * 0.08;
      const py =
        cy + (prng() - 0.5) * ch * 0.35 - Math.cos((p / Math.max(1, puffs - 1) - 0.5) * Math.PI) * ch * 0.3;
      const rx = cw * (0.2 + prng() * 0.14);
      const ry = ch * (0.62 + prng() * 0.35);
      ctx.fillStyle = rgba(color, 0.55);
      ctx.beginPath();
      ctx.ellipse(cx + offset, py, rx, ry, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = rgba(mixRgb(color, [255, 255, 255], 0.35), 0.35);
      ctx.beginPath();
      ctx.ellipse(cx + offset - rx * 0.16, py - ry * 0.22, rx * 0.62, ry * 0.5, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // 지평선 근처 낮은 구름 띠
  ctx.save();
  const band = ctx.createLinearGradient(0, horizonY - H * 0.12, 0, horizonY + H * 0.02);
  band.addColorStop(0, rgba(cloudBase, 0));
  band.addColorStop(0.65, rgba(cloudBase, 0.1 + weight * 0.12));
  band.addColorStop(1, rgba(cloudBase, 0));
  ctx.fillStyle = band;
  ctx.fillRect(0, horizonY - H * 0.12, W, H * 0.14);
  ctx.restore();
}

function drawFog(s: SceneContext): void {
  const { ctx, W, H, horizonY, fogAlpha, bottomRgb, accentRgb, t, energy } = s;
  const fogRgb = mixRgb(bottomRgb, accentRgb, 0.55);
  const topY = horizonY - H * 0.16;
  const grad = ctx.createLinearGradient(0, topY, 0, horizonY + H * 0.05);
  grad.addColorStop(0, rgba(fogRgb, 0));
  grad.addColorStop(0.55, rgba(fogRgb, fogAlpha));
  grad.addColorStop(0.8, rgba(fogRgb, fogAlpha * 0.7));
  grad.addColorStop(1, rgba(fogRgb, 0));
  ctx.fillStyle = grad;
  ctx.fillRect(0, topY, W, horizonY + H * 0.05 - topY);

  // 안개 덩어리 3개가 아주 느리게 흐른다.
  const drift = t * W * (0.0015 + energy * 0.006);
  for (let i = 0; i < 3; i += 1) {
    const cx = ((((W * (0.2 + i * 0.33) + drift) % (W * 1.4)) + W * 1.4) % (W * 1.4)) - W * 0.2;
    const cy = horizonY - H * (0.02 + 0.025 * i);
    const rx = W * (0.3 + 0.06 * i);
    const ry = H * 0.045;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rx);
    g.addColorStop(0, rgba(fogRgb, fogAlpha * 0.5));
    g.addColorStop(1, rgba(fogRgb, 0));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

function drawHills(s: SceneContext): void {
  const { ctx, W, H, horizonY, bottomRgb, topRgb, seed, weight, scale } = s;
  for (let layer = 0; layer < 3; layer += 1) {
    const rng = mulberry32(hashSeed(seed, 'hill', layer));
    const phase = rng() * TAU;
    const freq = 1.1 + layer * 0.65 + rng() * 0.4;
    const amp = H * (0.028 + layer * 0.014) * (0.65 + weight * 0.5);
    const baseY = horizonY - H * 0.004 - layer * H * 0.012;
    const color = mixRgb(mixRgb(bottomRgb, topRgb, 0.35), [8, 10, 24], 0.24 + layer * 0.16);
    ctx.fillStyle = rgba(color, 0.82);
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 2);
    const steps = 56;
    for (let i = 0; i <= steps; i += 1) {
      const x = (i / steps) * W;
      const u = x / W;
      const y =
        baseY -
        amp * (0.55 + 0.45 * Math.sin(u * freq * TAU + phase + layer * 1.3)) -
        amp * 0.35 * Math.sin(u * TAU * (freq * 2.1) + phase * 1.7);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, horizonY + 2);
    ctx.closePath();
    ctx.fill();
  }
  // 수평선 하이라이트
  ctx.fillStyle = rgba(mixRgb(bottomRgb, [255, 255, 255], 0.55), 0.28);
  ctx.fillRect(0, horizonY - 0.5 * scale, W, Math.max(1, 1.4 * scale));
}

function drawWater(s: SceneContext, orb: OrbInfo): void {
  const { ctx, W, H, horizonY, accentRgb, energy, weight, t, scale, bottomRgb } = s;

  // 해/달 반사
  const rippleCount = 16;
  const shimmer = mixRgb(orb.bodyRgb, accentRgb, 0.35);
  for (let i = 0; i < rippleCount; i += 1) {
    const prog = (i + 0.5) / rippleCount;
    const y = horizonY + H * 0.012 + prog * H * 0.3;
    const wave = Math.sin(t * (1.3 + energy * 2.2) + i * 1.37);
    const wobble = Math.sin(t * (0.7 + energy) + i * 2.1) * W * 0.012 * (0.4 + prog);
    const halfW = orb.radius * (0.55 + prog * 1.35) * (0.62 + 0.38 * wave) * (0.75 + weight * 0.35);
    const alpha = (0.1 + 0.26 * orb.sunAmount) * (1 - prog * 0.72) * (0.7 + 0.3 * wave);
    ctx.fillStyle = rgba(shimmer, Math.max(0, alpha));
    ctx.beginPath();
    ctx.ellipse(
      orb.x + wobble,
      y,
      Math.max(1, halfW),
      Math.max(0.8, 1.6 * scale + prog * 1.2 * scale),
      0,
      0,
      TAU,
    );
    ctx.fill();
  }

  // 물결선 4겹
  const waveColor = mixRgb(accentRgb, [255, 255, 255], 0.45);
  for (let k = 0; k < 4; k += 1) {
    const prog = (k + 1) / 5;
    const baseY = horizonY + H * (0.035 + prog * 0.27);
    const amp = H * (0.0035 + weight * 0.011 + energy * 0.005) * (0.7 + prog * 0.6);
    const wavelength = W / (1.2 + k * 0.42);
    const speed = 0.25 + energy * 1.1 + k * 0.07;
    const phase = t * speed + k * 1.7 + s.seed * 0.01;
    ctx.strokeStyle = rgba(waveColor, 0.1 + 0.08 * prog + energy * 0.05);
    ctx.lineWidth = Math.max(1, (1.1 + prog * 1.2) * scale);
    ctx.beginPath();
    const points = 64;
    for (let i = 0; i <= points; i += 1) {
      const x = (i / points) * W;
      const y =
        baseY +
        Math.sin((x / wavelength) * TAU + phase) * amp +
        Math.sin((x / (wavelength * 0.43)) * TAU - phase * 1.4) * amp * 0.35;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // 수면 아래쪽 어두운 그라데이션(들풀·글자 가독성)
  const shade = ctx.createLinearGradient(0, horizonY + H * 0.2, 0, H);
  shade.addColorStop(0, rgba(mixRgb(bottomRgb, [5, 7, 18], 0.5), 0));
  shade.addColorStop(1, rgba(mixRgb(bottomRgb, [5, 7, 18], 0.6), 0.55));
  ctx.fillStyle = shade;
  ctx.fillRect(0, horizonY + H * 0.2, W, H * 0.8 - horizonY);
}

function drawGrass(s: SceneContext): void {
  const { ctx, W, H, t, energy, weight, seed, bottomRgb, scale } = s;
  const layers = [
    { count: 26, height: 0.075, alpha: 0.6, shade: 0.45 },
    { count: 34, height: 0.115, alpha: 0.9, shade: 0.66 },
  ];
  for (let l = 0; l < layers.length; l += 1) {
    const layer = layers[l]!;
    const rng = mulberry32(hashSeed(seed, 'grass', l));
    const color = mixRgb(bottomRgb, [6, 8, 20], layer.shade);
    ctx.strokeStyle = rgba(color, layer.alpha);
    ctx.lineCap = 'round';
    for (let i = 0; i < layer.count; i += 1) {
      const x = (i / (layer.count - 1)) * W * 1.04 - W * 0.02 + (rng() - 0.5) * W * 0.02;
      const h = H * layer.height * (0.55 + rng() * 0.75) * (0.85 + weight * 0.35);
      const swayStrength = W * 0.014 * (0.25 + energy * 0.9);
      const phase = rng() * TAU;
      const sway = Math.sin(t * (0.7 + energy * 2.1) + x * 0.006 + phase) * swayStrength + energy * W * 0.007;
      const bend = W * 0.012 * (rng() - 0.35);
      ctx.lineWidth = Math.max(1, (1.4 + rng() * 1.8) * scale);
      ctx.beginPath();
      ctx.moveTo(x, H + 4);
      ctx.quadraticCurveTo(x + bend * 0.4 + sway * 0.35, H - h * 0.55, x + bend + sway, H - h);
      ctx.stroke();
    }
  }
}

function drawPrecipitation(s: SceneContext): void {
  const { ctx, W, H, t, seed, weight, temp, energy, low, scale, accentRgb } = s;
  if (weight < 0.5) return;
  const snow = temp < 0.35;
  const baseCount = Math.round(60 + 60 * ((weight - 0.5) / 0.5));
  const count = low ? Math.round(baseCount / 2) : baseCount;
  const rng = mulberry32(hashSeed(seed, snow ? 'snow' : 'rain'));

  if (snow) {
    const snowRgb = mixRgb(accentRgb, [255, 255, 255], 0.78);
    for (let i = 0; i < count; i += 1) {
      const x0 = rng();
      const phase = rng();
      const speed = 0.04 + rng() * 0.055;
      const size = (1.5 + rng() * 2.7) * scale;
      const swayAmp = W * (0.008 + rng() * 0.018);
      const swayFreq = 0.5 + rng() * 1.1;
      const alpha = 0.45 + rng() * 0.45;
      const fall = ((((phase + t * speed) % 1.08) + 1.08) % 1.08) - 0.04;
      const y = fall * H;
      const x =
        (((x0 * W + Math.sin(t * swayFreq + phase * TAU) * swayAmp + t * W * 0.004 * (0.4 + energy)) % W) +
          W) %
        W;
      ctx.fillStyle = rgba(snowRgb, alpha);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.8, size), 0, TAU);
      ctx.fill();
    }
    return;
  }

  // 비: 기울어진 가는 선
  const rainRgb = mixRgb(accentRgb, [255, 255, 255], 0.6);
  const slant = 0.1 + energy * 0.06;
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i += 1) {
    const x0 = rng();
    const phase = rng();
    const speed = 1 + rng() * 0.75 + energy * 0.5;
    const len = H * (0.026 + rng() * 0.03) * (0.9 + energy * 0.3);
    const alpha = 0.14 + rng() * 0.24 + weight * 0.08;
    const fall = ((((phase + (t * speed) / 1.2) % 1.08) + 1.08) % 1.08) - 0.04;
    const y = fall * H;
    const x = (((x0 * W * 1.08 - W * 0.08 + y * slant) % W) + W) % W;
    ctx.strokeStyle = rgba(rainRgb, Math.min(0.5, alpha));
    ctx.lineWidth = Math.max(0.8, (0.9 + rng() * 0.7) * scale);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - slant * len, y + len);
    ctx.stroke();
  }
}

function drawVignette(s: SceneContext): void {
  const { ctx, W, H } = s;
  const g = ctx.createRadialGradient(
    W / 2,
    H * 0.46,
    Math.min(W, H) * 0.32,
    W / 2,
    H * 0.5,
    Math.max(W, H) * 0.78,
  );
  g.addColorStop(0, 'rgba(4, 6, 16, 0)');
  g.addColorStop(1, 'rgba(4, 6, 16, 0.42)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}
