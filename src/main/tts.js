'use strict';

const FISH_BASE = 'https://api.fish.audio';

function text(value, fallback = '') {
  return String(value == null ? fallback : value).trim();
}

async function readError(response) {
  const body = await response.text().catch(() => '');
  try {
    const parsed = JSON.parse(body);
    const detail = parsed?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
    return parsed?.message || parsed?.error || body.slice(0, 300);
  } catch {
    return body.slice(0, 300) || `HTTP ${response.status}`;
  }
}

class TTSService {
  constructor({ getSettings, emit } = {}) {
    this.getSettings = typeof getSettings === 'function' ? getSettings : () => ({});
    this.emit = typeof emit === 'function' ? emit : () => {};
    this.controller = null;
    this.activeId = null;
    this.activeToken = null;
    this.sequence = 0;
  }

  config() {
    const settings = this.getSettings() || {};
    const fish = settings.fish || {};
    const enabled = settings.enabled === true
      || (settings.enabled === undefined && settings.provider === 'fish');
    return {
      provider: enabled ? 'fish' : 'off',
      fish: {
        apiKey: text(fish.apiKey),
        model: text(fish.model, 's2.1-pro'),
        voiceId: text(fish.voiceId)
      }
    };
  }

  isConfigured() {
    const cfg = this.config();
    return Boolean(cfg.fish.apiKey && cfg.fish.voiceId);
  }

  stop() {
    if (this.controller) {
      this.controller.abort();
      this.controller = null;
    }
    if (this.activeId) {
      const id = this.activeId;
      const token = this.activeToken;
      this.activeId = null;
      this.activeToken = null;
      this.emit('tts', { type: 'stop', id, token });
    }
  }

  speak(rawText, options = {}) {
    if (this.controller) this.stop();
    const token = options.token == null ? null : options.token;
    const value = text(rawText).slice(0, 4000);
    if (!value) return Promise.resolve({ ok: false, error: '没有可朗读的文字' });
    const cfg = this.config();
    if (cfg.provider === 'off' && !options.force) {
      return Promise.resolve({ ok: false, skipped: true, error: '语音合成已关闭' });
    }
    if (!this.isConfigured()) {
      return Promise.resolve({ ok: false, error: '请先配置语音 API Key 和音色 ID' });
    }

    const id = `tts_${Date.now()}_${++this.sequence}`;
    const controller = new AbortController();
    this.controller = controller;
    this.activeId = id;
    this.activeToken = token;
    this.emit('tts', { type: 'start', id, provider: cfg.provider, token });

    return this.synthesize(value, cfg, controller, id, options, token)
      .catch((error) => {
        if (controller.signal.aborted) return { ok: false, aborted: true };
        console.warn('[openfriend] TTS failed:', error.message || error);
        if (options.notify) {
          this.emit('tts', { type: 'error', id, error: error.message || String(error), token });
        } else {
          this.emit('tts', { type: 'stop', id, token });
        }
        return { ok: false, error: error.message || String(error) };
      })
      .finally(() => {
        if (this.controller === controller) this.controller = null;
        if (this.activeId === id) {
          this.activeId = null;
          this.activeToken = null;
        }
      });
  }

  async synthesize(value, cfg, controller, id, options, token) {
    let response;
    const url = `${FISH_BASE}/v1/tts`;
    response = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${cfg.fish.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
        model: cfg.fish.model || 's2.1-pro'
      },
      body: JSON.stringify({
        text: value,
        reference_id: cfg.fish.voiceId,
        format: 'mp3',
        mp3_bitrate: 128,
        latency: 'balanced',
        chunk_length: 150,
        normalize: true,
        condition_on_previous_chunks: true
      })
    });

    if (!response.ok) throw new Error(await readError(response));
    if (!response.body) throw new Error('语音服务没有返回音频流');

    const reader = response.body.getReader();
    while (true) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      if (!chunk || !chunk.byteLength) continue;
      const copy = new Uint8Array(chunk);
      this.emit('tts', { type: 'chunk', id, chunk: copy.buffer, token });
    }
    this.emit('tts', { type: 'end', id, token });
    return { ok: true, id };
  }

  async test() {
    return this.speak('你好，我是你的桌面陪伴。现在可以听到我的声音了。', { notify: true, force: true });
  }
}

module.exports = { TTSService };
