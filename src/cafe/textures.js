import * as THREE from "three";

// Procedural canvas textures for the miniature cafe: drawn once, small, no image downloads.
// A tiny seeded random keeps every device drawing the exact same grain.
export function seeded(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function canvas(size) {
  const el = document.createElement("canvas");
  el.width = el.height = size;
  return [el, el.getContext("2d")];
}

function finish(el, { repeat = [1, 1], color = true, anisotropy = 8 } = {}) {
  const texture = new THREE.CanvasTexture(el);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(...repeat);
  texture.anisotropy = anisotropy;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const shade = (hex, amount) => {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amount);
  return `#${c.getHexString()}`;
};

// Oak planks: rows of boards with staggered joints, soft grain and a few knots.
export function woodPlanks({ base = "#b88a5c", planks = 8, seed = 3 } = {}) {
  const size = 1024;
  const [el, g] = canvas(size);
  const [rel, r] = canvas(size);
  const rand = seeded(seed);
  const h = size / planks;
  r.fillStyle = "#9a9a9a"; r.fillRect(0, 0, size, size);
  for (let row = 0; row < planks; row++) {
    let x = -rand() * size * 0.6;
    while (x < size) {
      const len = size * (0.45 + rand() * 0.5);
      const tone = (rand() - 0.5) * 0.09;
      g.fillStyle = shade(base, tone);
      g.fillRect(x, row * h, len, h);
      // Grain: long thin wavy lines.
      for (let i = 0; i < 26; i++) {
        const y = row * h + rand() * h;
        g.strokeStyle = `rgba(${rand() < 0.5 ? "70,40,20" : "255,235,200"},${0.04 + rand() * 0.07})`;
        g.lineWidth = 0.6 + rand() * 1.6;
        g.beginPath();
        g.moveTo(x, y);
        for (let t = 0; t <= len; t += 40) g.lineTo(x + t, y + Math.sin((t + rand() * 9) / (60 + rand() * 50)) * 2.2);
        g.stroke();
      }
      if (rand() < 0.25) {
        const kx = x + rand() * len, ky = row * h + h * (0.3 + rand() * 0.4);
        const grad = g.createRadialGradient(kx, ky, 0, kx, ky, 9);
        grad.addColorStop(0, "rgba(60,30,15,.55)"); grad.addColorStop(1, "rgba(60,30,15,0)");
        g.fillStyle = grad; g.beginPath(); g.ellipse(kx, ky, 14, 6, 0, 0, Math.PI * 2); g.fill();
      }
      // Board seams.
      g.fillStyle = "rgba(40,22,10,.55)";
      g.fillRect(x, row * h, 2, h);
      r.fillStyle = `rgb(${120 + rand() * 50 | 0},${120 + rand() * 50 | 0},${120 + rand() * 50 | 0})`;
      r.fillRect(x + 2, row * h + 2, len - 2, h - 3);
      x += len;
    }
    g.fillStyle = "rgba(40,22,10,.6)";
    g.fillRect(0, row * h, size, 2);
    r.fillStyle = "#ffffff"; r.fillRect(0, row * h, size, 2);
  }
  return { map: finish(el), roughnessMap: finish(rel, { color: false }) };
}

// Warm plaster: soft cloudy variation and fine speckle.
export function plaster({ base = "#efe6da", seed = 7 } = {}) {
  const size = 512;
  const [el, g] = canvas(size);
  const rand = seeded(seed);
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {
    const x = rand() * size, y = rand() * size, rad = 20 + rand() * 70;
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    const dark = rand() < 0.5;
    grad.addColorStop(0, dark ? "rgba(120,100,80,.035)" : "rgba(255,255,255,.05)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${rand() < 0.5 ? "90,75,60" : "255,255,255"},${rand() * 0.08})`;
    g.fillRect(rand() * size, rand() * size, 1, 1);
  }
  return { map: finish(el) };
}

// Glossy subway tiles with grout.
export function subwayTiles({ base = "#f4f1ea", grout = "#cfc8bc", cols = 4, rows = 8, seed = 11 } = {}) {
  const size = 512;
  const [el, g] = canvas(size);
  const [rel, r] = canvas(size);
  const rand = seeded(seed);
  g.fillStyle = grout; g.fillRect(0, 0, size, size);
  r.fillStyle = "#d0d0d0"; r.fillRect(0, 0, size, size);
  const w = size / cols, h = size / rows, gap = 5;
  for (let y = 0; y < rows; y++) {
    for (let x = -1; x <= cols; x++) {
      const ox = x * w + (y % 2 ? w / 2 : 0);
      const grad = g.createLinearGradient(0, y * h, 0, y * h + h);
      const tone = shade(base, (rand() - 0.5) * 0.03);
      grad.addColorStop(0, shade(tone, 0.02)); grad.addColorStop(1, shade(tone, -0.03));
      g.fillStyle = grad;
      g.beginPath(); g.roundRect(ox + gap / 2, y * h + gap / 2, w - gap, h - gap, 5); g.fill();
      r.fillStyle = "#3a3a3a";
      r.beginPath(); r.roundRect(ox + gap / 2, y * h + gap / 2, w - gap, h - gap, 5); r.fill();
    }
  }
  return { map: finish(el), roughnessMap: finish(rel, { color: false }) };
}

// Pale marble with soft veins for counter tops.
export function marble({ base = "#f1eee9", seed = 5 } = {}) {
  const size = 512;
  const [el, g] = canvas(size);
  const rand = seeded(seed);
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 14; i++) {
    g.strokeStyle = `rgba(120,115,110,${0.05 + rand() * 0.12})`;
    g.lineWidth = 0.5 + rand() * 2.5;
    g.beginPath();
    let x = rand() * size, y = rand() * size;
    g.moveTo(x, y);
    for (let s = 0; s < 18; s++) { x += (rand() - 0.3) * 60; y += (rand() - 0.5) * 50; g.lineTo(x, y); }
    g.stroke();
  }
  return { map: finish(el) };
}

// Vertical slatted wood for counter fronts.
export function slats({ base = "#8a5a3a", count = 16, seed = 21 } = {}) {
  const size = 512;
  const [el, g] = canvas(size);
  const rand = seeded(seed);
  const w = size / count;
  for (let i = 0; i < count; i++) {
    const grad = g.createLinearGradient(i * w, 0, i * w + w, 0);
    const tone = shade(base, (rand() - 0.5) * 0.07);
    grad.addColorStop(0, shade(tone, -0.08)); grad.addColorStop(0.15, tone); grad.addColorStop(0.8, shade(tone, 0.03)); grad.addColorStop(1, shade(tone, -0.12));
    g.fillStyle = grad; g.fillRect(i * w, 0, w, size);
    for (let k = 0; k < 6; k++) {
      g.strokeStyle = `rgba(50,25,10,${0.05 + rand() * 0.08})`;
      g.lineWidth = 1;
      const x = i * w + rand() * w;
      g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 3, size / 3, x - 3, size * 2 / 3, x + 1, size); g.stroke();
    }
  }
  return { map: finish(el) };
}

// Chalk-style menu board: dark slate with faint handwritten-looking lines (no readable text).
export function chalkboard({ seed = 31 } = {}) {
  const size = 512;
  const [el, g] = canvas(size);
  const rand = seeded(seed);
  g.fillStyle = "#2b2f2c"; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(255,255,255,${rand() * 0.03})`; g.fillRect(rand() * size, rand() * size, 2, 2); }
  g.strokeStyle = "rgba(240,236,225,.75)"; g.lineCap = "round";
  for (let row = 0; row < 9; row++) {
    const y = 70 + row * 44;
    if (row === 0) { g.lineWidth = 6; scribble(g, rand, size * 0.3, 34, size * 0.4); continue; }
    g.lineWidth = 3;
    scribble(g, rand, 50, y, 150 + rand() * 120);
    g.fillStyle = "rgba(240,236,225,.7)";
    scribble(g, rand, size - 110, y, 60);
  }
  return { map: finish(el) };
}
function scribble(g, rand, x, y, len) {
  g.beginPath(); g.moveTo(x, y);
  for (let t = 0; t < len; t += 6) g.lineTo(x + t, y + (rand() - 0.5) * 7 - (t % 18 < 9 ? 4 : 0));
  g.stroke();
}

// Soft circular gradient used for steam puffs and fake light pools.
export function softDot() {
  const size = 128;
  const [el, g] = canvas(size);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.5, "rgba(255,255,255,.35)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, size, size);
  return finish(el, { color: false });
}

// Sky seen through windows: a warm evening gradient with blurred city shapes.
export function windowView({ seed = 41 } = {}) {
  const size = 256;
  const [el, g] = canvas(size);
  const rand = seeded(seed);
  const sky = g.createLinearGradient(0, 0, 0, size);
  sky.addColorStop(0, "#cfe1ef"); sky.addColorStop(0.6, "#f3e6d2"); sky.addColorStop(1, "#e8d6bd");
  g.fillStyle = sky; g.fillRect(0, 0, size, size);
  g.filter = "blur(3px)";
  for (let i = 0; i < 9; i++) {
    g.fillStyle = `rgba(${150 + rand() * 40 | 0},${160 + rand() * 30 | 0},${150 + rand() * 30 | 0},.55)`;
    const w = 30 + rand() * 50, h = 60 + rand() * 120;
    g.fillRect(rand() * size, size - h, w, h);
  }
  g.fillStyle = "rgba(110,150,100,.6)";
  for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(rand() * size, size - 20, 30 + rand() * 20, 0, Math.PI * 2); g.fill(); }
  return finish(el);
}

// Flocked fur: dense fine speckle used as a bump map so figures read as soft velvety miniatures.
export function flock({ seed = 51 } = {}) {
  const size = 256;
  const [el, g] = canvas(size);
  const rand = seeded(seed);
  g.fillStyle = "#808080"; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 26000; i++) {
    const v = 90 + rand() * 90 | 0;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(rand() * size, rand() * size, 1 + rand(), 1 + rand());
  }
  return finish(el, { color: false, repeat: [3, 3] });
}

// ---- interior styles (bought in the 인테리어 tab) ----
// Each returns one tile that repeats; the scene sets how many tiles per metre.

// Wallpapers and paints. The tile is 512 px; the scene shows about one tile per 0.7 m.
export function wallpaper(kind, seed = 61) {
  const size = 512;
  const [el, g] = canvas(size);
  const rand = seeded(seed);
  const speckle = (alpha = 0.06) => {
    for (let i = 0; i < 4000; i++) {
      g.fillStyle = `rgba(${rand() < 0.5 ? "90,75,60" : "255,255,255"},${rand() * alpha})`;
      g.fillRect(rand() * size, rand() * size, 1, 1);
    }
  };
  if (kind === "stripe") {
    g.fillStyle = "#f3ead8"; g.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 128) { g.fillStyle = "#c9d6be"; g.fillRect(x + 20, 0, 52, size); g.fillStyle = "#b5c6a8"; g.fillRect(x + 76, 0, 6, size); }
  } else if (kind === "gingham") {
    g.fillStyle = "#fbf1ec"; g.fillRect(0, 0, size, size);
    g.fillStyle = "rgba(231,150,160,.38)";
    for (let i = 0; i < size; i += 128) { g.fillRect(i, 0, 64, size); g.fillRect(0, i, size, 64); }
  } else if (kind === "flower") {
    g.fillStyle = "#f6e9c6"; g.fillRect(0, 0, size, size);
    const flower = (x, y, r, petal, heart) => {
      g.fillStyle = petal;
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; g.beginPath(); g.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.75, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = heart; g.beginPath(); g.arc(x, y, r * 0.6, 0, Math.PI * 2); g.fill();
    };
    for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
      const x = col * 128 + (row % 2 ? 64 : 0) + 32, y = row * 128 + 40;
      flower(x % size, y, 13, row % 2 ? "#f2a7a2" : "#ffffff", "#e8b84a");
      g.fillStyle = "#93ad7c"; g.beginPath(); g.ellipse((x + 28) % size, y + 26, 12, 5, 0.6, 0, Math.PI * 2); g.fill();
    }
  } else if (kind === "brick") {
    g.fillStyle = "#d9cbb8"; g.fillRect(0, 0, size, size);
    const rows = 8, h = size / rows, w = size / 2;
    for (let row = 0; row < rows; row++) for (let col = -1; col < 3; col++) {
      const x = col * w + (row % 2 ? w / 2 : 0);
      const c = new THREE.Color("#a8553d").offsetHSL((rand() - 0.5) * 0.03, (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.08);
      g.fillStyle = `#${c.getHexString()}`;
      g.beginPath(); g.roundRect(x + 4, row * h + 4, w - 8, h - 8, 4); g.fill();
    }
  } else if (kind === "mint") {
    g.fillStyle = "#cfe5d8"; g.fillRect(0, 0, size, size);
    speckle(0.08);
  } else if (kind === "night") {
    g.fillStyle = "#2f3b5a"; g.fillRect(0, 0, size, size);
    for (let i = 0; i < 40; i++) {
      const x = rand() * size, y = rand() * size, r = 2 + rand() * 3;
      g.fillStyle = rand() < 0.3 ? "#f3d27a" : "rgba(255,240,200,.8)";
      g.beginPath();
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, rr = k % 2 ? r * 0.4 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      g.fill();
    }
  } else {
    g.fillStyle = "#e8ddcf"; g.fillRect(0, 0, size, size);
  }
  speckle(0.04);
  return { map: finish(el) };
}

// Floors. The tile is 512 px; the scene shows about one tile per metre.
export function floorPattern(kind, seed = 71) {
  const size = 512;
  const [el, g] = canvas(size);
  const rand = seeded(seed);
  const grain = (x, y, w, h, base) => {
    g.fillStyle = shade(base, (rand() - 0.5) * 0.08); g.fillRect(x, y, w, h);
    for (let i = 0; i < 6; i++) { g.strokeStyle = `rgba(70,40,20,${0.05 + rand() * 0.06})`; g.lineWidth = 1; g.beginPath(); const yy = y + rand() * h; g.moveTo(x, yy); g.lineTo(x + w, yy + (rand() - 0.5) * 3); g.stroke(); }
  };
  if (kind === "parquet") {
    // Basket-weave parquet: squares of four boards, turned every other square (tiles seamlessly).
    g.fillStyle = "#4a2e1c"; g.fillRect(0, 0, size, size);
    const cell = 128, board = cell / 4;
    for (let cy = 0; cy < size / cell; cy++) for (let cx = 0; cx < size / cell; cx++) {
      const across = (cx + cy) % 2 === 0;
      for (let k = 0; k < 4; k++) {
        const base = k % 2 ? "#a87648" : "#b8865a";
        if (across) grain(cx * cell + 1, cy * cell + k * board + 1, cell - 2, board - 2, base);
        else {
          g.save(); g.translate(cx * cell + k * board + board, cy * cell); g.rotate(Math.PI / 2);
          grain(1, 1, cell - 2, board - 2, base);
          g.restore();
        }
      }
    }
  } else if (kind === "checker") {
    const n = 4, s = size / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      g.fillStyle = (x + y) % 2 ? shade("#c7674a", (rand() - 0.5) * 0.04) : shade("#f1e8d8", (rand() - 0.5) * 0.03);
      g.fillRect(x * s, y * s, s, s);
    }
    g.strokeStyle = "rgba(90,70,55,.35)"; g.lineWidth = 3;
    for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, size); g.stroke(); g.beginPath(); g.moveTo(0, i * s); g.lineTo(size, i * s); g.stroke(); }
  } else if (kind === "terrazzo") {
    g.fillStyle = "#ece6dc"; g.fillRect(0, 0, size, size);
    const chips = ["#d9846a", "#7fa58c", "#e8c06a", "#9a8f86", "#c9b8a6"];
    for (let i = 0; i < 380; i++) {
      g.fillStyle = chips[Math.floor(rand() * chips.length)];
      const x = rand() * size, y = rand() * size, r = 2 + rand() * 7;
      g.beginPath();
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2 + rand(); g.lineTo(x + Math.cos(a) * r * (0.6 + rand() * 0.5), y + Math.sin(a) * r * (0.6 + rand() * 0.5)); }
      g.fill();
    }
  } else if (kind === "hex") {
    g.fillStyle = "#b7c9bf"; g.fillRect(0, 0, size, size);
    const r = 64, hgt = Math.sqrt(3) * r;
    for (let row = -1; row < size / hgt + 1; row++) for (let col = -1; col < size / (r * 1.5) + 1; col++) {
      const cx = col * r * 1.5, cy = row * hgt + (col % 2 ? hgt / 2 : 0);
      g.fillStyle = shade(rand() < 0.15 ? "#8fb3a2" : "#f3f1ea", (rand() - 0.5) * 0.03);
      g.beginPath();
      for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; g.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3)); }
      g.fill();
    }
  } else if (kind === "dark") {
    const rows = 5, h = size / rows;
    for (let row = 0; row < rows; row++) {
      let x = -rand() * 300;
      while (x < size) { const len = 220 + rand() * 260; grain(x, row * h, len, h, "#5a3a26"); g.fillStyle = "rgba(20,10,5,.6)"; g.fillRect(x, row * h, 2, h); x += len; }
      g.fillStyle = "rgba(20,10,5,.6)"; g.fillRect(0, row * h, size, 2);
    }
  } else {
    g.fillStyle = "#8c684a"; g.fillRect(0, 0, size, size);
  }
  return { map: finish(el) };
}
