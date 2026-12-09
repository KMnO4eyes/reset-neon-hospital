import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

// Paths, feet and collision footprints are measured in pixels on the approved art.
const project = fileURLToPath(new URL('../', import.meta.url));
const art = path.join(project, 'art_src', 'ward-layered-v1');
const output = path.join(project, 'src', 'assets', 'soup', 'ward-layered-v1');
const width = 1672;
const height = 941;
const layers = [
  {
    id: 'window-curtain', foot: [510, 326],
    silhouette: 'M457 113 479 106Q507 93 532 83L548 76 551 286Q553 298 541 301Q531 302 526 296Q520 309 511 308Q505 305 502 300Q495 316 487 316Q481 311 480 306Q472 321 466 315L465 160Z',
  },
  {
    id: 'bedside-cabinet', foot: [594, 390], footprint: [[558,360],[593,385],[648,355],[622,335]],
    silhouette: 'M555 282 591 260 654 278 657 289 650 360 598 389 561 379 556 366Z', surface: 'ecg',
  },
  {
    id: 'ecg', foot: [594, 390],
    silhouette: 'M577 278 582 239Q582 229 590 227L633 240Q641 243 639 252L635 285Q635 295 626 298L588 285Z',
  },
  {
    id: 'side-cabinet', foot: [841, 445], footprint: [[827,409],[852,424],[850,440],[831,439]],
    silhouette: 'M826 348 855 331 865 339 864 438 835 441 830 436Z',
  },
  {
    id: 'privacy-curtain', foot: [884, 469],
    silhouette: 'M859 168Q890 158 929 139L928 182 926 429Q925 445 914 448Q911 462 899 459Q897 469 886 466Q873 475 865 466L858 457 860 345Z',
  },
  {
    id: 'supply-cabinet', foot: [1059, 511], footprint: [[936,467],[1057,509],[1090,485],[976,446]],
    silhouette: 'M936 231 974 209 1082 238 1093 246 1090 487 1060 512 936 473Z',
  },
  {
    id: 'bed', foot: [655, 550], footprint: [[515,480],[649,547],[812,433],[691,372]],
    silhouette: 'M679 295Q685 266 705 269L793 295Q817 301 817 325L814 396 807 417 808 428 799 438 784 436 680 518 666 538Q663 555 653 555Q646 551 645 541L539 515Q535 527 527 525 521 520 526 508L521 505 515 489 513 449Q514 425 531 423L547 423 666 331 673 312Z',
    holes: ['M538 507 644 532 648 542 539 520Z'],
  },
  {
    id: 'tray-table', foot: [472, 550], footprint: [[407,514],[425,536],[475,546],[478,533],[434,515]], surface: 'death-report',
    silhouette: 'M394 416 454 383 478 380 530 400 529 412 471 450 441 450 440 503 470 531Q480 532 479 543L474 551 464 549 461 541 416 528 407 532 405 525 413 518 426 512 426 446 397 428Z',
    holes: ['M435 516 447 523 470 534 441 527 430 519Z'],
  },
  {
    id: 'death-report', foot: [472, 550],
    silhouette: 'M430 422 466 396 502 408 464 436 443 429Z',
  },
  {
    id: 'entry-console', foot: [1238, 584], footprint: [[1076,531],[1239,581],[1274,558],[1107,507]], surface: 'visitor-log',
    silhouette: 'M1073 457 1111 421 1242 454 1277 471 1274 558 1239 585 1078 536Z',
  },
  {
    id: 'visitor-log', foot: [1238, 584],
    silhouette: 'M1127 464 1155 439Q1168 432 1182 442Q1205 441 1229 468L1200 494Q1178 485 1164 482 1147 482 1127 471Z',
  },
  {
    id: 'plant', foot: [252, 606], footprint: [[220,558],[247,544],[283,552],[287,581],[261,606],[234,598]],
    silhouette: 'M230 374 240 353 262 341 275 348 295 356 305 370 302 391 312 412 329 425 324 446 310 459 316 475 294 485 291 505 276 513 267 546 284 553 287 566 282 585 266 601 249 609 234 603 223 592 218 573 217 559 224 547 237 537 238 516 222 497 216 478 227 463 213 442 220 420 226 399Z',
    foliage: true,
  },
  {
    id: 'chair', foot: [344, 645], footprint: [[293,575],[330,543],[400,558],[406,607],[346,642],[306,610]],
    silhouette: 'M279 482 327 456Q339 449 343 467L350 493 394 510Q403 513 402 521L405 545Q407 551 405 560L408 603Q404 609 399 605L396 569 351 596 353 641Q350 646 344 643L340 595 296 575 288 615Q283 618 281 614L289 574 286 548 283 534 285 527Z',
    holes: ['M352 501 393 519 397 541 353 525Z'],
  },
];

const point = ([x, y]) => ({ x, y });
const frame = { x: 0, y: 0, w: width, h: height };
const metadata = { version: 'ward-layered-v1', canvas: { width, height },
  coordinateSpace: 'source-image-screen-pixels', source: 'source.png', baseSource: 'base-generated.png',
  base: { file: 'base.webp', rect: frame }, layers: [] };

async function readArt(name) {
  const { data, info } = await sharp(path.join(art, name)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, width, `${name} must match the approved art width`);
  assert.equal(info.height, height, `${name} must match the approved art height`);
  return data;
}

function maskSvg(layer) {
  const silhouette = [layer.silhouette, ...(layer.holes ?? [])].join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><path fill="white" fill-rule="evenodd" d="${silhouette}"/></svg>`;
}

await fs.mkdir(output, { recursive: true });
const [clean, source, blankSurfaces] = await Promise.all([
  'base-generated.png', 'props-untagged.png', 'surfaces-generated.png',
].map(readArt));
const raw = { width, height, channels: 4 };
const previewLayers = [];
await sharp(clean, { raw }).webp({ quality: 87, effort: 6 }).toFile(path.join(output, 'base.webp'));

async function rasterMask(layer, density = 216) {
  return sharp(Buffer.from(maskSvg(layer)), { density }).resize(width, height).ensureAlpha().raw().toBuffer();
}

const surfaceMasks = new Map();
for (const { surface } of layers.filter((layer) => layer.surface)) {
  const cover = layers.find((layer) => layer.id === surface);
  assert.ok(cover, `Missing object above the surface: ${surface}`);
  // Expand the object mask to also remove its contact shadow from the supporting furniture.
  const alpha = await rasterMask(cover, 72);
  const gray = Buffer.alloc(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = alpha[i * 4 + 3];
  const expanded = await sharp(gray, { raw: { width, height, channels: 1 } }).dilate(4).blur(2.5)
    .greyscale().raw().toBuffer();
  surfaceMasks.set(surface, expanded);
}

for (const layer of layers) {
  const mask = maskSvg(layer);
  await fs.writeFile(path.join(art, `${layer.id}-mask.svg`), mask);
  const alpha = await rasterMask(layer);
  const surfaceMask = surfaceMasks.get(layer.surface);
  const sprite = Buffer.alloc(source.length);
  let left = width, right = 0, top = height, bottom = 0;
  for (let i = 0; i < width * height; i++) {
    const offset = i * 4;
    let opacity = alpha[offset + 3];
    if (!opacity) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    if (layer.foliage && y < 545) {
      const [r, g, b] = source.subarray(offset, offset + 3);
      const greenness = (g - b + 1) / 8;
      const dark = (82 - (r + g + b) / 3) / 19;
      opacity = Math.round(opacity * Math.max(0, Math.min(1, greenness, dark)));
    }
    if (!opacity) continue;
    const patch = (surfaceMask?.[i] ?? 0) / 255;
    for (let channel = 0; channel < 3; channel++) {
      sprite[offset + channel] = Math.round(source[offset + channel] * (1 - patch)
        + blankSurfaces[offset + channel] * patch);
    }
    sprite[offset + 3] = opacity;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  assert.ok(left < right && top < bottom, `Empty alpha mask for ${layer.id}`);
  const rect = { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
  const file = `${layer.id}.webp`;
  const input = await sharp(sprite, { raw }).extract({ left, top, width: rect.w, height: rect.h })
    .webp({ lossless: true, effort: 6 }).toBuffer();
  await fs.writeFile(path.join(output, file), input);
  metadata.layers.push({ id: layer.id, file, rect, footAnchor: point(layer.foot),
    localFootAnchor: { x: layer.foot[0] - left, y: layer.foot[1] - top },
    collisionPolygon: (layer.footprint ?? []).map(point) });
  previewLayers.push({ input, left, top, depth: layer.foot[1] });
}

await fs.writeFile(path.join(output, 'metadata.json'), `${JSON.stringify(metadata, null, 2)}\n`);
await sharp(clean, { raw }).composite(previewLayers.sort((a, b) => a.depth - b.depth)
  .map(({ input, left, top }) => ({ input, left, top }))).png().toFile(path.join(art, 'preview-composite.png'));
console.log(`Built one ward base and ${metadata.layers.length} transparent layers.`);
