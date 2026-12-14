// 天赋与巡逻技能专项测试：泡面吃涨了(Q) / 羽球达人(E) / 博学者的伪装(被动) + 牛KO 飞扇 + ×张伟 红温通报
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const exe = process.env.CHROME_PATH || path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1217', 'chrome-win64', 'chrome.exe');
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl'] });
const errs = [];
const run = async (talent, picks) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  await page.goto(pathToFileURL(path.join(root, 'lumen-maze.html')).href + '?theme=7&size=normal&mode=monster');
  await page.waitForFunction(() => window.__lumen && window.__lumen.world, null, { timeout: 120000 });
  await page.waitForTimeout(2000);
  await page.click('#startBtn');
  await page.waitForTimeout(2200);
  await page.click(`#sbTalents .sb-card[data-id="${talent}"]`);
  await page.click('#sbNext');
  await page.waitForTimeout(700);
  for (const [kind, n] of Object.entries(picks)) for (let i = 0; i < n; i++) await page.click(`#sbMonsters .sb-card[data-id="${kind}"] .sb-inc`);
  await page.click('#sbGo');
  await page.waitForTimeout(2600);
  const q = (fn, arg) => page.evaluate(fn, arg);
  console.log(`--- 天赋 ${talent} / 怪物 ${JSON.stringify(picks)} ---`);
  console.log('hud pill display =', await q(() => getComputedStyle(document.getElementById('talentPill')).display), '| text =', await q(() => document.getElementById('talentPill').innerText.replace(/\s+/g, ' ')), '| monInfo =', await q(() => document.getElementById('monInfo').textContent));
  if (talent === 'sprint') {
    await page.keyboard.press('KeyQ');
    await page.waitForTimeout(300);
    console.log('Q: sprintLeft =', await q(() => +window.__lumen.world.talents.sprintLeft.toFixed(2)), '| speedFactor =', await q(() => window.__lumen.world.talents.speedFactor), '| hud =', await q(() => document.getElementById('talentState').textContent));
  }
  if (talent === 'jump') {
    const spot = await q(() => {
      const L = window.__lumen, m = L.world.maze;
      for (let j = 0; j < m.H; j++) for (let i = 0; i < m.W - 1; i++) {
        if (m.vW[j][i + 1] && i > 0 && i < m.W - 2 && j > 0 && j < m.H - 1) { L.teleport(i, j); return [i, j]; }
      }
      return null;
    });
    console.log('teleport to', JSON.stringify(spot));
    await page.waitForTimeout(800);
    await q(() => { window.__lumen.hero.group.rotation.y = Math.atan2(1, 0); });
    await page.waitForTimeout(800);
    const before = await q(() => { const p = window.__lumen.hero.group.position; return [+p.x.toFixed(2), +p.z.toFixed(2)]; });
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(800);
    const after = await q(() => { const p = window.__lumen.hero.group.position; return [+p.x.toFixed(2), +p.z.toFixed(2)]; });
    console.log('E: pos', JSON.stringify(before), '→', JSON.stringify(after), '| jumpsLeft =', await q(() => window.__lumen.world.talents.jumpsLeft), '| cooldown =', await q(() => +window.__lumen.world.talents.jumpCooldown.toFixed(1)), '| hud =', await q(() => document.getElementById('talentState').textContent));
  }
  if (talent === 'disguise') {
    await page.waitForFunction(() => window.__lumen.world.talents.hidden, null, { timeout: 180000 }).catch(() => {});
    console.log('静止到隐身: hidden =', await q(() => window.__lumen.world.talents.hidden), '| still =', await q(() => +window.__lumen.world.talents.still.toFixed(2)), '| hud =', await q(() => document.getElementById('talentState').textContent), '| monsters chasing =', await q(() => window.__lumen.world.monsters.map((m) => m.chaseMem > 0)));
  }
  if (picks.fan) {
    // 把玩家放到牛KO 的直线视野内，观察是否投扇
    await q(() => {
      const L = window.__lumen, w = L.world, mo = w.monsters.find((m) => m.model.kind === 'fan');
      if (!mo) return;
      L.teleport(mo.cell[0], mo.cell[1]);
    });
    await page.waitForTimeout(2500);
    console.log('fan: fans =', await q(() => window.__lumen.world.skills.fans.length), '| slowLeft =', await q(() => +window.__lumen.world.skills.slowLeft.toFixed(2)), '| speedFactor =', await q(() => window.__lumen.world.skills.speedFactor));
  }
  if (picks.floral) {
    await q(() => { const L = window.__lumen, mo = L.world.monsters.find((m) => m.model.kind === 'floral'); if (mo) L.teleport(mo.cell[0], mo.cell[1]); });
    await page.waitForTimeout(1200);
    console.log('floral: alarm =', await q(() => window.__lumen.world.skills.alarm), '| states =', await q(() => [...window.__lumen.world.skills.states.values()].map((s) => ({ sees: s.sees, rage: s.rage, informed: s.informed }))));
  }
  await page.screenshot({ path: path.join(root, 'shots', `tal-${talent}.png`) });
  await page.close();
};
await run('sprint', { suit: 1 });
await run('jump', { rider: 1 });
await run('disguise', { fan: 1, floral: 1 });
console.log('errors:', errs.length ? errs : 'none');
await browser.close();
