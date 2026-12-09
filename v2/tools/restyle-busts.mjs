// Post-process restyled character busts: transparent background, 600x900, WebP q92.
// Usage:
//   node tools/restyle-busts.mjs [--in work/bust-restyle/raw] [--out work/bust-restyle/out]
//                                [--match src/assets/soup/bust-chen.webp] [--strength 0.5]
//
// Backgrounds may be either a saturated chroma backdrop (pink/magenta works best, because
// no garment colour is close to it) or plain white. Chroma backdrops get a continuous
// matte; white backdrops fall back to a border flood fill.
import sharp from 'sharp';
import { readdir, mkdir } from 'node:fs/promises';
import path from 'node:path';

const W = 600;
const H = 900;
const args = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const inDir = path.resolve(argOf('--in', 'work/bust-restyle/raw'));
const outDir = path.resolve(argOf('--out', 'work/bust-restyle/out'));
const matchRef = args.includes('--match') ? path.resolve(argOf('--match', '')) : null;
const strength = Number(argOf('--strength', '0.5'));

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const dist = (r1, g1, b1, r2, g2, b2) =>
  Math.abs(r1 - r2) + Math.abs(g1 - g2) + Math.abs(b1 - b2);

function cornerColor(data, w, h) {
  const pts = [
    [2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3],
    [Math.floor(w / 2), 2], [Math.floor(w / 2), h - 3],
    [2, Math.floor(h / 2)], [w - 3, Math.floor(h / 2)],
  ];
  const acc = [0, 0, 0];
  for (const [x, y] of pts) {
    const i = (y * w + x) * 4;
    acc[0] += data[i]; acc[1] += data[i + 1]; acc[2] += data[i + 2];
  }
  return acc.map((v) => Math.round(v / pts.length));
}

// --- tone transfer -----------------------------------------------------------
async function buildToneLut(refPath) {
  const { data } = await sharp(refPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const hist = new Float64Array(256);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    hist[Math.min(255, Math.round(lum(data[i], data[i + 1], data[i + 2])))] += 1;
    n += 1;
  }
  const cdf = new Float64Array(256);
  let acc = 0;
  for (let v = 0; v < 256; v += 1) { acc += hist[v]; cdf[v] = acc / n; }
  return { cdf };
}

function toneLutFor(data, ref) {
  const hist = new Float64Array(256);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    hist[Math.min(255, Math.round(lum(data[i], data[i + 1], data[i + 2])))] += 1;
    n += 1;
  }
  const cdf = new Float64Array(256);
  let acc = 0;
  for (let v = 0; v < 256; v += 1) { acc += hist[v]; cdf[v] = acc / n; }
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v += 1) {
    const p = cdf[v];
    let t = 255;
    for (let k = 0; k < 256; k += 1) { if (ref.cdf[k] >= p) { t = k; break; } }
    lut[v] = t;
  }
  return lut;
}

// --- mattes ------------------------------------------------------------------
// Chroma matte: "magenta-ness" is min(R,B) - G, which is huge on a pink backdrop and
// near zero or negative on skin, teal scrubs, white knitwear and dark hair. Continuous
// alpha plus un-premultiplication gives clean hair edges without a hand-drawn mask.
function keyChroma(data, w, h, key) {
  const [kr, kg, kb] = key;
  const keyM = Math.min(kr, kb) - kg;
  const lo = Math.max(8, keyM * 0.12);
  const hi = Math.max(lo + 6, keyM * 0.85);
  const n = w * h;
  const a = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const j = i * 4;
    const m = Math.min(data[j], data[j + 2]) - data[j + 1];
    a[i] = Math.max(0, Math.min(1, (hi - m) / (hi - lo)));
  }
  blurAlpha(a, w, h, 1);
  return a;
}

// White matte: border flood fill that follows smooth gradients but stops at outlines.
function keyWhite(data, w, h, tolerance = 40) {
  const [br, bg, bb] = cornerColor(data, w, h);
  const n = w * h;
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const near = (i) => dist(data[i], data[i + 1], data[i + 2], br, bg, bb) <= tolerance;
  const pushFrom = (idx, fromIdx) => {
    if (visited[idx]) return;
    const i = idx * 4;
    if (!near(i)) return;
    const j = fromIdx * 4;
    if (Math.abs(data[i] - data[j]) + Math.abs(data[i + 1] - data[j + 1]) + Math.abs(data[i + 2] - data[j + 2]) > 22) return;
    visited[idx] = 1;
    queue[tail++] = idx;
  };
  for (let x = 0; x < w; x += 1) {
    if (near(x * 4)) { visited[x] = 1; queue[tail++] = x; }
  }
  for (let y = 0; y < h; y += 1) {
    for (const idx of [y * w, y * w + w - 1]) {
      if (visited[idx]) continue;
      if (near(idx * 4)) { visited[idx] = 1; queue[tail++] = idx; }
    }
  }
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) pushFrom(idx - 1, idx);
    if (x < w - 1) pushFrom(idx + 1, idx);
    if (y > 0) pushFrom(idx - w, idx);
    if (y < h - 1) pushFrom(idx + w, idx);
  }
  const a = new Float32Array(n);
  for (let i = 0; i < n; i += 1) a[i] = visited[i] ? 0 : 1;
  blurAlpha(a, w, h, 1);
  return a;
}

function blurAlpha(a, w, h, passes) {
  const tmp = new Float32Array(a.length);
  for (let p = 0; p < passes; p += 1) {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        let sum = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            sum += a[yy * w + xx];
            cnt += 1;
          }
        }
        tmp[y * w + x] = sum / cnt;
      }
    }
    a.set(tmp);
  }
}

// Turn the matte into RGBA, removing backdrop spill from the semi-transparent rim.
function applyMatte(data, w, h, a, key) {
  const [kr, kg, kb] = key;
  const n = w * h;
  for (let i = 0; i < n; i += 1) {
    const j = i * 4;
    const al = a[i];
    if (al > 0.004 && al < 0.996) {
      const f = al;
      data[j] = Math.max(0, Math.min(255, Math.round((data[j] - (1 - f) * kr) / f)));
      data[j + 1] = Math.max(0, Math.min(255, Math.round((data[j + 1] - (1 - f) * kg) / f)));
      data[j + 2] = Math.max(0, Math.min(255, Math.round((data[j + 2] - (1 - f) * kb) / f)));
    }
    data[j + 3] = Math.round(al * 255);
  }

  // Rim mask: opaque pixels within a few pixels of the silhouette. The model often paints
  // a little of the backdrop colour into this band, which reads as a pink halo on dark UI.
  const rim = new Uint8Array(n);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = y * w + x;
      if (a[idx] < 0.5) continue;
      let edge = false;
      for (let dy = -1; dy <= 1 && !edge; dy += 1) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          if (a[yy * w + xx] < 0.5) { edge = true; break; }
        }
      }
      if (edge) rim[idx] = 1;
    }
  }
  const rimTmp = new Uint8Array(n);
  for (let pass = 0; pass < 4; pass += 1) {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        let v = rim[y * w + x];
        if (!v) {
          for (let dy = -1; dy <= 1 && !v; dy += 1) {
            const yy = y + dy;
            if (yy < 0 || yy >= h) continue;
            for (let dx = -1; dx <= 1; dx += 1) {
              const xx = x + dx;
              if (xx < 0 || xx >= w) continue;
              if (rim[yy * w + xx]) { v = 1; break; }
            }
          }
        }
        rimTmp[y * w + x] = v;
      }
    }
    rim.set(rimTmp);
  }
  for (let i = 0; i < n; i += 1) {
    if (!rim[i] && a[i] >= 0.5) continue;
    const j = i * 4;
    const m = Math.min(data[j], data[j + 2]) - data[j + 1];
    if (m <= 3) continue;
    const k = m;
    data[j] = Math.max(0, Math.round(data[j] - k));
    data[j + 2] = Math.max(0, Math.round(data[j + 2] - k));
  }

  // Bleed edge colour outward so downscaling never mixes in the backdrop colour.
  for (let pass = 0; pass < 3; pass += 1) {
    const src = Buffer.from(data);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const idx = y * w + x;
        if (data[idx * 4 + 3] >= 128) continue;
        let r = 0; let g = 0; let b = 0; let c = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            const k = (yy * w + xx) * 4;
            if (src[k + 3] < 128) continue;
            r += src[k]; g += src[k + 1]; b += src[k + 2]; c += 1;
          }
        }
        if (!c) continue;
        data[idx * 4] = Math.round(r / c);
        data[idx * 4 + 1] = Math.round(g / c);
        data[idx * 4 + 2] = Math.round(b / c);
      }
    }
  }
}

// --- per-file pipeline -------------------------------------------------------
async function processOne(file, ref) {
  const src = path.join(inDir, file);
  const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const buf = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
  const n = info.width * info.height;

  let transparentRatio = 0;
  for (let i = 3; i < buf.length; i += 4) if (buf[i] < 16) transparentRatio += 1;
  transparentRatio /= n;

  const key = cornerColor(buf, info.width, info.height);
  const sat = Math.max(...key) - Math.min(...key);
  let mode = 'kept';
  if (transparentRatio < 0.02) {
    const alpha = sat > 55 ? keyChroma(buf, info.width, info.height, key) : keyWhite(buf, info.width, info.height);
    applyMatte(buf, info.width, info.height, alpha, key);
    mode = sat > 55 ? 'chroma' : 'white';
  }

  // Bounding box of visible pixels.
  let minX = info.width; let minY = info.height; let maxX = -1; let maxY = -1;
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      if (buf[(y * info.width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) throw new Error(`${file}: nothing visible after keying`);

  if (ref) {
    const lut = toneLutFor(buf, ref);
    for (let i = 0; i < buf.length; i += 4) {
      if (buf[i + 3] < 8) continue;
      const l0 = lum(buf[i], buf[i + 1], buf[i + 2]);
      const l1 = lut[Math.min(255, Math.round(l0))];
      const f = l0 > 4 ? 1 + ((l1 / l0) - 1) * strength : 1;
      for (let c = 0; c < 3; c += 1) {
        buf[i + c] = Math.max(0, Math.min(255, Math.round(buf[i + c] * f)));
      }
    }
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const scale = Math.min((W * 0.94) / bw, (H * 0.99) / bh);
  const w = Math.max(1, Math.round(bw * scale));
  const h = Math.max(1, Math.round(bh * scale));
  const left = Math.round((W - w) / 2);
  const top = H - h;

  const outName = path.basename(file, path.extname(file)) + '.webp';
  const outPath = path.join(outDir, outName);
  await sharp(Buffer.from(buf), { raw: { width: info.width, height: info.height, channels: 4 } })
    .extract({ left: minX, top: minY, width: bw, height: bh })
    .resize(w, h, { fit: 'fill', kernel: 'lanczos3' })
    .extend({
      top, bottom: H - h - top, left, right: W - w - left,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .webp({ quality: 92, alphaQuality: 100, effort: 6 })
    .toFile(outPath);

  console.log(`${file} -> ${outName}  src=${info.width}x${info.height} box=${bw}x${bh} mode=${mode} key=rgb(${key.join(',')})`);
}

await mkdir(outDir, { recursive: true });
const files = (await readdir(inDir)).filter((f) => /\.(png|jpe?g|webp)$/i.test(f));
if (!files.length) {
  console.error(`No images in ${inDir}`);
  process.exit(1);
}
const ref = matchRef ? await buildToneLut(matchRef) : null;
for (const f of files) await processOne(f, ref);
