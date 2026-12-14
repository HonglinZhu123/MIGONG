// 把天赋图标和巡逻角色头像缩小成适合内嵌的尺寸（160×160），输出到 assets/
// 用法：node tools/make-assets.mjs
// 源图来自各组件目录，这里只读取、不修改它们。
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIZE = 160;

const JOBS = [
  ...['sprint', 'jump', 'disguise'].map((id) => ({
    src: path.join(root, 'hero-replacement/talents/icons', `${id}.png`),
    out: path.join(root, 'assets/talents', `${id}.png`),
  })),
  ...['floral', 'fan', 'suit', 'rider'].map((id) => ({
    src: path.join(root, 'monster-replacement/avatars', `${id}.png`),
    out: path.join(root, 'assets/patrols', `${id}.png`),
  })),
];

const exe = process.env.CHROME_PATH
  || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1217', 'chrome-win64', 'chrome.exe');

const browser = await chromium.launch({ executablePath: exe, headless: true });
const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });
let total = 0;
for (const job of JOBS) {
  if (!fs.existsSync(job.src)) { console.log('缺少源图，跳过：', job.src); continue; }
  const b64 = fs.readFileSync(job.src).toString('base64');
  await page.setContent(`<body style="margin:0;background:transparent">
    <img src="data:image/png;base64,${b64}" style="width:${SIZE}px;height:${SIZE}px;object-fit:cover;display:block"></body>`);
  fs.mkdirSync(path.dirname(job.out), { recursive: true });
  await page.screenshot({ path: job.out, omitBackground: true, clip: { x: 0, y: 0, width: SIZE, height: SIZE } });
  const kb = fs.statSync(job.out).size / 1024;
  total += kb;
  console.log(path.relative(root, job.out), kb.toFixed(1) + ' KB');
}
await browser.close();
console.log('合计', total.toFixed(1) + ' KB');
