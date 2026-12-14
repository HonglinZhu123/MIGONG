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

await page.goto(url + '?theme=3&size=easy');
await page.waitForFunction(() => window.__lumen && window.__lumen.world, null, { timeout: 60000 });
await page.waitForTimeout(1500);

// 1) 标题页切换主题与难度
await page.click('.card:nth-child(2)');
await page.waitForTimeout(1500);
log('theme after click card2 =', await page.evaluate(() => window.__lumen.world.theme.id));
await page.click('.size:nth-child(3)');
await page.waitForTimeout(1200);
log('maze size after hard =', await page.evaluate(() => window.__lumen.world.maze.W));
await page.click('.size:nth-child(1)');
await page.waitForTimeout(1200);
log('maze size after easy =', await page.evaluate(() => window.__lumen.world.maze.W));

// 2) 开始游戏
await page.click('#startBtn');
await page.waitForTimeout(800);
log('state =', await page.evaluate(() => window.__lumen.state));

// 3) 键盘移动 + 碰撞
const p0 = await page.evaluate(() => ({ x: window.__lumen.hero.group.position.x, z: window.__lumen.hero.group.position.z }));
await page.keyboard.down('KeyD');
await page.waitForTimeout(2500);
await page.keyboard.up('KeyD');
const p1 = await page.evaluate(() => ({ x: window.__lumen.hero.group.position.x, z: window.__lumen.hero.group.position.z }));
log('moved by D:', (p1.x - p0.x).toFixed(2), (p1.z - p0.z).toFixed(2));
// 持续撞墙：角色不应离开迷宫范围
await page.keyboard.down('KeyS');
await page.waitForTimeout(2500);
await page.keyboard.up('KeyS');
const p2 = await page.evaluate(() => ({ x: window.__lumen.hero.group.position.x, z: window.__lumen.hero.group.position.z }));
log('after S:', p2.x.toFixed(2), p2.z.toFixed(2), 'within bounds:', await page.evaluate(() => { const m = window.__lumen.world.maze, p = window.__lumen.hero.group.position; return Math.abs(p.x) < m.hw && Math.abs(p.z) < m.hh; }));

// 4) 提示
await page.keyboard.press('KeyH');
await page.waitForTimeout(700);
log('hint instances =', await page.evaluate(() => window.__lumen.world && document.getElementById('toast').textContent));
await page.screenshot({ path: path.join(root, 'shots', 'g-hint.png') });

// 5) 逐个收集星光
const orbs = await page.evaluate(() => window.__lumen.world.orbs.map((o) => o.userData.cell));
for (const [i, j] of orbs) {
  await page.evaluate(([a, b]) => window.__lumen.teleport(a, b), [i, j]);
  await page.waitForTimeout(350);
}
await page.waitForTimeout(600);
log('collected =', await page.evaluate(() => window.__lumen.world.collected + '/' + window.__lumen.world.total), 'exit target =', await page.evaluate(() => window.__lumen.world.exit.userData.target));
await page.evaluate(() => window.__lumen.snapCam());
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(root, 'shots', 'g-collected.png') });

// 6) 未收集时出口不触发
// 7) 抵达出口
const exit = await page.evaluate(() => window.__lumen.world.exitCell);
await page.evaluate(([a, b]) => window.__lumen.teleport(a, b), exit);
await page.waitForTimeout(2600);
log('state after exit =', await page.evaluate(() => window.__lumen.state), 'win shown =', await page.evaluate(() => document.getElementById('win').classList.contains('show')));
await page.screenshot({ path: path.join(root, 'shots', 'g-win.png') });

// 8) 再走一次 / 换个世界
await page.click('#btnNext');
await page.waitForTimeout(2500);
log('after next: theme =', await page.evaluate(() => window.__lumen.world.theme.id), 'state =', await page.evaluate(() => window.__lumen.state), 'collected =', await page.evaluate(() => window.__lumen.world.collected));
await page.click('#btnBack');
await page.waitForTimeout(1500);
log('after back: state =', await page.evaluate(() => window.__lumen.state));

log('errors:', errs.length ? errs : 'none');
await browser.close();
