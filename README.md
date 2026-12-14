# 逐光迷境 · Lumen Maze

在随机生成的 3D 迷宫里，沿着光柱寻找散落的星光。集齐最后一颗，迷宫中离起点最远的那扇光门就会苏醒。

**[下载网页版与源码（ZIP）](https://github.com/HonglinZhu123/MIGONG/archive/refs/heads/main.zip)** · [单文件网页版](./lumen-maze.html) · [开发与打包](#开发与打包) · [反馈问题](https://github.com/HonglinZhu123/MIGONG/issues/new?template=bug_report.yml)

![逐光迷境主界面，异世界的迷宫悬浮在群星之间](docs/screenshots/title.png)

## 第一次玩

1. 下载并解压 ZIP，用支持 WebGL 2 的浏览器打开根目录的 `lumen-maze.html`。也可以在[单文件页面](./lumen-maze.html)点击 **Download raw file**，只下载这一个文件。游玩无需安装 Node.js。
2. 选「微光」和「寻光」，点击「踏入光境」。走近光柱下的星光，左上角会显示收集进度。
3. 迷路时按 **H**，跟着指引找下一颗星光。集齐后再按 **H**，指引会带你去光门。走进光门即可通关。

| 寻光 · 雪山 | 惊梦 · 草原 |
| :---: | :---: |
| ![雪山迷宫中，五颗星光已集齐，光门苏醒](docs/screenshots/snow.png) | ![草原迷宫中，玩家在光门旁遇到巡逻的花妖](docs/screenshots/meadow.png) |
| 没有怪兽，可以慢慢探索。 | 开局有三颗心，每次受伤失去一颗。 |

## 选择挑战

七个场景都支持两种模式。你可以在异世界、雪山、湖泊、草原、都市、海滩和空中浮岛之间切换。选「惊梦」时，用 **− / +** 调整巡逻怪兽的数量。

| 难度 | 迷宫大小 | 需要收集的星光 | 惊梦可选怪兽数 |
| --- | ---: | ---: | ---: |
| 微光 | 7 × 7 | 5 颗 | 1–6 只 |
| 流光 | 10 × 10 | 8 颗 | 1–12 只 |
| 星辉 | 14 × 14 | 11 颗 | 1–12 只 |

通关后选择「再走一次」会重新生成迷宫。最佳用时按场景、难度和模式分别保存在本地，调整怪兽数量不会另开一条纪录。

## 操作

| 操作 | 键盘和鼠标 |
| --- | --- |
| 从标题页开始 | `Enter` |
| 移动 | `W` `A` `S` `D` 或方向键 |
| 旋转视角、调整远近 | 拖动画面、滚动滚轮 |
| 星光指引 | `H`，指引持续 5.5 秒，两次使用至少间隔 9 秒 |
| 显示或隐藏地图 | `M` |
| 桌面版全屏 | `F11` 切换全屏，`Esc` 退出全屏 |

触屏设备可用左下角的虚拟摇杆移动，拖动画面转动视角。右上角的按钮可以唤出指引、开关地图和音乐，或返回标题页。

## 开发与打包

游戏使用 Three.js 渲染场景，esbuild 生成独立 HTML，Electron 将同一份页面封装成 Windows 桌面应用。建议使用 Node.js 24 和 npm。

### 构建网页版

```sh
git clone https://github.com/HonglinZhu123/MIGONG.git
cd MIGONG
npm ci
node build.mjs
```

修改 [src/](./src/) 下的源码后，重新运行 `node build.mjs`，再刷新 `lumen-maze.html`。请将源码和更新后的 HTML 一起提交，方便玩家直接下载最新版本。

### 运行 Windows 桌面版

在仓库根目录执行以下命令。首次运行需要安装桌面端依赖。

```sh
npm --prefix desktop ci
npm --prefix desktop start
```

要生成 Windows x64 安装包和便携版，在仓库根目录运行 `npm --prefix desktop run dist`。输出位于 `desktop/dist/`。

> **桌面版仍显示旧画面？** 启动和打包前，[`sync.mjs`](./desktop/sync.mjs) 会把根目录的 `lumen-maze.html` 复制到 `desktop/app/index.html`。如果改动了 `src/`，请先运行 `node build.mjs`，再重新启动或打包。

### 从哪里开始读代码

| 想了解的内容 | 入口 |
| --- | --- |
| 游戏流程、键盘和触屏操作 | [main.js](./src/main.js)、[index.html](./src/index.html) |
| 随机迷宫、寻路、星光与光门 | [maze.js](./src/maze.js)、[objects.js](./src/objects.js) |
| 角色与怪兽 | [player.js](./src/player.js)、[monsters.js](./src/monsters.js) |
| 场景、天空、特效与音乐 | [themes.js](./src/themes.js)、[sky.js](./src/sky.js)、[fx.js](./src/fx.js)、[audio.js](./src/audio.js) |
| 桌面窗口与打包配置 | [desktop/main.js](./desktop/main.js)、[desktop/package.json](./desktop/package.json) |

### 验证改动

先用「微光」走完一局，检查移动、指引、地图和通关画面。再切到「惊梦」，检查受伤、失败和重试后生命值是否恢复。

[tools/](./tools/) 中的 Playwright 脚本可辅助检查通关流程（`playtest.mjs`）、怪兽交互（`monstertest.mjs`）和场景截图（`shot.mjs`）。脚本当前使用固定的 Windows Chromium 路径，运行前请核对各文件中的 `exe`。截图写入 `shots/`，同名文件会被覆盖。
