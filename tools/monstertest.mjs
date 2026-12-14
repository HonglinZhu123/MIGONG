import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1217', 'chrome-win64', 'chrome.exe');
fs.mkdirSync(path.join(root, 'shots'), { recursive: true });
const browser = await chromium.launch({
  executablePath: exe,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message.slice(0, 400)));
const url = pathToFileURL(path.join(root, 'lumen-maze.html')).href;
const log = (...a) => console.log(...a);
const shot = (n) => page.screenshot({ path: path.join(root, 'shots', n) });

await page.goto(url + '?theme=1&size=easy&mode=monster&mon=4');
await page.waitForFunction(() => window.__lumen && window.__lumen.world, null, { timeout: 60000 });
await page.waitForTimeout(2500);
log('mode =', await page.evaluate(() => window.__lumen.mode));
log('monsters =', await page.evaluate(() => window.__lumen.world.monsters.length), 'hp =', await page.evaluate(() => window.__lumen.world.hp));
log('monster name =', await page.evaluate(() => window.__lumen.world.monsters[0].name));
log('stepper visible =', await page.evaluate(() => !document.getElementById('monWrap').classList.contains('hide')));
await shot('m-title.png');

// 步进器
await page.click('#monPlus');
await page.waitForTimeout(900);
log('after plus monsters =', await page.evaluate(() => window.__lumen.world.monsters.length), 'label =', await page.evaluate(() => document.getElementById('monCount').textContent));

// 切换主题：胶囊变形 + 背景渐变（截一张过渡中的画面）
await page.click('.card:nth-child(3)');
await page.waitForTimeout(170);
await shot('m-morph.png');
await page.waitForTimeout(1200);
log('theme now =', await page.evaluate(() => window.__lumen.world.theme.id), 'monster =', await page.evaluate(() => window.__lumen.world.monsters[0].name));
log('ghost opacity after =', await page.evaluate(() => getComputedStyle(document.getElementById('ghost')).opacity));

// 开始游戏
await page.click('#startBtn');
await page.waitForTimeout(1200);
log('state =', await page.evaluate(() => window.__lumen.state), 'audio base =', await page.evaluate(() => window.__lumen.audio.base));

// 怪兽在巡逻（位置变化）
const m0 = await page.evaluate(() => { const m = window.__lumen.world.monsters[0]; return { x: m.pos.x, z: m.pos.z, c: m.cell }; });
await page.waitForTimeout(2500);
const m1 = await page.evaluate(() => { const m = window.__lumen.world.monsters[0]; return { x: m.pos.x, z: m.pos.z, c: m.cell }; });
log('monster moved =', (Math.hypot(m1.x - m0.x, m1.z - m0.z)).toFixed(2), 'speed(player 5.6) =', await page.evaluate(() => window.__lumen.world.monsters[0].speed));

// 传送到怪兽旁边：应掉血
await page.evaluate(() => {
  const w = window.__lumen.world, m = w.monsters[0];
  window.__lumen.teleport(m.cell[0], m.cell[1]);
});
await page.waitForTimeout(700);
log('hp after contact =', await page.evaluate(() => window.__lumen.world.hp), 'tension =', await page.evaluate(() => +window.__lumen.audio.tension.toFixed(2)), 'urge =', await page.evaluate(() => +window.__lumen.audio.urge.toFixed(2)));
await shot('m-hit.png');

// 继续被撞直到失败
for (let k = 0; k < 6; k++) {
  const st = await page.evaluate(() => window.__lumen.state);
  if (st !== 'play') break;
  await page.evaluate(() => {
    const w = window.__lumen.world, m = w.monsters[0];
    window.__lumen.teleport(m.cell[0], m.cell[1]);
  });
  await page.waitForTimeout(2200);
}
log('state after repeated hits =', await page.evaluate(() => window.__lumen.state), 'lose panel =', await page.evaluate(() => document.getElementById('lose').classList.contains('show')));
await shot('m-lose.png');

// 再试一次
await page.click('#btnRetry');
await page.waitForTimeout(1500);
log('after retry: state =', await page.evaluate(() => window.__lumen.state), 'hp =', await page.evaluate(() => window.__lumen.world.hp));

// 各主题怪兽外观
for (let i = 0; i < 7; i++) {
  await page.goto(url + `?theme=${i}&size=easy&mode=monster&mon=3&play=1`);
  await page.waitForFunction(() => window.__lumen && window.__lumen.world, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const w = window.__lumen.world, m = w.monsters[0];
    window.__lumen.teleport(m.cell[0], m.cell[1]);
    const p = window.__lumen.hero.group.position;
    window.__lumen.setCam(Math.atan2(m.pos.x - p.x, m.pos.z - p.z) + 0.5, 0.5, 9);
    window.__lumen.snapCam();
  });
  await page.waitForTimeout(500);
  await shot(`mon-${i}.png`);
}

log('errors:', errs.length ? errs : 'none');
await browser.close();
