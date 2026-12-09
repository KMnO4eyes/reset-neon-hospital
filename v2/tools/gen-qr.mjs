import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import QRCode from 'qrcode';

const url = process.argv[2] ?? process.env.RESET_URL;
if (!url || !/^https?:\/\//.test(url)) {
  console.error('用法: npm run qr -- https://your-site-url/');
  console.error('或设置环境变量 RESET_URL。');
  process.exit(1);
}

const outDir = path.resolve('qr');
await mkdir(outDir, { recursive: true });

const fileBase = path.join(outDir, 'reset-qr');
await QRCode.toFile(`${fileBase}.png`, url, {
  width: 720,
  margin: 2,
  color: { dark: '#061018', light: '#e9fbff' },
});
await QRCode.toFile(`${fileBase}.svg`, url, {
  width: 720,
  margin: 2,
  color: { dark: '#061018', light: '#ffffff' },
});

console.log(`已生成 ${fileBase}.png / .svg`);
console.log(`指向: ${url}`);
