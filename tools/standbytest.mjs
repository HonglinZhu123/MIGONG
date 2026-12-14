import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = process.env.CHROME_PATH
  || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1217', 'chrome-win64', 'chrome.exe');
// 五中惊梦全流程：标题页隐藏怪兽步进器 → 待机（单选天赋 → 组合怪物，上限 8）
// → 开局（专属 BGM / 天赋生效 / 巡逻技能 / MP3 光束）→ 返回 → 其他主题回归
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
const url = pathToFileURL(path.join(root, 'lumen-maze.html')).href;
await page.goto(url + '?theme=7&size=normal&mode=monster');
await page.waitForFunction(() => window.__lumen && window.__lumen.world, null, { timeout: 120000 });
await page.waitForTimeout(2500);
const q = (fn) => page.evaluate(fn);
const shot = (name) => page.screenshot({ path: path.join(root, 'shots', name) });

console.log('title: stepper hidden =', await q(() => document.getElementById('monWrap').classList.contains('hide')), '| theme =', await q(() => window.__lumen.world.theme.id));
console.log('title: track mode =', await q(() => window.__lumen.audio.trackMode), '| track src =', await q(() => (window.__lumen.audio.trackSrc || '').slice(0, 22)));
await page.click('#startBtn');
await page.waitForTimeout(2500);
console.log('after start: state =', await q(() => window.__lumen.state), '| standby shown =', await q(() => document.getElementById('standby').classList.contains('show')));

// ---------- 第一步：天赋（单选） ----------
console.log('step0: next disabled =', await q(() => document.getElementById('sbNext').disabled), '| go hidden =', await q(() => getComputedStyle(document.getElementById('sbGo')).display === 'none'), '| hint =', await q(() => document.getElementById('sbHint').textContent));
console.log('step0: cards =', JSON.stringify(await q(() => [...document.querySelectorAll('#sbTalents .sb-card')].map((c) => ({ id: c.dataset.id, name: c.querySelector('b').textContent, img: !!c.querySelector('img') })))));
await page.click('#sbTalents .sb-card:nth-child(1)');
await page.waitForTimeout(400);
await page.click('#sbTalents .sb-card:nth-child(2)');
await page.waitForTimeout(400);
console.log('picked talent (clicked 2 cards):', await q(() => window.__lumen.standby.talent), '| on cards =', await q(() => [...document.querySelectorAll('#sbTalents .sb-card.on')].map((c) => c.dataset.id)), '| next disabled =', await q(() => document.getElementById('sbNext').disabled));
console.log('detail =', await q(() => document.getElementById('sbDetail').innerText.replace(/\s+/g, ' ').slice(0, 70)));
await shot('int-step1.png');
await page.click('#sbNext');
await page.waitForTimeout(800);

// ---------- 第二步：怪物（自由组合，上限 8） ----------
console.log('step1: data-step =', await q(() => document.getElementById('standby').dataset.step), '| go disabled =', await q(() => document.getElementById('sbGo').disabled), '| hint =', await q(() => document.getElementById('sbHint').textContent));
console.log('step1: cards =', JSON.stringify(await q(() => [...document.querySelectorAll('#sbMonsters .sb-card')].map((c) => ({ id: c.dataset.id, name: c.querySelector('b').textContent, img: !!c.querySelector('img') })))));
for (let i = 0; i < 10; i++) {
  if (await q(() => document.querySelector('#sbMonsters .sb-card:nth-child(1) .sb-inc').disabled)) break;
  await page.click('#sbMonsters .sb-card:nth-child(1) .sb-inc');
}
await page.waitForTimeout(300);
console.log('cap test: total =', await q(() => Object.values(window.__lumen.standby.monsters).reduce((a, b) => a + b, 0)), '| inc disabled =', await q(() => document.querySelector('#sbMonsters .sb-card:nth-child(1) .sb-inc').disabled), '| sum =', await q(() => document.getElementById('sbSum').textContent));
for (let i = 0; i < 6; i++) {
  if (await q(() => document.querySelector('#sbMonsters .sb-card:nth-child(1) .sb-dec').disabled)) break;
  await page.click('#sbMonsters .sb-card:nth-child(1) .sb-dec');
}
await page.click('#sbMonsters .sb-card:nth-child(3) .sb-inc');
await page.waitForTimeout(400);
console.log('picked monsters:', JSON.stringify(await q(() => window.__lumen.standby.monsters)), '| go disabled =', await q(() => document.getElementById('sbGo').disabled));
await shot('int-step2.png');

// ---------- 开局 ----------
await page.click('#sbGo');
await page.waitForTimeout(3000);
console.log('after go: state =', await q(() => window.__lumen.state), '| standby shown =', await q(() => document.getElementById('standby').classList.contains('show')));
console.log('monsters =', JSON.stringify(await q(() => window.__lumen.world.monsters.map((m) => m.model.kind || m.name))), '| skills =', await q(() => !!window.__lumen.world.skills), '| skillFX =', await q(() => !!window.__lumen.world.skillFX));
console.log('talent enabled =', JSON.stringify(await q(() => [...(window.__lumen.world.talents?.enabled || [])])), '| hud =', await q(() => document.getElementById('talentPill').innerText.replace(/\s+/g, ' ')), '| pill shown =', await q(() => document.getElementById('talentPill').style.display !== 'none'));
console.log('orbs = MP3:', await q(() => !!window.__lumen.world.orbs[0].userData.model), '| count =', await q(() => window.__lumen.world.orbs.length));
console.log('track: mode =', await q(() => window.__lumen.audio.trackMode), '| paused =', await q(() => window.__lumen.audio.trackEl?.paused), '| currentTime =', await q(() => +(window.__lumen.audio.trackEl?.currentTime || 0).toFixed(2)), '| procedural pad voices =', await q(() => window.__lumen.audio.padVoices.length));
await shot('int-play.png');

// 天赋：E 越墙（第二步点的是羽球达人）
const before = await q(() => { const p = window.__lumen.hero.group.position; return [+p.x.toFixed(2), +p.z.toFixed(2)]; });
await page.keyboard.down('KeyW');
await page.waitForTimeout(350);
await page.keyboard.press('KeyE');
await page.waitForTimeout(150);
await page.keyboard.up('KeyW');
await page.waitForTimeout(400);
const after = await q(() => { const p = window.__lumen.hero.group.position; return [+p.x.toFixed(2), +p.z.toFixed(2)]; });
console.log('jump (E): pos', JSON.stringify(before), '→', JSON.stringify(after), '| jumpsLeft =', await q(() => window.__lumen.world.talents.jumpsLeft), '| cooldown =', await q(() => +window.__lumen.world.talents.jumpCooldown.toFixed(1)));

// 怪兽撞到人：扣血 + 音轨提速
await q(() => { const w = window.__lumen.world, m = w.monsters[0]; window.__lumen.teleport(m.cell[0], m.cell[1]); });
await page.waitForTimeout(1500);
console.log('hit: hp =', await q(() => window.__lumen.world.hp), '| playbackRate =', await q(() => +window.__lumen.audio.trackEl.playbackRate.toFixed(3)), '| slowLeft =', await q(() => +window.__lumen.world.skills.slowLeft.toFixed(2)));

// ---------- 返回与其他主题回归 ----------
await page.click('#btnBack');
await page.waitForTimeout(1500);
console.log('after back: state =', await q(() => window.__lumen.state), '| track mode =', await q(() => window.__lumen.audio.trackMode));
await page.click('.card:nth-child(2)');
await page.waitForTimeout(1500);
console.log('other theme: track mode =', await q(() => window.__lumen.audio.trackMode), '| orbs = MP3:', await q(() => !!window.__lumen.world.orbs[0].userData.model), '| monsters =', await q(() => window.__lumen.world.monsters.length), '| skills =', await q(() => !!window.__lumen.world.skills));
await page.click('.mode:nth-child(2)');
await page.waitForTimeout(1200);
await page.click('#startBtn');
await page.waitForTimeout(1500);
console.log('other theme monster mode: state =', await q(() => window.__lumen.state), '| monsters =', await q(() => window.__lumen.world.monsters.map((m) => m.name)));
// 五中 + 寻光：直接开局（无怪兽、无天赋、无技能）
await page.click('#btnBack');
await page.waitForTimeout(1200);
await page.click('.card:nth-child(8)');
await page.waitForTimeout(1500);
await page.click('.mode:nth-child(1)');
await page.waitForTimeout(1200);
await page.click('#startBtn');
await page.waitForTimeout(1500);
console.log('classroom calm: state =', await q(() => window.__lumen.state), '| monsters =', await q(() => window.__lumen.world.monsters.length), '| talents =', await q(() => !!window.__lumen.world.talents), '| orbs = MP3:', await q(() => !!window.__lumen.world.orbs[0].userData.model), '| track =', await q(() => window.__lumen.audio.trackMode));
console.log('errors:', errs.length ? errs : 'none');
await browser.close();
