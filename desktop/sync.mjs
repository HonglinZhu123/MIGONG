// 把根目录构建好的 lumen-maze.html 同步到 app/index.html
// 每次改了游戏源码、重新 build.mjs 之后，运行一次即可（npm start / npm run dist 会自动先跑）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, '..', 'lumen-maze.html');
const out = path.join(here, 'app', 'index.html');

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.copyFileSync(src, out);
console.log('已同步', (fs.statSync(out).size / 1024).toFixed(0) + ' KB', '-> app/index.html');
