'use strict';

// Extract a string field from a partially received JSON object. The model
// emits the `reply` string while the rest of the JSON (emotion, memory, ...)
// is still arriving, so we can show the words as they are generated.
function readJsonString(source, key) {
  const marker = `"${key}"`;
  const at = source.indexOf(marker);
  if (at < 0) return '';
  let i = at + marker.length;
  while (i < source.length && /\s/.test(source[i])) i += 1;
  if (source[i] !== ':') return '';
  i += 1;
  while (i < source.length && /\s/.test(source[i])) i += 1;
  if (source[i] !== '"') return '';
  i += 1;

  let out = '';
  while (i < source.length) {
    const ch = source[i];
    if (ch === '"') break;
    if (ch !== '\\') {
      out += ch;
      i += 1;
      continue;
    }

    const next = source[i + 1];
    if (next === undefined) break;
    if (next === 'u') {
      const hex = source.slice(i + 2, i + 6);
      if (!/^[0-9a-f]{4}$/i.test(hex)) break;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 6;
      continue;
    }
    const escapes = {
      '"': '"',
      '\\': '\\',
      '/': '/',
      b: '\b',
      f: '\f',
      n: '\n',
      r: '\r',
      t: '\t'
    };
    if (Object.prototype.hasOwnProperty.call(escapes, next)) {
      out += escapes[next];
      i += 2;
      continue;
    }
    // Unknown escape: keep it rather than dropping the rest of the text.
    out += next;
    i += 2;
  }
  return out;
}

// Return the visible text from a streaming response. Chat replies are JSON;
// reading replies are plain two-sentence text.
function streamingText(raw) {
  const source = String(raw || '').replace(/^```(?:json)?\s*/i, '');
  const trimmed = source.trimStart();
  if (!trimmed.startsWith('{')) {
    return source.replace(/```$/i, '').trim();
  }
  const opening = readJsonString(source, 'opening');
  const reply = readJsonString(source, 'reply');
  return [opening, reply].filter(Boolean).join(' ').trim();
}

module.exports = { readJsonString, streamingText };
