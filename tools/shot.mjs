import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1217', 'chrome-win64', 'chrome.exe');
const args = process.argv.slice(2);
const themes = args[0] ? args[0].split(',').map(Number) : [0, 1, 2, 3, 4, 5, 6];
const mode = args[1] || 'title';
const size = args[2] || 'normal';
const W = parseInt(args[3] || '1280', 10), H = parseInt(args[4] || '720', 10);
fs.mkdirSync(path.join(root, 'shots'), { recursive: true });

const browser = await chromium.launch({
  executablePath: exe,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[' + m.type() + ']', m.text().slice(0, 400)); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 600)));
const url = pathToFileURL(path.join(root, 'lumen-maze.html')).href;

for (const th of themes) {
  await page.goto(url + `?theme=${th}&size=${size}&play=${mode === 'play' ? 1 : 0}`);
  await page.waitForFunction(() => window.__lumen && window.__lumen.world, null, { timeout: 60000 });
  await page.waitForTimeout(mode === 'play' ? 3500 : 4500);
  if (mode === 'play') {
    await page.evaluate(() => { window.__lumen.snapCam(); });
    await page.waitForTimeout(1200);
  }
  const file = path.join(root, 'shots', `t${th}-${mode}.png`);
  await page.screenshot({ path: file });
  console.log('shot', file);
}
await browser.close();
