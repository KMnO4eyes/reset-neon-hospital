import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const originals = new URL('../../角色立绘/', import.meta.url);
const staging = new URL('../../work/character-art/source/', import.meta.url);
const output = new URL('../src/assets/soup/', import.meta.url);
const characters = [
  ['admin', '伦理审查员（主控）.png', '主控q版.png'],
  ['nurse', '护士林秋彤.png', '护士q版.png'],
  ['doctor', '魏平川.png', '魏平川q版.png'],
  ['shen', '沈迟.png', '沈迟q版.png'],
  ['chen', '丈夫.png', '丈夫q版.png'],
  ['xu', '妻子.png', '妻子q版.png'],
];

await mkdir(staging, { recursive: true });
for (const [id, portrait, sprite] of characters) {
  await copyFile(new URL(portrait, originals), new URL(`bust-${id}.png`, staging));
  await copyFile(new URL(sprite, originals), new URL(`sprite-${id}.png`, staging));
}

const result = spawnSync(process.execPath, [
  fileURLToPath(new URL('./restyle-busts.mjs', import.meta.url)),
  '--in', fileURLToPath(staging),
  '--out', fileURLToPath(output),
], { stdio: 'inherit' });
assert.equal(result.status, 0, 'Character art import failed');
