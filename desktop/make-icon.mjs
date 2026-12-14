// 用无头浏览器把 build/icon.svg 渲染成多尺寸 PNG，再打包成 Windows 用的 icon.ico
// 用法：npm run icon
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import pngToIco from 'png-to-ico';

const here = path.dirname(fileURLToPath(import.meta.url));
const svgPath = path.join(here, 'build', 'icon.svg');
const outPath = path.join(here, 'build', 'icon.ico');
const SIZES = [256, 128, 64, 48, 32, 16];

const exe = path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1217', 'chrome-win64', 'chrome.exe');
const browser = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, headless: true });
const svg = fs.readFileSync(svgPath, 'utf8');
const buffers = [];
for (const size of SIZES) {
  const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: size / 512 });
  await page.setContent(`<body style="margin:0;background:transparent">${svg}</body>`);
  buffers.push(await page.screenshot({ omitBackground: true }));
  await page.close();
}
await browser.close();

fs.writeFileSync(outPath, await pngToIco(buffers));
console.log('已生成', outPath, (fs.statSync(outPath).size / 1024).toFixed(1) + ' KB', '尺寸', SIZES.join('/'));
