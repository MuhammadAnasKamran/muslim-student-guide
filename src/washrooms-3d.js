// Hardware-accelerated WebGL 3D PolyU red-brick Core cylinder + physically rotating
// rotary wheel floor scrubber for the Muslim-Friendly Washrooms screen.
// Pure vanilla WebGL + GLSL (zero Three.js, zero CDN, zero innerHTML — CLAUDE.md rules 3-5).

import { WASHROOM_TYPES, parseWashrooms } from './guide.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const TWO_PI = Math.PI * 2;
const HALF_PI = Math.PI / 2;

const WHEEL_CX = 318;
const WHEEL_CY = 240;
const WHEEL_TICK_R = 244;
const WHEEL_LABEL_R = 282;
const WHEEL_STEP_DEG = 13.5;
const WHEEL_STEP_RAD = (WHEEL_STEP_DEG * Math.PI) / 180;

const CYL_RADIUS = 1.24;
const FLOOR_HEIGHT = 1.02;
const BUILDING_X = -1.18;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) {
    if (c !== null && c !== undefined && c !== false) el.append(c);
  }
  return el;
}

function svgEl(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null && v !== false) el.setAttribute(k, String(v));
  }
  for (const c of children) {
    if (c !== null && c !== undefined && c !== false) el.append(c);
  }
  return el;
}

function pillIcon(type) {
  const svg = svgEl('svg', { width: '14', height: '14', viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  if (type === 'male') {
    svg.setAttribute('fill', 'currentColor');
    svg.append(
      svgEl('circle', { cx: '12', cy: '4.5', r: '2.4' }),
      svgEl('path', { d: 'M9.5 8.5h5a2 2 0 0 1 2 2v5h-2v6.5h-2v-5h-1v5h-2V15.5h-2v-5a2 2 0 0 1 2-2z' }),
    );
  } else if (type === 'female') {
    svg.setAttribute('fill', 'currentColor');
    svg.append(
      svgEl('circle', { cx: '12', cy: '4.5', r: '2.4' }),
      svgEl('path', { d: 'M9.8 8.5h4.4c.9 0 1.7.6 1.9 1.5l1.4 5.5h-2.2l-.8 6.5h-2v-5h-1v5h-2l-.8-6.5H6.5L7.9 10c.2-.9 1-1.5 1.9-1.5z' }),
    );
  } else {
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.append(
      svgEl('circle', { cx: '12', cy: '4.5', r: '1.7', fill: 'currentColor', stroke: 'none' }),
      svgEl('path', { d: 'M12 8v5h4.5l1.5 4.5' }),
      svgEl('path', { d: 'M9.5 12.5a4.5 4.5 0 1 0 5.8 5.2' }),
    );
  }
  return svg;
}

// ============================================================================
// Minimal 3D Matrix Math (column-major Float32Array for WebGL)
// ============================================================================
function mat4Identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function mat4Perspective(fovDeg, aspect, near, far) {
  const f = 1 / Math.tan(((fovDeg * Math.PI) / 180) * 0.5);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function mat4LookAt(eye, target) {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  const zLen = Math.hypot(zx, zy, zz) || 1;
  zx /= zLen; zy /= zLen; zz /= zLen;

  let xx = zz;
  let xy = 0;
  let xz = -zx;
  const xLen = Math.hypot(xx, xy, xz) || 1;
  xx /= xLen; xy /= xLen; xz /= xLen;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

function mat4Translate(x, y, z) {
  const m = mat4Identity();
  m[12] = x; m[13] = y; m[14] = z;
  return m;
}

function mat4RotateY(rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}

function mat4RotateX(rad) {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
}

function projectPoint(mvp, x, y, z) {
  const cx = mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12];
  const cy = mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13];
  const cw = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
  return { ndcX: cx / cw, ndcY: cy / cw };
}

// ============================================================================
// Procedural 3D Geometry Builders (Cylinder, Box, Plane, Torus, Ring)
// ============================================================================
function buildCylinderGeo(radius, height, radialSegs, openEnded = false, thetaStart = 0, thetaLength = TWO_PI) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  const halfH = height * 0.5;

  for (let y = 0; y <= 1; y++) {
    const py = y === 0 ? halfH : -halfH;
    const v = y === 0 ? 0 : 1;
    for (let x = 0; x <= radialSegs; x++) {
      const u = x / radialSegs;
      const theta = thetaStart + u * thetaLength;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      pos.push(radius * sinT, py, radius * cosT);
      norm.push(sinT, 0, cosT);
      uv.push(u, v);
    }
  }
  const stride = radialSegs + 1;
  for (let x = 0; x < radialSegs; x++) {
    const a = x;
    const b = x + stride;
    const c = x + 1 + stride;
    const d = x + 1;
    idx.push(a, b, d, b, c, d);
  }

  if (!openEnded) {
    // Top cap
    const topCenter = pos.length / 3;
    pos.push(0, halfH, 0);
    norm.push(0, 1, 0);
    uv.push(0.5, 0.5);
    for (let x = 0; x <= radialSegs; x++) {
      const theta = thetaStart + (x / radialSegs) * thetaLength;
      pos.push(radius * Math.sin(theta), halfH, radius * Math.cos(theta));
      norm.push(0, 1, 0);
      uv.push(0.5 + 0.5 * Math.sin(theta), 0.5 + 0.5 * Math.cos(theta));
    }
    for (let x = 0; x < radialSegs; x++) {
      idx.push(topCenter, topCenter + 1 + x, topCenter + 2 + x);
    }
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}

function buildBoxGeo(w, hVal, d) {
  const hw = w * 0.5;
  const hh = hVal * 0.5;
  const hd = d * 0.5;
  const faces = [
    [[0, 0, 1], [-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]],
    [[0, 0, -1], [hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd]],
    [[0, 1, 0], [-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]],
    [[0, -1, 0], [-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd]],
    [[1, 0, 0], [hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]],
    [[-1, 0, 0], [-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]],
  ];
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  let base = 0;
  for (const [n, v0, v1, v2, v3] of faces) {
    pos.push(...v0, ...v1, ...v2, ...v3);
    norm.push(...n, ...n, ...n, ...n);
    uv.push(0, 1, 1, 1, 1, 0, 0, 0);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}

function buildPlaneGeo(w, hVal) {
  const hw = w * 0.5;
  const hh = hVal * 0.5;
  return {
    pos: new Float32Array([-hw, -hh, 0, hw, -hh, 0, hw, hh, 0, -hw, hh, 0]),
    norm: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uv: new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]),
    idx: new Uint16Array([0, 1, 2, 0, 2, 3]),
  };
}

function buildTorusGeo(radius, tube, radialSegs, tubularSegs) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= radialSegs; j++) {
    const v = (j / radialSegs) * TWO_PI;
    const sinV = Math.sin(v);
    const cosV = Math.cos(v);
    for (let i = 0; i <= tubularSegs; i++) {
      const u = (i / tubularSegs) * TWO_PI;
      const sinU = Math.sin(u);
      const cosU = Math.cos(u);
      const r = radius + tube * cosV;
      pos.push(r * cosU, r * sinU, tube * sinV);
      norm.push(cosV * cosU, cosV * sinU, sinV);
      uv.push(i / tubularSegs, j / radialSegs);
    }
  }
  const stride = tubularSegs + 1;
  for (let j = 1; j <= radialSegs; j++) {
    for (let i = 1; i <= tubularSegs; i++) {
      const a = stride * j + i - 1;
      const b = stride * (j - 1) + i - 1;
      const c = stride * (j - 1) + i;
      const d = stride * j + i;
      idx.push(a, b, d, b, c, d);
    }
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}

function buildRingGeo(innerR, outerR, segs) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = (i / segs) * TWO_PI;
    const c = Math.cos(t);
    const s = Math.sin(t);
    pos.push(innerR * c, innerR * s, 0, outerR * c, outerR * s, 0);
    norm.push(0, 0, 1, 0, 0, 1);
    uv.push(0, i / segs, 1, i / segs);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
}

// ============================================================================
// High-Res Procedural PolyU Red-Brick Diffuse + Bump/Height Textures
// ============================================================================
function createBrickCanvases() {
  const w = 1024;
  const hVal = 1024;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = w;
  diffCanvas.height = hVal;
  const dCtx = diffCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = hVal;
  const bCtx = bumpCanvas.getContext('2d');

  // Light warm mortar
  dCtx.fillStyle = '#D1C4B8';
  dCtx.fillRect(0, 0, w, hVal);
  bCtx.fillStyle = '#242424';
  bCtx.fillRect(0, 0, w, hVal);

  const rows = 36;
  const cols = 14;
  const mortar = 3.2;
  const brickH = hVal / rows;
  const brickW = w / cols;

  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Authentic PolyU terracotta / red-brick kiln palette
  const palette = [
    [164, 72, 50],
    [148, 62, 44],
    [176, 82, 56],
    [134, 56, 42],
    [158, 74, 54],
    [122, 52, 40],
  ];

  for (let r = 0; r < rows; r++) {
    const offsetX = (r % 2) * (brickW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * brickW + offsetX + mortar * 0.5;
      const y = r * brickH + mortar * 0.5;
      const bw = brickW - mortar;
      const bh = brickH - mortar;

      const base = palette[Math.floor(rand() * palette.length)];
      const jitter = Math.floor((rand() - 0.5) * 20);
      const red = clamp(base[0] + jitter, 90, 200);
      const grn = clamp(base[1] + Math.floor(jitter * 0.65), 38, 122);
      const blu = clamp(base[2] + Math.floor(jitter * 0.55), 30, 96);

      dCtx.fillStyle = `rgb(${red}, ${grn}, ${blu})`;
      dCtx.fillRect(x, y, bw, bh);

      // Kiln-fired micro highlight & shadow bevel
      dCtx.fillStyle = `rgba(255, 240, 225, ${(0.05 + rand() * 0.06).toFixed(2)})`;
      dCtx.fillRect(x, y, bw, 2.2);
      dCtx.fillStyle = `rgba(40, 14, 8, ${(0.06 + rand() * 0.08).toFixed(2)})`;
      dCtx.fillRect(x, y + bh - 2.4, bw, 2.4);

      const bumpVal = Math.floor(205 + (rand() - 0.5) * 32);
      bCtx.fillStyle = `rgb(${bumpVal}, ${bumpVal}, ${bumpVal})`;
      bCtx.fillRect(x, y, bw, bh);
    }
  }
  return { diffCanvas, bumpCanvas };
}

const CORE_BUILDINGS = {
  C: { zh: '香港中華廠商聯合會樓', en: 'CMA Building' },
  E: { zh: '陳瑞槐樓', en: 'Chan Sui Wai Building' },
};

function createSignageCanvas(letter, coreName, isShadow) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 460;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const info = CORE_BUILDINGS[letter];
  const fillMain = isShadow ? 'rgba(18, 8, 5, 0.56)' : '#F8FAFC';
  const fillSub = isShadow ? 'rgba(18, 8, 5, 0.46)' : '#FFFFFF';

  // Sculptural large PolyU Core letter (matching real ~6-7 brick course proportion)
  ctx.font = '800 226px "Helvetica Neue", -apple-system, BlinkMacSystemFont, "SF Pro Display", Arial, sans-serif';
  if (!isShadow) {
    // Subtle 3D underside bevel shading on the raised white letter
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(letter, 384, 152);
  }
  ctx.fillStyle = fillMain;
  ctx.fillText(letter, 384, 146);

  if (info) {
    // Traditional Chinese building name (Songti / serif proportions)
    ctx.font = '600 48px "Songti TC", "PingFang TC", "Noto Serif TC", Georgia, serif';
    ctx.fillStyle = fillSub;
    ctx.fillText(info.zh, 384, 316);

    // English building name right underneath
    ctx.font = '700 44px "Helvetica Neue", -apple-system, BlinkMacSystemFont, "SF Pro Display", Arial, sans-serif';
    ctx.fillStyle = fillSub;
    ctx.fillText(info.en, 384, 386);
  } else {
    ctx.font = '700 42px "Helvetica Neue", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = fillSub;
    ctx.fillText(coreName.toUpperCase(), 384, 340);
  }
  return canvas;
}

// High-detail procedural texture of the real PolyU recessed P/F Core entrance:
// light-grey ceiling overhang with glowing circular downlight, warm lit lobby,
// dark-bronze framed sidelights, open double glass doors, stairs, yellow stairwell & "P" sign.
function createEntranceCanvas() {
  const w = 512;
  const hVal = 360;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = hVal;
  const ctx = canvas.getContext('2d');

  // 1. Warm interior lobby background gradient
  const bg = ctx.createLinearGradient(0, 44, 0, hVal);
  bg.addColorStop(0, '#D4B97A');
  bg.addColorStop(0.55, '#E5CA88');
  bg.addColorStop(1, '#78664E');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, hVal);

  // 2. Left glowing yellow stairwell / balustrade
  const yellowGlow = ctx.createLinearGradient(96, 175, 224, 295);
  yellowGlow.addColorStop(0, '#FFF59D');
  yellowGlow.addColorStop(0.6, '#FDE047');
  yellowGlow.addColorStop(1, '#EAB308');
  ctx.fillStyle = yellowGlow;
  ctx.fillRect(96, 180, 124, 96);
  // Handrail & dark trim around stairwell
  ctx.fillStyle = '#451A03';
  ctx.fillRect(96, 274, 126, 6);
  ctx.fillStyle = '#FEF9C3';
  ctx.fillRect(96, 176, 126, 5);

  // 3. Center-right staircase going up + warm upper landing
  ctx.fillStyle = '#FEF08A';
  ctx.fillRect(236, 98, 108, 42);
  ctx.fillStyle = '#451A03';
  ctx.fillRect(236, 92, 108, 12);

  // Individual stair risers & treads
  const stairTop = 148;
  const stairBottom = 268;
  const steps = 11;
  const stepH = (stairBottom - stairTop) / steps;
  for (let i = 0; i < steps; i++) {
    const sy = stairTop + i * stepH;
    ctx.fillStyle = i % 2 === 0 ? '#574233' : '#4A372A';
    ctx.fillRect(236, sy, 108, stepH);
    ctx.fillStyle = 'rgba(255, 238, 180, 0.28)';
    ctx.fillRect(236, sy, 108, 2.2);
  }

  // 4. Center pillar + iconic brown/white "P" plaque
  ctx.fillStyle = '#A89474';
  ctx.fillRect(216, 120, 22, 160);
  ctx.fillStyle = '#4E342E';
  ctx.fillRect(214, 186, 26, 26);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 18px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('P', 227, 200);

  // 5. Lobby floor & dark grey entrance mat + reflective sheen
  const floorGrad = ctx.createLinearGradient(0, 268, 0, hVal);
  floorGrad.addColorStop(0, '#9E907B');
  floorGrad.addColorStop(0.5, '#7A6C5B');
  floorGrad.addColorStop(1, '#5D4F43');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, 268, w, hVal - 268);

  // Entrance floor mat (perspective trapezoid)
  ctx.fillStyle = '#524940';
  ctx.beginPath();
  ctx.moveTo(212, 274);
  ctx.lineTo(302, 274);
  ctx.lineTo(318, 326);
  ctx.lineTo(156, 326);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3F3831';
  ctx.fillRect(156, 316, 162, 12);

  // Subtle floor reflection under yellow stairwell
  ctx.fillStyle = 'rgba(254, 240, 138, 0.25)';
  ctx.fillRect(102, 282, 106, 26);

  // 6. Recessed light-grey plaster ceiling soffit + glowing circular downlight
  ctx.fillStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w - 36, 48);
  ctx.lineTo(36, 48);
  ctx.closePath();
  ctx.fill();

  const soffitShade = ctx.createLinearGradient(0, 0, 0, 48);
  soffitShade.addColorStop(0, 'rgba(15, 23, 42, 0.26)');
  soffitShade.addColorStop(1, 'rgba(15, 23, 42, 0.05)');
  ctx.fillStyle = soffitShade;
  ctx.fillRect(0, 0, w, 48);

  // Glowing circular recessed ceiling lamp
  const lampGlow = ctx.createRadialGradient(w * 0.5, 28, 4, w * 0.5, 28, 48);
  lampGlow.addColorStop(0, 'rgba(255, 255, 255, 1)');
  lampGlow.addColorStop(0.32, 'rgba(255, 251, 235, 0.85)');
  lampGlow.addColorStop(1, 'rgba(255, 251, 235, 0)');
  ctx.fillStyle = lampGlow;
  ctx.fillRect(w * 0.5 - 52, 0, 104, 72);
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, 28, 16, 6.5, 0, 0, TWO_PI);
  ctx.fill();

  // 7. Side brick alcove walls (left & right perspective recesses)
  ctx.fillStyle = '#4A261B';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(36, 48);
  ctx.lineTo(36, 336);
  ctx.lineTo(0, hVal);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#5B3022';
  ctx.beginPath();
  ctx.moveTo(w, 0);
  ctx.lineTo(w - 36, 48);
  ctx.lineTo(w - 36, 336);
  ctx.lineTo(w, hVal);
  ctx.closePath();
  ctx.fill();

  // Subtle noticeboard posters on right brick wall
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.fillRect(w - 28, 96, 16, 26);
  ctx.fillStyle = 'rgba(254, 215, 170, 0.82)';
  ctx.fillRect(w - 24, 130, 14, 22);
  ctx.fillStyle = 'rgba(220, 38, 38, 0.85)';
  ctx.fillRect(w - 26, 208, 15, 12);

  // 8. Dark bronze aluminum glass doorway frame + sidelights + open double doors
  ctx.strokeStyle = '#1C1917';
  ctx.fillStyle = '#1C1917';
  // Top transom bar & outer vertical mullions
  ctx.fillRect(36, 48, w - 72, 12);
  ctx.fillRect(36, 48, 8, 288);
  ctx.fillRect(w - 44, 48, 8, 288);
  // Sidelight glass tint
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.fillRect(44, 60, 68, 276);
  ctx.fillRect(w - 112, 60, 68, 276);

  // Left open glass door leaf (angled inward toward viewer)
  ctx.fillStyle = '#26211D';
  ctx.fillRect(108, 56, 14, 286);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.fillRect(112, 66, 4, 264);

  // Right open glass door leaf (angled inward toward viewer)
  ctx.fillStyle = '#26211D';
  ctx.fillRect(w - 122, 56, 14, 286);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.fillRect(w - 116, 66, 4, 264);

  // Outer dark threshold frame line
  ctx.strokeStyle = '#181412';
  ctx.lineWidth = 5;
  ctx.strokeRect(2.5, 2.5, w - 5, hVal - 5);

  return canvas;
}

function createUndergroundFadeCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, 'rgba(248, 250, 252, 0.38)');
  grad.addColorStop(0.55, 'rgba(248, 250, 252, 0.58)');
  grad.addColorStop(1.0, 'rgba(248, 250, 252, 0.92)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);
  return canvas;
}

// ============================================================================
// GLSL Shaders (Per-Pixel Bump Mapping + Hemisphere + Key + Rim + Point Lights)
// ============================================================================
const VS_SRC = `
  attribute vec3 aPos;
  attribute vec3 aNorm;
  attribute vec2 aUv;
  uniform mat4 uModel;
  uniform mat4 uViewProj;
  uniform vec2 uUvRepeat;
  varying vec3 vWorldPos;
  varying vec3 vWorldNorm;
  varying vec2 vUv;
  void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vWorldNorm = normalize((uModel * vec4(aNorm, 0.0)).xyz);
    vUv = aUv * uUvRepeat;
    gl_Position = uViewProj * wp;
  }
`;

const FS_SRC = `
  precision mediump float;
  uniform vec4 uColor;
  uniform int uUseTex;
  uniform int uUseBump;
  uniform int uUnlit;
  uniform sampler2D uTex;
  uniform sampler2D uBump;
  uniform vec3 uGlowPos;
  uniform vec3 uLobbyPos;
  varying vec3 vWorldPos;
  varying vec3 vWorldNorm;
  varying vec2 vUv;

  void main() {
    vec4 base = uColor;
    if (uUseTex == 1) {
      vec4 texel = texture2D(uTex, vUv);
      base = vec4(base.rgb * texel.rgb, base.a * texel.a);
    }
    if (base.a < 0.01) discard;
    if (uUnlit == 1) {
      gl_FragColor = base;
      return;
    }

    vec3 N = normalize(vWorldNorm);
    if (uUseBump == 1) {
      // Perturb surface normal from mortar/brick bump map for crisp tactile brick relief
      vec2 stepUv = vec2(1.0 / 512.0, 1.0 / 512.0);
      float hL = texture2D(uBump, vUv - vec2(stepUv.x, 0.0)).r;
      float hR = texture2D(uBump, vUv + vec2(stepUv.x, 0.0)).r;
      float hU = texture2D(uBump, vUv - vec2(0.0, stepUv.y)).r;
      float hD = texture2D(uBump, vUv + vec2(0.0, stepUv.y)).r;
      vec3 T = normalize(vec3(N.z, 0.0, -N.x + 0.0001));
      vec3 B = vec3(0.0, -1.0, 0.0);
      N = normalize(N + T * (hL - hR) * 0.42 + B * (hU - hD) * 0.42);
    }

    // Hemisphere ambient light (crisp studio white sky + warm stone bounce)
    float hemiMix = N.y * 0.5 + 0.5;
    vec3 hemi = mix(vec3(0.87, 0.84, 0.81), vec3(1.0, 1.0, 1.0), hemiMix) * 0.62;

    // Warm studio key light (front-right-above)
    vec3 keyDir = normalize(vec3(6.0, 9.0, 10.0));
    float keyDiff = max(dot(N, keyDir), 0.0);
    vec3 key = vec3(1.0, 0.97, 0.93) * keyDiff * 0.62;

    // Cool subtle studio rim light (back-left)
    vec3 rimDir = normalize(vec3(-8.0, 4.0, -6.0));
    float rimDiff = max(dot(N, rimDir), 0.0);
    vec3 rim = vec3(0.86, 0.92, 1.0) * rimDiff * 0.28;

    // Warm interior lobby point light spilling out from P/F entrance
    vec3 toLobby = uLobbyPos - vWorldPos;
    float dLobby = length(toLobby);
    float attLobby = max(0.0, 1.0 - dLobby / 2.6);
    float lobbyDiff = max(dot(N, normalize(toLobby)), 0.0);
    vec3 lobby = vec3(0.99, 0.90, 0.54) * lobbyDiff * attLobby * attLobby * 0.55;

    // Gliding active-floor sky-blue point light illuminating the bricks
    vec3 toGlow = uGlowPos - vWorldPos;
    float dGlow = length(toGlow);
    float attGlow = max(0.0, 1.0 - dGlow / 3.0);
    float glowDiff = max(dot(N, normalize(toGlow)), 0.0);
    vec3 glow = vec3(0.76, 0.94, 1.0) * glowDiff * attGlow * attGlow * 0.48;

    vec3 lit = base.rgb * (hemi + key + rim + lobby + glow);
    gl_FragColor = vec4(lit, base.a);
  }
`;

// Parse Core entries dynamically from content.json (CLAUDE.md rule 1: never invent data).
function extractCores(entries) {
  const cores = [];
  for (const entry of entries) {
    const field = entry.fields.find((f) => f.key === 'washrooms');
    if (!field) continue;
    const parsed = parseWashrooms(field.value);
    if (!parsed.length) continue;
    const floorsOrdered = [...parsed].reverse();
    const letterMatch = entry.name.match(/\bCore\s+([A-Z0-9]+)\b/i);
    const letter = letterMatch ? letterMatch[1].toUpperCase() : entry.name.slice(0, 1).toUpperCase();
    cores.push({
      id: entry.id,
      name: entry.name,
      letter,
      floors: floorsOrdered.map((f) => f.floor),
      byFloor: Object.fromEntries(floorsOrdered.map((f) => [f.floor, f.types])),
    });
  }
  return cores;
}

export function renderWashrooms3D(entries) {
  const cores = extractCores(entries);
  if (!cores.length) return null;

  const floors = cores[0].floors;
  const minIdx = 0;
  const maxIdx = floors.length - 1;
  const podiumIdx = Math.max(0, floors.indexOf('P'));
  const cylHeight = FLOOR_HEIGHT * floors.length;
  const floorIdxToY = (idx) => (floors.length * 0.5 - 0.5 - idx) * FLOOR_HEIGHT;
  const podiumY = floorIdxToY(podiumIdx);
  const podiumLineY = podiumY - FLOOR_HEIGHT * 0.5;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // --- Shared physics state ---
  let activeCoreIdx = 0;
  let wheelPos = podiumIdx;
  let targetPos = podiumIdx;
  let wheelVel = 0;
  let isDialDragging = false;
  let lastSnappedIdx = -1;

  let isOrbitDragging = false;
  let rotY = 0;
  let targetRotY = 0;
  let rotVel = 0;
  let orbitLastX = 0;

  let dialStartY = 0;
  let dialLastY = 0;
  let dialLastTime = 0;
  let dialMoved = false;
  let wheelTimeout = 0;

  let glowRingY = floorIdxToY(podiumIdx) + 0.05;
  let camY = 0.15;

  // --- DOM structure ---
  const segSlider = h('div', { class: 'w3d-seg-slider', 'aria-hidden': 'true' });
  const segButtons = cores.map((core, idx) => {
    const btn = h(
      'button',
      {
        type: 'button',
        class: idx === 0 ? 'w3d-seg-btn active' : 'w3d-seg-btn',
        'aria-pressed': idx === 0 ? 'true' : 'false',
      },
      core.name,
    );
    btn.addEventListener('click', () => setCore(idx));
    return btn;
  });

  const segmented = h('div', { class: 'w3d-segmented', role: 'group', 'aria-label': 'Select building core' }, segSlider, ...segButtons);
  segmented.style.setProperty('--seg-count', String(cores.length));

  const canvas = h('canvas', { class: 'w3d-canvas', 'aria-label': 'Interactive 3D PolyU building cylinder. Drag horizontally to rotate.' });

  const tetherPath = svgEl('path', {
    class: 'w3d-tether-path',
    d: '',
    fill: 'none',
    stroke: '#0F172A',
    'stroke-width': '1.5',
    'stroke-dasharray': '3.5 3.5',
    'stroke-opacity': '0.34',
    'stroke-linecap': 'round',
  });
  const tetherRing = svgEl('circle', { cx: '0', cy: '0', r: '6', fill: 'rgba(255,255,255,0.9)', stroke: '#0F172A', 'stroke-width': '1.4' });
  const tetherDot = svgEl('circle', { cx: '0', cy: '0', r: '2.6', fill: '#0F172A' });
  const tetherSvg = svgEl('svg', { class: 'w3d-tether-svg', 'aria-hidden': 'true' }, tetherPath, tetherRing, tetherDot);

  const floatingCard = h('div', { class: 'w3d-floating-card', 'aria-live': 'polite' });

  // Physically rotating rotary wheel
  const wheelTicksRing = svgEl('g', { class: 'w3d-ticks-ring' });
  const subSteps = 4;
  for (let step = -10 * subSteps; step <= (floors.length + 10) * subSteps; step++) {
    const isMajor = step % subSteps === 0;
    const angle = (step / subSteps) * WHEEL_STEP_RAD;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const rOuter = WHEEL_TICK_R;
    const rInner = isMajor ? WHEEL_TICK_R - 13 : WHEEL_TICK_R - 6;
    wheelTicksRing.append(
      svgEl('line', {
        x1: (WHEEL_CX - rOuter * cosA).toFixed(1),
        y1: (WHEEL_CY + rOuter * sinA).toFixed(1),
        x2: (WHEEL_CX - rInner * cosA).toFixed(1),
        y2: (WHEEL_CY + rInner * sinA).toFixed(1),
        stroke: isMajor ? '#64748B' : '#CBD5E1',
        'stroke-width': isMajor ? '1.8' : '1.15',
        'stroke-linecap': 'round',
      }),
    );
  }

  const dialSvg = svgEl(
    'svg',
    { class: 'w3d-dial-svg', viewBox: '0 0 112 480', fill: 'none', 'aria-hidden': 'true' },
    svgEl('circle', { cx: String(WHEEL_CX), cy: String(WHEEL_CY), r: String(WHEEL_TICK_R), stroke: '#E2E8F0', 'stroke-width': '1.5' }),
    wheelTicksRing,
  );

  const pointerSvg = svgEl(
    'svg',
    { width: '22', height: '12', viewBox: '0 0 24 14', fill: 'none', 'aria-hidden': 'true' },
    svgEl('path', { d: 'M6.5 2L1.5 7L6.5 12H19.5C21.433 12 23 10.433 23 8.5V5.5C23 3.567 21.433 2 19.5 2H6.5Z', fill: '#0F172A' }),
  );
  const upChevron = svgEl(
    'svg',
    { class: 'w3d-dir-chev w3d-dir-up', width: '12', height: '10', viewBox: '0 0 12 10', fill: 'currentColor', 'aria-hidden': 'true' },
    svgEl('path', { d: 'M6 1.2L11 8.5H1L6 1.2Z' }),
  );
  const downChevron = svgEl(
    'svg',
    { class: 'w3d-dir-chev w3d-dir-down', width: '12', height: '10', viewBox: '0 0 12 10', fill: 'currentColor', 'aria-hidden': 'true' },
    svgEl('path', { d: 'M6 8.8L1 1.5H11L6 8.8Z' }),
  );
  const wheelPointer = h('div', { class: 'w3d-wheel-pointer', 'aria-hidden': 'true' }, upChevron, pointerSvg, downChevron);

  const dialNodesWrap = h('div', { class: 'w3d-dial-nodes' });
  const dialNodes = floors.map((floor, idx) => {
    const btn = h(
      'button',
      { type: 'button', class: 'w3d-dial-node', 'aria-label': `${floor}/F — Floor ${floor}` },
      h('span', { class: 'w3d-dial-node-label' }, `${floor}/F`),
    );
    btn.addEventListener('click', () => {
      if (!dialMoved) selectFloor(idx);
    });
    dialNodesWrap.append(btn);
    return btn;
  });

  const dialZone = h('div', { class: 'w3d-dial-zone', role: 'group', 'aria-label': 'Select floor' }, dialSvg, wheelPointer, dialNodesWrap);

  const stage = h('div', { class: 'w3d-stage', tabindex: '0' }, canvas, tetherSvg, floatingCard, dialZone);
  const shell = h('section', { class: 'w3d-shell', 'aria-label': 'Interactive 3D washrooms explorer' }, h('div', { class: 'w3d-toolbar' }, segmented), stage);

  // ============================================================================
  // WebGL 3D Engine Initialization
  // ============================================================================
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
  let program = null;
  let loc = null;
  let meshes = null;
  let textures = null;

  function compileShader(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  }

  function uploadMesh(geo) {
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geo.pos, gl.STATIC_DRAW);

    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geo.norm, gl.STATIC_DRAW);

    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geo.uv, gl.STATIC_DRAW);

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.idx, gl.STATIC_DRAW);

    return { posBuf, normBuf, uvBuf, idxBuf, count: geo.idx.length };
  }

  function uploadTexture(sourceCanvas, repeat = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
    if (repeat) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  function initWebGL() {
    if (!gl) return;
    const vs = compileShader(gl.VERTEX_SHADER, VS_SRC);
    const fs = compileShader(gl.FRAGMENT_SHADER, FS_SRC);
    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.useProgram(program);

    loc = {
      aPos: gl.getAttribLocation(program, 'aPos'),
      aNorm: gl.getAttribLocation(program, 'aNorm'),
      aUv: gl.getAttribLocation(program, 'aUv'),
      uModel: gl.getUniformLocation(program, 'uModel'),
      uViewProj: gl.getUniformLocation(program, 'uViewProj'),
      uUvRepeat: gl.getUniformLocation(program, 'uUvRepeat'),
      uColor: gl.getUniformLocation(program, 'uColor'),
      uUseTex: gl.getUniformLocation(program, 'uUseTex'),
      uUseBump: gl.getUniformLocation(program, 'uUseBump'),
      uUnlit: gl.getUniformLocation(program, 'uUnlit'),
      uTex: gl.getUniformLocation(program, 'uTex'),
      uBump: gl.getUniformLocation(program, 'uBump'),
      uGlowPos: gl.getUniformLocation(program, 'uGlowPos'),
      uLobbyPos: gl.getUniformLocation(program, 'uLobbyPos'),
    };

    const { diffCanvas, bumpCanvas } = createBrickCanvases();
    const ugHeight = Math.max(0.2, (floors.length - 1 - podiumIdx) * FLOOR_HEIGHT + 0.08);
    const signArc = 1.32;
    const doorArc = 0.96;

    meshes = {
      cyl: uploadMesh(buildCylinderGeo(CYL_RADIUS, cylHeight, 64, false)),
      cap: uploadMesh(buildCylinderGeo(CYL_RADIUS + 0.045, 0.14, 64, false)),
      doorLobby: uploadMesh(buildCylinderGeo(CYL_RADIUS + 0.022, 0.84, 28, true, -doorArc / 2, doorArc)),
      sign: uploadMesh(buildCylinderGeo(CYL_RADIUS + 0.045, 0.96, 36, true, -signArc / 2, signArc)),
      signShadow: uploadMesh(buildCylinderGeo(CYL_RADIUS + 0.015, 0.96, 36, true, -signArc / 2, signArc)),
      ugShroud: uploadMesh(buildCylinderGeo(CYL_RADIUS + 0.055, ugHeight, 64, true)),
      podiumRing: uploadMesh(buildRingGeo(CYL_RADIUS + 0.02, CYL_RADIUS + 0.24, 64)),
      glowCore: uploadMesh(buildTorusGeo(CYL_RADIUS + 0.065, 0.032, 16, 72)),
      glowHalo: uploadMesh(buildTorusGeo(CYL_RADIUS + 0.07, 0.085, 16, 72)),
      ugHeight,
    };

    textures = {
      brickDiff: uploadTexture(diffCanvas, true),
      brickBump: uploadTexture(bumpCanvas, true),
      entrance: uploadTexture(createEntranceCanvas(), false),
      ugFade: uploadTexture(createUndergroundFadeCanvas(), false),
      signs: cores.map((c) => ({
        main: uploadTexture(createSignageCanvas(c.letter, c.name, false), false),
        shadow: uploadTexture(createSignageCanvas(c.letter, c.name, true), false),
      })),
    };

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  let displayedCoreIdx = 0;

  function drawMesh(mesh, model, { color = [1, 1, 1, 1], tex = null, bump = null, uvRepeat = [1, 1], unlit = false, depthWrite = true } = {}) {
    gl.depthMask(depthWrite);
    gl.uniformMatrix4fv(loc.uModel, false, model);
    gl.uniform4fv(loc.uColor, color);
    gl.uniform2fv(loc.uUvRepeat, uvRepeat);
    gl.uniform1i(loc.uUnlit, unlit ? 1 : 0);

    if (tex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(loc.uTex, 0);
      gl.uniform1i(loc.uUseTex, 1);
    } else {
      gl.uniform1i(loc.uUseTex, 0);
    }

    if (bump) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, bump);
      gl.uniform1i(loc.uBump, 1);
      gl.uniform1i(loc.uUseBump, 1);
    } else {
      gl.uniform1i(loc.uUseBump, 0);
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
    gl.enableVertexAttribArray(loc.aPos);
    gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
    gl.enableVertexAttribArray(loc.aNorm);
    gl.vertexAttribPointer(loc.aNorm, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uvBuf);
    gl.enableVertexAttribArray(loc.aUv);
    gl.vertexAttribPointer(loc.aUv, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idxBuf);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  // --- Interaction helpers ---
  function setCore(idx) {
    if (activeCoreIdx === idx) return;
    activeCoreIdx = idx;

    segSlider.style.transform = `translateX(${idx * 100}%)`;
    segButtons.forEach((btn, i) => {
      btn.classList.toggle('active', i === idx);
      btn.setAttribute('aria-pressed', i === idx ? 'true' : 'false');
    });

    if (reducedMotion.matches) {
      displayedCoreIdx = idx;
    } else {
      targetRotY += TWO_PI;
      setTimeout(() => {
        displayedCoreIdx = idx;
      }, 140);
    }
    lastSnappedIdx = -1;
  }

  let dirTimer = 0;

  function flashDirection(delta) {
    if (Math.abs(delta) < 0.01) return;
    upChevron.classList.toggle('lit', delta < 0);
    downChevron.classList.toggle('lit', delta > 0);
    clearTimeout(dirTimer);
    dirTimer = setTimeout(() => {
      upChevron.classList.remove('lit');
      downChevron.classList.remove('lit');
    }, 300);
  }

  function selectFloor(idx) {
    const next = clamp(idx, minIdx, maxIdx);
    if (next !== targetPos) flashDirection(next - targetPos);
    targetPos = next;
    wheelVel = 0;
    if (reducedMotion.matches) wheelPos = targetPos;
  }

  function updateFloatingCard(floorIdx) {
    const floorId = floors[floorIdx];
    const core = cores[activeCoreIdx];
    const types = core.byFloor[floorId] ?? [];

    const badges = h(
      'div',
      { class: 'w3d-card-badges' },
      ...types.map((t) =>
        h(
          'span',
          { class: `w3d-pill w3d-pill-${t}` },
          pillIcon(t),
          h('span', {}, WASHROOM_TYPES[t] ?? t),
        ),
      ),
    );
    const inner = h(
      'div',
      { class: 'w3d-card-pop' },
      h('span', { class: 'visually-hidden' }, `Floor ${floorId}: `),
      badges,
    );
    floatingCard.replaceChildren(inner);
  }

  // ============================================================================
  // 60fps Animation Loop (Physics + WebGL Render + 3D-to-2D Tether + Dial)
  // ============================================================================
  let stageW = 0;
  let stageH = 0;

  function resizeViewport() {
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const nw = Math.round(rect.width * dpr);
    const nh = Math.round(rect.height * dpr);
    if (canvas.width !== nw || canvas.height !== nh) {
      canvas.width = nw;
      canvas.height = nh;
    }
    stageW = rect.width;
    stageH = rect.height;
    if (gl) gl.viewport(0, 0, nw, nh);
    return true;
  }

  function tick() {
    requestAnimationFrame(tick);
    if (shell.offsetParent === null) return;
    if (!resizeViewport()) return;

    // 1. Floor scrubber spring / momentum physics
    if (!isDialDragging) {
      if (reducedMotion.matches) {
        wheelVel = 0;
        wheelPos = targetPos;
      } else if (Math.abs(wheelVel) > 0.002) {
        wheelPos += wheelVel;
        wheelVel *= 0.87;
        if (wheelPos < minIdx) {
          wheelPos = minIdx;
          wheelVel = 0;
        } else if (wheelPos > maxIdx) {
          wheelPos = maxIdx;
          wheelVel = 0;
        }
        targetPos = Math.round(wheelPos);
      } else {
        wheelVel = 0;
        const diff = targetPos - wheelPos;
        wheelPos += diff * 0.16;
        if (Math.abs(diff) < 0.001) wheelPos = targetPos;
      }
    }

    const nearestIdx = clamp(Math.round(wheelPos), minIdx, maxIdx);
    if (nearestIdx !== lastSnappedIdx) {
      lastSnappedIdx = nearestIdx;
      updateFloatingCard(nearestIdx);
    }

    // 2. 3D Cylinder rotation physics
    if (!isOrbitDragging) {
      if (reducedMotion.matches) {
        rotVel = 0;
        rotY = targetRotY;
      } else {
        rotY += rotVel;
        rotVel *= 0.9;
        rotY += (targetRotY - rotY) * 0.085;
      }
    }

    // 3. Smoothly glide 3D glow ring & perspective camera elevation parallax
    const activeFloorY = floorIdxToY(wheelPos) + 0.05;
    glowRingY = reducedMotion.matches ? activeFloorY : glowRingY + (activeFloorY - glowRingY) * 0.22;
    const targetCamY = activeFloorY * 0.18 + 0.15;
    camY += (targetCamY - camY) * 0.09;

    // 4. Render WebGL 3D scene
    if (gl && program && meshes) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program);

      const aspect = stageW / stageH;
      const fovDeg = 34;
      const buildingX = stageW < 460 ? -1.48 : BUILDING_X;
      const tanHalfV = Math.tan(((fovDeg * Math.PI) / 180) * 0.5);
      const tanHalfH = tanHalfV * aspect;
      const neededZVert = (cylHeight * 0.5 + 1.25) / tanHalfV;
      const neededZHoriz = (Math.abs(buildingX) + CYL_RADIUS + 0.45) / tanHalfH;
      const camZ = Math.max(16.8, neededZVert, neededZHoriz);

      const proj = mat4Perspective(fovDeg, aspect, 0.1, 100);
      const view = mat4LookAt([0, camY, camZ], [0, activeFloorY * 0.06, 0]);
      const viewProj = mat4Multiply(proj, view);
      gl.uniformMatrix4fv(loc.uViewProj, false, viewProj);

      // Update dynamic point lights (gliding floor glow + rotating P/F lobby light)
      gl.uniform3fv(loc.uGlowPos, [buildingX + CYL_RADIUS + 0.45, glowRingY, 0.65]);
      const lobbyWorldX = buildingX + Math.sin(rotY) * (CYL_RADIUS + 0.22);
      const lobbyWorldZ = Math.cos(rotY) * (CYL_RADIUS + 0.22);
      gl.uniform3fv(loc.uLobbyPos, [lobbyWorldX, podiumY + 0.02, lobbyWorldZ]);

      const buildingMat = mat4Multiply(mat4Translate(buildingX, 0, 0), mat4RotateY(rotY));

      // Opaque meshes first (depth write ON)
      // 4a. Continuous PolyU Red-Brick Cylinder (bump-mapped)
      drawMesh(meshes.cyl, buildingMat, {
        tex: textures.brickDiff,
        bump: textures.brickBump,
        uvRepeat: [2.4, 2.1],
      });

      // 4b. Architectural Concrete Roof Cap
      drawMesh(meshes.cap, mat4Multiply(buildingMat, mat4Translate(0, cylHeight * 0.5 + 0.05, 0)), {
        color: [0.84, 0.83, 0.82, 1],
      });

      // 4c. Realistic Recessed 3D PolyU P/F Entrance wrapped cleanly onto the front of the cylinder
      drawMesh(meshes.doorLobby, mat4Multiply(buildingMat, mat4Translate(0, podiumY - 0.06, 0)), {
        tex: textures.entrance,
        unlit: true,
      });

      // 4d. Curved Raised 3D Signage ("C" / "E" + Chinese & English building names) + drop shadow mesh
      const signPair = textures.signs[displayedCoreIdx] ?? textures.signs[0];
      drawMesh(meshes.signShadow, mat4Multiply(buildingMat, mat4Translate(0.022, podiumY + 0.87, 0)), {
        tex: signPair.shadow,
        unlit: true,
        depthWrite: false,
      });
      drawMesh(meshes.sign, mat4Multiply(buildingMat, mat4Translate(0, podiumY + 0.90, 0)), {
        tex: signPair.main,
        unlit: true,
        depthWrite: false,
      });

      // 4e. Frosted-White Underground Fade Shroud (below P/F) + Podium Ground Ring
      if (podiumIdx < floors.length - 1) {
        drawMesh(meshes.ugShroud, mat4Translate(buildingX, podiumLineY - meshes.ugHeight * 0.5, 0), {
          tex: textures.ugFade,
          unlit: true,
          depthWrite: false,
        });
      }
      drawMesh(meshes.podiumRing, mat4Multiply(mat4Translate(buildingX, podiumLineY + 0.01, 0), mat4RotateX(-HALF_PI)), {
        color: [1, 1, 1, 0.72],
        unlit: true,
        depthWrite: false,
      });

      // 4f. Gliding 3D Active-Floor Glow Ring (core + cyan halo)
      const ringMat = mat4Multiply(mat4Translate(buildingX, glowRingY, 0), mat4RotateX(HALF_PI));
      drawMesh(meshes.glowHalo, ringMat, { color: [0.22, 0.74, 0.97, 0.24], unlit: true, depthWrite: false });
      drawMesh(meshes.glowCore, ringMat, { color: [1, 1, 1, 0.94], unlit: true, depthWrite: false });

      gl.depthMask(true);

      // 5. Project exact 3D right-edge anchor of active floor into 2D screen coordinates
      const { ndcX, ndcY } = projectPoint(viewProj, buildingX + CYL_RADIUS + 0.07, glowRingY, 0.15);
      const anchorX = (ndcX * 0.5 + 0.5) * stageW;
      const anchorY = (-ndcY * 0.5 + 0.5) * stageH;

      const cardW = floatingCard.offsetWidth || 104;
      const cardH = floatingCard.offsetHeight || 64;
      const dialReserve = stageW < 460 ? 116 : 114;
      const minLeft = anchorX + 18;
      const maxLeft = Math.max(minLeft, stageW - dialReserve - cardW);
      const cardLeft = clamp(minLeft, minLeft, maxLeft);
      const cardTop = clamp(anchorY - cardH / 2, 14, stageH - cardH - 52);
      floatingCard.style.transform = `translate3d(${cardLeft.toFixed(1)}px, ${cardTop.toFixed(1)}px, 0)`;

      const endX = cardLeft;
      const endY = cardTop + cardH / 2;
      const midX = (anchorX + endX) / 2;
      tetherPath.setAttribute(
        'd',
        `M ${anchorX.toFixed(1)} ${anchorY.toFixed(1)} C ${midX.toFixed(1)} ${anchorY.toFixed(1)}, ${midX.toFixed(1)} ${endY.toFixed(1)}, ${endX.toFixed(1)} ${endY.toFixed(1)}`,
      );
      tetherRing.setAttribute('cx', anchorX.toFixed(1));
      tetherRing.setAttribute('cy', anchorY.toFixed(1));
      tetherDot.setAttribute('cx', anchorX.toFixed(1));
      tetherDot.setAttribute('cy', anchorY.toFixed(1));
    }

    // 6. Physically rotate the rotary wheel tick ring & floor labels
    const rotDeg = -wheelPos * WHEEL_STEP_DEG;
    wheelTicksRing.setAttribute('transform', `rotate(${rotDeg.toFixed(2)} ${WHEEL_CX} ${WHEEL_CY})`);

    for (let idx = 0; idx < dialNodes.length; idx++) {
      const diff = idx - wheelPos;
      const angle = diff * WHEEL_STEP_RAD;
      const absDiff = Math.abs(diff);
      const lx = WHEEL_CX - WHEEL_LABEL_R * Math.cos(angle);
      const ly = WHEEL_CY + WHEEL_LABEL_R * Math.sin(angle);
      const scale = Math.max(0.76, 1.16 - absDiff * 0.11);
      const opacity = Math.max(0.18, 1 - absDiff * 0.22);

      const nodeEl = dialNodes[idx];
      nodeEl.style.transform = `translate3d(${(lx - 24).toFixed(1)}px, ${(ly - 24).toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      nodeEl.style.opacity = opacity.toFixed(3);
      nodeEl.classList.toggle('active', absDiff < 0.45);
    }
  }

  // --- Multi-input interactions ---
  canvas.addEventListener('pointerdown', (e) => {
    isOrbitDragging = true;
    rotVel = 0;
    orbitLastX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!isOrbitDragging) return;
    const dx = e.clientX - orbitLastX;
    rotY += dx * 0.013;
    rotVel = dx * 0.008;
    orbitLastX = e.clientX;
  });

  const endOrbit = (e) => {
    if (!isOrbitDragging) return;
    isOrbitDragging = false;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if already released
    }
  };
  canvas.addEventListener('pointerup', endOrbit);
  canvas.addEventListener('pointercancel', endOrbit);

  dialZone.addEventListener('pointerdown', (e) => {
    isDialDragging = true;
    dialMoved = false;
    wheelVel = 0;
    dialStartY = e.clientY;
    dialLastY = e.clientY;
    dialLastTime = performance.now();
  });

  dialZone.addEventListener('pointermove', (e) => {
    if (!isDialDragging) return;
    const now = performance.now();
    const dy = e.clientY - dialLastY;
    const dt = Math.max(1, now - dialLastTime);
    if (!dialMoved && Math.abs(e.clientY - dialStartY) > 5) {
      dialMoved = true;
      try {
        dialZone.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
    if (!dialMoved) return;
    const deltaIdx = -dy / 54;
    wheelPos = clamp(wheelPos + deltaIdx, minIdx - 0.25, maxIdx + 0.25);
    wheelVel = (deltaIdx / dt) * 16;
    flashDirection(deltaIdx);
    dialLastY = e.clientY;
    dialLastTime = now;
  });

  const endDial = (e) => {
    if (!isDialDragging) return;
    isDialDragging = false;
    if (dialMoved) {
      try {
        dialZone.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      targetPos = clamp(Math.round(wheelPos + wheelVel * 2.4), minIdx, maxIdx);
    }
  };
  dialZone.addEventListener('pointerup', endDial);
  dialZone.addEventListener('pointercancel', endDial);

  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const delta = e.deltaY * 0.008;
      wheelPos = clamp(wheelPos + delta, minIdx, maxIdx);
      targetPos = clamp(Math.round(wheelPos), minIdx, maxIdx);
      wheelVel = 0;
      flashDirection(delta);
      clearTimeout(wheelTimeout);
      wheelTimeout = setTimeout(() => {
        targetPos = clamp(Math.round(wheelPos), minIdx, maxIdx);
      }, 80);
    },
    { passive: false },
  );

  stage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectFloor(Math.round(targetPos) - 1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectFloor(Math.round(targetPos) + 1);
    }
  });

  initWebGL();
  updateFloatingCard(podiumIdx);
  requestAnimationFrame(tick);

  return shell;
}
