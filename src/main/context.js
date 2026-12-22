'use strict';

const { execFile } = require('node:child_process');
const { uid, clamp } = require('./util');

const PS_SCRIPT = String.raw`
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class OFWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
}
"@
$h = [OFWin]::GetForegroundWindow()
$sb = New-Object System.Text.StringBuilder 512
[OFWin]::GetWindowText($h, $sb, 512) | Out-Null
$procId = 0
[OFWin]::GetWindowThreadProcessId($h, [ref]$procId) | Out-Null
$p = Get-Process -Id $procId -ErrorAction SilentlyContinue
$r = New-Object 'OFWin+RECT'
[OFWin]::GetWindowRect($h, [ref]$r) | Out-Null
$screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
@{ title = $sb.ToString(); process = $p.ProcessName; width = ($r.Right - $r.Left); height = ($r.Bottom - $r.Top); screenWidth = $screen.Width; screenHeight = $screen.Height } | ConvertTo-Json -Compress
`;

const CATEGORY_LABELS = {
  meeting: '开会',
  coding: '写代码 / 工作',
  video: '看视频',
  gaming: '玩游戏',
  design: '做设计',
  social: '聊天',
  browser: '浏览网页',
  other: '用电脑',
  idle: '离开'
};

function categorize(processName = '', title = '', fullscreen = false) {
  const p = String(processName).toLowerCase();
  const t = String(title).toLowerCase();

  if (/(zoom|teams|webex|wemeet|tencentmeeting|dingtalk|feishu|lark|meet)/.test(p) || /(会议|meeting|zoom)/.test(t)) return 'meeting';
  if (/(code|cursor|devenv|idea|webstorm|pycharm|rider|sublime|neovim|vim|terminal|powershell|cmd|gitkraken|fleet)/.test(p)) return 'coding';
  if (/(photoshop|illustrator|figma|blender|substance|krita|aseprite|aftereffects|premiere)/.test(p)) return 'design';
  if (/(potplayer|vlc|mpv|bilibili|youtube|netflix)/.test(p) || /(youtube|bilibili|哔哩哔哩|netflix|视频|番剧|电影)/.test(t)) return 'video';
  if (/(steam|epicgames|battle\.net|wegame|game|unity|unreal)/.test(p) && !/(unity|unreal)/.test(p)) return 'gaming';
  if (/(discord|telegram|wechat|weixin|qq|slack|whatsapp)/.test(p)) return 'social';
  if (/(chrome|msedge|firefox|brave|opera)/.test(p)) return 'browser';
  if (fullscreen) return 'gaming';
  return 'other';
}

function interruptibility(snapshot) {
  if (!snapshot) return 0.6;
  if (snapshot.category === 'meeting') return 0.05;
  if (snapshot.category === 'gaming') return 0.1;
  if (snapshot.fullscreen) return 0.1;
  if (snapshot.category === 'coding') return 0.35;
  if (snapshot.category === 'video') return 0.4;
  if (snapshot.category === 'design') return 0.4;
  if (snapshot.category === 'social') return 0.5;
  if (snapshot.idleSec > 600) return 0.9;
  if (snapshot.idleSec > 120) return 0.7;
  return 0.6;
}

function isSelfWindow(processName, title) {
  const p = String(processName || '');
  const t = String(title || '');
  return /^(openfriend|electron)$/i.test(p) && /(openfriend|momo)/i.test(t);
}

class ContextService {
  constructor(options = {}) {
    this.powerMonitor = options.powerMonitor || null;
    this.getSettings = options.getSettings || (() => ({ enabled: true, pollSec: 25 }));
    this.onEvent = options.onEvent || (() => {});
    this.timer = null;
    this.snapshotData = {
      ts: Date.now(),
      title: '',
      process: '',
      category: 'other',
      categoryLabel: CATEGORY_LABELS.other,
      fullscreen: false,
      idleSec: 0,
      interruptibility: 0.6,
      line: '你只知道用户正坐在电脑前，其他信息不多。',
      available: false
    };
    this.events = [];
    this.lastCategory = null;
    this.polling = false;
    this.lastExternal = null;
  }

  getSettingsSafe() {
    try {
      return this.getSettings() || {};
    } catch {
      return {};
    }
  }

  start() {
    this.stop();
    const cfg = this.getSettingsSafe();
    if (cfg.enabled === false) return;
    const interval = Math.max(8, Number(cfg.pollSec || 25)) * 1000;
    this.poll();
    this.timer = setInterval(() => this.poll(), interval);
    if (this.timer.unref) this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  setEnabled(enabled) {
    if (enabled) this.start();
    else this.stop();
  }

  idleSeconds() {
    try {
      return this.powerMonitor ? this.powerMonitor.getSystemIdleTime() : 0;
    } catch {
      return 0;
    }
  }

  async foreground() {
    if (process.platform !== 'win32') return null;
    return new Promise((resolve) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS_SCRIPT],
        { timeout: 6000, windowsHide: true, maxBuffer: 64 * 1024 },
        (error, stdout) => {
          if (error || !stdout) return resolve(null);
          try {
            resolve(JSON.parse(String(stdout).trim()));
          } catch {
            resolve(null);
          }
        }
      );
    });
  }

  async poll() {
    if (this.polling) return;
    this.polling = true;
    const cfg = this.getSettingsSafe();
    if (cfg.enabled === false) {
      this.polling = false;
      return;
    }
    const idleSec = this.idleSeconds();
    const fg = await this.foreground();
    let category = 'other';
    let fullscreen = false;
    let title = '';
    let processName = '';

    if (fg) {
      title = String(fg.title || '').slice(0, 160);
      processName = String(fg.process || '');
      const self = isSelfWindow(processName, title);
      if (self && this.lastExternal) {
        title = this.lastExternal.title;
        processName = this.lastExternal.process;
        fullscreen = this.lastExternal.fullscreen;
      } else if (self) {
        title = '';
        processName = '';
        fullscreen = false;
      } else {
        fullscreen = Number(fg.width) >= Number(fg.screenWidth) * 0.92 && Number(fg.height) >= Number(fg.screenHeight) * 0.92;
        this.lastExternal = { title, process: processName, fullscreen };
      }
      category = categorize(processName, title, fullscreen);
    }

    if (idleSec > 300) category = 'idle';

    const snap = {
      ts: Date.now(),
      title,
      process: processName,
      category,
      categoryLabel: CATEGORY_LABELS[category] || CATEGORY_LABELS.other,
      fullscreen,
      idleSec,
      interruptibility: interruptibility({ category, fullscreen, idleSec }),
      available: Boolean(fg),
      line: this.describe({ category, categoryLabel: CATEGORY_LABELS[category], title, process: processName, idleSec, fullscreen })
    };

    this.snapshotData = snap;

    if (this.lastCategory && this.lastCategory !== category) {
      const event = {
        id: uid('ctx_'),
        ts: snap.ts,
        type: 'category_change',
        from: this.lastCategory,
        to: category,
        label: CATEGORY_LABELS[category] || category
      };
      this.events = [...this.events, event].slice(-20);
      this.onEvent(event);
    }
    this.lastCategory = category;
    this.polling = false;
  }

  describe(snap) {
    if (!snap) return '你只知道用户正坐在电脑前，其他信息不多。';
    if (snap.category === 'idle') {
      return `用户已经离开电脑约 ${Math.max(1, Math.round(snap.idleSec / 60))} 分钟。`;
    }
    const parts = [];
    if (snap.process) parts.push(`用户正在用 ${snap.process}`);
    if (snap.title) parts.push(`窗口标题是「${snap.title.slice(0, 60)}」`);
    if (snap.idleSec > 60) parts.push(`已经 ${Math.round(snap.idleSec / 60)} 分钟没动鼠标`);
    if (snap.fullscreen) parts.push('当前是全屏');
    if (snap.category === 'meeting') parts.push('看起来在开会，不要打断');
    if (snap.category === 'coding') parts.push('可能正在专注，不要频繁打扰');
    return parts.length ? `${parts.join('，')}。` : '用户坐在电脑前，但看不出具体在做什么。';
  }

  snapshot() {
    return { ...this.snapshotData, events: this.events.slice(-8) };
  }

  isUserActive() {
    return this.snapshotData.idleSec < 120;
  }

  canInterrupt(threshold = 0.25) {
    return this.snapshotData.interruptibility >= threshold;
  }
}

module.exports = {
  ContextService,
  categorize,
  interruptibility,
  CATEGORY_LABELS
};
