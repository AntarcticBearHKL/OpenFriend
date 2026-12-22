'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { desktopCapturer, screen } = require('electron');
const sharp = require('sharp');
const { createWorker } = require('tesseract.js');

class ScreenService {
  constructor(options = {}) {
    this.root = options.root || process.cwd();
    this.workerPromise = null;
    this.worker = null;
    this.cachePath = path.join(this.root, 'models', 'tesseract');
    fs.mkdirSync(this.cachePath, { recursive: true });
  }

  async capturePrimary() {
    const display = screen.getPrimaryDisplay();
    const scale = display.scaleFactor || 1;
    const width = Math.max(800, Math.round(display.size.width * scale));
    const height = Math.max(600, Math.round(display.size.height * scale));
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width, height },
      fetchWindowIcons: false
    });
    const source = sources.find((item) => String(item.display_id) === String(display.id)) || sources[0];
    if (!source || source.thumbnail.isEmpty()) throw new Error('无法捕获屏幕');
    return {
      image: source.thumbnail,
      display: {
        id: display.id,
        width: display.size.width,
        height: display.size.height,
        scaleFactor: scale
      }
    };
  }

  async ensureWorker() {
    if (this.worker) return this.worker;
    if (this.workerPromise) return this.workerPromise;
    this.workerPromise = (async () => {
      const worker = await createWorker('chi_sim+eng', 1, {
        cachePath: this.cachePath,
        logger: () => {}
      });
      this.worker = worker;
      return worker;
    })().finally(() => {
      this.workerPromise = null;
    });
    return this.workerPromise;
  }

  async ocr(imageBuffer) {
    const worker = await this.ensureWorker();
    const meta = await sharp(imageBuffer).metadata();
    let pipeline = sharp(imageBuffer).grayscale().normalize().sharpen();
    if (meta.width && meta.width < 1800) {
      pipeline = pipeline.resize({ width: Math.min(2400, Math.round(meta.width * 1.6)) });
    }
    const processed = await pipeline.png().toBuffer();
    const result = await worker.recognize(processed);
    return this.cleanText(result?.data?.text || '');
  }

  cleanText(raw) {
    const lines = String(raw || '')
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter((line) => {
        if (!line) return false;
        const meaningful = (line.match(/[\u3400-\u9fffA-Za-z0-9]/g) || []).length;
        return meaningful >= 2;
      });
    return lines.join('\n').slice(0, 3000).trim();
  }

  async read() {
    const { image, display } = await this.capturePrimary();
    const buffer = image.toPNG();
    const text = await this.ocr(buffer);
    return {
      ok: Boolean(text),
      text,
      buffer,
      display,
      width: image.getSize().width,
      height: image.getSize().height
    };
  }

  async terminate() {
    if (this.worker) {
      try {
        await this.worker.terminate();
      } catch {
        // ignore
      }
    }
    this.worker = null;
  }
}

module.exports = { ScreenService };
