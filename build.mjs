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
const tpl = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const html = tpl.replace('/*__BUNDLE__*/', () => js);
fs.writeFileSync(path.join(root, 'lumen-maze.html'), html);
console.log('built lumen-maze.html', (html.length / 1024).toFixed(0) + ' KB');
