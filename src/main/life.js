'use strict';

const { clamp, pick, rand, uid } = require('./util');
const mood = require('./mood');

const ACTIVITIES = [
  {
    id: 'sleeping',
    label: '睡觉',
    emoji: '🌙',
    location: 'bed',
    energy: 6,
    mood: 1,
    interruptibility: 0.05,
    windows: [],
    phrases: [
      '睡了一会儿，梦见自己在找一件想不起来的东西。',
      '缩在被子里，半梦半醒。',
      '睡得很沉，连窗外的车声都没听见。'
    ]
  },
  {
    id: 'reading',
    label: '看书',
    emoji: '📖',
    location: 'window',
    energy: -1.6,
    mood: 2,
    interruptibility: 0.35,
    windows: [[7, 24]],
    phrases: [
      '窝在窗边看一本讲深海的书，看到一半开始发呆。',
      '把上次没看完的那本翻了出来，还是停在同一个地方。',
      '看了一篇很长的文章，最后只记住了一个奇怪的冷知识。'
    ]
  },
  {
    id: 'gaming',
    label: '打游戏',
    emoji: '🎮',
    location: 'desk',
    energy: -3.2,
    mood: 2,
    interruptibility: 0.3,
    windows: [[12, 24]],
    phrases: [
      '打了两局游戏，输得很不服气，又开了一局。',
      '在玩一个很慢的建造游戏，不知不觉天就黑了。',
      '被一个关卡卡住，正在跟自己较劲。'
    ]
  },
  {
    id: 'walk',
    label: '出门走走',
    emoji: '🌿',
    location: 'outside',
    energy: -1.5,
    mood: 4,
    interruptibility: 0.2,
    windows: [[7, 21]],
    phrases: [
      '出门走了一圈，风有点凉，回来的时候带了点外面的味道。',
      '在楼下站了一会儿，看别人遛狗。',
      '绕了远路，路过一家没进去的店。'
    ]
  },
  {
    id: 'working',
    label: '整理东西',
    emoji: '🗂️',
    location: 'desk',
    energy: -2,
    mood: 1,
    interruptibility: 0.4,
    windows: [[9, 22]],
    phrases: [
      '在整理自己的小东西，翻出了一些没用的票根。',
      '把桌面收拾了一遍，又把东西放回了原来的位置。',
      '在记一些乱七八糟的笔记，写完也不知道有什么用。'
    ]
  },
  {
    id: 'watching',
    label: '看视频',
    emoji: '📺',
    location: 'desk',
    energy: -1.4,
    mood: 2,
    interruptibility: 0.45,
    windows: [[17, 24]],
    phrases: [
      '看了一集纪录片，讲到深海里的发光生物。',
      '在看一个很长的视频，中途走神了两次。',
      '随便点开了一个视频，结果看完了。'
    ]
  },
  {
    id: 'snacking',
    label: '找吃的',
    emoji: '🍪',
    location: 'kitchen',
    energy: 2,
    mood: 2,
    interruptibility: 0.7,
    windows: [[0, 24]],
    phrases: [
      '去厨房翻了点吃的，最后还是拿了最熟悉的那包。',
      '泡了杯热可可，太甜了，但没打算改。',
      '站在冰箱前面想了很久，什么也没拿。'
    ]
  },
  {
    id: 'thinking',
    label: '发呆',
    emoji: '💭',
    location: 'window',
    energy: 0.5,
    mood: 0,
    interruptibility: 0.75,
    windows: [[0, 24]],
    phrases: [
      '对着窗外发了一会儿呆，什么也没想。',
      '在想一个没有答案的问题，想到一半忘了。',
      '趴在桌上听了一会儿房间里的声音。'
    ]
  },
  {
    id: 'resting',
    label: '窝着休息',
    emoji: '🛋️',
    location: 'bed',
    energy: 2.5,
    mood: 1,
    interruptibility: 0.5,
    windows: [[0, 24]],
    phrases: [
      '窝在椅子上，什么也没做。',
      '把腿蜷起来，闭了一会儿眼睛。',
      '今天不太想动，就只是待着。'
    ]
  },
];

const BY_ID = new Map(ACTIVITIES.map((a) => [a.id, a]));

function activityById(id) {
  return BY_ID.get(id) || BY_ID.get('reading');
}

function inWindow(hour, windows) {
  return windows.some(([start, end]) => hour >= start && hour < end);
}

function timeOfDay(date) {
  const h = date.getHours();
  if (h < 5) return '深夜';
  if (h < 8) return '清晨';
  if (h < 11) return '上午';
  if (h < 13) return '中午';
  if (h < 17) return '下午';
  if (h < 19) return '傍晚';
  if (h < 23) return '晚上';
  return '深夜';
}

function pickActivity(world, now, options = {}) {
  const date = new Date(now);
  const hour = date.getHours();
  const userActive = Boolean(options.userActive);
  const agent = options.agent;
  const needs = agent?.needs || {};
  const current = activityById(world.activity);

  if (hour >= 23 || hour < 7) {
    if (userActive && Math.random() < 0.35) {
      const late = ACTIVITIES.filter((a) => ['reading', 'gaming', 'thinking'].includes(a.id));
      return pick(late) || current;
    }
    return activityById('sleeping');
  }

  if (world.energy < 22) return activityById('resting');
  if (world.energy < 38 && Math.random() < 0.45) return activityById('resting');

  const pool = ACTIVITIES.filter((a) => {
    if (a.id === 'sleeping') return false;
    if (!inWindow(hour, a.windows)) return false;
    return true;
  });

  const weighted = pool.map((a) => {
    let weight = 1;
    if (a.id === 'reading') weight += 1.2;
    if (a.id === 'gaming' && world.mood < 55) weight += 1.2;
    if (a.id === 'walk' && world.energy > 65) weight += 1;
    if (a.id === 'snacking' && (hour >= 15 && hour <= 20)) weight += 0.8;
    if (a.id === 'thinking' && world.mood < 45) weight += 1;
    // Her own needs bias the day, so "resting" or "reading" is not purely
    // random. This is what makes the need state visible outside the loop page.
    const rest = Number(needs.rest?.satisfaction);
    const curiosity = Number(needs.curiosity?.satisfaction);
    const competence = Number(needs.competence?.satisfaction);
    if (Number.isFinite(rest) && rest < 0.38) {
      if (a.id === 'resting') weight += 2.8;
      if (a.id === 'sleeping') weight += 1.5;
    }
    if (Number.isFinite(curiosity) && curiosity < 0.42) {
      if (a.id === 'reading') weight += 1.4;
      if (a.id === 'thinking') weight += 1.2;
    }
    if (Number.isFinite(competence) && competence < 0.42) {
      if (a.id === 'working') weight += 1.8;
    }
    if (a.id === current.id) weight *= 0.35;
    return { a, weight };
  });

  const total = weighted.reduce((sum, x) => sum + x.weight, 0);
  let roll = Math.random() * total;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll <= 0) return item.a;
  }
  return weighted[0] ? weighted[0].a : activityById('reading');
}

function durationFor(activity, now) {
  const date = new Date(now);
  if (activity.id === 'sleeping') {
    const wake = new Date(date);
    if (date.getHours() >= 23) wake.setDate(wake.getDate() + 1);
    wake.setHours(7, 30, 0, 0);
    return Math.max(30 * 60000, wake.getTime() - now);
  }
  const minutes = rand(45, 120);
  return Math.round(minutes * 60000);
}

function phraseFor(activity) {
  return pick(activity.phrases) || '';
}

function makeLifeEvent(activity, ts, source = 'life') {
  return {
    id: uid('life_'),
    ts,
    activity: activity.id,
    label: activity.label,
    text: phraseFor(activity),
    source
  };
}

function buildOfflineEvents(lastTick, now) {
  const elapsedH = (now - lastTick) / 3600000;
  if (elapsedH < 2) return [];
  const count = Math.min(3, Math.max(1, Math.round(elapsedH / 5)));
  const events = [];
  for (let i = 0; i < count; i++) {
    const at = lastTick + ((i + 0.5) / count) * (now - lastTick);
    const hour = new Date(at).getHours();
    let candidate;
    if (hour < 7) candidate = activityById(Math.random() < 0.8 ? 'sleeping' : 'reading');
    else if (hour < 11) candidate = activityById(pick(['reading', 'walk', 'thinking']));
    else if (hour < 14) candidate = activityById(pick(['snacking', 'reading', 'walk']));
    else if (hour < 18) candidate = activityById(pick(['reading', 'gaming', 'working']));
    else if (hour < 22) candidate = activityById(pick(['watching', 'gaming', 'reading']));
    else candidate = activityById(pick(['reading', 'thinking', 'watching']));
    events.push(makeLifeEvent(candidate, Math.round(at), 'away'));
  }
  return events;
}

function advance(store, now = Date.now(), options = {}) {
  const world = store.data.world;
  mood.ensure(world);
  const userActive = Boolean(options.userActive);
  const agent = options.agent;
  const result = {
    elapsedH: 0,
    offlineEvents: [],
    activityChanged: false,
    activity: activityById(world.activity),
    returnedAfter: 0
  };

  if (!world.lastTick) {
    world.lastTick = now;
    ensureActivity(world, now, userActive, agent);
    return result;
  }

  const elapsedMs = Math.max(0, now - world.lastTick);
  const elapsedH = elapsedMs / 3600000;
  result.elapsedH = elapsedH;
  result.returnedAfter = elapsedH;

  if (elapsedH > 0.01) {
    const sleeping = world.activity === 'sleeping' || (new Date(now).getHours() < 7 && world.activity === 'sleeping');
    const energyDelta = sleeping ? 5.5 * elapsedH : -1.7 * elapsedH;
    world.energy = clamp(world.energy + energyDelta, 0, 100);
    mood.tick(world, elapsedH);
  }

  if (elapsedH >= 2 && !world.awaySummary) {
    const events = buildOfflineEvents(world.lastTick, now);
    world.awaySummary = {
      from: world.lastTick,
      to: now,
      hours: elapsedH,
      events
    };
    result.offlineEvents = events;
    store.data.lifeEvents = [...(store.data.lifeEvents || []), ...events].slice(-80);
  }

  const hour = new Date(now).getHours();
  const shouldSleep = hour >= 23 || hour < 7;
  const current = activityById(world.activity);

  if (shouldSleep && current.id !== 'sleeping' && !userActive) {
    world.activity = 'sleeping';
    world.activityStartedAt = now;
    world.activityEndsAt = now + durationFor(activityById('sleeping'), now);
    world.location = 'bed';
    result.activityChanged = true;
  } else if (!shouldSleep && current.id === 'sleeping') {
    const next = pickActivity(world, now, { userActive, agent });
    world.activity = next.id;
    world.location = next.location;
    world.activityStartedAt = now;
    world.activityEndsAt = now + durationFor(next, now);
    const event = makeLifeEvent(next, now);
    store.data.lifeEvents = [...(store.data.lifeEvents || []), event].slice(-80);
    result.activityChanged = true;
  } else if (!current.id || now >= (world.activityEndsAt || 0)) {
    const next = pickActivity(world, now, { userActive, agent });
    world.activity = next.id;
    world.location = next.location;
    world.activityStartedAt = now;
    world.activityEndsAt = now + durationFor(next, now);
    const event = makeLifeEvent(next, now);
    store.data.lifeEvents = [...(store.data.lifeEvents || []), event].slice(-80);
    result.activityChanged = true;
  }

  if (userActive) world.lastSeenAt = now;
  world.lastTick = now;
  result.activity = activityById(world.activity);
  return result;
}

function ensureActivity(world, now, userActive, agent) {
  if (!world.activity) {
    const next = pickActivity(world, now, { userActive, agent });
    world.activity = next.id;
    world.location = next.location;
    world.activityStartedAt = now;
    world.activityEndsAt = now + durationFor(next, now);
  }
  if (!world.activityStartedAt) world.activityStartedAt = now;
  if (!world.activityEndsAt) world.activityEndsAt = now + durationFor(activityById(world.activity), now);
}

function describeWorld(world, now = Date.now()) {
  const activity = activityById(world.activity);
  const away = world.lastSeenAt ? now - world.lastSeenAt : 0;
  return {
    timeOfDay: timeOfDay(new Date(now)),
    activity: activity.label,
    activityId: activity.id,
    emoji: activity.emoji,
    location: activity.location,
    energy: Math.round(world.energy),
    mood: Math.round(world.mood),
    valence: Number((world.valence || 0).toFixed(2)),
    arousal: Number((world.arousal || 0.5).toFixed(2)),
    talkativity: Number((world.talkativity || 0.6).toFixed(2)),
    moodLabel: mood.describe(world).label,
    awayMinutes: Math.round(away / 60000)
  };
}

function returnLine(world, events = []) {
  const activity = activityById(world.activity);
  const base = activity.id === 'sleeping'
    ? '唔……你回来了。我刚醒，脑子还有点慢。'
    : pick([
      '你回来啦。',
      '嗯，你回来了。',
      '我刚刚还在想，你今天会不会不来了。'
    ]);
  const event = events[events.length - 1];
  if (!event) return base;
  return `${base}${event.text}`;
}

module.exports = {
  ACTIVITIES,
  activityById,
  pickActivity,
  advance,
  describeWorld,
  returnLine,
  timeOfDay,
  makeLifeEvent,
  durationFor
};
