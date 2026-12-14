import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const r = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  write: false,
  target: 'es2020',
  legalComments: 'none',
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

/* 需要内嵌进单文件的资源：五中专属 BGM、天赋图标、巡逻角色头像。
 * 图标 / 头像由 `node tools/make-assets.mjs` 预先缩小到 160×160 后放在 assets/。 */
const dataUri = (file, mime) => `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
const assets = { tracks: {}, talents: {}, patrols: {} };
const trackFile = path.join(root, 'classroom-bgm/bgm.mp3');
if (fs.existsSync(trackFile)) assets.tracks.classroom = dataUri(trackFile, 'audio/mpeg');
for (const key of ['talents', 'patrols']) {
  const dir = path.join(root, 'assets', key);
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith('.png')) assets[key][path.basename(f, '.png')] = dataUri(path.join(dir, f), 'image/png');
  }
}
const assetScript = `<script>window.__LUMEN_ASSETS=${JSON.stringify(assets).replace(/<\/script/gi, '<\\/script')};</script>`;

const tpl = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const withAssets = tpl.replace('<script>/*__BUNDLE__*/</script>', () => `${assetScript}\n<script>/*__BUNDLE__*/</script>`);
const html = withAssets.replace('/*__BUNDLE__*/', () => js);
fs.writeFileSync(path.join(root, 'lumen-maze.html'), html);
const extra = Object.values(assets).reduce((n, g) => n + Object.values(g).reduce((s, v) => s + v.length, 0), 0);
console.log('built lumen-maze.html', (html.length / 1024).toFixed(0) + ' KB', '（内嵌资源', (extra / 1024).toFixed(0) + ' KB）');
