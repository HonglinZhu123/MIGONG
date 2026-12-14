// 逐光迷境 · Electron 主进程
// 只做一件事：开一个窗口，把 app/index.html 装进去。
const { app, BrowserWindow, Menu } = require('electron');
const path = require('node:path');

let win = null;

// 这是一个 WebGL 3D 游戏，某些集显会被 Chromium 的驱动黑名单挡掉而退回软件渲染，
// 画面会变得很卡。这里放行黑名单，优先用真显卡。
app.commandLine.appendSwitch('ignore-gpu-blocklist');

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: '逐光迷境',
    backgroundColor: '#0b0d20',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.ico'),
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false, // 切到后台也保持渲染，避免音乐/动画断掉
    },
  });

  Menu.setApplicationMenu(null); // 不要菜单栏，游戏界面更干净

  win.once('ready-to-show', () => {
    win.show();
    if (process.argv.includes('--fullscreen')) win.setFullScreen(true);
  });

  win.loadFile(path.join(__dirname, 'app', 'index.html'));

  // F11 切换全屏，全屏时 Esc 退出全屏（没有菜单栏时的替代操作）
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      e.preventDefault();
    } else if (input.key === 'Escape' && win.isFullScreen()) {
      win.setFullScreen(false);
      e.preventDefault();
    }
  });

  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => app.quit());
