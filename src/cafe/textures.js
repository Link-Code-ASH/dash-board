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
