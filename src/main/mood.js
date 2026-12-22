'use strict';

const { clamp } = require('./util');

const BASE = {
  valence: 0.12,
  arousal: 0.52,
  talkativity: 0.66
};

function ensure(world) {
  if (!Number.isFinite(world.valence)) world.valence = BASE.valence;
  if (!Number.isFinite(world.arousal)) world.arousal = BASE.arousal;
  if (!Number.isFinite(world.talkativity)) world.talkativity = BASE.talkativity;
  world.valence = clamp(world.valence, -1, 1);
  world.arousal = clamp(world.arousal, 0, 1);
  world.talkativity = clamp(world.talkativity, 0, 1);
  return world;
}

function value(world) {
  ensure(world);
  const energy = Number.isFinite(world.energy) ? world.energy : 60;
  return clamp(
    54 +
    world.valence * 28 +
    (world.arousal - 0.5) * 12 +
    (energy - 50) * 0.07,
    0,
    100
  );
}

function tick(world, elapsedH) {
  ensure(world);
  const hours = Math.max(0, Math.min(24 * 7, Number(elapsedH) || 0));
  if (hours <= 0) return world;
  const k = 1 - Math.exp(-hours / 3.2);
  world.valence += (BASE.valence - world.valence) * k * 0.65;
  world.arousal += (BASE.arousal - world.arousal) * k * 0.8;
  world.talkativity += (BASE.talkativity - world.talkativity) * k * 0.55;

  if (world.energy < 25) {
    world.arousal = clamp(world.arousal - 0.04 * k, 0, 1);
    world.talkativity = clamp(world.talkativity - 0.03 * k, 0, 1);
  }
  const hour = new Date().getHours();
  if (hour >= 23 || hour < 6) {
    world.arousal = clamp(world.arousal - 0.015 * k, 0, 1);
    world.talkativity = clamp(world.talkativity - 0.02 * k, 0, 1);
  }

  world.mood = value(world);
  return ensure(world);
}

function onEvent(world, type, meta = {}) {
  ensure(world);
  switch (type) {
    case 'message':
      world.valence += 0.035;
      world.arousal += 0.04;
      world.talkativity += 0.035;
      if (String(meta.text || '').length > 80) {
        world.valence += 0.04;
        world.arousal += 0.02;
      }
      break;
    case 'conflict':
      world.valence -= 0.18;
      world.arousal += 0.12;
      world.talkativity -= 0.08;
      break;
    case 'apology':
      world.valence += 0.1;
      world.arousal -= 0.05;
      break;
    case 'context':
      world.arousal += 0.025;
      break;
    case 'silence':
      world.talkativity += 0.03;
      break;
    default:
      break;
  }
  world.valence = clamp(world.valence, -1, 1);
  world.arousal = clamp(world.arousal, 0, 1);
  world.talkativity = clamp(world.talkativity, 0, 1);
  world.mood = value(world);
  return world;
}

function describe(world) {
  ensure(world);
  const energy = Number.isFinite(world.energy) ? world.energy : 60;
  const mood = value(world);
  let moodWord = '平静';
  if (mood >= 78) moodWord = '心情很好';
  else if (mood >= 62) moodWord = '心情不错';
  else if (mood >= 45) moodWord = '有点安静';
  else if (mood >= 28) moodWord = '情绪偏低';
  else moodWord = '今天不太好';

  let arousal = '平稳';
  if (world.arousal >= 0.78) arousal = '很兴奋';
  else if (world.arousal >= 0.6) arousal = '有精神';
  else if (world.arousal <= 0.3) arousal = '有点困';

  let talk = '愿意聊';
  if (world.talkativity >= 0.8) talk = '话很多';
  else if (world.talkativity <= 0.35) talk = '不太想说话';

  return {
    mood: Math.round(mood),
    valence: Number(world.valence.toFixed(2)),
    arousal: Number(world.arousal.toFixed(2)),
    talkativity: Number(world.talkativity.toFixed(2)),
    energy: Math.round(energy),
    label: `${moodWord} · ${arousal} · ${talk}`
  };
}

function silenceProbability(world) {
  ensure(world);
  let p = 0.08 + (1 - world.talkativity) * 0.45;
  if (world.arousal < 0.32) p += 0.08;
  if (world.energy < 25) p += 0.06;
  return clamp(p, 0, 0.7);
}

function temperatureBias(world) {
  ensure(world);
  return clamp((world.arousal - 0.52) * 0.22, -0.18, 0.22);
}

function performanceBoost(world) {
  ensure(world);
  return clamp(0.72 + world.arousal * 0.38, 0.6, 1.15);
}

module.exports = {
  BASE,
  ensure,
  value,
  tick,
  onEvent,
  describe,
  silenceProbability,
  temperatureBias,
  performanceBoost
};
