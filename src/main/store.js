'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createNeeds } = require('./needs');
const { DEFAULTS: RELATIONSHIP_DEFAULTS } = require('./relationship');

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepMerge(base, patch) {
  if (Array.isArray(patch)) return clone(patch);
  if (isPlainObject(patch)) {
    const out = isPlainObject(base) ? { ...base } : {};
    for (const [key, value] of Object.entries(patch)) {
      out[key] = deepMerge(out[key], value);
    }
    return out;
  }
  return patch === undefined ? clone(base) : patch;
}

function normalizeTtsSettings(settings) {
  const tts = settings?.tts;
  if (!tts || typeof tts !== 'object') return;
  const hadProvider = Object.prototype.hasOwnProperty.call(tts, 'provider');
  if (hadProvider) tts.enabled = tts.provider === 'fish';
  tts.enabled = tts.enabled === true;
  delete tts.provider;
  delete tts.elevenlabs;
  const fish = tts.fish;
  if (!fish || typeof fish !== 'object') return;
  const rawVoices = Array.isArray(fish.voices) ? fish.voices : [];
  const seen = new Set();
  const voices = [];
  for (const item of rawVoices) {
    const rawId = item && typeof item === 'object' ? (item.id ?? item.voiceId) : item;
    const id = String(rawId ?? '').trim().slice(0, 160);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const name = String(item?.name ?? item?.title ?? '').trim().slice(0, 80);
    voices.push({ id, name });
  }
  const active = String(fish.voiceId || '').trim().slice(0, 160);
  if (active && !seen.has(active)) {
    voices.unshift({ id: active, name: '当前音色' });
    seen.add(active);
  }
  fish.voices = voices;
  fish.voiceId = active || voices[0]?.id || '';
}

function normalizeLive2dSettings(settings) {
  const live2d = settings?.live2d;
  if (!live2d || typeof live2d !== 'object') return;
  // Live2D has been removed. Keep only the animation renderer's scale and
  // discard stale model/expression fields from older installs.
  live2d.enabled = true;
  live2d.renderer = 'animation';
  const scale = Number(live2d.scale);
  live2d.scale = Number.isFinite(scale) ? Math.max(0.6, Math.min(1.2, scale)) : 1;
  for (const key of ['modelPath', 'characterId', 'variantId', 'expressionMap', 'characterMaps', 'showEars', 'showTail', 'outfitParam', 'outfitValue']) {
    delete live2d[key];
  }
}

function normalizePersonaDefaults(persona) {
  if (!persona || typeof persona !== 'object') return;
  if (typeof persona.existence === 'string') {
    persona.existence = persona.existence.replace(/以桌面上的 Live2D 形象存在/g, '以桌面上的角色形象存在（Live2D 或透明动态立绘）');
  }
  if (Array.isArray(persona.boundaries)) {
    persona.boundaries = persona.boundaries.map((item) => {
      if (item === '不想说话时会直说，不会用内疚感绑住你') {
        return '不想说话时会直说，也可以撒娇、吃醋、赌气、让他哄';
      }
      return item;
    });
    if (!persona.boundaries.includes('不会伪造现实危机、疾病、自伤或真正的威胁')) {
      persona.boundaries.push('不会伪造现实危机、疾病、自伤或真正的威胁');
    }
  }
}

function defaultState() {
  return {
    version: 2,
    createdAt: Date.now(),
    persona: null,
    settings: {
      llm: {
        apiKey: '',
        temperature: 0.9,
        maxTokens: 900
      },
      chat: {
        typeSpeed: 32
      },
      context: {
        enabled: false,
        pollSec: 25
      },
      tts: {
        enabled: false,
        fish: {
          apiKey: '',
          model: 's2.1-pro',
          voiceId: '',
          voices: []
        }
      },
      live2d: {
        enabled: true,
        renderer: 'animation',
        scale: 1.0
      },
      window: {
        x: null,
        y: null,
        alwaysOnTop: true,
        clickThrough: false,
        panelBounds: null,
        panelMaximized: false,
        panelFullscreen: false
      }
    },
    world: {
      energy: 72,
      mood: 62,
      moodBaseline: 62,
      valence: 0.12,
      arousal: 0.52,
      talkativity: 0.66,
      location: 'desk',
      activity: 'reading',
      activityStartedAt: 0,
      activityEndsAt: 0,
      lastTick: 0,
      lastSeenAt: 0,
      lastUserMessageAt: 0,
      awaySummary: null,
      dayKey: ''
    },
    screenUsage: {
      count: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      benchmark: null,
      last: null,
      history: []
    },
    memories: {
      episodes: [],
      facts: [],
      commitments: []
    },
    vectors: {},
    messages: [],
    apiCalls: [],
    planner: {
      todos: []
    },
    agent: {
      curiosities: [],
      discoveries: [],
      lastExploreAt: 0,
      lastProactiveAt: 0,
      needs: createNeeds(),
      needsUpdatedAt: 0,
      relationship: { ...RELATIONSHIP_DEFAULTS },
      intentions: [],
      outreach: [],
      selfPlan: {
        dayKey: '',
        items: []
      },
      presence: {
        state: '',
        since: 0,
        returnedAt: 0,
        lastState: null,
        lastSeenAt: 0
      },
      lastObservedUserMessageId: '',
      counters: {
        explorations: 0,
        proactive: 0,
        discoveries: 0
      }
    },
    lifeEvents: [],
    stats: {
      totalMessages: 0,
      llmFailures: 0,
      lastLlmError: null,
      llmCalls: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      lastModel: null,
      lastCallAt: 0
    },
    flags: {
      firstRun: true,
      onboarded: false
    }
  };
}

class Store {
  constructor(dataDir, options = {}) {
    this.dir = dataDir;
    this.file = path.join(dataDir, 'openfriend.json');
    fs.mkdirSync(this.dir, { recursive: true });

    let loaded = null;
    try {
      loaded = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      loaded = null;
    }

    this.data = deepMerge(defaultState(), loaded || {});
    if (!this.data.createdAt) this.data.createdAt = Date.now();
    normalizeTtsSettings(this.data.settings);
    normalizeLive2dSettings(this.data.settings);
    if (options.persona && !this.data.persona) this.data.persona = clone(options.persona);
    normalizePersonaDefaults(this.data.persona);
    this.save();
  }

  get(key, fallback) {
    if (!key) return this.data;
    const parts = key.split('.');
    let cur = this.data;
    for (const part of parts) {
      if (cur === null || cur === undefined) return fallback;
      cur = cur[part];
    }
    return cur === undefined ? fallback : cur;
  }

  set(key, value) {
    const parts = key.split('.');
    let cur = this.data;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (!isPlainObject(cur[part]) && !Array.isArray(cur[part])) cur[part] = {};
      cur = cur[part];
    }
    cur[parts[parts.length - 1]] = value;
    this.save();
    return value;
  }

  update(mutator) {
    mutator(this.data);
    this.save();
    return this.data;
  }

  save() {
    const payload = JSON.stringify(this.data, null, 2);
    const tmp = `${this.file}.tmp`;
    try {
      fs.writeFileSync(tmp, payload, 'utf8');
      try {
        fs.renameSync(tmp, this.file);
      } catch {
        fs.copyFileSync(tmp, this.file);
        fs.unlinkSync(tmp);
      }
    } catch (error) {
      console.error('[store] save failed:', error);
    }
  }

  publicSettings() {
    const settings = clone(this.data.settings);
    const hasApiKey = Boolean(settings.llm.apiKey);
    settings.llm.apiKey = '';
    settings.llm.hasApiKey = hasApiKey;
    if (!settings.tts) settings.tts = { enabled: false, fish: {} };
    if (!settings.tts.fish) settings.tts.fish = {};
    settings.tts.enabled = settings.tts.enabled === true;
    settings.tts.fish.hasApiKey = Boolean(settings.tts.fish.apiKey);
    settings.tts.fish.apiKey = '';
    delete settings.tts.elevenlabs;
    delete settings.tts.provider;
    return settings;
  }
}

module.exports = { Store, defaultState, deepMerge, clone, isPlainObject, normalizeTtsSettings, normalizeLive2dSettings, normalizePersonaDefaults };
