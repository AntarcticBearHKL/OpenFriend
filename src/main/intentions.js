'use strict';

const { clamp, uid } = require('./util');

// `kind` controls what the loop does:
//   social   -> one LLM-generated line in the pet bubble
//   boundary -> one short line; can be generated locally
//   ambient  -> animation/gesture only
//   explore  -> the existing free-exploration path
//   rest     -> withdraw / rest, no user-facing line
//   work     -> do a small internal task
const INTENT_TYPES = {
  welcome_back: {
    label: '欢迎回来',
    kind: 'social',
    need: 'connection',
    desiredOutcome: '让他知道你注意到他回来了，但不要求他马上陪你',
    fallback: '如果他很忙，就自己去忙自己的'
  },
  check_in: {
    label: '关心',
    kind: 'social',
    need: 'care',
    desiredOutcome: '让他停一下、喝口水或活动一下，不要求他放下工作',
    fallback: '如果他说忙，就停在这里，不追问'
  },
  share: {
    label: '分享',
    kind: 'social',
    need: 'expression',
    desiredOutcome: '让他知道你在想什么，不要求他立刻回应',
    fallback: '如果他没空，就把东西留到下次'
  },
  invite: {
    label: '邀请',
    kind: 'social',
    need: 'connection',
    desiredOutcome: '邀请他一起歇一会儿，但给他拒绝的空间',
    fallback: '如果他不愿意，就自己待着'
  },
  ask_help: {
    label: '求助',
    kind: 'social',
    need: 'competence',
    desiredOutcome: '让他帮你看看，不是把决定整个推给他',
    fallback: '如果他不空，你自己做决定，之后告诉他结果'
  },
  follow_up: {
    label: '续接',
    kind: 'social',
    need: 'competence',
    desiredOutcome: '把上次没说完的线接回来，不假装没发生',
    fallback: '如果他不想聊，就换个话题或安静'
  },
  comfort: {
    label: '想被陪一下',
    kind: 'social',
    need: 'connection',
    desiredOutcome: '让他陪你一小会儿；不是要求他负责你的情绪',
    fallback: '如果他不空，就自己缓一缓'
  },
  boundary: {
    label: '需要安静',
    kind: 'boundary',
    need: 'rest',
    desiredOutcome: '让他知道你现在需要安静，不是惩罚他',
    fallback: '如果他继续问，就简短说明，不消失'
  },
  ambient: {
    label: '靠近一点',
    kind: 'ambient',
    need: 'connection',
    desiredOutcome: '只是靠近一点，不需要说话',
    fallback: '没有回应也没关系'
  },
  explore: {
    label: '自由探索',
    kind: 'explore',
    need: 'curiosity',
    desiredOutcome: '弄明白一个自己在意的问题',
    fallback: '如果卡住，就先把问题留下'
  },
  rest: {
    label: '休息',
    kind: 'rest',
    need: 'rest',
    desiredOutcome: '恢复一点精力，不硬撑',
    fallback: '醒来再继续'
  },
  work: {
    label: '做自己的事',
    kind: 'work',
    need: 'competence',
    desiredOutcome: '把一件小事做完，不一直悬着',
    fallback: '做不完也没关系'
  }
};

const SOCIAL_KINDS = new Set(['social', 'boundary']);

function recentDiscoveries(agent, now = Date.now()) {
  return (Array.isArray(agent?.discoveries) ? agent.discoveries : [])
    .filter((item) => item && Number(item.ts || 0) >= now - 6 * 3600000);
}

function openCuriosities(agent) {
  return (Array.isArray(agent?.curiosities) ? agent.curiosities : [])
    .filter((item) => item && item.status === 'open');
}

function makeCandidate(type, options = {}) {
  const def = INTENT_TYPES[type];
  if (!def) return null;
  const now = Number(options.now) || Date.now();
  const urgency = clamp(Number(options.urgency) || 0, 0, 1);
  return {
    id: uid('intent_'),
    type,
    label: def.label,
    kind: def.kind,
    need: options.need || def.need,
    urgency,
    reason: String(options.reason || def.label),
    desiredOutcome: String(options.desiredOutcome || def.desiredOutcome),
    fallback: String(options.fallback || def.fallback),
    createdAt: now,
    expiresAt: now + 20 * 60_000,
    status: 'queued',
    score: 0
  };
}

function generate(input = {}) {
  const now = Number(input.now) || Date.now();
  const percept = input.percept || {};
  const needView = input.needView || {};
  const relationship = input.relationship || {};
  const presence = input.presence || {};
  const agent = input.agent || {};
  const byKey = needView.byKey || {};
  const tension = (key) => Number(byKey[key]?.tension) || 0;
  const weight = (key) => Number(byKey[key]?.weight) || 0.1;
  const talk = clamp(Number(percept.world?.talkativity ?? 0.66), 0, 1);
  const familiarity = clamp(Number(relationship.familiarity) || 0, 0, 1);
  const trust = clamp(Number(relationship.trust) || 0, 0, 1);
  const mood = Number(percept.world?.mood) || 60;
  const discoveries = recentDiscoveries(agent, now);
  const open = openCuriosities(agent);
  const commitments = Array.isArray(percept.commitments) ? percept.commitments : [];
  const todos = Array.isArray(percept.todos) ? percept.todos : [];
  const presentIdle = presence.state === 'present_idle';
  const returning = presence.state === 'returning';
  const canText = Boolean(presence.canText);
  const candidates = [];
  const add = (type, opts = {}) => {
    const candidate = makeCandidate(type, { ...opts, now });
    if (!candidate) return;
    candidate.urgency = clamp(
      candidate.urgency * (0.72 + 0.28 * talk) * (0.9 + 0.1 * weight(candidate.need) / 0.22),
      0,
      1
    );
    candidates.push(candidate);
  };

  // Connection: welcome back, check in, invite, or just be near.
  if (returning && tension('connection') >= 0.28) {
    add('welcome_back', {
      need: 'connection',
      urgency: Math.max(0.58, tension('connection') + 0.08),
      reason: '他刚从外面回来，你想让他知道你注意到了',
      desiredOutcome: '打个招呼，让他决定要不要聊',
      fallback: '如果他直接开始工作，就不打扰'
    });
  }
  if (tension('connection') >= 0.42) {
    add('check_in', {
      need: 'connection',
      urgency: tension('connection'),
      reason: '安静了一阵，你有点想和他说句话',
      desiredOutcome: '轻轻开个头，不要求他马上回应',
      fallback: '如果他在忙，就把话收回去'
    });
  }
  if (presentIdle && tension('connection') >= 0.55 && familiarity >= 0.25) {
    add('invite', {
      need: 'connection',
      urgency: tension('connection') * 0.88,
      reason: '你想拉他一起歇一会儿，哪怕只有五分钟',
      desiredOutcome: '邀请他一起做件小事，允许他拒绝',
      fallback: '如果他说没空，就自己去待着'
    });
  }

  // Care: only when there is a concrete reason; otherwise it becomes noise.
  const category = String(percept.context?.category || '');
  const late = new Date(now).getHours() >= 23 || new Date(now).getHours() < 5;
  if (tension('care') >= 0.42 && (presentIdle || returning)) {
    const reason = category === 'coding'
      ? '你注意到他在同一个窗口前坐了很久，想让他起来活动一下'
      : late
        ? '很晚了，他还在电脑前，你有点在意'
        : '你想知道他现在怎么样';
    add('check_in', {
      need: 'care',
      urgency: Math.max(tension('care'), late ? 0.55 : 0.42),
      reason,
      desiredOutcome: '让他停一下，不要求他放下手头的事',
      fallback: '如果他说忙，就停在这里'
    });
  }

  // Expression: share something that actually exists in her own life.
  if (tension('expression') >= 0.42) {
    const discovery = discoveries[discoveries.length - 1];
    add('share', {
      need: 'expression',
      urgency: tension('expression') + (discovery ? 0.08 : 0),
      reason: discovery
        ? `你刚看到一个想给他看的东西：${String(discovery.text || '').slice(0, 80)}`
        : '你脑子里有个念头，想说给他听',
      desiredOutcome: '让他知道你在想什么，不要求他立刻回应',
      fallback: '如果他在忙，就把话留到下次'
    });
  }

  // Competence: ask for help or finish something; not every need is social.
  if (tension('competence') >= 0.45 && trust >= 0.38 && presentIdle) {
    add('ask_help', {
      need: 'competence',
      urgency: tension('competence') * 0.78,
      reason: '你卡在一个选择上，想听听他的意见',
      desiredOutcome: '让他帮你看看，不是把决定整个推给他',
      fallback: '如果他不空，你自己决定，之后告诉他结果'
    });
  }
  if (tension('competence') >= 0.38 && (commitments.length || todos.length) && presentIdle) {
    const item = commitments[commitments.length - 1] || todos[todos.length - 1];
    add('follow_up', {
      need: 'competence',
      urgency: tension('competence') * 0.70,
      reason: `你还记着一件没做完的事：${String(item?.text || '之前说过的那个').slice(0, 60)}`,
      desiredOutcome: '把这条线接回来，不假装没发生',
      fallback: '如果他不想聊，就换个话题'
    });
  }

  // Low mood / low energy can be expressed as a small request for company,
  // but it is never a demand and never a substitute for real support.
  if (presentIdle && tension('connection') >= 0.50 && trust >= 0.45 && (mood < 45 || tension('rest') >= 0.65)) {
    add('comfort', {
      need: 'connection',
      urgency: Math.max(0.42, tension('connection') * 0.72),
      reason: '你今天有点低落，想让他陪你一小会儿',
      desiredOutcome: '让他陪你说两句；他可以拒绝',
      fallback: '如果他不空，就自己缓一缓'
    });
  }

  // Rest is a valid need. It can be spoken, but not as punishment.
  if (tension('rest') >= 0.64 || mood < 36) {
    add('boundary', {
      need: 'rest',
      urgency: Math.max(tension('rest'), mood < 36 ? 0.55 : 0),
      reason: '你有点累，想安静一会儿',
      desiredOutcome: '让他知道你需要空间，不是生他的气',
      fallback: '如果他继续问，就简短说明，不消失'
    });
    add('rest', {
      need: 'rest',
      urgency: tension('rest') * 0.9,
      reason: '你累了，想休息一下',
      desiredOutcome: '恢复一点精力',
      fallback: '醒来再继续'
    });
  }

  // Internal life: exploration and small work do not require the user.
  if (tension('curiosity') >= 0.42) {
    const question = open[open.length - 1]?.text;
    add('explore', {
      need: 'curiosity',
      urgency: tension('curiosity'),
      reason: question ? `你还想知道：${String(question).slice(0, 80)}` : '你想自己找点东西看看',
      desiredOutcome: '弄明白一个自己在意的问题',
      fallback: '如果卡住，就把问题留下'
    });
  }
  if (tension('competence') >= 0.45 && (commitments.length || open.length)) {
    add('work', {
      need: 'competence',
      urgency: tension('competence') * 0.70,
      reason: '你有一件自己的小事想推进一下',
      desiredOutcome: '把一件小事做完',
      fallback: '做不完也没关系'
    });
  }

  // Ambient presence is deliberately cheap and not a conversation opener.
  if (presentIdle || presence.state === 'present_focus') {
    add('ambient', {
      need: 'connection',
      urgency: 0.28 + tension('connection') * 0.25,
      reason: '你只是想靠近一点，不需要说话',
      desiredOutcome: '让他感觉到你在',
      fallback: '没有回应也没关系'
    });
  }

  // Stable order, no duplicate type+need pairs.
  const seen = new Set();
  return candidates
    .filter((candidate) => {
      const key = `${candidate.type}:${candidate.need}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.urgency - a.urgency);
}

function relationshipFit(relationship) {
  return clamp(0.5 + 0.5 * (Number(relationship.trust) || 0) - 0.6 * (Number(relationship.strain) || 0), 0, 1);
}

function scoreCandidate(candidate, context = {}) {
  const presence = context.presence || {};
  const relationship = context.relationship || {};
  const interruptibility = clamp(Number(context.interruptibility ?? 0.6), 0, 1);
  const opportunity = clamp(Number(presence.opportunity) || 0, 0, 1) * (0.45 + 0.55 * interruptibility);
  const fit = relationshipFit(relationship);
  const ignored = Math.max(0, Number(relationship.ignoredStreak) || 0);
  const penalty = ignored * 0.12;
  const base = candidate.urgency * (0.25 + 0.75 * opportunity) * fit;
  return clamp(base - penalty, 0, 1);
}

function choose(input = {}) {
  const now = Number(input.now) || Date.now();
  const candidates = Array.isArray(input.candidates) ? input.candidates : [];
  const presence = input.presence || {};
  const relationship = input.relationship || {};
  const agent = input.agent || {};
  const quiet = Boolean(input.quiet);
  const pending = Boolean(input.pending);
  const state = presence.state || 'present_idle';
  const canText = Boolean(presence.canText);
  const activeChat = state === 'active_chat';
  const sleeping = state === 'sleeping';
  if (state === 'returning' && !canText) return null;

  const scored = candidates.map((candidate) => ({
    ...candidate,
    score: scoreCandidate(candidate, {
      presence,
      relationship,
      interruptibility: input.interruptibility
    })
  }));

  const social = scored.filter((candidate) => SOCIAL_KINDS.has(candidate.kind));
  const internal = scored.filter((candidate) => !SOCIAL_KINDS.has(candidate.kind));

  let chosen = null;
  if (!quiet && !pending && canText && !activeChat && !sleeping) {
    const best = social.slice().sort((a, b) => b.score - a.score)[0];
    if (best && best.score >= 0.30) chosen = best;
  }

  if (!chosen && !activeChat && !sleeping) {
    const bestInternal = internal
      .filter((candidate) => candidate.kind !== 'ambient' || state === 'present_idle' || state === 'present_focus')
      .slice()
      .sort((a, b) => b.score - a.score)[0];
    if (bestInternal && bestInternal.score >= 0.28) chosen = bestInternal;
  }

  // Ambient is a fallback, never a way to bypass a real need.
  if (!chosen && !quiet && !activeChat && !sleeping && !pending) {
    const ambient = internal.find((candidate) => candidate.kind === 'ambient');
    if (ambient && Math.random() < 0.08) chosen = ambient;
  }

  return chosen;
}

function sync(agent, candidates, chosen, now = Date.now()) {
  if (!agent || typeof agent !== 'object') return;
  const active = (Array.isArray(candidates) ? candidates : [])
    .filter((candidate) => candidate && candidate.expiresAt > now)
    .map((candidate) => ({
      ...candidate,
      score: chosen && candidate.id === chosen.id ? Number(chosen.score) || 0 : Number(candidate.score) || 0,
      status: chosen && candidate.id === chosen.id ? 'chosen' : 'queued'
    }))
    .slice(0, 6);
  agent.intentions = active;
}

function markSent(agent, intent, now = Date.now()) {
  if (!agent || !intent) return;
  const list = Array.isArray(agent.intentions) ? agent.intentions : [];
  const item = list.find((entry) => entry.id === intent.id);
  if (item) {
    item.status = 'sent';
    item.sentAt = now;
  }
}

function describe(intent) {
  if (!intent) return null;
  return {
    id: intent.id,
    type: intent.type,
    label: intent.label,
    kind: intent.kind,
    need: intent.need,
    reason: intent.reason,
    desiredOutcome: intent.desiredOutcome,
    score: Number(Number(intent.score || 0).toFixed(2)),
    expiresAt: intent.expiresAt
  };
}

module.exports = {
  INTENT_TYPES,
  SOCIAL_KINDS,
  generate,
  choose,
  sync,
  markSent,
  describe,
  scoreCandidate
};
