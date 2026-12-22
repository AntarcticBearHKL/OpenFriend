'use strict';

const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, screen, shell, globalShortcut, powerMonitor, dialog, session, clipboard, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const { Store, deepMerge, normalizeTtsSettings, normalizeLive2dSettings } = require('./store');
const { LLMClient } = require('./llm');
const { ContextService } = require('./context');
const { Companion } = require('./companion');
const { CognitiveLoop } = require('./loop');
const { listTools, TOOL_CATEGORIES } = require('./tools');
const { EmbeddingService } = require('./embedding');
const { ScreenService } = require('./screen');
const vision = require('./vision');
const deepseek = require('./deepseek');
const { TTSService } = require('./tts');
const folders = require('./folders');

const ROOT = path.join(__dirname, '..', '..');
const DEEPSEEK_BASE_URL = 'https://api.deepseek.com/v1';
const OFFICIAL_API_URLS = new Set([
  'https://platform.deepseek.com/api_keys',
  'https://fish.audio/app/api-keys'
]);
const IS_SHOT_LIVE = process.argv.includes('--shot-live');
const IS_SHOT = process.argv.includes('--shot') || IS_SHOT_LIVE;
const IS_DEV = process.argv.includes('--dev');

// The app has a light macaron interface; keep native menus/dialogs light too.
nativeTheme.themeSource = 'light';

if (IS_SHOT && !IS_SHOT_LIVE) {
  app.setPath('userData', path.join(ROOT, '.tmp-shot'));
  fs.rmSync(path.join(ROOT, '.tmp-shot'), { recursive: true, force: true });
} else if (!app.isPackaged) {
  app.setPath('userData', path.join(ROOT, '.data'));
}

app.setName('OpenFriend');
app.setAppUserModelId('com.openfriend.app');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// PixiJS generates shaders at runtime and needs unsafe-eval. All scripts are
// local; the pet window's CSP still restricts sources to self/file/http(s).
if (!app.isPackaged) process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = 'true';

app.on('web-contents-created', (_event, contents) => {
  contents.on('console-message', (...args) => {
    const details = args[0];
    const level = typeof args[1] === 'number' ? args[1] : details?.level;
    const message = typeof args[2] === 'string' ? args[2] : details?.message;
    if (level >= 2 || level === 'error') console.error('[renderer]', message || details);
  });
  contents.on('render-process-gone', (_e, details) => {
    console.error('[renderer] process gone:', details?.reason || details);
  });
});

let store;
let companion;
let cognitiveLoop;
let tts = null;
let contextService;
let screenService;
let screenReadBusy = false;
let petWindow = null;
let petDragImmediate = null;
let petDragActive = false;
let petMouseInteractive = false;
let panelWindow = null;
let tray = null;
let isQuitting = false;
let clickThrough = false;
let moveTimer = null;
let trayMenu = null;
let balanceCache = { at: 0, data: null };

function readPersona() {
  const file = path.join(ROOT, 'data', 'persona.json');
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    console.error('[openfriend] persona load failed:', error);
    return {
      name: '大肥鱼',
      style: '温柔，但有自己的判断。',
      likes: [],
      dislikes: [],
      boundaries: []
    };
  }
}

function broadcast(channel, payload) {
  for (const win of [petWindow, panelWindow]) {
    if (win && !win.isDestroyed()) {
      try {
        win.webContents.send(channel, payload);
      } catch {
        // window is unloading
      }
    }
  }
}

function buildPetWindow() {
  const settings = store.data.settings.window;
  const workArea = screen.getPrimaryDisplay().workArea;
  const width = 380;
  // Reserve room above the character for a stable speech bubble. The window
  // grows upward while the character stays anchored to the bottom.
  const height = Math.max(600, Math.min(760, workArea.height - 8));
  const previousHeight = Number(settings.petHeight) || 560;
  const x = Number.isFinite(settings.x) ? settings.x : workArea.x + workArea.width - width - 24;
  let y = Number.isFinite(settings.y)
    ? settings.y + previousHeight - height
    : workArea.y + workArea.height - height - 16;
  y = Math.max(workArea.y, Math.min(y, workArea.y + workArea.height - height));
  settings.petHeight = height;
  settings.x = x;
  settings.y = y;
  store.save();

  petWindow = new BrowserWindow({
    width,
    height,
    x,
    y,
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    show: false,
    alwaysOnTop: settings.alwaysOnTop !== false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  });

  const keepPetTransparent = () => {
    if (!petWindow || petWindow.isDestroyed()) return;
    try {
      petWindow.setBackgroundColor('#00000000');
    } catch {
      // window is closing or the platform rejected the color
    }
  };

  keepPetTransparent();
  petWindow.setAlwaysOnTop(settings.alwaysOnTop !== false, 'floating');
  petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  petWindow.setIgnoreMouseEvents(true, { forward: true });
  petWindow.loadFile(path.join(__dirname, '..', 'renderer', 'pet', 'index.html'));

  petWindow.once('ready-to-show', () => {
    petWindow.show();
    applyPetMouseMode();
    if (IS_DEV) petWindow.webContents.openDevTools({ mode: 'detach' });
  });

  for (const eventName of ['show', 'focus', 'blur', 'resize', 'restore']) {
    petWindow.on(eventName, keepPetTransparent);
  }
  petWindow.webContents.on('did-finish-load', keepPetTransparent);

  const rememberPetPosition = () => {
    keepPetTransparent();
    if (moveTimer) clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      if (!petWindow || petWindow.isDestroyed()) return;
      const [x, y] = petWindow.getPosition();
      store.data.settings.window.x = x;
      store.data.settings.window.y = y;
      store.save();
    }, 250);
  };

  // Windows emits `move`; macOS emits `moved`. Listening to both keeps the
  // last drag position across restarts and renderer reloads.
  petWindow.on('move', rememberPetPosition);
  petWindow.on('moved', rememberPetPosition);

  petWindow.on('close', () => {
    if (!petWindow || petWindow.isDestroyed()) return;
    const [x, y] = petWindow.getPosition();
    store.data.settings.window.x = x;
    store.data.settings.window.y = y;
    store.save();
  });

  petWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  petWindow.on('closed', () => {
    petWindow = null;
    petDragActive = false;
    petMouseInteractive = false;
    if (petDragImmediate) clearImmediate(petDragImmediate);
    petDragImmediate = null;
  });
}

let panelStateTimer = null;

function getSavedPanelBounds() {
  const saved = store?.data?.settings?.window?.panelBounds;
  if (!saved) return null;
  const width = Math.max(960, Number(saved.width) || 1200);
  const height = Math.max(640, Number(saved.height) || 800);
  const x = Number(saved.x);
  const y = Number(saved.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const visible = screen.getAllDisplays().some((display) => {
    const b = display.workArea;
    return x < b.x + b.width && x + width > b.x && y < b.y + b.height && y + height > b.y;
  });
  return visible ? { x, y, width, height } : null;
}

function savePanelWindowState() {
  if (!panelWindow || panelWindow.isDestroyed()) return;
  const maximized = panelWindow.isMaximized();
  const fullscreen = panelWindow.isFullScreen();
  const bounds = (maximized || fullscreen) ? panelWindow.getNormalBounds() : panelWindow.getBounds();
  if (!bounds || !bounds.width || !bounds.height) return;
  store.data.settings.window.panelBounds = {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height
  };
  store.data.settings.window.panelMaximized = maximized;
  store.data.settings.window.panelFullscreen = fullscreen;
  store.save();
}

function scheduleSavePanelWindowState() {
  if (panelStateTimer) clearTimeout(panelStateTimer);
  panelStateTimer = setTimeout(() => {
    panelStateTimer = null;
    savePanelWindowState();
  }, 300);
  if (panelStateTimer.unref) panelStateTimer.unref();
}

function buildPanelWindow() {
  const savedBounds = getSavedPanelBounds();
  const savedWindow = store.data.settings.window || {};
  panelWindow = new BrowserWindow({
    width: savedBounds?.width || 1200,
    height: savedBounds?.height || 800,
    ...(savedBounds ? { x: savedBounds.x, y: savedBounds.y } : {}),
    minWidth: 960,
    minHeight: 640,
    frame: false,
    show: false,
    alwaysOnTop: false,
    backgroundColor: '#fff7f3',
    title: 'OpenFriend',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });

  panelWindow.loadFile(path.join(__dirname, '..', 'renderer', 'panel', 'index.html'));
  panelWindow.once('ready-to-show', () => {
    // The window is created hidden. Do not hide it again here: showPanel()
    // may have been called before the first paint completed.
    if (savedWindow.panelFullscreen) panelWindow.setFullScreen(true);
    else if (savedWindow.panelMaximized) panelWindow.maximize();
    else if (!savedBounds) panelWindow.center();
    if (IS_DEV) panelWindow.webContents.openDevTools({ mode: 'detach' });
  });

  panelWindow.on('close', (event) => {
    if (!isQuitting) {
      savePanelWindowState();
      event.preventDefault();
      panelWindow.hide();
    }
  });
  panelWindow.on('hide', () => {
    savePanelWindowState();
    panelWindow.setAlwaysOnTop(false);
  });
  for (const event of ['move', 'resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) {
    panelWindow.on(event, scheduleSavePanelWindowState);
  }

  panelWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function showPanel() {
  if (!panelWindow || panelWindow.isDestroyed()) {
    buildPanelWindow();
  }
  // Only the pet window is always on top. The panel is a normal
  // window and restores whatever size/state it was closed with.
  panelWindow.setAlwaysOnTop(false);
  if (panelWindow.isMinimized()) panelWindow.restore();
  panelWindow.show();
  panelWindow.moveTop();
  panelWindow.focus();
}

function togglePanel() {
  if (panelWindow && panelWindow.isVisible()) panelWindow.hide();
  else showPanel();
}

function applyPetMouseMode() {
  if (!petWindow || petWindow.isDestroyed()) return;
  const ignore = clickThrough || (!petMouseInteractive && !petDragActive);
  petWindow.setIgnoreMouseEvents(ignore, { forward: true });
}

function savePetPosition() {
  if (!petWindow || petWindow.isDestroyed()) return;
  const [x, y] = petWindow.getPosition();
  store.data.settings.window.x = x;
  store.data.settings.window.y = y;
  store.save();
}

function startPetDrag() {
  if (!petWindow || petWindow.isDestroyed()) return;
  if (petDragImmediate) clearImmediate(petDragImmediate);
  const start = screen.getCursorScreenPoint();
  const [x, y] = petWindow.getPosition();
  let lastX = x;
  let lastY = y;
  let lastMoveAt = 0;
  const frameMs = 1000 / 120;
  petDragActive = true;
  petMouseInteractive = true;
  applyPetMouseMode();

  const tick = () => {
    if (!petDragActive || !petWindow || petWindow.isDestroyed()) {
      if (petDragActive) endPetDrag();
      return;
    }
    const now = performance.now();
    if (now - lastMoveAt >= frameMs - 0.25) {
      lastMoveAt = now;
      const point = screen.getCursorScreenPoint();
      const nextX = x + point.x - start.x;
      const nextY = y + point.y - start.y;
      if (nextX !== lastX || nextY !== lastY) {
        petWindow.setPosition(nextX, nextY, false);
        lastX = nextX;
        lastY = nextY;
      }
    }
    petDragImmediate = setImmediate(tick);
  };
  petDragImmediate = setImmediate(tick);
}

function endPetDrag() {
  if (petDragImmediate) clearImmediate(petDragImmediate);
  petDragImmediate = null;
  if (!petDragActive) return;
  petDragActive = false;
  savePetPosition();
}

function setClickThrough(value) {
  clickThrough = Boolean(value);
  store.data.settings.window.clickThrough = clickThrough;
  store.save();
  applyPetMouseMode();
  updateTrayMenu();
  broadcast('app:click-through', clickThrough);
}

function setAlwaysOnTop(value) {
  store.data.settings.window.alwaysOnTop = Boolean(value);
  store.save();
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.setAlwaysOnTop(Boolean(value), 'floating');
  }
  updateTrayMenu();
  if (companion) broadcast('state', companion.getState());
}

function updateTrayMenu() {
  if (!tray) return;
  const alwaysOnTop = store.data.settings.window.alwaysOnTop !== false;
  const login = app.getLoginItemSettings().openAtLogin;
  const menu = Menu.buildFromTemplate([
    { label: '打开 OpenFriend', click: showPanel },
    { type: 'separator' },
    {
      label: '桌宠置顶',
      type: 'checkbox',
      checked: alwaysOnTop,
      click: () => setAlwaysOnTop(!alwaysOnTop)
    },
    {
      label: '开机启动',
      type: 'checkbox',
      checked: login,
      click: () => {
        app.setLoginItemSettings({ openAtLogin: !login });
        updateTrayMenu();
      }
    },
    { type: 'separator' },
    {
      label: '显示 / 隐藏桌宠',
      click: () => {
        if (!petWindow) return;
        if (petWindow.isVisible()) petWindow.hide();
        else petWindow.show();
      }
    },
    { label: '打开数据目录', click: () => shell.openPath(app.getPath('userData')) },
    { type: 'separator' },
    { label: '退出', click: () => { isQuitting = true; app.quit(); } }
  ]);
  trayMenu = menu;
  // Windows' automatic context-menu wiring can be swallowed by tray click
  // handlers; pop it up explicitly from right-click instead.
  if (process.platform !== 'win32') tray.setContextMenu(menu);
}

function buildTray() {
  const iconPath = path.join(ROOT, 'assets', 'icon.png');
  let image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty()) image = nativeImage.createEmpty();
  tray = new Tray(image);
  tray.setToolTip('OpenFriend');
  tray.on('click', togglePanel);
  tray.on('double-click', showPanel);
  tray.on('right-click', () => {
    if (!trayMenu) updateTrayMenu();
    if (trayMenu) tray.popUpContextMenu(trayMenu);
  });
  updateTrayMenu();
}


function recordScreenUsage(record) {
  if (!store) return;
  const usage = store.data.screenUsage || {
    count: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    last: null,
    history: []
  };
  if (record.vision) {
    if (!usage.benchmark) usage.benchmark = record;
    usage.count = Number(usage.count || 0) + 1;
    usage.promptTokens = Number(usage.promptTokens || 0) + record.promptTokens;
    usage.completionTokens = Number(usage.completionTokens || 0) + record.completionTokens;
    usage.totalTokens = Number(usage.totalTokens || 0) + record.totalTokens;
    usage.history = [...(usage.history || []), record].slice(-48);
  }
  usage.last = record;
  store.data.screenUsage = usage;
  store.save();
}

async function captureScreenForTool(args = {}) {
  if (!screenService) return { ok: false, error: '屏幕服务还没有准备好' };
  if (screenReadBusy) return { ok: false, error: '正在读取屏幕' };
  screenReadBusy = true;
  broadcast('bubble', { text: '我看一眼你的屏幕…', duration: 4000 });
  try {
    const result = await screenService.read();
    let summary = '';
    let visionError = '';
    let visionUsage = null;
    if (store.data.settings.llm.apiKey && result.buffer) {
      try {
        const analyzed = await vision.analyzeImage({
          imageBuffer: result.buffer,
          baseUrl: DEEPSEEK_BASE_URL,
          apiKey: store.data.settings.llm.apiKey,
          model: 'deepseek-flash',
          prompt: '你在看用户的屏幕。用户明确要求你查看屏幕内容；屏幕角落里的透明动画桌宠是你自己，不是别人的立绘或素材。用 1 到 2 句中文描述用户正在做什么，以及屏幕上真正值得注意的内容；不要逐字朗读所有文字，也不要点评自己。'
        });
        summary = analyzed.text;
        visionUsage = analyzed.usage;
      } catch (error) {
        visionError = error.message || String(error);
      }
    } else if (result.buffer) {
      visionError = '还没有配置 DeepSeek API Key';
    }
    const record = {
      at: Date.now(),
      source: 'tool',
      width: result.width,
      height: result.height,
      vision: Boolean(summary),
      promptTokens: Number(visionUsage?.promptTokens) || 0,
      completionTokens: Number(visionUsage?.completionTokens) || 0,
      totalTokens: Number(visionUsage?.totalTokens) || 0,
      cachedTokens: Number(visionUsage?.cachedTokens) || 0,
      visionError: visionError || null
    };
    recordScreenUsage(record);
    return {
      ok: Boolean(result.text || summary),
      summary,
      text: String(result.text || '').slice(0, 3000),
      width: result.width,
      height: result.height,
      display: result.display,
      ...(args?.preview === true && result.buffer
        ? { preview: `data:image/png;base64,${result.buffer.toString('base64')}` }
        : {}),
      visionError: visionError || undefined,
      error: result.text || summary ? undefined : '没有识别到屏幕内容'
    };
  } catch (error) {
    return { ok: false, error: error.message || String(error) };
  } finally {
    screenReadBusy = false;
  }
}

function registerIpc() {
  ipcMain.handle('app:get-state', () => companion.getState());
  ipcMain.handle('loop:get-state', () => cognitiveLoop?.getState() || null);
  ipcMain.handle('tools:list', () => ({ ok: true, tools: listTools(), categories: TOOL_CATEGORIES }));
  ipcMain.handle('tools:test', async (_event, name, args) => {
    if (!companion) return { ok: false, error: '应用还没有准备好' };
    return companion.testTool(name, args || {});
  });
  ipcMain.handle('tts:speak', async (_event, text, token) => {
    if (!tts) return { ok: false, error: '语音服务还没有准备好' };
    return tts.speak(text, { notify: true, token });
  });
  ipcMain.handle('tts:stop', () => {
    tts?.stop();
    return { ok: true };
  });
  ipcMain.handle('loop:get-events', (_event, limit) => cognitiveLoop?.getEvents(limit) || []);
  ipcMain.handle('loop:control', async (_event, action) => {
    if (!cognitiveLoop) return { ok: false, error: '循环还没有启动' };
    if (action === 'pause') return { ok: true, state: cognitiveLoop.pause() };
    if (action === 'resume') return { ok: true, state: cognitiveLoop.resume() };
    if (action === 'step') return cognitiveLoop.step();
    if (action === 'force') {
      return cognitiveLoop.force();
    }
    if (action === 'quiet2h') {
      return { ok: true, state: cognitiveLoop.setQuiet(2 * 3600_000) };
    }
    if (action === 'quietToday') {
      const end = new Date();
      end.setHours(23, 59, 59, 999);
      return { ok: true, state: cognitiveLoop.setQuietUntil(end.getTime()) };
    }
    if (action === 'resumeProactive') {
      return { ok: true, state: cognitiveLoop.resumeProactive() };
    }
    return { ok: false, error: `未知循环操作：${action}` };
  });
  ipcMain.handle('app:get-version', () => app.getVersion());
  ipcMain.handle('models:balance', async () => {
    try {
      const data = await require('./balance').getAllBalances(store.data.settings);
      return { ok: true, data };
    } catch (error) {
      return { ok: false, error: error.message || String(error) };
    }
  });

  ipcMain.handle('deepseek:balance', async () => {
    const cfg = store.data.settings.llm;
    if (!deepseek.isDeepSeek(cfg.baseUrl || DEEPSEEK_BASE_URL)) return { ok: false, error: '当前不是 DeepSeek 接口' };
    if (!cfg.apiKey) return { ok: false, error: '还没有配置 DeepSeek API key' };
    if (balanceCache.data && Date.now() - balanceCache.at < 30000) {
      return { ok: true, data: balanceCache.data, cached: true };
    }
    try {
      const data = await deepseek.getBalance({ apiKey: cfg.apiKey, baseUrl: cfg.baseUrl || DEEPSEEK_BASE_URL });
      balanceCache = { at: Date.now(), data };
      return { ok: true, data };
    } catch (error) {
      return { ok: false, error: error.message || String(error) };
    }
  });

  ipcMain.handle('chat:send', async (_event, text) => {
    return companion.handleUserMessage(text);
  });



  ipcMain.handle('settings:update', async (_event, patch) => {
    if (!patch || typeof patch !== 'object') return { ok: false, error: '无效设置' };
    const safe = JSON.parse(JSON.stringify(patch));
    if (safe.llm) {
      if (safe.llm.apiKey === '') delete safe.llm.apiKey;
      if (safe.llm.apiKey === null) safe.llm.apiKey = '';
    }
    if (safe.tts) {
      delete safe.tts.provider;
      delete safe.tts.elevenlabs;
      const fish = safe.tts.fish;
      if (fish) {
        if (fish.apiKey === '') delete fish.apiKey;
        if (fish.apiKey === null) fish.apiKey = '';
        if (fish.model != null) fish.model = String(fish.model).slice(0, 80);
        if (fish.voiceId != null) fish.voiceId = String(fish.voiceId).slice(0, 160);
      }
    }
    store.data.settings = deepMerge(store.data.settings, safe);
    normalizeTtsSettings(store.data.settings);
    normalizeLive2dSettings(store.data.settings);
    store.data.settings.llm.temperature = Math.max(0, Math.min(2, Number(store.data.settings.llm.temperature) || 0.9));
    store.data.settings.llm.maxTokens = Math.max(64, Math.min(4096, Number(store.data.settings.llm.maxTokens) || 600));
    store.data.settings.chat = store.data.settings.chat || {};
    store.data.settings.chat.typeSpeed = Math.max(5, Math.min(120, Number(store.data.settings.chat.typeSpeed) || 32));
    store.data.settings.context.pollSec = Math.max(8, Math.min(120, Number(store.data.settings.context.pollSec) || 25));
    store.data.settings.live2d.scale = Math.max(0.6, Math.min(1.2, Number(store.data.settings.live2d.scale) || 1));
    store.save();
    if (safe.tts) tts?.stop();
    balanceCache = { at: 0, data: null };
    if (safe.context) contextService.setEnabled(store.data.settings.context.enabled !== false);
    if (safe.window && Object.prototype.hasOwnProperty.call(safe.window, 'clickThrough')) {
      setClickThrough(store.data.settings.window.clickThrough);
    }
    if (safe.window && Object.prototype.hasOwnProperty.call(safe.window, 'alwaysOnTop')) {
      setAlwaysOnTop(store.data.settings.window.alwaysOnTop);
    }
    broadcast('state', companion.getState());
    return { ok: true, state: companion.getState() };
  });

  ipcMain.handle('persona:update', async (_event, patch) => {
    if (!patch || typeof patch !== 'object') return { ok: false, error: '无效人格' };
    store.data.persona = deepMerge(store.data.persona, patch);
    for (const key of ['nameEn', 'age', 'birthday', 'role', 'greeting']) {
      delete store.data.persona[key];
    }
    store.save();
    broadcast('state', companion.getState());
    return { ok: true, state: companion.getState() };
  });

  ipcMain.handle('persona:preview', async () => {
    try {
      return { ok: true, prompt: companion.previewSystemPrompt() };
    } catch (error) {
      return { ok: false, error: error.message || String(error) };
    }
  });

  ipcMain.handle('app:open-external', async (_event, url) => {
    if (typeof url !== 'string' || !OFFICIAL_API_URLS.has(url)) {
      return { ok: false, error: '不允许打开这个地址' };
    }
    try {
      await shell.openExternal(url);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message || String(error) };
    }
  });

  ipcMain.handle('action', async (_event, name, payload) => {
    if (name === 'open_data_dir') {
      await shell.openPath(app.getPath('userData'));
      return { ok: true };
    }
    if (name === 'set_click_through') {
      setClickThrough(Boolean(payload?.value));
      return { ok: true, value: clickThrough };
    }
    return companion.action(name, payload || {});
  });

  ipcMain.handle('pet:expression', async (_event, name) => {
    if (!petWindow || petWindow.isDestroyed()) return { ok: false, error: '桌宠窗口还没有准备好' };
    const expression = name == null ? null : String(name).slice(0, 100);
    petWindow.webContents.send('expression', expression);
    return { ok: true };
  });

  ipcMain.handle('pet:play-animation', async (_event, payload = {}) => {
    if (!petWindow || petWindow.isDestroyed()) return { ok: false, error: '桌宠窗口还没有准备好' };
    const file = String(payload?.file || '').replace(/\\/g, '/');
    if (!/^(library|clips)\/[^/]+\.webm$/i.test(file) || file.includes('..')) {
      return { ok: false, error: '无效的动画文件' };
    }
    petWindow.webContents.send('pet:play-animation', {
      file,
      name: String(payload?.name || '').slice(0, 120)
    });
    return { ok: true };
  });

  ipcMain.handle('folder:inspect', async (_event, folderPath) => {
    if (!companion) return { ok: false, error: '应用还没有准备好' };
    if (typeof folderPath !== 'string' || !folderPath.trim()) {
      return { ok: false, error: '没有拿到文件夹路径' };
    }
    try {
      const folder = await folders.inspectFolder(folderPath);
      return await companion.handleFolderDrop(folder);
    } catch (error) {
      return { ok: false, error: error.message || String(error) };
    }
  });

  ipcMain.handle('desktop:create-folder', async (_event, name) => {
    try {
      const created = await folders.createDesktopFolder(app.getPath('desktop'), name);
      return { ok: true, ...created };
    } catch (error) {
      return { ok: false, error: error.message || String(error) };
    }
  });

  ipcMain.handle('tts:test', async () => {
    if (!tts) return { ok: false, error: '语音服务还没有准备好' };
    try {
      return await tts.test();
    } catch (error) {
      return { ok: false, error: error.message || String(error) };
    }
  });

  ipcMain.handle('window:open-panel', () => {
    showPanel();
    return { ok: true };
  });

  ipcMain.handle('window:close-panel', () => {
    if (panelWindow) {
      panelWindow.setAlwaysOnTop(false);
      panelWindow.hide();
    }
    return { ok: true };
  });

  ipcMain.handle('window:panel-control', (_event, action) => {
    if (!panelWindow) return { ok: false };
    if (action === 'minimize') panelWindow.minimize();
    else if (action === 'maximize') {
      if (panelWindow.isFullScreen()) panelWindow.setFullScreen(false);
      else if (panelWindow.isMaximized()) panelWindow.unmaximize();
      else panelWindow.maximize();
    } else if (action === 'close') {
      panelWindow.setAlwaysOnTop(false);
      panelWindow.hide();
    }
    return { ok: true };
  });

  ipcMain.handle('window:quit', () => {
    isQuitting = true;
    app.quit();
    return { ok: true };
  });

  function sendPanelAction(action) {
    showPanel();
    const send = () => {
      if (panelWindow && !panelWindow.isDestroyed()) {
        panelWindow.webContents.send('menu:action', action);
      }
    };
    if (!panelWindow) return;
    if (panelWindow.webContents.isLoading()) panelWindow.webContents.once('did-finish-load', send);
    else setTimeout(send, 80);
  }

  function copyLastReply() {
    const messages = companion?.getState()?.messages || [];
    const last = [...messages].reverse().find((message) => message.role === 'assistant');
    if (last?.text) clipboard.writeText(last.text);
    return Boolean(last?.text);
  }

  async function confirmDanger(message, action) {
    const result = await dialog.showMessageBox(panelWindow || petWindow, {
      type: 'warning',
      buttons: ['取消', '确定'],
      defaultId: 0,
      cancelId: 0,
      message
    });
    if (result.response === 1) await companion.action(action).catch(() => {});
  }

  function buildContextMenu(win) {
    const direct = (fn) => () => Promise.resolve(fn()).catch(() => {});
    const tab = (name) => () => sendPanelAction(`tab_${name}`);
    const item = (label, action, accelerator) => ({
      label,
      accelerator,
      click: () => sendPanelAction(action)
    });
    return Menu.buildFromTemplate([
      { label: '打开面板', click: showPanel },
      { type: 'separator' },
      {
        label: '文件',
        submenu: [
          { label: '打开数据目录', click: direct(() => shell.openPath(app.getPath('userData'))) },
          item('设置', 'settings', 'Ctrl+,'),
          { type: 'separator' },
          { label: '隐藏面板', click: () => panelWindow?.hide() },
          { label: '退出应用', click: () => { isQuitting = true; app.quit(); } }
        ]
      },
      {
        label: '编辑',
        submenu: [
          { label: '复制最近回复', accelerator: 'Ctrl+Shift+C', click: direct(copyLastReply) },
          { type: 'separator' },
          { label: '清空长期记忆', click: () => confirmDanger('清空所有长期记忆？这个操作不能撤销。', 'clear_memory') },
          item('编辑人格', 'persona')
        ]
      },
      {
        label: '工具',
        submenu: [
          { type: 'separator' },
          item('测试 DeepSeek', 'test_llm')
        ]
      },
      {
        label: '视图',
        submenu: [
          { label: '日志', click: tab('log') },
          { label: '日历', click: tab('calendar') },
          { label: '记忆', click: tab('memory') },
          { label: '概念云图', click: tab('graph') },
          { label: '人格', click: tab('persona') },
          { label: '设置', click: tab('settings') },
          { type: 'separator' },
          { label: '隐藏面板', click: () => panelWindow?.hide() }
        ]
      },
      {
        label: '帮助',
        submenu: [
          item('快捷键', 'shortcuts'),
          item('关于 OpenFriend', 'about'),
          { label: '数据目录', click: direct(() => shell.openPath(app.getPath('userData'))) },
          { type: 'separator' },
          item('重新加载界面', 'reload')
        ]
      }
    ]);
  }

  ipcMain.on('pet:drag-start', startPetDrag);
  ipcMain.on('pet:drag-end', endPetDrag);
  ipcMain.on('pet:mouse-interactive', (_event, value) => {
    petMouseInteractive = Boolean(value);
    applyPetMouseMode();
  });

  ipcMain.handle('ui:context-menu', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || panelWindow || petWindow;
    if (!win) return { ok: false };
    buildContextMenu(win).popup({ window: win });
    return { ok: true };
  });
}

async function runShot() {
  try {
    showPanel();
    if (panelWindow) {
      panelWindow.unmaximize();
      panelWindow.setSize(1200, 800);
      panelWindow.center();
    }
    if (panelWindow) panelWindow.webContents.insertCSS('#toast { display: none !important; }');
    await new Promise((resolve) => setTimeout(resolve, 1800));
    if (panelWindow) {
      const home = await panelWindow.webContents.capturePage();
      fs.mkdirSync(path.join(ROOT, 'artifacts'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, 'artifacts', 'panel-home.png'), home.toPNG());
    }
    if (petWindow) {
      const hit = await petWindow.webContents.executeJavaScript(
        "(()=>{const e=document.elementFromPoint(innerWidth/2, innerHeight*0.56); return e ? `${e.tagName}#${e.id}` : 'none';})()"
      );
      console.log('[openfriend] pet hit test:', hit);
      await new Promise((resolve) => setTimeout(resolve, 900));
      const image = await petWindow.webContents.capturePage();
      fs.mkdirSync(path.join(ROOT, 'artifacts'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, 'artifacts', 'pet.png'), image.toPNG());
    }
    if (panelWindow) {
      const critical = ['#topbar', '#menubar', '#home-page', '#chat', '#log-timeline', '#log-detail', '#persona-name', '#calendar-grid', '#todo-form', '#loop-status', '#loop-pulse', '#loop-scores', '#tools-list', '#tools-count', '#models-form', '#models-state', '#tts-enabled', '#avatar-character-count', '#balance-deepseek-value', '#balance-fish-value', '#memory-list', '#memory-graph', '#tts-fish-key', '#tts-fish-voice-id', '#tts-fish-voice-list', '#tts-fish-voice-add', '#test-tts'];
      const missing = await panelWindow.webContents.executeJavaScript(
        `(${JSON.stringify(critical)}).filter((selector) => !document.querySelector(selector))`
      );
      console.log('[openfriend] missing UI ids:', missing.length ? missing.join(', ') : 'none');
      const tabCount = await panelWindow.webContents.executeJavaScript("document.querySelectorAll('#menubar .tab').length");
      console.log('[openfriend] top menu items:', tabCount);
      const tabs = ['log', 'calendar', 'memory', 'graph', 'loop', 'tools', 'avatar', 'persona', 'models'];
      for (const tab of tabs) {
        try {
          await panelWindow.webContents.executeJavaScript(
            `document.querySelector('[data-tab="${tab}"]')?.click();`
          );
        } catch {
          // ignore
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
        const image = await panelWindow.webContents.capturePage();
        fs.mkdirSync(path.join(ROOT, 'artifacts'), { recursive: true });
        fs.writeFileSync(path.join(ROOT, 'artifacts', `panel-${tab}.png`), image.toPNG());
      }
      await panelWindow.webContents.executeJavaScript(
        "document.querySelector('[data-tab=\"graph\"]')?.click();"
      );
      await new Promise((resolve) => setTimeout(resolve, 900));
      const memoryGraphShot = await panelWindow.webContents.capturePage();
      fs.writeFileSync(path.join(ROOT, 'artifacts', 'panel-memory-graph.png'), memoryGraphShot.toPNG());
      panelWindow.setSize(1200, 800);
    }
    console.log('[openfriend] screenshots written to artifacts/');
  } catch (error) {
    console.error('[openfriend] shot failed:', error);
  } finally {
    isQuitting = true;
    app.quit();
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showPanel();
  });

  app.whenReady().then(async () => {
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(permission === 'media');
    });
    const persona = readPersona();
    store = new Store(app.getPath('userData'), { persona });
    if (store.data.persona) {
      for (const key of ['nameEn', 'age', 'birthday', 'role', 'greeting']) {
        delete store.data.persona[key];
      }
      store.save();
    }

    const llm = new LLMClient(() => store.data.settings.llm);
    tts = new TTSService({
      getSettings: () => store.data.settings.tts,
      emit: (channel, payload) => broadcast(channel, payload)
    });
    contextService = new ContextService({
      powerMonitor,
      getSettings: () => store.data.settings.context,
      onEvent: (event) => {
        broadcast('context-event', event);
      }
    });

    const embedder = new EmbeddingService({ cacheDir: path.join(ROOT, 'models', 'transformers') });
    companion = new Companion({
      store,
      llm,
      context: contextService,
      embedder,
      captureScreen: captureScreenForTool,
      emit: (channel, payload) => {
        broadcast(channel, payload);
      }
    });

    cognitiveLoop = new CognitiveLoop({
      companion,
      store,
      emit: (channel, payload) => broadcast(channel, payload)
    });

    if (IS_SHOT && !IS_SHOT_LIVE) companion.seedDemo();

    buildPetWindow();
    // Build the panel after the pet is visible. Loading the full panel renderer
    // during the first paint makes the transparent pet window stutter.
    screenService = new ScreenService({ root: ROOT });
    buildTray();
    registerIpc();

    await companion.init();
    contextService.start();
    cognitiveLoop.start();

    const panelWarmup = setTimeout(() => {
      if (!panelWindow) buildPanelWindow();
    }, 1500);
    if (panelWarmup.unref) panelWarmup.unref();

    setClickThrough(store.data.settings.window.clickThrough);
    broadcast('state', companion.getState());

    globalShortcut.register('CommandOrControl+Shift+P', togglePanel);

    const tickTimer = setInterval(() => {
      try {
        companion.tick();
      } catch (error) {
        console.error('[openfriend] tick failed:', error);
      }
    }, 60000);


    if (tickTimer.unref) tickTimer.unref();

    if (IS_SHOT) {
      setTimeout(runShot, 2200);
    } else if (process.argv.includes('--open-panel')) {
      showPanel();
    }

    if (process.argv.includes('--smoke-run')) {
      setTimeout(async () => {
        try {
          const state = companion.getState();
          console.log('[smoke-run] ok', JSON.stringify({
            name: state.persona.name,
            messages: state.messages.length,
            activity: state.world.activity,
            llm: state.llm.configured
          }));
        } catch (error) {
          console.error('[smoke-run] failed', error);
        } finally {
          isQuitting = true;
          app.quit();
        }
      }, 3500);
    }

    if (process.argv.includes('--smoke-chat')) {
      setTimeout(async () => {
        try {
          const result = await companion.handleUserMessage('用一句话介绍你自己，顺便说一句今天想做什么。');
          console.log('[smoke-chat] reply', result.ok, result.source, result.message?.text?.slice(0, 140));
          const stats = companion.data.stats;
          console.log('[smoke-chat] tokens', stats.totalTokens, 'calls', stats.llmCalls, 'model', stats.lastModel);
          if (store.data.settings.llm.apiKey) {
            const balance = await require('./deepseek').getBalance({
              apiKey: store.data.settings.llm.apiKey,
              baseUrl: DEEPSEEK_BASE_URL
            });
            const first = balance.balances[0];
            console.log('[smoke-chat] balance', first ? `${first.currency} ${first.total}` : 'n/a');
          }
        } catch (error) {
          console.error('[smoke-chat] failed', error.message || error);
        } finally {
          isQuitting = true;
          app.quit();
        }
      }, 3000);
    }

    if (process.argv.includes('--smoke-screen')) {
      setTimeout(async () => {
        try {
          const result = await captureScreenForTool({ reason: 'smoke' });
          console.log('[smoke-screen] ok', result.ok, 'chars', result.text?.length || 0, 'sample', String(result.text || '').slice(0, 100));
          console.log('[smoke-screen] summary', String(result.summary || '').slice(0, 120));
        } catch (error) {
          console.error('[smoke-screen] failed', error.message || error);
        } finally {
          isQuitting = true;
          app.quit();
        }
      }, 3000);
    }

    app.on('before-quit', () => {
      isQuitting = true;
      savePanelWindowState();
      endPetDrag();
      cognitiveLoop?.stop();
      companion.destroy();
      contextService.stop();
      screenService?.terminate?.().catch(() => {});
      try {
        store.save();
      } catch {
        // ignore
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('activate', () => {
    if (petWindow) petWindow.show();
    else buildPetWindow();
  });
}
