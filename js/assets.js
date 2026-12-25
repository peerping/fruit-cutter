/* ==========================================================================
   FRUIT CUTTER — Photorealistic 3D PBR Fruit Renderer & Luxury Dojo Environments
   Per-pixel 3D raycast shading, cellular/FBM organic bump maps, subsurface
   scattering, oblique 3D sliced cross-sections & architectural Dojo backdrops.
   ========================================================================== */

(function () {
  'use strict';

  /* ------------------------------------------------------------------------
     FAST DETERMINISTIC PERLIN / VALUE NOISE & CELLULAR VORONOI FOR 3D PBR
     ------------------------------------------------------------------------ */
  const PERM = new Uint8Array(512);
  (function initNoise() {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    let seed = 133742;
    for (let i = 255; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const j = seed % (i + 1);
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  })();

  function hash2(ix, iy) {
    return PERM[(ix & 255) + PERM[iy & 255]] / 255;
  }

  function valueNoise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);

    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);

    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }

  function fbm(x, y, octaves = 4) {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    for (let i = 0; i < octaves; i++) {
      val += amp * valueNoise(x * freq, y * freq);
      freq *= 2.03;
      amp *= 0.5;
    }
    return val;
  }

  // Cellular / Voronoi distance for citrus pores, juice vesicles & pomegranate arils
  function voronoi(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    let minD1 = 8;
    let minD2 = 8;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = dx + hash2(ix + dx, iy + dy) * 0.85;
        const cy = dy + hash2(ix + dx + 37, iy + dy + 91) * 0.85;
        const dSq = (cx - fx) * (cx - fx) + (cy - fy) * (cy - fy);
        if (dSq < minD1) {
          minD2 = minD1;
          minD1 = dSq;
        } else if (dSq < minD2) {
          minD2 = dSq;
        }
      }
    }
    return { d1: Math.sqrt(minD1), edge: Math.sqrt(minD2) - Math.sqrt(minD1) };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  /* ------------------------------------------------------------------------
     CATALOG DEFINITIONS
     ------------------------------------------------------------------------ */
  const FRUITS = {
    watermelon: {
      id: 'watermelon', name: 'Watermelon', radius: 49, points: 1, weight: 18,
      juiceColor: '#e01e37', rindColor: '#1b5e20', fleshColor: '#e6223b', seedColor: '#1c110a'
    },
    orange: {
      id: 'orange', name: 'Valencia Orange', radius: 39, points: 1, weight: 18,
      juiceColor: '#ff7b00', rindColor: '#f06500', fleshColor: '#ff922b', seedColor: '#fff3bf'
    },
    apple: {
      id: 'apple', name: 'Honeycrisp Apple', radius: 39, points: 1, weight: 18,
      juiceColor: '#e63946', rindColor: '#b80c24', fleshColor: '#fdf2d0', seedColor: '#3b1f0e'
    },
    kiwi: {
      id: 'kiwi', name: 'Golden-Emerald Kiwi', radius: 35, points: 1, weight: 15,
      juiceColor: '#6ede2a', rindColor: '#7d5634', fleshColor: '#72ef36', seedColor: '#121212'
    },
    coconut: {
      id: 'coconut', name: 'Royal Coconut', radius: 42, points: 1, weight: 13,
      juiceColor: '#f8f9fa', rindColor: '#4e2f18', fleshColor: '#ffffff', seedColor: '#6f4528'
    },
    pineapple: {
      id: 'pineapple', name: 'Golden Pineapple', radius: 47, points: 2, weight: 12,
      juiceColor: '#fcc419', rindColor: '#d97706', fleshColor: '#ffe066', seedColor: '#b45309'
    },
    strawberry: {
      id: 'strawberry', name: 'Ruby Strawberry', radius: 34, points: 1, weight: 15,
      juiceColor: '#dc143c', rindColor: '#c91834', fleshColor: '#ff4d6d', seedColor: '#f6d365'
    },
    dragonfruit: {
      id: 'dragonfruit', name: 'Royal Pitaya', radius: 43, points: 2, weight: 11,
      juiceColor: '#f72585', rindColor: '#d81159', fleshColor: '#f8f9fa', seedColor: '#181818'
    },
    banana: {
      id: 'banana', name: 'Cavendish Banana', radius: 40, points: 1, weight: 14,
      juiceColor: '#ffe066', rindColor: '#f5b700', fleshColor: '#fff6d1', seedColor: '#b07d2b'
    },
    pomegranate: {
      id: 'pomegranate', name: 'Imperial Pomegranate', radius: 53, points: 3, weight: 0,
      special: 'pomegranate',
      juiceColor: '#c9184a', rindColor: '#9e0b37', fleshColor: '#e01e5a', seedColor: '#ffd166'
    },
    freeze_banana: {
      id: 'freeze_banana', name: 'Glacier Banana', radius: 41, points: 2, weight: 0,
      special: 'freeze',
      juiceColor: '#48cae4', rindColor: '#0096c7', fleshColor: '#caf0f8', seedColor: '#ffffff'
    },
    frenzy_banana: {
      id: 'frenzy_banana', name: 'Solar Frenzy Banana', radius: 41, points: 2, weight: 0,
      special: 'frenzy',
      juiceColor: '#ff6d00', rindColor: '#e85d04', fleshColor: '#ffd166', seedColor: '#ff0054'
    },
    double_banana: {
      id: 'double_banana', name: 'Amethyst 2x Banana', radius: 41, points: 2, weight: 0,
      special: 'double',
      juiceColor: '#c77dff', rindColor: '#7b2cbf', fleshColor: '#f3d5ff', seedColor: '#ffd166'
    }
  };

  const BLADES = [
    {
      id: 'steel', name: 'Damascus Gold & Steel',
      desc: 'Hand-forged folded steel katana with champagne-gold tsuba glint.',
      cost: 0, outerColor: '#d4af37', midColor: '#f8f9fa', coreColor: '#ffffff',
      particleColor: '#fae5a5', particleType: 'spark', pitch: 1.0
    },
    {
      id: 'flame', name: 'Imperial Dragonfire',
      desc: 'Molten gold and crimson ember arc forged in palace furnaces.',
      cost: 150, outerColor: '#b80c09', midColor: '#ff8800', coreColor: '#fff8d6',
      particleColor: '#ffb703', particleType: 'ember', pitch: 0.92
    },
    {
      id: 'frost', name: 'Hokkaido Crystal Frost',
      desc: 'Translucent glacier ribbon scattering diamond ice prisms.',
      cost: 300, outerColor: '#0077b6', midColor: '#90e0ef', coreColor: '#ffffff',
      particleColor: '#caf0f8', particleType: 'crystal', pitch: 1.15
    },
    {
      id: 'volt', name: 'Raijin Golden Lightning',
      desc: 'Crackling royal-violet and 24k gold storm katana.',
      cost: 500, outerColor: '#7209b7', midColor: '#ffd60a', coreColor: '#ffffff',
      particleColor: '#fae5a5', particleType: 'bolt', pitch: 1.22
    },
    {
      id: 'sakura', name: 'Kyoto Silk Blossom',
      desc: 'Rose-gold wind arc trailing delicate pink sakura petals.',
      cost: 750, outerColor: '#c9184a', midColor: '#ff8fab', coreColor: '#fff0f3',
      particleColor: '#ffb3c6', particleType: 'petal', pitch: 1.08
    },
    {
      id: 'cosmic', name: 'Celestial Shogun',
      desc: 'Opulent astral emerald, amethyst, and starlight blade.',
      cost: 1000, adUnlock: true, outerColor: '#5a189a', midColor: '#00f5d4', coreColor: '#ffffff',
      particleColor: '#fae5a5', particleType: 'star', pitch: 1.14
    }
  ];

  const DOJOS = [
    {
      id: 'cedar',
      name: 'Dark Sensei Dojo',
      desc: 'Authentic dark weathered Fruit-Ninja timber wall with subtle battle katana scars.',
      cost: 0,
      woodA: '#24130a', woodB: '#0c0603', seam: '#040201',
      glow: 'rgba(255, 175, 90, 0.12)', accent: '#c9933b'
    },
    {
      id: 'bamboo',
      name: 'Midnight Shadow Wall',
      desc: 'Pitch-dark charcoal ebony boards with subtle moonlit bamboo leaf shadows.',
      cost: 250,
      woodA: '#121a24', woodB: '#070a0f', seam: '#020406',
      glow: 'rgba(130, 210, 255, 0.1)', accent: '#48cae4'
    },
    {
      id: 'shogun',
      name: 'Charred Bloodwood Dojo',
      desc: 'Deepest black-crimson charred timber with dark iron rivets & sensei seal.',
      cost: 500,
      woodA: '#26080e', woodB: '#0c0204', seam: '#050001',
      glow: 'rgba(255, 90, 90, 0.1)', accent: '#e63946'
    },
    {
      id: 'cyber',
      name: 'Dark Obsidian & Neon',
      desc: 'Matte black carbon planks with subtle glowing neon seams in the dark crevices.',
      cost: 800, adUnlock: true,
      woodA: '#12101c', woodB: '#06050a', seam: '#00f5d4',
      glow: 'rgba(0, 245, 212, 0.09)', accent: '#00f5d4'
    }
  ];

  /* ------------------------------------------------------------------------
     3D PBR LIGHTING HELPER (Key Light + Subsurface Wrap + Specular + Gold Rim)
     ------------------------------------------------------------------------ */
  const LX = -0.46, LY = -0.58, LZ = 0.67; // Normalized studio key light
  const HX = -0.25, HY = -0.32, HZ = 0.91; // Half-vector for crisp specular highlight

  function shadePBR(r, g, b, nx, ny, nz, roughness = 0.28, specStrength = 0.55, sss = 0.32) {
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    const ndotl = nx * LX + ny * LY + nz * LZ;
    // Subsurface scattering wrap makes organic fruit glow richly instead of grey shadows
    const diffuse = clamp((ndotl + sss) / (1 + sss), 0, 1);
    const ambient = 0.22 + 0.1 * (-ny * 0.5 + 0.5); // Soft top sky fill + warm bounce

    // Dual-lobe specular: crisp wet reflection + broad waxy sheen
    const ndoth = Math.max(0, nx * HX + ny * HY + nz * HZ);
    const shininess = lerp(110, 16, roughness);
    const specSharp = Math.pow(ndoth, shininess) * specStrength;
    const specBroad = Math.pow(ndoth, 10) * (specStrength * 0.22);

    // Warm golden dojo Fresnel rim backlight along curved 3D edges
    const fresnel = Math.pow(1 - Math.max(0, nz), 3.2) * 0.34;

    const light = ambient + diffuse * 0.84;
    const outR = clamp(r * light + (specSharp + specBroad) * 255 + fresnel * 255, 0, 255);
    const outG = clamp(g * light + (specSharp + specBroad) * 250 + fresnel * 212, 0, 255);
    const outB = clamp(b * light + (specSharp + specBroad) * 242 + fresnel * 135, 0, 255);
    return [outR, outG, outB];
  }

  // Fibonacci strawberry seed positions on front hemisphere
  const STRAWBERRY_SEEDS = [];
  for (let i = 0; i < 34; i++) {
    const t = (i + 0.5) / 34;
    const y = -0.68 + t * 1.38;
    const widthAtY = (1 - ((y + 0.2) * 0.62) ** 2) * (0.95 - (y + 0.7) * 0.32);
    const phi = i * 2.399963;
    const sx = Math.sin(phi) * widthAtY * 0.86;
    const sz = Math.cos(phi);
    if (sz > -0.15) {
      STRAWBERRY_SEEDS.push({ x: sx, y, z: sz });
    }
  }

  /* ------------------------------------------------------------------------
     SURFACE MATERIAL EVALUATOR FOR EACH REALISTIC FRUIT SKIN
     ------------------------------------------------------------------------ */
  function evalFruitSkin(id, u, v, nx, ny, nz) {
    // Spherical surface coords for seamless organic noise
    const lon = Math.atan2(nx, nz);
    const lat = ny;

    if (id === 'watermelon') {
      // Wavy organic mottled dark-hunter & sun-dappled emerald rind stripes
      const warp = fbm(lon * 3.2, lat * 4.2, 3) * 0.85;
      const stripeWave = Math.sin(lon * 7.0 + warp * 2.4);
      const mottle = fbm(lon * 9, lat * 9, 3);
      const isDarkStripe = smoothstep(-0.18, 0.25, stripeWave + (mottle - 0.5) * 0.45);

      const r = lerp(74, 16, isDarkStripe) + mottle * 16;
      const g = lerp(168, 72, isDarkStripe) + mottle * 22;
      const b = lerp(66, 32, isDarkStripe) + mottle * 10;

      // Subtle waxy rind micro-bump
      const bx = (fbm(u * 14 + 0.1, v * 14, 2) - 0.5) * 0.08;
      const by = (fbm(u * 14, v * 14 + 0.1, 2) - 0.5) * 0.08;
      return shadePBR(r, g, b, nx + bx, ny + by, nz, 0.18, 0.68, 0.28);
    }

    if (id === 'orange') {
      // Silky-glossy Valencia orange peel with subtle fine oil-pore micro-dimples
      const cell = voronoi(u * 26 + 4, v * 26 + 4);
      const dimple = smoothstep(0.0, 0.36, cell.d1);
      const eps = 0.018;
      const dX = voronoi((u + eps) * 26 + 4, v * 26 + 4).d1 - cell.d1;
      const dY = voronoi(u * 26 + 4, (v + eps) * 26 + 4).d1 - cell.d1;

      const variation = fbm(u * 4.5, v * 4.5, 3);
      const r = 250 + variation * 8 - (1 - dimple) * 6;
      const g = 124 + variation * 26 - (1 - dimple) * 9;
      const b = 12 + variation * 8;

      return shadePBR(r, g, b, nx + dX * 0.62, ny + dY * 0.62, nz, 0.16, 0.78, 0.45);
    }

    if (id === 'apple') {
      // Honeycrisp crimson-over-golden-blush vertical striations + lenticel speckles
      const streak = fbm(lon * 11, lat * 2.6, 4);
      const blush = clamp(streak * 1.25 - ny * 0.22, 0, 1);
      let r = lerp(242, 186, blush);
      let g = lerp(188, 18, blush);
      let b = lerp(64, 32, blush);

      // Tiny pale natural apple lenticel dots
      const dotCell = voronoi(u * 22 + 9, v * 22 + 3);
      if (dotCell.d1 < 0.075) {
        const dotMix = 1 - dotCell.d1 / 0.075;
        r = lerp(r, 250, dotMix * 0.65);
        g = lerp(g, 226, dotMix * 0.65);
        b = lerp(b, 155, dotMix * 0.65);
      }

      // Top stem cavity darkening
      const cavityAO = smoothstep(-0.92, -0.58, v);
      r *= lerp(0.45, 1, cavityAO);
      g *= lerp(0.45, 1, cavityAO);
      b *= lerp(0.45, 1, cavityAO);

      return shadePBR(r, g, b, nx, ny, nz, 0.15, 0.78, 0.36);
    }

    if (id === 'kiwi') {
      // Organic russet-brown fuzzy kiwi skin with fine micro-grain
      const grain = fbm(u * 26, v * 26, 4);
      const macro = fbm(u * 5, v * 5, 2);
      const r = 122 + grain * 42 + macro * 18;
      const g = 84 + grain * 30 + macro * 14;
      const b = 46 + grain * 18;
      const bx = (grain - 0.5) * 0.38;
      const by = (fbm(u * 26 + 5, v * 26 + 5, 3) - 0.5) * 0.38;
      return shadePBR(r, g, b, nx + bx, ny + by, nz, 0.78, 0.12, 0.25);
    }

    if (id === 'coconut') {
      // Deep woody longitudinal coir husk fibers + 3 recessed germination eyes
      const fiber = fbm(lon * 18, lat * 3.5, 4);
      const ridge = Math.sin(lon * 28 + fiber * 4) * 0.5 + 0.5;
      let r = 78 + fiber * 46 + ridge * 16;
      let g = 47 + fiber * 28 + ridge * 10;
      let b = 26 + fiber * 15;
      let bnx = nx + (ridge - 0.5) * 0.26;
      let bny = ny;

      // 3 realistic recessed coconut eyes
      const eyes = [[-0.22, -0.26], [0.22, -0.24], [0.0, 0.04]];
      for (const [ex, ey] of eyes) {
        const dx = u - ex;
        const dy = v - ey;
        const d = Math.hypot(dx, dy);
        if (d < 0.13) {
          const t = 1 - d / 0.13;
          r *= lerp(1, 0.28, t);
          g *= lerp(1, 0.25, t);
          b *= lerp(1, 0.25, t);
          bnx -= (dx / (d + 0.001)) * t * 0.55;
          bny -= (dy / (d + 0.001)) * t * 0.55;
        }
      }
      return shadePBR(r, g, b, bnx, bny, nz, 0.72, 0.16, 0.18);
    }

    if (id === 'pineapple') {
      // 3D diamond pyramidal pineapple scales (rotated grid!)
      const gu = (u + v) * 5.2;
      const gv = (u - v) * 5.2;
      const fu = gu - Math.floor(gu) - 0.5;
      const fv = gv - Math.floor(gv) - 0.5;
      const distEdge = 0.5 - Math.max(Math.abs(fu), Math.abs(fv));
      const pyramid = clamp(distEdge * 2.4, 0, 1);

      // Normal tilt per diamond scale facet!
      const bnx = nx + (fu - fv) * 0.65;
      const bny = ny + (fu + fv) * 0.65;

      // Deep brown-orange crevices grading to golden-yellow scale centers & pale bract tip
      let r = lerp(115, 248, pyramid);
      let g = lerp(52, 178, pyramid);
      let b = lerp(12, 28, pyramid);
      if (pyramid > 0.78) {
        const tip = (pyramid - 0.78) / 0.22;
        r = lerp(r, 185, tip * 0.4);
        g = lerp(g, 135, tip * 0.4);
      }
      return shadePBR(r, g, b, bnx, bny, nz, 0.36, 0.44, 0.34);
    }

    if (id === 'strawberry') {
      // Rich ruby berry with real 3D sunken dimples around golden achenes!
      let r = 214 + fbm(u * 6, v * 6, 3) * 26;
      let g = 16 + Math.max(0, -v - 0.3) * 28;
      let b = 38;
      let bnx = nx;
      let bny = ny;
      let spec = 0.78;

      for (let i = 0; i < STRAWBERRY_SEEDS.length; i++) {
        const s = STRAWBERRY_SEEDS[i];
        const dx = u - s.x;
        const dy = (v - s.y) * 0.82;
        const d = Math.hypot(dx, dy);
        if (d < 0.042) {
          // Golden-olive strawberry seed sitting inside the pit!
          return shadePBR(245, 208, 92, nx + dx * 8, ny + dy * 8, nz, 0.25, 0.55, 0.3);
        } else if (d < 0.115) {
          // Sunken 3D dimple lip catching wet specular highlights!
          const rim = Math.sin(((d - 0.042) / 0.073) * Math.PI);
          bnx -= (dx / d) * rim * 0.62;
          bny -= (dy / d) * rim * 0.62;
          r *= 1 - (1 - (d - 0.042) / 0.073) * 0.22;
        }
      }
      return shadePBR(r, g, b, bnx, bny, nz, 0.14, spec, 0.44);
    }

    if (id === 'dragonfruit') {
      // Vibrant hot-magenta pitaya skin with overlapping 3D sculpted scale ribs
      const scaleWave = Math.sin(u * 8) * Math.cos(v * 7);
      const tex = fbm(u * 8, v * 8, 3);
      const r = 226 + tex * 25;
      const g = 20 + Math.max(0, scaleWave) * 35;
      const b = 108 + tex * 24;
      return shadePBR(r, g, b, nx + scaleWave * 0.18, ny, nz, 0.25, 0.58, 0.38);
    }

    if (id === 'pomegranate') {
      // Burnished Imperial ruby-garnet leathery skin with 24k golden shimmer flecks
      const leather = voronoi(u * 24, v * 24);
      const mottle = fbm(u * 5, v * 5, 3);
      let r = 178 + mottle * 62;
      let g = 16 + mottle * 34;
      let b = 52 + mottle * 20;
      // Subtle royal gold-dust shimmer on high points
      if (leather.d1 < 0.12 && mottle > 0.52) {
        r = lerp(r, 255, 0.55);
        g = lerp(g, 210, 0.55);
        b = lerp(b, 95, 0.45);
      }
      const bx = (leather.d1 - 0.25) * 0.25;
      return shadePBR(r, g, b, nx + bx, ny - bx, nz, 0.2, 0.78, 0.38);
    }

    return shadePBR(220, 60, 60, nx, ny, nz);
  }

  /* ------------------------------------------------------------------------
     INTERIOR WET CROSS-SECTION EVALUATOR FOR SLICED 3D HALVES
     ------------------------------------------------------------------------ */
  function evalFruitFlesh(id, px, py, radNorm, angle) {
    // Wet micro-bump normal on cut plane so studio light glistens realistically
    const wetNoise = fbm(px * 14, py * 14, 3);
    let nx = (wetNoise - 0.5) * 0.22;
    let ny = -0.28 + (fbm(px * 14 + 3, py * 14 + 3, 3) - 0.5) * 0.22;
    const nz = 0.94;

    if (id === 'watermelon') {
      if (radNorm > 0.92) return shadePBR(24, 96, 38, nx, ny, nz, 0.25, 0.5);
      if (radNorm > 0.83) {
        const t = (radNorm - 0.83) / 0.09;
        return shadePBR(lerp(242, 130, t), lerp(248, 205, t), lerp(225, 115, t), nx, ny, nz, 0.22, 0.55);
      }
      // Granular ruby-crimson sugar-crystal flesh + embedded glossy seeds!
      const gran = fbm(px * 22, py * 22, 4);
      let r = 224 + gran * 32 - radNorm * 14;
      let g = 24 + gran * 22;
      let b = 46 + gran * 18;

      // Ring of teardrop seeds in wet pockets
      for (let s = 0; s < 10; s++) {
        const sa = (s / 10) * Math.PI * 2 + 0.3;
        const sr = s % 2 === 0 ? 0.54 : 0.38;
        const sx = Math.cos(sa) * sr;
        const sy = Math.sin(sa) * sr;
        // Rotate into local seed frame
        const dx = px - sx;
        const dy = py - sy;
        const ca = Math.cos(-sa), sna = Math.sin(-sa);
        const lx = dx * ca - dy * sna;
        const ly = dx * sna + dy * ca;
        const seedDist = Math.hypot(lx * 0.85, ly * 1.45);
        if (seedDist < 0.052) {
          return shadePBR(28, 16, 10, lx * 10, ly * 10 - 0.2, 0.9, 0.12, 0.88, 0.1);
        } else if (seedDist < 0.075) {
          r *= 0.76; g *= 0.72; b *= 0.72; // Wet dark seed pocket
        }
      }
      return shadePBR(r, g, b, nx, ny, nz, 0.16, 0.72, 0.4);
    }

    if (id === 'orange') {
      if (radNorm > 0.91) return shadePBR(245, 118, 12, nx, ny, nz, 0.24, 0.6);
      if (radNorm > 0.83 || radNorm < 0.11) return shadePBR(255, 248, 228, nx, ny, nz, 0.35, 0.35);

      // 10 citrus segments separated by creamy white radial membranes
      const segAngle = ((angle + Math.PI) / (Math.PI * 2)) * 10;
      const segFrac = Math.abs(segAngle - Math.round(segAngle));
      if (segFrac < 0.048) {
        return shadePBR(255, 246, 222, nx, ny, nz, 0.3, 0.4);
      }
      // Translucent glistening citrus juice vesicles!
      const ves = voronoi(px * 26, py * 26);
      const cellGlow = smoothstep(0, 0.35, ves.edge);
      const r = 255;
      const g = 142 + cellGlow * 42;
      const b = 18 + cellGlow * 22;
      return shadePBR(r, g, b, nx + (ves.d1 - 0.2) * 0.5, ny, nz, 0.12, 0.88, 0.48);
    }

    if (id === 'apple') {
      if (radNorm > 0.93) return shadePBR(195, 18, 36, nx, ny, nz, 0.2, 0.7);
      const grain = fbm(px * 12, py * 12, 3);
      let r = 253 - radNorm * 8 + grain * 6;
      let g = 242 - radNorm * 12 + grain * 6;
      let b = 204 - radNorm * 16;

      // Subtle apple core outline & 2 glossy dark seeds
      if (Math.abs(radNorm - 0.32) < 0.02) {
        r -= 18; g -= 22; b -= 28;
      }
      for (const side of [-1, 1]) {
        const dx = (px - side * 0.13) * 1.3;
        const dy = py * 0.85;
        if (Math.hypot(dx, dy) < 0.065) {
          return shadePBR(58, 30, 14, dx * 8, dy * 8 - 0.2, 0.9, 0.15, 0.82, 0.15);
        }
      }
      return shadePBR(r, g, b, nx, ny, nz, 0.22, 0.58, 0.38);
    }

    if (id === 'kiwi') {
      if (radNorm > 0.91) return shadePBR(124, 86, 48, nx, ny, nz, 0.7, 0.15);
      // Soft creamy-ivory starburst core
      const starCore = 0.23 + Math.sin(angle * 14) * 0.035;
      if (radNorm < starCore) {
        return shadePBR(246, 250, 224, nx, ny, nz, 0.25, 0.55, 0.4);
      }
      // Translucent emerald green flesh with fine radial rays
      const rays = Math.sin(angle * 42) * 0.5 + 0.5;
      let r = 104 + rays * 34;
      let g = 216 + rays * 28 - radNorm * 22;
      let b = 36 + rays * 18;

      // Tiny black kiwi seeds along inner ring
      if (radNorm > 0.33 && radNorm < 0.56) {
        const sCell = voronoi(Math.cos(angle) * radNorm * 16, Math.sin(angle) * radNorm * 16);
        if (sCell.d1 < 0.16) {
          return shadePBR(18, 16, 16, nx, ny, nz, 0.12, 0.9, 0.1);
        }
      }
      return shadePBR(r, g, b, nx, ny, nz, 0.12, 0.85, 0.48);
    }

    if (id === 'coconut') {
      if (radNorm > 0.85) return shadePBR(78, 46, 24, nx, ny, nz, 0.7, 0.18);
      if (radNorm > 0.48) {
        // Thick pure snowy-white coconut meat
        const meat = fbm(px * 10, py * 10, 2) * 8;
        return shadePBR(248 + meat, 250 + meat, 252 + meat, nx, ny, nz, 0.24, 0.58, 0.45);
      }
      // Shaded hollow inner coconut water cavity!
      const cavDepth = radNorm / 0.48;
      return shadePBR(192 * cavDepth + 40, 202 * cavDepth + 42, 212 * cavDepth + 48, -px * 1.4, -py * 1.4, 0.7, 0.18, 0.75, 0.3);
    }

    if (id === 'pineapple') {
      if (radNorm > 0.91) return shadePBR(195, 112, 16, nx, ny, nz, 0.4, 0.35);
      const rays = Math.sin(angle * 32) * 0.5 + 0.5;
      const isCore = radNorm < 0.24;
      const r = isCore ? 255 : 252;
      const g = isCore ? 234 : 206 + rays * 22;
      const b = isCore ? 132 : 52 + rays * 24;
      return shadePBR(r, g, b, nx, ny, nz, 0.18, 0.74, 0.44);
    }

    if (id === 'strawberry') {
      // Ruby outer ring grading to rose-white vascular heart
      const heart = smoothstep(0.12, 0.52, radNorm);
      const rays = Math.sin(angle * 18) * 0.08;
      const r = lerp(255, 224, clamp(heart + rays, 0, 1));
      const g = lerp(228, 22, clamp(heart + rays, 0, 1));
      const b = lerp(232, 48, clamp(heart + rays, 0, 1));
      return shadePBR(r, g, b, nx, ny, nz, 0.15, 0.78, 0.44);
    }

    if (id === 'dragonfruit') {
      if (radNorm > 0.87) return shadePBR(228, 20, 108, nx, ny, nz, 0.22, 0.6);
      // Translucent white pitaya pulp speckled with crisp black sesame seeds
      const seeds = voronoi(px * 22, py * 22);
      if (seeds.d1 < 0.13) {
        return shadePBR(20, 20, 22, nx, ny, nz, 0.14, 0.85, 0.1);
      }
      return shadePBR(246, 246, 250, nx, ny, nz, 0.2, 0.65, 0.42);
    }

    if (id === 'pomegranate') {
      if (radNorm > 0.88) return shadePBR(172, 16, 52, nx, ny, nz, 0.25, 0.55);
      // Creamy pith chamber walls + clusters of glistening 3D ruby-garnet jewel arils!
      const chamber = Math.abs(Math.sin(angle * 3 + fbm(px * 3, py * 3, 2)));
      if (chamber < 0.09 || radNorm < 0.1) {
        return shadePBR(252, 236, 198, nx, ny, nz, 0.35, 0.35);
      }
      const aril = voronoi(px * 15, py * 15);
      if (aril.edge < 0.05) {
        return shadePBR(248, 225, 185, nx, ny, nz, 0.35, 0.3);
      }
      const ax = (0.25 - aril.d1) * 1.4;
      return shadePBR(212, 12, 62, nx + ax, ny - ax, nz, 0.08, 0.96, 0.45);
    }

    // Bananas & Elemental Bananas
    const def = FRUITS[id];
    const hex = def.fleshColor;
    const cr = parseInt(hex.slice(1, 3), 16);
    const cg = parseInt(hex.slice(3, 5), 16);
    const cb = parseInt(hex.slice(5, 7), 16);
    return shadePBR(cr, cg, cb, nx, ny, nz, 0.22, 0.62, 0.4);
  }

  /* ------------------------------------------------------------------------
     ORGANIC 3D SILHOUETTE & WHOLE FRUIT RAYCASTER
     ------------------------------------------------------------------------ */
  function evalSilhouetteRadius(id, ux, uy) {
    const theta = Math.atan2(uy, ux);
    if (id === 'watermelon') {
      // Slightly oval watermelon ellipsoid
      return 1 / Math.hypot(Math.cos(theta) / 1.04, Math.sin(theta) / 0.89);
    }
    if (id === 'apple') {
      // Authentic indented top stem cavity, wide upper cheeks, tapered blossom bottom!
      const topIndent = Math.exp(-((theta + Math.PI / 2) ** 2) / 0.14) * 0.22;
      const botIndent = Math.exp(-((theta - Math.PI / 2) ** 2) / 0.18) * 0.11;
      const taper = 1 - Math.max(0, Math.sin(theta)) * 0.11;
      return (0.98 - topIndent - botIndent) * taper;
    }
    if (id === 'strawberry') {
      // Heart-berry conical silhouette
      const ny = Math.sin(theta);
      const topCleft = Math.exp(-((theta + Math.PI / 2) ** 2) / 0.18) * 0.16;
      const cone = ny > 0 ? 1 - ny * 0.26 : 1 + Math.abs(ny) * 0.04;
      return (0.96 - topCleft) * cone / Math.hypot(Math.cos(theta) / 0.94, Math.sin(theta) / 1.04);
    }
    if (id === 'kiwi' || id === 'pineapple' || id === 'dragonfruit') {
      const rx = id === 'kiwi' ? 1.02 : 0.86;
      const ry = id === 'kiwi' ? 0.86 : 1.02;
      return 1 / Math.hypot(Math.cos(theta) / rx, Math.sin(theta) / ry);
    }
    if (id === 'coconut') {
      // Subtle 3-lobed organic husked coconut shape
      return 0.96 + Math.cos(theta * 3 - 0.5) * 0.035;
    }
    return 0.98;
  }

  function createOffscreen(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }

  // Photorealistic 3D Curved Faceted Banana Renderer
  function renderRealisticBanana(ctx, r, mode) {
    ctx.save();
    // Ambient drop shadow
    ctx.shadowColor = mode === 'freeze'
      ? 'rgba(72, 202, 228, 0.7)'
      : mode === 'frenzy'
        ? 'rgba(255, 115, 0, 0.75)'
        : mode === 'double'
          ? 'rgba(199, 125, 255, 0.75)'
          : 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = mode === 'normal' ? 14 : 24;
    ctx.shadowOffsetY = mode === 'normal' ? 7 : 0;

    const pal = mode === 'freeze'
      ? { dark: '#023e8a', mid: '#00b4d8', bright: '#caf0f8', ridge: '#ffffff', tip: '#03045e' }
      : mode === 'frenzy'
        ? { dark: '#9d0208', mid: '#f48c06', bright: '#ffea00', ridge: '#fff3b0', tip: '#370617' }
        : mode === 'double'
          ? { dark: '#3c096c', mid: '#9d4edd', bright: '#f3d5ff', ridge: '#fae5a5', tip: '#240046' }
          : { dark: '#b57c00', mid: '#f4c414', bright: '#fff185', ridge: '#fffbe0', tip: '#3d2510' };

    // Outer banana crescent silhouette
    ctx.beginPath();
    ctx.moveTo(-r * 0.96, -r * 0.44);
    ctx.bezierCurveTo(-r * 0.42, r * 0.98, r * 0.48, r * 0.94, r * 0.98, -r * 0.34);
    ctx.bezierCurveTo(r * 0.52, r * 0.34, -r * 0.42, r * 0.38, -r * 0.96, -r * 0.44);
    ctx.closePath();

    const bodyGrad = ctx.createLinearGradient(0, -r * 0.3, 0, r * 0.85);
    bodyGrad.addColorStop(0, pal.bright);
    bodyGrad.addColorStop(0.45, pal.mid);
    bodyGrad.addColorStop(1, pal.dark);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.restore();

    // Upper sunlit facet plane (authentic Cavendish banana longitudinal ridge!)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-r * 0.92, -r * 0.4);
    ctx.bezierCurveTo(-r * 0.4, r * 0.56, r * 0.46, r * 0.54, r * 0.94, -r * 0.31);
    ctx.bezierCurveTo(r * 0.48, r * 0.32, -r * 0.4, r * 0.35, -r * 0.92, -r * 0.4);
    ctx.closePath();
    const facetGrad = ctx.createLinearGradient(-r, -r * 0.2, r, r * 0.5);
    facetGrad.addColorStop(0, mode === 'normal' ? '#c5d82e' : pal.mid); // Hint of natural lime near stem neck!
    facetGrad.addColorStop(0.28, pal.bright);
    facetGrad.addColorStop(0.85, pal.mid);
    facetGrad.addColorStop(1, pal.dark);
    ctx.fillStyle = facetGrad;
    ctx.fill();

    // Crisp banana ridge highlight line
    ctx.strokeStyle = pal.ridge;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.78, -r * 0.16);
    ctx.bezierCurveTo(-r * 0.3, r * 0.48, r * 0.35, r * 0.46, r * 0.8, -r * 0.12);
    ctx.stroke();

    // Subtle organic ripening sugar speckles on normal banana
    if (mode === 'normal') {
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = '#5e380d';
      [[-0.25, 0.28, 1.4], [0.12, 0.36, 1.8], [0.35, 0.24, 1.2], [-0.05, 0.42, 1.1], [0.48, 0.12, 1.5]].forEach(([sx, sy, sr]) => {
        ctx.beginPath();
        ctx.arc(sx * r, sy * r, sr, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Woody fibrous stem & dark blossom end
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pal.tip;
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.92, -r * 0.4);
    ctx.lineTo(-r * 1.04, -r * 0.58);
    ctx.stroke();

    ctx.fillStyle = pal.tip;
    ctx.beginPath();
    ctx.arc(r * 0.96, -r * 0.33, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function renderBotanicalCrowns(ctx, id, r) {
    if (id === 'apple') {
      // Curved 3D shaded woody stem emerging from apple top cavity + veined glossy leaf
      ctx.save();
      const sg = ctx.createLinearGradient(-4, -r * 1.25, 8, -r * 0.72);
      sg.addColorStop(0, '#8d5b3c');
      sg.addColorStop(1, '#2b1608');
      ctx.strokeStyle = sg;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.74);
      ctx.quadraticCurveTo(2, -r * 1.08, 10, -r * 1.22);
      ctx.stroke();

      // Veined 3D leaf
      ctx.translate(14, -r * 0.98);
      ctx.rotate(-0.32);
      const lg = ctx.createLinearGradient(-14, -6, 14, 6);
      lg.addColorStop(0, '#70e000');
      lg.addColorStop(0.55, '#38b000');
      lg.addColorStop(1, '#134611');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      ctx.quadraticCurveTo(0, -9, 14, 0);
      ctx.quadraticCurveTo(0, 9, -13, 0);
      ctx.fill();

      ctx.strokeStyle = 'rgba(220, 255, 180, 0.7)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(12, 0);
      ctx.stroke();
      ctx.restore();
    } else if (id === 'orange') {
      // Realistic 5-point green citrus calyx button at top pole
      ctx.save();
      ctx.translate(0, -r * 0.84);
      ctx.fillStyle = '#2d6a4f';
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI * 2) / 5);
        ctx.beginPath();
        ctx.ellipse(0, -3.5, 2.4, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#95d5b2';
      ctx.beginPath();
      ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (id === 'strawberry') {
      // Multi-layered 3D shaded green calyx sepal crown + tiny stem
      ctx.save();
      ctx.translate(0, -r * 0.82);
      ctx.strokeStyle = '#386641';
      ctx.lineWidth = 3.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.quadraticCurveTo(2, -11, 6, -14);
      ctx.stroke();

      const sepals = [-1.05, -0.55, 0, 0.55, 1.05];
      sepals.forEach((ang, idx) => {
        ctx.save();
        ctx.rotate(ang);
        const lg = ctx.createLinearGradient(0, -3, 0, 14);
        lg.addColorStop(0, '#80ed99');
        lg.addColorStop(0.5, '#38b000');
        lg.addColorStop(1, '#1b4332');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(-5, 0);
        ctx.quadraticCurveTo(0, 14 + (idx % 2) * 3, 0, 15);
        ctx.quadraticCurveTo(4, 7, 5, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      });
      ctx.restore();
    } else if (id === 'pineapple') {
      // Lush multi-tiered 3D rosette of curved spiny pineapple crown leaves
      ctx.save();
      ctx.translate(0, -r * 0.88);
      const fronds = [
        [-22, -12, -32, -26, -6, 0, '#1b4332', '#40916c'],
        [22, -12, 32, -26, 6, 0, '#1b4332', '#40916c'],
        [-14, -22, -22, -40, -3, 2, '#2d6a4f', '#52b788'],
        [14, -22, 22, -40, 3, 2, '#2d6a4f', '#52b788'],
        [-6, -28, -9, -48, 4, 2, '#2d6a4f', '#74c69d'],
        [6, -28, 8, -46, -4, 2, '#2d6a4f', '#74c69d'],
        [0, -34, 0, -54, 5, 3, '#40916c', '#95d5b2']
      ];
      fronds.forEach(([cx, cy, tx, ty, bx, by, cDark, cLight]) => {
        const lg = ctx.createLinearGradient(0, 4, tx, ty);
        lg.addColorStop(0, cDark);
        lg.addColorStop(1, cLight);
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(-7, 4);
        ctx.quadraticCurveTo(cx, cy, tx, ty);
        ctx.quadraticCurveTo(bx, by - 12, 7, 4);
        ctx.closePath();
        ctx.fill();
      });
      ctx.restore();
    } else if (id === 'dragonfruit') {
      // Sculpted organic magenta-to-chartreuse curved pitaya bracts blended smoothly
      const scales = [
        [-r * 0.74, -8, -0.48], [r * 0.74, -8, 0.48],
        [-r * 0.62, 14, -0.36], [r * 0.62, 14, 0.36],
        [-7, -r * 0.9, -0.16], [7, -r * 0.9, 0.16], [0, -r * 0.98, 0]
      ];
      scales.forEach(([sx, sy, rot]) => {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(rot);
        const sg = ctx.createLinearGradient(0, 9, 0, -15);
        sg.addColorStop(0, 'rgba(216, 17, 89, 0.95)');
        sg.addColorStop(0.5, '#ff4d8d');
        sg.addColorStop(1, '#80ed99');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.moveTo(-6, 8);
        ctx.quadraticCurveTo(-4, -3, 0, -15);
        ctx.quadraticCurveTo(4, -3, 6, 8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      });
    } else if (id === 'pomegranate') {
      // Royal 3D flared ruby-gold pomegranate calyx crown
      ctx.save();
      ctx.translate(0, -r * 0.92);
      const pg = ctx.createLinearGradient(0, 6, 0, -18);
      pg.addColorStop(0, '#9e0b37');
      pg.addColorStop(0.6, '#d90429');
      pg.addColorStop(1, '#ffd166');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.moveTo(-13, 6);
      ctx.lineTo(-16, -13);
      ctx.lineTo(-7, -5);
      ctx.lineTo(0, -16);
      ctx.lineTo(7, -5);
      ctx.lineTo(16, -13);
      ctx.lineTo(13, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function renderWholeFruitSprite(id) {
    const def = FRUITS[id];
    const r = def.radius;
    const pad = 34;
    const logicalSize = (r + pad) * 2;
    const SCALE = 2;
    const pxSize = Math.round(logicalSize * SCALE);
    const canvas = createOffscreen(pxSize);
    const ctx = canvas.getContext('2d');

    if (id.includes('banana')) {
      ctx.save();
      ctx.scale(SCALE, SCALE);
      ctx.translate(logicalSize / 2, logicalSize / 2);
      const mode = id === 'freeze_banana' ? 'freeze' : id === 'frenzy_banana' ? 'frenzy' : id === 'double_banana' ? 'double' : 'normal';
      renderRealisticBanana(ctx, r * 1.12, mode);
      ctx.restore();
      return { canvas, size: logicalSize };
    }

    // Soft ambient contact shadow under 3D fruit
    ctx.save();
    ctx.scale(SCALE, SCALE);
    ctx.translate(logicalSize / 2, logicalSize / 2);
    if (id === 'pomegranate') {
      const aura = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.38);
      aura.addColorStop(0, 'rgba(255, 209, 102, 0.48)');
      aura.addColorStop(0.6, 'rgba(201, 24, 74, 0.22)');
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.38, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const sh = ctx.createRadialGradient(4, 8, r * 0.2, 4, 8, r * 1.12);
      sh.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
      sh.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sh;
      ctx.beginPath();
      ctx.arc(4, 8, r * 1.12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Per-pixel 3D Raycast PBR Fruit Sphere / Organic Mesh
    const img = ctx.getImageData(0, 0, pxSize, pxSize);
    const data = img.data;
    const center = pxSize / 2;
    const radPx = r * SCALE;
    const yOffset = (id === 'pineapple' ? 6 : id === 'apple' ? 3 : 0) * SCALE;

    const minX = Math.max(0, Math.floor(center - radPx * 1.15));
    const maxX = Math.min(pxSize - 1, Math.ceil(center + radPx * 1.15));
    const minY = Math.max(0, Math.floor(center + yOffset - radPx * 1.15));
    const maxY = Math.min(pxSize - 1, Math.ceil(center + yOffset + radPx * 1.15));

    for (let py = minY; py <= maxY; py++) {
      const uy = (py - (center + yOffset)) / radPx;
      for (let px = minX; px <= maxX; px++) {
        const ux = (px - center) / radPx;
        const dist = Math.hypot(ux, uy);
        if (dist > 1.12) continue;

        const maxR = evalSilhouetteRadius(id, ux, uy);
        if (dist > maxR + 0.025) continue;

        // Smooth sub-pixel anti-aliased edge coverage
        const edgeAlpha = clamp((maxR + 0.015 - dist) / 0.03, 0, 1);
        const normU = ux / maxR;
        const normV = uy / maxR;
        const rSq = Math.min(0.998, normU * normU + normV * normV);
        const nz = Math.sqrt(1 - rSq);

        // Compute organic 3D surface normal including apple/strawberry shape curvature
        let nx = normU;
        let ny = normV;
        if (id === 'apple' && normV < -0.45 && Math.abs(normU) < 0.42) {
          // 3D funnel normal bending inward toward the apple stem cavity!
          nx -= normU * 1.1;
          ny += 0.35;
        }

        const [cr, cg, cb] = evalFruitSkin(id, normU, normV, nx, ny, nz);

        const idx = (py * pxSize + px) * 4;
        const bgA = data[idx + 3] / 255;
        const outA = edgeAlpha + bgA * (1 - edgeAlpha);
        if (outA > 0) {
          data[idx]     = (cr * edgeAlpha + data[idx] * bgA * (1 - edgeAlpha)) / outA;
          data[idx + 1] = (cg * edgeAlpha + data[idx + 1] * bgA * (1 - edgeAlpha)) / outA;
          data[idx + 2] = (cb * edgeAlpha + data[idx + 2] * bgA * (1 - edgeAlpha)) / outA;
          data[idx + 3] = outA * 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // Botanical 3D crowns, stems, leaves & kiwi fuzzy rim hairs
    ctx.save();
    ctx.scale(SCALE, SCALE);
    ctx.translate(logicalSize / 2, logicalSize / 2 + yOffset / SCALE);

    if (id === 'kiwi') {
      // Fine fuzzy golden-brown organic hairs around silhouette & surface
      ctx.strokeStyle = 'rgba(168, 122, 76, 0.42)';
      ctx.lineWidth = 1.1;
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const rx = r * 1.01 * Math.cos(a);
        const ry = r * 0.85 * Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(rx * 0.96, ry * 0.96);
        ctx.lineTo(rx * 1.05, ry * 1.05);
        ctx.stroke();
      }
    } else {
      renderBotanicalCrowns(ctx, id, r);
    }

    ctx.restore();
    return { canvas, size: logicalSize };
  }

  /* ------------------------------------------------------------------------
     OBLIQUE 3D VOLUMETRIC SLICED HALF-FRUIT SPRITE RENDERER
     Shows BOTH curved 3D outer rind dome AND tilted wet 3D cross-section face!
     ------------------------------------------------------------------------ */
  function renderHalfFruitSprite(id) {
    const def = FRUITS[id];
    const r = def.radius;
    const pad = 20;
    const logicalSize = (r + pad) * 2;
    const SCALE = 2;
    const pxSize = Math.round(logicalSize * SCALE);
    const canvas = createOffscreen(pxSize);
    const ctx = canvas.getContext('2d');

    // Authentic 3D curved half-banana segment with creamy oval interior cut face!
    if (id.includes('banana')) {
      ctx.save();
      ctx.scale(SCALE, SCALE);
      ctx.translate(logicalSize / 2, logicalSize / 2);
      const pg = ctx.createLinearGradient(-r * 0.4, 0, r * 0.6, r * 0.7);
      pg.addColorStop(0, def.fleshColor);
      pg.addColorStop(0.45, def.juiceColor);
      pg.addColorStop(1, def.rindColor);
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.moveTo(-r * 0.25, -4);
      ctx.quadraticCurveTo(r * 0.42, r * 0.85, r * 0.92, 4);
      ctx.quadraticCurveTo(r * 0.45, r * 0.35, 0, 10);
      ctx.closePath();
      ctx.fill();

      // Stem tip
      ctx.fillStyle = '#3d2510';
      ctx.beginPath();
      ctx.arc(r * 0.92, 4, 3.8, 0, Math.PI * 2);
      ctx.fill();

      // Tilted oval creamy banana flesh cut cross-section
      ctx.fillStyle = def.rindColor;
      ctx.beginPath();
      ctx.ellipse(-r * 0.1, 4, r * 0.25, r * 0.19, -0.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = def.fleshColor;
      ctx.beginPath();
      ctx.ellipse(-r * 0.1, 4, r * 0.21, r * 0.15, -0.3, 0, Math.PI * 2);
      ctx.fill();

      // Three subtle natural banana seed-carpel dots in center of slice
      ctx.fillStyle = def.seedColor;
      [[-3, 3], [1, 2], [-1, 6]].forEach(([dx, dy]) => {
        ctx.beginPath();
        ctx.arc(-r * 0.1 + dx, dy, 1.2, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
      return { canvas, size: logicalSize };
    }

    const img = ctx.getImageData(0, 0, pxSize, pxSize);
    const data = img.data;
    const center = pxSize / 2;
    const radPx = r * SCALE;
    const cutTilt = 0.56; // Elliptical foreshortening of flat 3D cut face!

    for (let py = 0; py < pxSize; py++) {
      const uy = (py - center) / radPx; // Cut edge sits along X-axis, curved dome extends to +Y
      if (uy < -cutTilt - 0.05 || uy > 1.05) continue;

      for (let px = 0; px < pxSize; px++) {
        const ux = (px - center) / radPx;
        if (Math.abs(ux) > 1.05) continue;

        // 1. Check tilted elliptical wet cut face: ux^2 + (uy / cutTilt)^2 <= 1
        const fy = uy / cutTilt;
        const cutRad = Math.hypot(ux, fy);

        // 2. Check curved 3D back rind hemisphere (uy >= 0 && ux^2 + uy^2 <= 1)
        const domeRad = Math.hypot(ux, uy);
        const inCutFace = cutRad <= 1.015;
        const inBackDome = uy >= 0 && domeRad <= 1.015;

        if (!inCutFace && !inBackDome) continue;

        let cr, cg, cb, alpha;

        if (cutRad <= 1.0) {
          // Wet freshly-sliced interior cross-section!
          const ang = Math.atan2(fy, ux);
          [cr, cg, cb] = evalFruitFlesh(id, ux, fy, cutRad, ang);
          alpha = clamp((1.015 - cutRad) / 0.025, 0, 1);

          // Blend smoothly onto outer dome if near cut rim
          if (cutRad > 0.96 && inBackDome && domeRad <= 1.0) {
            const nz = Math.sqrt(Math.max(0.01, 1 - domeRad * domeRad));
            const [dr, dg, db] = evalFruitSkin(id, ux, uy, ux, uy, nz);
            const t = (cutRad - 0.96) / 0.04;
            cr = lerp(cr, dr, t);
            cg = lerp(cg, dg, t);
            cb = lerp(cb, db, t);
            alpha = Math.max(alpha, clamp((1.015 - domeRad) / 0.025, 0, 1));
          }
        } else if (inBackDome) {
          // Curved 3D outer rind wrapping behind the tilted cut plane!
          const clampedR = Math.min(0.998, domeRad);
          const nz = Math.sqrt(1 - clampedR * clampedR);
          [cr, cg, cb] = evalFruitSkin(id, ux, uy, ux, uy, nz);
          alpha = clamp((1.015 - domeRad) / 0.025, 0, 1);
        } else {
          continue;
        }

        const idx = (py * pxSize + px) * 4;
        data[idx] = cr;
        data[idx + 1] = cg;
        data[idx + 2] = cb;
        data[idx + 3] = alpha * 255;
      }
    }

    ctx.putImageData(img, 0, 0);
    return { canvas, size: logicalSize };
  }

  /* ------------------------------------------------------------------------
     LUXURY SHOGUN DAMASCUS IRON & 24K BRASS BOMB RENDERER
     ------------------------------------------------------------------------ */
  function renderBombSprite() {
    const r = 40;
    const pad = 30;
    const logicalSize = (r + pad) * 2;
    const SCALE = 2;
    const pxSize = Math.round(logicalSize * SCALE);
    const canvas = createOffscreen(pxSize);
    const ctx = canvas.getContext('2d');

    // Per-pixel brushed dark Damascus cast-iron sphere
    const img = ctx.getImageData(0, 0, pxSize, pxSize);
    const data = img.data;
    const center = pxSize / 2;
    const radPx = r * SCALE;

    for (let py = 0; py < pxSize; py++) {
      const uy = (py - center) / radPx;
      for (let px = 0; px < pxSize; px++) {
        const ux = (px - center) / radPx;
        const d = Math.hypot(ux, uy);
        if (d > 1.02) continue;

        const alpha = clamp((1.015 - d) / 0.025, 0, 1);
        const rSq = Math.min(0.998, ux * ux + uy * uy);
        const nz = Math.sqrt(1 - rSq);

        // Brushed metallic Damascus micro-grain
        const metal = fbm(ux * 16, uy * 16, 4);
        const base = 26 + metal * 22;
        const [cr, cg, cb] = shadePBR(base, base + 2, base + 6, ux + (metal - 0.5) * 0.14, uy, nz, 0.22, 0.85, 0.08);

        const idx = (py * pxSize + px) * 4;
        data[idx] = cr;
        data[idx + 1] = cg;
        data[idx + 2] = cb;
        data[idx + 3] = alpha * 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Antique 24k Gold & Crimson Shogun Danger Seal + Riveted Brass Collar & Hemp Fuse
    ctx.save();
    ctx.scale(SCALE, SCALE);
    ctx.translate(logicalSize / 2, logicalSize / 2);

    // Gold ring crest on bomb face
    ctx.strokeStyle = 'rgba(229, 184, 75, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.stroke();

    // Glowing crimson danger cross inside gold seal
    ctx.save();
    ctx.strokeStyle = '#ff2a4b';
    ctx.shadowColor = '#ff2a4b';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    const s = 10.5;
    ctx.beginPath();
    ctx.moveTo(-s, -s); ctx.lineTo(s, s);
    ctx.moveTo(s, -s); ctx.lineTo(-s, s);
    ctx.stroke();
    ctx.restore();

    // Riveted antique brass fuse collar + twisted hemp rope cord
    ctx.rotate(0.45);
    const bg = ctx.createLinearGradient(-11, -r - 8, 11, -r + 2);
    bg.addColorStop(0, '#fae5a5');
    bg.addColorStop(0.5, '#b07d2b');
    bg.addColorStop(1, '#4a300a');
    ctx.fillStyle = bg;
    ctx.strokeStyle = '#261704';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-10, -r - 7, 20, 11, 3);
    ctx.fill();
    ctx.stroke();

    // Twisted hemp fuse
    ctx.strokeStyle = '#c89f65';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -r - 7);
    ctx.quadraticCurveTo(8, -r - 22, 18, -r - 18);
    ctx.stroke();

    ctx.restore();
    return { canvas, size: logicalSize, radius: r };
  }

  const SPRITE_CACHE = new Map();

  function getWholeSprite(id) {
    const key = 'whole_pbr_' + id;
    if (!SPRITE_CACHE.has(key)) {
      SPRITE_CACHE.set(key, id === 'bomb' ? renderBombSprite() : renderWholeFruitSprite(id));
    }
    return SPRITE_CACHE.get(key);
  }

  function getHalfSprite(id) {
    const key = 'half_pbr_' + id;
    if (!SPRITE_CACHE.has(key)) {
      SPRITE_CACHE.set(key, renderHalfFruitSprite(id));
    }
    return SPRITE_CACHE.get(key);
  }

  /* ========================================================================
     DARK POKI FRUIT-NINJA STYLE DOJO WOOD WALL RENDERER
     Clean, dark, high-contrast weathered dojo planks with deep vignette,
     subtle wood-burned sensei watermark, iron plank rivets & katana scars.
     ======================================================================== */

  function drawKatanaScar(ctx, x, y, len, angle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Deep dark groove cut into the wood
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-len / 2, 0);
    ctx.quadraticCurveTo(0, 1.5, len / 2, 0);
    ctx.stroke();

    // Subtle bottom wood-splinter rim highlight
    ctx.strokeStyle = 'rgba(255, 210, 160, 0.08)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-len * 0.44, 2);
    ctx.quadraticCurveTo(0, 3.2, len * 0.44, 1.8);
    ctx.stroke();
    ctx.restore();
  }

  function buildDojoBackground(width, height, dojoId) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, width);
    c.height = Math.max(1, height);
    const ctx = c.getContext('2d');

    // 1. Synthesize deep, dark weathered wide wooden planks (Poki Fruit Ninja style)
    const plankH = 110;
    const tileW = 420;
    const tileH = plankH * 3;
    const tile = document.createElement('canvas');
    tile.width = tileW;
    tile.height = tileH;
    const tCtx = tile.getContext('2d');
    const tImg = tCtx.createImageData(tileW, tileH);
    const td = tImg.data;

    for (let y = 0; y < tileH; y++) {
      const plankIdx = Math.floor(y / plankH);
      const localY = y % plankH;
      const seamDist = Math.min(localY, plankH - localY);

      for (let x = 0; x < tileW; x++) {
        // Stretched horizontal organic wood fibers + subtle knots
        const n1 = fbm((x + plankIdx * 137) * 0.014, (y + plankIdx * 53) * 0.09, 4);
        const fibers = Math.sin((y * 0.19 + n1 * 7.2) * Math.PI) * 0.5 + 0.5;
        const fine = fbm(x * 0.15, y * 0.04, 2);
        const grain = fibers * 0.62 + fine * 0.38;

        // Vertical board joint every 420px staggered per plank row
        const jointX = (x + plankIdx * 175) % tileW;
        const jointDist = Math.min(jointX, tileW - jointX);

        let r, g, b;
        if (dojoId === 'bamboo') {
          // Midnight dark slate-ebony wood
          r = 11 + grain * 13 + (plankIdx % 2) * 2;
          g = 15 + grain * 18 + (plankIdx % 2) * 3;
          b = 22 + grain * 25 + (plankIdx % 2) * 4;
        } else if (dojoId === 'shogun') {
          // Dark charred black-crimson sensei wood
          r = 22 + grain * 25 + (plankIdx % 2) * 4;
          g = 6 + grain * 7;
          b = 9 + grain * 10;
        } else if (dojoId === 'cyber') {
          // Pitch-dark carbon obsidian planks
          r = 11 + grain * 11;
          g = 10 + grain * 10;
          b = 17 + grain * 16;
        } else {
          // Default ('cedar'): Iconic Poki Fruit Ninja Dark Espresso / Charcoal-Walnut Wood!
          r = 22 + grain * 24 + (plankIdx % 2) * 4;
          g = 12 + grain * 13 + (plankIdx % 2) * 2;
          b = 6 + grain * 7;
        }

        // Deep black gap between planks
        if (seamDist < 2.6 || jointDist < 1.8) {
          if (dojoId === 'cyber' && localY === 0) {
            r = 0; g = 155; b = 145; // Subtle dark cyan neon crevice
          } else {
            r *= 0.16; g *= 0.16; b *= 0.16;
          }
        } else if (localY < 4.5) {
          // Subtle top wood bevel highlight
          r *= 1.22; g *= 1.22; b *= 1.22;
        } else if (localY > plankH - 5) {
          r *= 0.7; g *= 0.7; b *= 0.7;
        }

        const idx = (y * tileW + x) * 4;
        td[idx] = clamp(r, 0, 255);
        td[idx + 1] = clamp(g, 0, 255);
        td[idx + 2] = clamp(b, 0, 255);
        td[idx + 3] = 255;
      }
    }
    tCtx.putImageData(tImg, 0, 0);

    // Render slightly angled (-1.5 deg) or clean wide dark board wall so it feels organic & handcrafted
    ctx.save();
    ctx.fillStyle = '#070402';
    ctx.fillRect(0, 0, width, height);
    const pat = ctx.createPattern(tile, 'repeat');
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // 2. Subtle dark iron rivets near board joints (authentic dojo wall detail)
    ctx.save();
    for (let py = plankH * 0.5; py < height; py += plankH) {
      const row = Math.floor(py / plankH);
      for (let px = (row * 175) % tileW; px < width; px += tileW) {
        for (const offset of [-14, 14]) {
          const rx = px + offset;
          if (rx < 20 || rx > width - 20) continue;
          ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
          ctx.beginPath();
          ctx.arc(rx, py + 1.5, 4.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = dojoId === 'cyber' ? '#1c2536' : '#1f1612';
          ctx.beginPath();
          ctx.arc(rx, py, 3.6, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
          ctx.beginPath();
          ctx.arc(rx - 1, py - 1, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();

    // 3. Subtle wood-burned Sensei Dojo Crest in center (very low contrast, burned into dark wood)
    ctx.save();
    ctx.translate(width / 2, height * 0.52);
    const emblemR = Math.min(width, height) * 0.21;
    ctx.strokeStyle = dojoId === 'cyber'
      ? 'rgba(0, 245, 212, 0.045)'
      : 'rgba(0, 0, 0, 0.34)';
    ctx.lineWidth = Math.max(8, emblemR * 0.085);
    ctx.beginPath();
    ctx.arc(0, 0, emblemR, 0.25, Math.PI * 1.82);
    ctx.stroke();

    // Wood-burned crossed katana silhouette inside dark brand
    ctx.lineWidth = Math.max(4, emblemR * 0.045);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-emblemR * 0.55, emblemR * 0.45);
    ctx.lineTo(emblemR * 0.55, -emblemR * 0.45);
    ctx.moveTo(emblemR * 0.55, emblemR * 0.45);
    ctx.lineTo(-emblemR * 0.55, -emblemR * 0.45);
    ctx.stroke();
    ctx.restore();

    // 4. Battle-worn old Katana Slash Nicks etched subtly into the dark planks
    drawKatanaScar(ctx, width * 0.24, height * 0.34, 135, -0.48);
    drawKatanaScar(ctx, width * 0.26, height * 0.37, 85, -0.44);
    drawKatanaScar(ctx, width * 0.76, height * 0.64, 155, 0.38);
    drawKatanaScar(ctx, width * 0.62, height * 0.26, 95, -0.68);
    drawKatanaScar(ctx, width * 0.35, height * 0.74, 110, 0.24);

    // Theme-specific subtle shadow cast (Moonlight bamboo leaf shadows at corners)
    if (dojoId === 'bamboo') {
      ctx.save();
      ctx.fillStyle = 'rgba(0, 4, 10, 0.48)';
      [[width * 0.08, height * 0.14, 0.4], [width * 0.92, height * 0.18, -0.45]].forEach(([bx, by, rot]) => {
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(rot);
        for (let i = 0; i < 7; i++) {
          ctx.beginPath();
          ctx.ellipse(i * 14 - 30, i * 18, 48, 8, (i % 2 ? 0.45 : -0.35), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });
      ctx.restore();
    }

    // 5. Dramatic Poki Fruit-Ninja Studio Spotlight + Deep Pitch-Dark Edge Vignette!
    // Keeps center subtly warm/moody while plunging corners & borders into deep dark shadow
    const theme = DOJOS.find((d) => d.id === dojoId) || DOJOS[0];
    const spot = ctx.createRadialGradient(
      width * 0.5, height * 0.5, Math.min(width, height) * 0.05,
      width * 0.5, height * 0.5, Math.max(width, height) * 0.7
    );
    spot.addColorStop(0, theme.glow);
    spot.addColorStop(0.45, 'rgba(0, 0, 0, 0.18)');
    spot.addColorStop(0.78, 'rgba(0, 0, 0, 0.58)');
    spot.addColorStop(1, 'rgba(0, 0, 0, 0.86)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, width, height);

    return c;
  }

  function pickWeightedFruitId() {
    const entries = Object.values(FRUITS).filter((f) => f.weight > 0);
    let total = 0;
    for (const e of entries) total += e.weight;
    let r = Math.random() * total;
    for (const e of entries) {
      r -= e.weight;
      if (r <= 0) return e.id;
    }
    return 'watermelon';
  }

  window.FruitAssets = {
    FRUITS,
    BLADES,
    DOJOS,
    getWholeSprite,
    getHalfSprite,
    buildDojoBackground,
    pickWeightedFruitId
  };
})();
