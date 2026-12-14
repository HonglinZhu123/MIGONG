// 五中地图专项：局内主角换成新角色 xuang + 界面把“怪物 / 怪兽”说成“老师”
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROME_PATH
  || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1217', 'chrome-win64', 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const errs = [];
const url = pathToFileURL(path.join(root, 'lumen-maze.html')).href;
const shot = (page, name) => page.screenshot({ path: path.join(root, 'shots', name) });
const heroInfo = (page) => page.evaluate(() => {
  const L = window.__lumen;
  return {
    activeIsNew: L.hero === L.stageHero,
    activeName: L.hero.name || 'robe',
    activeVisible: L.hero.group.visible,
    robeVisible: L.robeHero.group.visible,
    newVisible: L.stageHero.group.visible,
    pos: [+L.hero.group.position.x.toFixed(2), +L.hero.group.position.y.toFixed(2), +L.hero.group.position.z.toFixed(2)],
  };
});

// ---------- A. 五中 + 惊梦：标题页 → 待机 → 开局 ----------
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  await page.goto(url + '?theme=7&size=normal&mode=monster');
  await page.waitForFunction(() => window.__lumen && window.__lumen.world, null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  console.log('title: mode desc =', await page.evaluate(() => document.querySelector('#modes .mode:nth-child(2) i').textContent),
    '| stepper hidden =', await page.evaluate(() => document.getElementById('monWrap').classList.contains('hide')));
  const spawn = await page.evaluate(() => {
    const g = window.__lumen.hero.group;
    return [...g.position.toArray(), g.rotation.y];
  });
  await page.click('#startBtn');
  await page.waitForTimeout(2500);
  console.log('standby: step label =', await page.evaluate(() => document.querySelector('#standby .sb-step[data-step="1"]').textContent.trim()),
    '| hint =', await page.evaluate(() => document.getElementById('sbHint').textContent));
  await page.click('#sbTalents .sb-card:nth-child(1)');
  await page.click('#sbNext');
  await page.waitForTimeout(700);
  console.log('step1: hint =', await page.evaluate(() => document.getElementById('sbHint').textContent),
    '| sum =', await page.evaluate(() => document.getElementById('sbSum').textContent),
    '| detail =', await page.evaluate(() => document.getElementById('sbDetail').innerText.replace(/\s+/g, ' ').slice(0, 60)));
  await shot(page, 'hero-step1.png');
  await page.click('#sbMonsters .sb-card:nth-child(1) .sb-inc');
  await page.click('#sbMonsters .sb-card:nth-child(4) .sb-inc');
  await page.click('#sbGo');
  await page.waitForFunction(() => window.__lumen.state === 'play');
  await page.evaluate(expected => {
    const L = window.__lumen, { maze, start } = L.world;
    const g = L.hero.group, actual = [...g.position.toArray(), g.rotation.y];
    // playerCell 会把越界坐标夹到边界格，需同时检查真实位置。
    if (actual.some((v,i) => Math.abs(v-expected[i]) > 1e-5) ||
        Math.abs(g.position.x) >= maze.hw || Math.abs(g.position.z) >= maze.hh ||
        L.playerCell().some((v,i) => v !== start[i])) throw Error('Invalid classroom spawn: '+actual);
  }, spawn);
  await page.waitForTimeout(3000);
  console.log('play: state =', await page.evaluate(() => window.__lumen.state), '| hero =', JSON.stringify(await heroInfo(page)));
  console.log('play: monInfo =', await page.evaluate(() => document.getElementById('monInfo').textContent),
    '| toast =', await page.evaluate(() => document.getElementById('toast').textContent));
  // 走两步，确认动画与尾迹正常
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(900);
  await page.keyboard.up('KeyW');
  await page.evaluate(() => window.__lumen.snapCam());
  await page.waitForTimeout(600);
  await shot(page, 'hero-play.png');
  await page.close();
}

// ---------- B. 五中 + 寻光：直接开局 ----------
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.goto(url + '?theme=7&size=normal&play=1');
  await page.waitForFunction(() => window.__lumen && window.__lumen.world, null, { timeout: 120000 });
  await page.waitForTimeout(3500);
  console.log('calm play: hero =', JSON.stringify(await heroInfo(page)));
  await page.evaluate(() => window.__lumen.snapCam());
  await page.waitForTimeout(600);
  await shot(page, 'hero-calm.png');
  await page.close();
}

// ---------- C. 其他主题：仍是原披风主角 ----------
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.goto(url + '?theme=0&size=normal&play=1');
  await page.waitForFunction(() => window.__lumen && window.__lumen.world, null, { timeout: 120000 });
  await page.waitForTimeout(3000);
  console.log('other theme: hero =', JSON.stringify(await heroInfo(page)),
    '| mode desc =', await page.evaluate(() => document.querySelector('#modes .mode:nth-child(2) i').textContent));
  await page.close();
}

console.log('errors:', errs.length ? errs.join('\n') : 'none');
await browser.close();
if (errs.length) process.exitCode = 1;
