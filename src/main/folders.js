'use strict';

const fs = require('node:fs');
const path = require('node:path');

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
  return `${(value / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

async function inspectFolder(folderPath, options = {}) {
  const absolute = path.resolve(String(folderPath || ''));
  const stat = await fs.promises.stat(absolute);
  if (!stat.isDirectory()) throw new Error('拖入的不是文件夹');
  const maxEntries = Math.max(10, Math.min(200, Number(options.maxEntries) || 80));
  const maxDepth = Math.max(1, Math.min(3, Number(options.maxDepth) || 2));
  const lines = [];
  let dirs = 0;
  let files = 0;
  let truncated = false;

  async function walk(directory, prefix, depth) {
    if (lines.length >= maxEntries) {
      truncated = true;
      return;
    }
    let entries;
    try {
      entries = await fs.promises.readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
    for (const entry of entries) {
      if (lines.length >= maxEntries) {
        truncated = true;
        break;
      }
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        dirs += 1;
        lines.push(`${relative}/`);
        if (depth < maxDepth) await walk(path.join(directory, entry.name), relative, depth + 1);
      } else {
        files += 1;
        let size = 0;
        try {
          size = (await fs.promises.stat(path.join(directory, entry.name))).size;
        } catch {
          // inaccessible file: keep the name without size
        }
        lines.push(`${relative} (${formatBytes(size)})`);
      }
    }
  }

  await walk(absolute, '', 0);
  const name = path.basename(absolute);
  const summary = [
    `文件夹：${name}`,
    `路径：${absolute}`,
    `统计：${dirs} 个文件夹，${files} 个文件${truncated ? '（列表已截断）' : ''}`,
    '内容：',
    ...(lines.length ? lines : ['（空文件夹）'])
  ].join('\n');

  return {
    name,
    path: absolute,
    summary: summary.slice(0, 5000),
    counts: { folders: dirs, files, truncated }
  };
}

function validFolderName(rawName) {
  const name = String(rawName || '').trim().slice(0, 80);
  if (!name) throw new Error('请输入文件夹名称');
  if (name === '.' || name === '..' || /[\\/:*?"<>|]/.test(name)) {
    throw new Error('文件夹名称不能包含路径分隔符或特殊字符');
  }
  if (/[\u0000-\u001f]/.test(name)) throw new Error('文件夹名称包含非法字符');
  return name;
}

async function createDesktopFolder(desktopPath, rawName) {
  const desktop = path.resolve(String(desktopPath || ''));
  const name = validFolderName(rawName);
  const target = path.resolve(desktop, name);
  if (path.dirname(target) !== desktop) throw new Error('只能在桌面创建文件夹');
  await fs.promises.mkdir(target, { recursive: false });
  return { name, path: target };
}

module.exports = { inspectFolder, createDesktopFolder, validFolderName, formatBytes };
