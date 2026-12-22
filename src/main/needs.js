'use strict';

const { clamp } = require('./util');

// Needs are slow variables, not per-tick scores. `satisfaction` is 0..1:
// 0 means the need is very hungry, 1 means it is satisfied.
// They decay naturally, are raised by events, and can be satisfied by
// internal actions (exploring, resting, finishing something) as well as by
// talking to the user.
const NEED_DEFINITIONS = {
  connection: {
    key: 'connection',
    label: '连接',
    description: '有来有往，被看见',
    defaultSatisfaction: 0.58,
    decayPerHour: 0.10,
    weight: 0.22
  },
  curiosity: {
    key: 'curiosity',
    label: '好奇',
    description: '弄明白一件事',
    defaultSatisfaction: 0.55,
    decayPerHour: 0.07,
    weight: 0.18
  },
  care: {
    key: 'care',
    label: '照顾',
    description: '关心用户，也想被需要',
    defaultSatisfaction: 0.60,
    decayPerHour: 0.06,
    weight: 0.18
  },
  expression: {
    key: 'expression',
    label: '表达',
    description: '想法被听见，被理解',
    defaultSatisfaction: 0.52,
    decayPerHour: 0.08,
    weight: 0.16
  },
  competence: {
    key: 'competence',
    label: '胜任',
    description: '完成一件事，觉得自己有用',
    defaultSatisfaction: 0.62,
    decayPerHour: 0.05,
    weight: 0.14
  },
  rest: {
    key: 'rest',
    label: '休息',
    description: '恢复精力，拥有安静',
    defaultSatisfaction: 0.70,
    decayPerHour: 0.04,
    weight: 0.12
  }
};

const NEED_KEYS = Object.keys(NEED_DEFINITIONS);

const EVENT_GAINS = {
  user_message: { connection: 0.18, expression: 0.08 },
  conversation: { connection: 0.10, care: 0.05 },
  user_initiated: { connection: 0.25 },
  exploration_completed: { curiosity: 0.22, competence: 0.08 },
  discovery: { expression: -0.12 },
  care_accepted: { care: 0.18 },
  task_completed: { competence: 0.20 },
  sleep: { rest: 0.35 },
  shared: { expression: 0.10 },
  comfort_received: { connection: 0.16, expression: 0.06 },
  ask_help_answered: { competence: 0.15, connection: 0.08 },
  conflict: { connection: -0.05, care: -0.04 }
};

const OUTCOME_GAINS = {
  replied: { connection: 0.12, expression: 0.08, care: 0.04, competence: 0.02 },
  ignored: {},
  busy: {},
  negative: {}
};

function createNeeds(now = Date.now()) {
  const out = {};
  for (const key of NEED_KEYS) {
    const def = NEED_DEFINITIONS[key];
    out[key] = {
      satisfaction: def.defaultSatisfaction,
      lastUpdatedAt: now,
      lastSatisfiedAt: 0
    };
  }
  return out;
}

function ensure(agent, now = Date.now()) {
  if (!agent || typeof agent !== 'object' || Array.isArray(agent)) return createNeeds(now);
  if (!agent.needs || typeof agent.needs !== 'object' || Array.isArray(agent.needs)) {
    agent.needs = createNeeds(now);
  }
  for (const key of NEED_KEYS) {
    const def = NEED_DEFINITIONS[key];
    const item = agent.needs[key];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      agent.needs[key] = {
        satisfaction: def.defaultSatisfaction,
        lastUpdatedAt: now,
        lastSatisfiedAt: 0
      };
      continue;
    }
    const numeric = Number(item.satisfaction);
    item.satisfaction = clamp(Number.isFinite(numeric) ? numeric : def.defaultSatisfaction, 0, 1);
    if (!Number.isFinite(Number(item.lastUpdatedAt))) item.lastUpdatedAt = now;
    if (!Number.isFinite(Number(item.lastSatisfiedAt))) item.lastSatisfiedAt = 0;
  }
  if (!Number.isFinite(Number(agent.needsUpdatedAt)) || Number(agent.needsUpdatedAt) <= 0) {
    agent.needsUpdatedAt = now;
  }
  return agent.needs;
}

function satisfactionOf(agent, key) {
  ensure(agent);
  return clamp(Number(agent.needs[key]?.satisfaction) || 0, 0, 1);
}

function recentDiscoveries(agent, now = Date.now()) {
  const list = Array.isArray(agent?.discoveries) ? agent.discoveries : [];
  return list.filter((item) => item && Number(item.ts || 0) >= now - 6 * 3600000);
}

function openCuriosities(agent, percept = {}) {
  if (Array.isArray(percept.openCuriosities)) return percept.openCuriosities;
  const list = Array.isArray(agent?.curiosities) ? agent.curiosities : [];
  return list.filter((item) => item && item.status === 'open');
}

function contextCategory(percept = {}) {
  return String(percept.context?.category || '').toLowerCase();
}

function hourOf(percept = {}) {
  return new Date(Number(percept.now) || Date.now()).getHours();
}

// A need can have a contextual pressure on top of its slow satisfaction.
// This keeps context relevant without rewriting the stored value every tick.
function tensionOf(agent, key, percept = {}, now = Date.now()) {
  const base = 1 - satisfactionOf(agent, key);
  let boost = 0;
  if (key === 'curiosity') {
    const open = openCuriosities(agent, percept);
    boost += Math.min(0.18, open.length * 0.04);
  } else if (key === 'care') {
    const hour = hourOf(percept);
    const userAtComputer = percept.userAtComputer !== false;
    if ((hour >= 23 || hour < 5) && userAtComputer) boost += 0.12;
    if (Number(percept.idleSec) > 45 * 60 && userAtComputer) boost += 0.08;
    if (contextCategory(percept) === 'coding' && Number(percept.idleSec) > 20 * 60) boost += 0.04;
  } else if (key === 'expression') {
    if (recentDiscoveries(agent, now).length) boost += 0.08;
  } else if (key === 'competence') {
    const commitments = Array.isArray(percept.commitments) ? percept.commitments.length : 0;
    const todos = Array.isArray(percept.todos) ? percept.todos.length : 0;
    boost += Math.min(0.12, commitments * 0.03 + todos * 0.01);
  } else if (key === 'rest') {
    const energy = Number(percept.world?.energy);
    if (Number.isFinite(energy)) boost = Math.max(boost, 1 - clamp(energy / 100, 0, 1));
  }
  return clamp(base + boost, 0, 1);
}

function needNarrative(key, agent, percept = {}, now = Date.now()) {
  const open = openCuriosities(agent, percept);
  const category = contextCategory(percept);
  if (key === 'connection') {
    return '你有一点想和他说说话，但不是非说不可。';
  }
  if (key === 'curiosity') {
    if (open.length) return `你脑子里还挂着一个没想通的问题：${String(open[open.length - 1].text || '').slice(0, 48)}`;
    return '你有点想弄明白点什么。';
  }
  if (key === 'care') {
    if (percept.userAtComputer === false) return '他好像不在电脑前，你有点想知道他去做什么了。';
    if (category === 'coding') return '你注意到他在同一个窗口前坐了很久，有点想让他起来走两步。';
    if (hourOf(percept) >= 23 || hourOf(percept) < 5) return '很晚了，他还在电脑前，你有点在意。';
    return '你有点想知道他现在怎么样。';
  }
  if (key === 'expression') {
    if (recentDiscoveries(agent, now).length) return '你刚看到一个想给他看的东西。';
    return '你有些话想说，但不一定现在就要说。';
  }
  if (key === 'competence') {
    const commitments = Array.isArray(percept.commitments) ? percept.commitments : [];
    if (commitments.length) return `你还有一件答应过自己的事没做完：${String(commitments[commitments.length - 1].text || '').slice(0, 40)}`;
    return '你有一件小事想弄完，不想一直悬着。';
  }
  if (key === 'rest') {
    return '你有点累，想安静一会儿。';
  }
  return '';
}

function view(agent, percept = {}, now = Date.now()) {
  ensure(agent, now);
  const rows = NEED_KEYS.map((key) => {
    const def = NEED_DEFINITIONS[key];
    const tension = tensionOf(agent, key, percept, now);
    return {
      key,
      label: def.label,
      description: def.description,
      satisfaction: clamp(1 - tension, 0, 1),
      tension,
      weight: def.weight,
      score: tension * def.weight
    };
  });
  const top = rows.slice().sort((a, b) => b.score - a.score)[0] || rows[0];
  const narratives = rows
    .filter((row) => row.tension >= 0.40)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((row) => needNarrative(row.key, agent, percept, now))
    .filter(Boolean);
  const weights = {};
  const tensions = {};
  for (const row of rows) {
    weights[row.key] = row.weight;
    tensions[row.key] = row.tension;
  }
  return {
    rows,
    byKey: Object.fromEntries(rows.map((row) => [row.key, row])),
    weights,
    tensions,
    top,
    narratives,
    updatedAt: Number(agent.needsUpdatedAt) || now
  };
}

function update(agent, percept = {}, now = Date.now()) {
  ensure(agent, now);
  const last = Number(agent.needsUpdatedAt) || now;
  const hours = clamp((now - last) / 3600000, 0, 12);
  if (hours > 0) {
    const present = percept.userAtComputer !== false && Number(percept.idleSec || 0) < 15 * 60;
    for (const key of NEED_KEYS) {
      const def = NEED_DEFINITIONS[key];
      const need = agent.needs[key];
      let decay = def.decayPerHour;
      if (key === 'connection' && present) decay *= 0.55;
      need.satisfaction = clamp(Number(need.satisfaction) - decay * hours, 0, 1);
      if (key === 'connection' && hours > 1) {
        // A long absence should make her want to reconnect, but not turn her
        // into a bottomless pit. Cap the offline connection deficit.
        need.satisfaction = Math.max(need.satisfaction, 0.20);
      }
      need.lastUpdatedAt = now;
    }
    agent.needsUpdatedAt = now;
  }
  return view(agent, percept, now);
}

function applySatisfaction(agent, key, amount, now = Date.now()) {
  if (!NEED_DEFINITIONS[key]) return;
  ensure(agent, now);
  const need = agent.needs[key];
  const gain = Number(amount);
  if (!Number.isFinite(gain) || gain === 0) return;
  if (gain > 0) {
    need.satisfaction = clamp(Number(need.satisfaction) + gain * (1 - Number(need.satisfaction)), 0, 1);
    need.lastSatisfiedAt = now;
  } else {
    need.satisfaction = clamp(Number(need.satisfaction) + gain, 0, 1);
  }
  need.lastUpdatedAt = now;
}

function applyEvent(agent, type, meta = {}) {
  const gains = EVENT_GAINS[type];
  if (!gains) return view(agent, meta.percept || {});
  const now = Number(meta.now) || Date.now();
  for (const [key, amount] of Object.entries(gains)) applySatisfaction(agent, key, amount, now);
  return view(agent, meta.percept || {}, now);
}

function applyOutcome(agent, outcome, meta = {}) {
  const gains = OUTCOME_GAINS[outcome] || {};
  const now = Number(meta.now) || Date.now();
  for (const [key, amount] of Object.entries(gains)) applySatisfaction(agent, key, amount, now);
  return view(agent, meta.percept || {}, now);
}

function summary(agent, percept = {}, now = Date.now()) {
  return view(agent, percept, now).rows.map((row) => ({
    key: row.key,
    label: row.label,
    tension: Number(row.tension.toFixed(2)),
    satisfaction: Number(row.satisfaction.toFixed(2)),
    weight: row.weight
  }));
}

module.exports = {
  NEED_DEFINITIONS,
  NEED_KEYS,
  createNeeds,
  ensure,
  view,
  update,
  tensionOf,
  applyEvent,
  applyOutcome,
  applySatisfaction,
  needNarrative,
  summary
};
