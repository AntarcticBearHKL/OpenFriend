'use strict';

const path = require('node:path');

class EmbeddingService {
  constructor(options = {}) {
    this.cacheDir = options.cacheDir || path.join(process.cwd(), 'models', 'transformers');
    this.model = options.model || 'Xenova/bge-small-zh-v1.5';
    this.pipeline = null;
    this.loading = null;
    this.cache = new Map();
    this.available = null;
    this.lastError = null;
  }

  async init() {
    if (this.pipeline) return this.pipeline;
    if (this.loading) return this.loading;
    this.loading = (async () => {
      try {
        const mod = await import('@xenova/transformers');
        mod.env.cacheDir = this.cacheDir;
        mod.env.allowLocalModels = false;
        mod.env.allowRemoteModels = true;
        this.pipeline = await mod.pipeline('feature-extraction', this.model);
        this.available = true;
        this.lastError = null;
        return this.pipeline;
      } catch (error) {
        this.available = false;
        this.lastError = error.message || String(error);
        throw error;
      } finally {
        this.loading = null;
      }
    })();
    return this.loading;
  }

  async embed(text) {
    const clean = String(text || '').trim();
    if (!clean) return null;
    if (this.cache.has(clean)) return this.cache.get(clean);
    await this.init();
    const output = await this.pipeline(clean, { pooling: 'mean', normalize: true });
    const vector = Float32Array.from(output.data);
    this.cache.set(clean, vector);
    if (this.cache.size > 600) {
      const first = this.cache.keys().next().value;
      this.cache.delete(first);
    }
    return vector;
  }

  encode(vector) {
    if (!vector) return null;
    return Buffer.from(vector.buffer, vector.byteOffset, vector.byteLength).toString('base64');
  }

  decode(value) {
    if (!value) return null;
    try {
      const buffer = Buffer.from(value, 'base64');
      return new Float32Array(buffer.buffer, buffer.byteOffset, buffer.byteLength / 4);
    } catch {
      return null;
    }
  }

  static cosine(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    if (!na || !nb) return 0;
    return dot / (Math.sqrt(na) * Math.sqrt(nb));
  }
}

module.exports = { EmbeddingService };
