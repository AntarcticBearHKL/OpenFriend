'use strict';

const { clamp } = require('./util');

const EMOTIONS = ['neutral', 'happy', 'soft', 'sad', 'angry', 'surprised', 'shy', 'thinking', 'tired', 'playful'];
const GESTURES = ['none', 'nod', 'tilt', 'look_away', 'lean_in', 'stretch', 'yawn', 'shrug', 'wave'];
const GAZES = ['user', 'away', 'down', 'up'];

const EMOTION_LABELS = {
  neutral: '平静',
  happy: '开心',
  soft: '温柔',
  sad: '低落',
  angry: '生气',
  surprised: '惊讶',
  shy: '害羞',
  thinking: '思考',
  tired: '困倦',
  playful: '调皮'
};

function inferEmotion(text = '') {
  const t = String(text);
  if (/(滚|烦死|别说了|闭嘴|讨厌你|不想理)/.test(t)) return 'angry';
  if (/(呜呜|想哭|难过|失落|孤单|撑不住|好累|崩溃)/.test(t)) return 'sad';
  if (/(哈哈|好耶|开心|太好了|喜欢|笑死|可爱|棒)/.test(t)) return 'happy';
  if (/(真的吗|居然|什么|不会吧|！？|\?\?)/.test(t)) return 'surprised';
  if (/(害羞|脸红|别看|不好意思|羞)/.test(t)) return 'shy';
  if (/(困|睡了|熬夜|晚安|睁不开眼)/.test(t)) return 'tired';
  if (/(嗯…|让我想想|为什么|怎么办|是不是|我在想)/.test(t)) return 'thinking';
  if (/(抱|陪|想你|晚安|摸摸|乖)/.test(t)) return 'soft';
  if (/(嘿嘿|才不要|哼|逗你|略)/.test(t)) return 'playful';
  return 'neutral';
}

function intensityFromText(text = '') {
  const t = String(text);
  let value = 0.45;
  const marks = (t.match(/[！!]/g) || []).length;
  const dots = (t.match(/[。…]/g) || []).length;
  value += Math.min(0.3, marks * 0.08);
  value += Math.min(0.15, dots * 0.03);
  if (t.length < 12) value += 0.08;
  return clamp(value, 0.2, 1);
}

function parseJsonLoose(text) {
  if (!text) return null;
  let raw = String(text).trim();
  raw = raw.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  const candidate = raw.slice(start, end + 1);
  const attempts = [
    candidate,
    candidate.replace(/,\s*([}\]])/g, '$1'),
    candidate.replace(/[\u0000-\u001f]+/g, ' ')
  ];
  for (const attempt of attempts) {
    try {
      const parsed = JSON.parse(attempt);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      // try next
    }
  }
  return null;
}

function normalizePerformance(raw = {}, fallbackText = '') {
  const text = String(raw.reply || raw.text || raw.message || fallbackText || '');
  let emotion = String(raw.emotion || '').toLowerCase().trim();
  if (!EMOTIONS.includes(emotion)) emotion = inferEmotion(text);

  let intensity = Number(raw.intensity);
  if (!Number.isFinite(intensity)) intensity = intensityFromText(text);
  intensity = clamp(intensity, 0.15, 1);

  let gesture = String(raw.gesture || '').toLowerCase().trim();
  if (!GESTURES.includes(gesture)) gesture = 'none';
  if (gesture === 'none') {
    if (emotion === 'happy' || emotion === 'playful') gesture = 'nod';
    else if (emotion === 'shy') gesture = 'look_away';
    else if (emotion === 'thinking') gesture = 'tilt';
    else if (emotion === 'sad') gesture = 'look_away';
    else if (emotion === 'surprised') gesture = 'lean_in';
  }

  let gaze = String(raw.gaze || '').toLowerCase().trim();
  if (!GAZES.includes(gaze)) {
    if (emotion === 'shy') gaze = 'away';
    else if (emotion === 'thinking') gaze = 'up';
    else if (emotion === 'sad') gaze = 'down';
    else gaze = 'user';
  }

  return {
    emotion,
    emotionLabel: EMOTION_LABELS[emotion] || '平静',
    intensity,
    gesture,
    gaze,
    mouth: ['soft', 'shy'].includes(emotion) ? 'small' : 'normal'
  };
}

function sanitizeReply(text) {
  if (!text) return '';
  let out = String(text).trim();
  out = out.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  if (out.startsWith('{')) {
    const parsed = parseJsonLoose(out);
    if (parsed && (parsed.reply || parsed.text || parsed.message)) {
      out = String(parsed.reply || parsed.text || parsed.message);
    }
  }
  return out.replace(/\s+\n/g, '\n').trim();
}

module.exports = {
  EMOTIONS,
  GESTURES,
  GAZES,
  EMOTION_LABELS,
  inferEmotion,
  intensityFromText,
  parseJsonLoose,
  normalizePerformance,
  sanitizeReply
};
