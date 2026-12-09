import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../', import.meta.url));
export async function buildIndoorLayers({ name, width, height, layers, voidColor, floorOutline }) {
  const art = path.join(root, 'art_src', name);
  const output = path.join(root, 'src', 'assets', 'soup', name);
  const raw = { width, height, channels: 4 };

  const point = ([x, y]) => ({ x, y });
  const makeMask = async (layer) => {
    const data = [layer.mask, ...(layer.holes ?? [])].join(' ');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height
      + '"><path fill="white" fill-rule="evenodd" d="' + data + '"/></svg>';
    const rgba = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
    const alpha = Buffer.alloc(width * height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
    return alpha;
  };

  async function readArt(file) {
    const { data, info } = await sharp(path.join(art, file)).ensureAlpha().raw()
      .toBuffer({ resolveWithObject: true });
    assert.equal(info.width, width);
    assert.equal(info.height, height);
    return data;
  }

  function cover(dst, index, next, opacity) {
    for (let channel = 0; channel < 3; channel++) {
      dst[index + channel] = Math.round(dst[index + channel] * (1 - opacity) + next[index + channel] * opacity);
    }
  }

  await fs.mkdir(output, { recursive: true });
  const [source, empty, masks, floorMask] = await Promise.all([
    readArt('source.png'), readArt('empty-shell.png'), Promise.all(layers.map(makeMask)),
    floorOutline ? makeMask({ mask: floorOutline }) : null,
  ]);
  const base = Buffer.from(source);
  const cleanWall = Buffer.from(source);
  const foreground = Buffer.alloc(width * height);
  const architecture = Buffer.alloc(width * height);
  for (let j = 0; j < layers.length; j++) {
    const union = layers[j].fixed ? architecture : foreground;
    for (let i = 0; i < union.length; i++) union[i] = Math.max(union[i], masks[j][i]);
  }
  for (let i = 0; i < foreground.length; i++) {
    const offset = i * 4;
    if (floorMask) base[offset + 3] = floorMask[i];
    const furniture = foreground[i] / 255;
    if (furniture) {
      cover(base, offset, empty, furniture);
      cover(cleanWall, offset, empty, furniture);
    }
    // The background behind the fixed walls is the surrounding slate void.
    const wall = architecture[i] / 255;
    if (wall) {
      base[offset] = Math.round(base[offset] * (1 - wall) + voidColor[0] * wall);
      base[offset + 1] = Math.round(base[offset + 1] * (1 - wall) + voidColor[1] * wall);
      base[offset + 2] = Math.round(base[offset + 2] * (1 - wall) + voidColor[2] * wall);
    }
  }
  await sharp(base, { raw }).webp({ quality: 92, effort: 6 }).toFile(path.join(output, 'base.webp'));

  const metadata = { version: name, canvas: { width, height }, layers: [] };
  for (const [j, layer] of layers.entries()) {
    const pixels = layer.fixed ? cleanWall : source;
    const sprite = Buffer.from(pixels);
    const excluded = layer.inset ? masks[layers.findIndex(({ id }) => id === layer.inset)] : null;
    let left = width, top = height, right = 0, bottom = 0;
    for (let i = 0; i < masks[j].length; i++) {
      const alpha = excluded ? Math.round(masks[j][i] * (1 - excluded[i] / 255)) : masks[j][i];
      sprite[i * 4 + 3] = alpha;
      if (!alpha) continue;
      const x = i % width;
      const y = Math.floor(i / width);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
    assert.ok(left < right && top < bottom, layer.id);
    const rect = { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
    const file = layer.id + '.webp';
    await sharp(sprite, { raw }).extract({ left, top, width: rect.w, height: rect.h })
      .webp({ lossless: true, effort: 6 }).toFile(path.join(output, file));
    metadata.layers.push({
      id: layer.id, file, rect,
      footAnchor: point(layer.foot ?? layer.depth?.[1] ?? [left, -1]),
      ...(layer.depth ? { sortLine: layer.depth.map(point) } : {}),
      collisionPolygon: (layer.footprint ?? []).map(point),
    });
  }
  await fs.writeFile(path.join(output, 'metadata.json'), JSON.stringify(metadata, null, 2) + '\n');
  console.log('Built ' + name + ' with ' + layers.length + ' separated layers.');
}
