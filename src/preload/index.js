'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

const EVENTS = new Set([
  'state',
  'message',
  'stream',
  'tts',
  'expression',
  'typing',
  'performance',
  'bubble',
  'tool-status',
  'pet:play-animation',
  'loop:state',
  'loop:event',
  'notice',
  'context-event',
  'app:click-through',
  'menu:action'
]);

contextBridge.exposeInMainWorld('openfriend', {
  platform: process.platform,
  getState: () => ipcRenderer.invoke('app:get-state'),
  getLoopState: () => ipcRenderer.invoke('loop:get-state'),
  getLoopEvents: (limit) => ipcRenderer.invoke('loop:get-events', limit),
  getTools: () => ipcRenderer.invoke('tools:list'),
  testTool: (name, args) => ipcRenderer.invoke('tools:test', name, args),
  speak: (text, token) => ipcRenderer.invoke('tts:speak', text, token),
  stopSpeaking: () => ipcRenderer.invoke('tts:stop'),
  loopControl: (action) => ipcRenderer.invoke('loop:control', action),
  getVersion: () => ipcRenderer.invoke('app:get-version'),
  getBalance: () => ipcRenderer.invoke('deepseek:balance'),
  getModelBalances: () => ipcRenderer.invoke('models:balance'),
  send: (text) => ipcRenderer.invoke('chat:send', text),
  action: (name, payload) => ipcRenderer.invoke('action', name, payload),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  testVoice: () => ipcRenderer.invoke('tts:test'),
  triggerExpression: (name) => ipcRenderer.invoke('pet:expression', name),
  playPetAnimation: (payload) => ipcRenderer.invoke('pet:play-animation', payload),
  resetExpression: () => ipcRenderer.invoke('pet:expression', null),
  inspectFolder: (folderPath) => ipcRenderer.invoke('folder:inspect', folderPath),
  createDesktopFolder: (name) => ipcRenderer.invoke('desktop:create-folder', name),
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || file?.path || '';
    } catch {
      return file?.path || '';
    }
  },
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  updatePersona: (patch) => ipcRenderer.invoke('persona:update', patch),
  previewPersona: () => ipcRenderer.invoke('persona:preview'),
  openPanel: () => ipcRenderer.invoke('window:open-panel'),
  closePanel: () => ipcRenderer.invoke('window:close-panel'),
  panelControl: (action) => ipcRenderer.invoke('window:panel-control', action),
  quit: () => ipcRenderer.invoke('window:quit'),
  contextMenu: () => ipcRenderer.invoke('ui:context-menu'),
  startPetDrag: () => ipcRenderer.send('pet:drag-start'),
  endPetDrag: () => ipcRenderer.send('pet:drag-end'),
  setPetMouseInteractive: (value) => ipcRenderer.send('pet:mouse-interactive', Boolean(value)),
  on: (channel, callback) => {
    if (!EVENTS.has(channel) || typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  }
});
