'use strict';

const { clamp, dayKey, formatDuration } = require('./util');
const life = require('./life');
const mood = require('./mood');
const needs = require('./needs');
const presence = require('./presence');
const intentions = require('./intentions');
const relationship = require('./relationship');
const outreach = require('./outreach');

// Compatibility labels for the old loop page; the real state is in needs.js.
const WEIGHTS = {
  connection: 0.22,
  curiosity: 0.18,
  care: 0.18,
  expression: 0.16,
  competence: 0.14,
  rest: 0.12
};

const THRESHOLDS = {
  local: 0.30,
  reflect: 0.50,
  social: 0.38,
  internal: 0.30
};

const INTENT_LABELS = {
  REST: '安静',
  LOCAL_THOUGHT: '记下一个念头',
  REFLECT: '内部反思',
  EXPLORE: '自由探索',
  PROACTIVE: '主动互动',
  AMBIENT: '靠近一点'
};

const PHASES = [
  'SENSE',
  'NEED',
  'APPRAISE',
  'INTENT',
  'DELIBERATE',
  'EXPLORE',
  'PROACTIVE',
  'OUTREACH',
  'OUTCOME',
  'LOCAL_THOUGHT',
  'LLM_REFLECT',
  'ACT',
  'IDLE',
  'ERROR',
  'PAUSED'
];

class CognitiveLoop {
  constructor(options = {}) {
    this.companion = options.companion;
    this.store = options.store;
    this.emit = options.emit || (() => {});
    this.intervalMs = Math.max(250, Number(options.intervalMs) || 1000);

    this.running = false;
    this.paused = false;
    this.inFlight = false;
    this.tick = 0;
    this.startedAt = 0;
    this.phase = 'IDLE';
    this.lastTickMs = 0;
    this.lastEvent = null;
    this.lastThought = null;
    this.lastIntent = 'REST';
    this.lastReflectAt = 0;
    this.lastThoughtAt = 0;
    this.lastExploreAt = 0;
    this.lastProactiveAt = 0;
    this.lastLocalAt = 0;
    this.lastContextKey = '';
    this.lastMood = null;
    this.lastNeedView = null;
    this.lastPresence = null;
    this.lastIntentType = null;
    this.lastNeedTopKey = '';
    this.lastPlannedSignature = '';
    this.startupObserved = false;
    this.forceReflect = false;
    this.events = [];
    this.metrics = {
      localThoughts: 0,
      llmCalls: 0,
      llmErrors: 0,
      explorations: 0,
      proactive: 0,
      skipped: 0,
      idle: 0
    };
    this.timer = null;
  }

  start() {
    if (this.running) return this.getState();
    this.running = true;
    this.paused = false;
    this.startedAt = Date.now();
    this.schedule(0);
    this.emitState();
    return this.getState();
  }

  stop() {
    this.running = false;
    this.paused = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.phase = 'IDLE';
    this.emitState();
    return this.getState();
  }

  pause() {
    this.paused = true;
    this.phase = 'PAUSED';
    this.emitState();
    return this.getState();
  }

  resume() {
    this.paused = false;
    this.phase = 'IDLE';
    this.emitState();
    return this.getState();
  }

  async step() {
    if (this.inFlight) return { ok: false, error: '正在执行一次循环' };
    await this.runOnce(true);
    return { ok: true, state: this.getState() };
  }

  async force() {
    if (this.inFlight) return { ok: false, error: '正在执行一次循环' };
    if (this.paused) this.resume();
    this.forceReflect = true;
    try {
      await this.runOnce(true);
    } finally {
      this.forceReflect = false;
    }
    return { ok: true, state: this.getState() };
  }

  schedule(delay = this.intervalMs) {
    if (!this.running) return;
    this.timer = setTimeout(() => {
      this.runOnce().catch(() => {});
    }, Math.max(0, delay));
    if (this.timer.unref) this.timer.unref();
  }

  async runOnce(manual = false) {
    if (this.inFlight) return;
    if (!this.running && !manual) return;
    if (this.paused && !manual) {
      this.phase = 'PAUSED';
      this.emitState();
      this.schedule(this.intervalMs);
      return;
    }

    this.inFlight = true;
    const started = Date.now();
    try {
      const percept = this.sense();
      this.observeIncoming(percept);
      this.record('SENSE', {
        salience: 0,
        detail: percept.context?.categoryLabel || percept.context?.title || '未知情境',
        thought: null
      });

      const appraisal = this.appraise(percept);
      const needView = appraisal.needView;
      if (needView?.top && needView.top.key !== this.lastNeedTopKey) {
        this.lastNeedTopKey = needView.top.key;
        this.record('NEED', {
          salience: appraisal.salience,
          scores: needView.tensions,
          detail: `${needView.top.label}需求最明显 · ${needView.top.tension.toFixed(2)}`,
          thought: needView.narratives[0] || null
        });
      }
      this.record('APPRAISE', {
        salience: appraisal.salience,
        scores: appraisal.components,
        restraint: appraisal.restraint,
        detail: appraisal.reason,
        thought: null
      });

      const intent = this.decide(appraisal, percept);
      if (appraisal.chosen && appraisal.chosen.kind === 'ambient') {
        this.ambient(percept, appraisal);
      } else if (appraisal.chosen && appraisal.chosen.kind === 'rest') {
        this.rest(percept, appraisal);
      } else if (appraisal.chosen && appraisal.chosen.kind === 'work') {
        this.work(percept, appraisal);
      } else if (intent === 'EXPLORE') {
        await this.explore(percept, appraisal);
      } else if (intent === 'PROACTIVE') {
        await this.proactive(percept, appraisal);
      } else if (intent === 'REFLECT') {
        await this.reflect(percept, appraisal);
      } else if (intent === 'LOCAL_THOUGHT') {
        this.sayLocalThought(percept, appraisal);
      } else {
        this.metrics.idle += 1;
        this.record('IDLE', {
          salience: appraisal.salience,
          scores: appraisal.components,
          restraint: appraisal.restraint,
          detail: this.restraintDetail(appraisal, '保持安静'),
          thought: null
        });
      }
    } catch (error) {
      this.metrics.llmErrors += 1;
      this.record('ERROR', {
        salience: 0,
        detail: error.message || String(error),
        thought: null
      });
    } finally {
      this.lastTickMs = Date.now() - started;
      this.tick += 1;
      this.inFlight = false;
      this.emitState();
      if (this.running) this.schedule(Math.max(0, this.intervalMs - (Date.now() - started)));
    }
  }

  sense() {
    const now = Date.now();
    const rawContext = this.companion.context?.snapshot?.() || {};
    const contextEnabled = this.companion.data.settings?.context?.enabled !== false;
    const context = contextEnabled
      ? rawContext
      : {
        ...rawContext,
        title: '',
        category: 'other',
        categoryLabel: '用电脑',
        fullscreen: false,
        interruptibility: 0.6,
        line: '桌面情境已关闭。你只知道用户正坐在电脑前。'
      };
    const world = this.companion.data.world || {};
    const messages = this.companion.data.messages || [];
    const agent = this.companion.ensureAgent();
    const lastUser = [...messages].reverse().find((message) => message.role === 'user');
    const lastAssistant = [...messages].reverse().find((message) => message.role === 'assistant');
    const lastInteraction = [...messages]
      .filter((message) => message.role === 'user' || message.role === 'assistant')
      .sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0))[0];
    const lastHumanInteraction = [...messages]
      .filter((message) => (message.role === 'user' || message.role === 'assistant') && !message.meta?.loop)
      .sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0))[0];
    const recentMemories = (this.companion.data.memories?.facts || [])
      .filter((item) => item && item.text && !item.validTo)
      .slice(-4);
    const commitments = (this.companion.data.memories?.commitments || [])
      .filter((item) => item && item.text && !item.validTo && !item.done)
      .slice(-6);
    const today = dayKey(now);
    const todos = (this.companion.data.planner?.todos || [])
      .filter((item) => item && item.date === today && !item.done)
      .slice(-20);
    return {
      now,
      context,
      world,
      messages,
      agent,
      lastUser,
      lastAssistant,
      lastInteraction,
      lastHumanInteraction,
      sinceHumanInteractionSec: lastHumanInteraction
        ? Math.max(0, (now - Number(lastHumanInteraction.ts || 0)) / 1000)
        : Infinity,
      recentMemories,
      commitments,
      todos,
      activity: life.activityById(world.activity),
      mood: mood.describe(world),
      idleSec: Number(context.idleSec) || 0,
      userAtComputer: (Number(context.idleSec) || 0) < 120,
      interruptibility: Number(context.interruptibility) || 0.6,
      busy: Boolean(this.companion.busy),
      openCuriosities: (agent.curiosities || []).filter((item) => item.status === 'open')
    };
  }

  observeIncoming(percept) {
    const agent = this.companion.ensureAgent();
    const now = Number(percept.now) || Date.now();
    if (!this.startupObserved) {
      // Do not replay an old message on startup. Only messages that arrive
      // after the first loop tick should change needs/relationship.
      this.startupObserved = true;
      if (percept.lastUser) agent.lastObservedUserMessageId = percept.lastUser.id;
    } else if (percept.lastUser && percept.lastUser.id !== agent.lastObservedUserMessageId) {
      if (typeof this.companion.noteUserMessage === 'function') {
        this.companion.noteUserMessage(percept.lastUser);
      } else {
        needs.applyEvent(agent, 'user_message', { text: percept.lastUser.text, now });
        relationship.applyEvent(agent, 'user_message', { text: percept.lastUser.text, now });
      }
      agent.lastObservedUserMessageId = percept.lastUser.id;
    }
    const expired = outreach.expire(agent, now);
    for (const item of expired) {
      relationship.applyOutcome(agent, item.outcome, { now });
      needs.applyOutcome(agent, item.outcome, { now });
      this.record('OUTCOME', {
        salience: 0,
        intentType: item.record?.type || null,
        need: item.record?.need || null,
        detail: '主动消息没有得到回应，先安静一点',
        thought: null
      });
    }
    if (expired.length) this.store.save();
  }

  ambient(percept, appraisal) {
    const chosen = appraisal.chosen || {};
    this.record('ACT', {
      salience: appraisal.salience,
      scores: appraisal.components,
      restraint: appraisal.restraint,
      intent: 'LOCAL_THOUGHT',
      intentType: chosen.type || 'ambient',
      need: chosen.need || null,
      detail: '靠近一点，但没有说话',
      thought: null
    });
  }

  work(percept, appraisal) {
    const chosen = appraisal.chosen || {};
    this.record('ACT', {
      salience: appraisal.salience,
      scores: appraisal.components,
      restraint: appraisal.restraint,
      intent: 'LOCAL_THOUGHT',
      intentType: chosen.type || 'work',
      need: chosen.need || 'competence',
      detail: '她自己找了一件小事做，不需要用户参与',
      thought: null
    });
  }

  rest(percept, appraisal) {
    const chosen = appraisal.chosen || {};
    this.record('ACT', {
      salience: appraisal.salience,
      scores: appraisal.components,
      restraint: appraisal.restraint,
      intent: 'REST',
      intentType: chosen.type || 'rest',
      need: chosen.need || 'rest',
      detail: '她决定先安静一会儿',
      thought: null
    });
    this.companion.emit('performance', { emotion: 'tired', intensity: 0.45, gesture: 'none', gaze: 'away', speaking: false });
  }

  appraise(percept) {
    const now = percept.now;
    const agent = this.companion.ensureAgent();
    relationship.decay(agent, now);
    const needView = needs.update(agent, percept, now);
    const presenceView = presence.derive(percept, agent.presence);
    presence.update(agent, presenceView, now);
    const rel = relationship.ensure(agent, now);
    const quiet = relationship.isQuiet(agent, now);
    const pending = typeof outreach.latestPending === 'function'
      ? Boolean(outreach.latestPending(agent, now))
      : false;
    const candidates = intentions.generate({
      percept,
      needView,
      relationship: rel,
      presence: presenceView,
      agent,
      now
    });
    const chosen = intentions.choose({
      candidates,
      presence: presenceView,
      relationship: rel,
      agent,
      quiet,
      pending,
      interruptibility: percept.interruptibility,
      now
    });
    intentions.sync(agent, candidates, chosen, now);
    this.lastNeedView = needView;
    this.lastPresence = presenceView;
    this.lastIntentType = chosen?.type || null;

    const sinceUserMs = percept.lastUser ? now - Number(percept.lastUser.ts || 0) : Infinity;
    const sinceAssistantMs = percept.lastAssistant ? now - Number(percept.lastAssistant.ts || 0) : Infinity;
    const sinceInteractionMs = percept.lastInteraction ? now - Number(percept.lastInteraction.ts || 0) : Infinity;
    const sinceProactiveMs = now - Number(this.lastProactiveAt || agent.lastProactiveAt || 0);
    const salience = chosen
      ? chosen.score
      : clamp(needView.top.tension * needView.top.weight, 0, 1);
    const restraint = clamp(
      1 - presenceView.opportunity + rel.strain * 0.20 + (quiet ? 0.25 : 0),
      0,
      1
    );
    const top = needView.top;
    const intent = this.pickIntent(needView.tensions, salience, restraint, percept, {
      chosen,
      needView,
      presenceView
    });

    return {
      components: needView.tensions,
      weights: needView.weights,
      salience,
      restraint,
      restraintFactors: {
        presence: presenceView.state,
        interruptibility: percept.interruptibility,
        quiet,
        pending,
        busy: Boolean(this.companion.busy),
        ignoredStreak: Number(rel.ignoredStreak) || 0,
        sinceAssistantMin: Number.isFinite(sinceAssistantMs) ? Math.round(sinceAssistantMs / 60000) : null,
        sinceProactiveMin: Number.isFinite(sinceProactiveMs) ? Math.round(sinceProactiveMs / 60000) : null
      },
      intent,
      chosen,
      needView,
      presenceView,
      candidates,
      topDrive: top.key,
      reason: chosen
        ? `${chosen.label}：${chosen.reason}`
        : `${top.label} ${top.tension.toFixed(2)} · ${presenceView.reason}`,
      sinceInteractionSec: Number.isFinite(sinceInteractionMs) ? Math.round(sinceInteractionMs / 1000) : 0,
      sinceUserSec: Number.isFinite(sinceUserMs) ? Math.round(sinceUserMs / 1000) : null,
      sinceProactiveSec: Number.isFinite(sinceProactiveMs) ? Math.round(sinceProactiveMs / 1000) : null
    };
  }

  driveLabel(key) {
    return needs.NEED_DEFINITIONS[key]?.label || key;
  }

  pickIntent(components, salience, restraint, percept, appraisal = {}) {
    if (this.forceReflect && !this.companion.busy) return 'REFLECT';
    if (this.companion.busy) return 'IDLE';
    const chosen = appraisal.chosen;
    if (chosen) {
      if (chosen.kind === 'social' || chosen.kind === 'boundary') {
        return this.canProactive(percept, appraisal) ? 'PROACTIVE' : 'REST';
      }
      if (chosen.kind === 'explore') return this.canExplore() ? 'EXPLORE' : 'REST';
      if (chosen.kind === 'ambient') return 'LOCAL_THOUGHT';
      if (chosen.kind === 'rest' || chosen.kind === 'work') return 'REST';
    }
    if (salience >= THRESHOLDS.reflect && this.canReflect()) return 'REFLECT';
    if (salience >= THRESHOLDS.local && this.canLocal()) return 'LOCAL_THOUGHT';
    return 'REST';
  }

  decide(appraisal, percept) {
    const intent = appraisal.intent || 'REST';
    this.lastIntent = intent;
    if (intent === 'IDLE') {
      this.metrics.skipped += 1;
    }
    const chosen = appraisal.chosen;
    if (chosen) {
      const signature = `${chosen.type}:${chosen.need}`;
      if (signature !== this.lastPlannedSignature) {
        this.lastPlannedSignature = signature;
        this.record('INTENT', {
          salience: appraisal.salience,
          scores: appraisal.components,
          restraint: appraisal.restraint,
          intent,
          intentType: chosen.type,
          need: chosen.need,
          detail: `${chosen.label} · ${chosen.reason}`,
          thought: null
        });
      }
    } else {
      this.lastPlannedSignature = '';
    }
    this.record('DELIBERATE', {
      salience: appraisal.salience,
      scores: appraisal.components,
      restraint: appraisal.restraint,
      intent,
      intentType: chosen?.type || null,
      need: chosen?.need || null,
      detail: this.restraintDetail(appraisal, `意图：${INTENT_LABELS[intent] || intent}`),
      thought: null
    });
    return intent;
  }

  restraintDetail(appraisal, prefix) {
    const factors = appraisal.restraintFactors || {};
    const bits = [];
    if (factors.presence) bits.push(factors.presence);
    if (factors.quiet) bits.push('需要安静');
    if (factors.busy) bits.push('正在聊天');
    if (factors.pending) bits.push('刚主动过');
    if (factors.ignoredStreak) bits.push(`连续未回应 ${factors.ignoredStreak}`);
    return `${prefix} · 显著性 ${Number(appraisal.salience || 0).toFixed(2)}${bits.length ? ` · ${bits.join('、')}` : ''}`;
  }

  canExplore() {
    if (!this.companion.llm?.isConfigured?.()) return false;
    if (this.companion.busy) return false;
    const agent = this.companion.ensureAgent();
    const now = Date.now();
    const lastExplore = this.lastExploreAt || Number(agent.lastExploreAt) || 0;
    // No daily quota and no long cooldown. This short guard only prevents the
    // same exploration from starting again in the same minute.
    if (lastExplore && now - lastExplore < 60_000) return false;
    // Give the window and context a moment to settle after launch.
    if (!lastExplore && now - this.startedAt < 120_000) return false;
    return true;
  }

  canProactive(percept = this.sense(), appraisal = {}) {
    if (!this.companion.llm?.isConfigured?.()) return false;
    if (this.companion.busy) return false;
    const agent = this.companion.ensureAgent();
    const rel = relationship.ensure(agent);
    if (relationship.isQuiet(agent, Date.now())) return false;
    const view = appraisal.presenceView || presence.derive(percept, agent.presence);
    if (!view.canText) return false;
    if (view.state === 'returning' && Date.now() - Number(view.returnedAt || 0) < 45_000) return false;
    return true;
  }

  canReflect() {
    if (!this.companion.llm?.isConfigured?.()) return false;
    if (this.companion.busy) return false;
    return Date.now() - (this.lastReflectAt || 0) >= 75_000;
  }

  canLocal() {
    return Date.now() - (this.lastLocalAt || 0) >= 45_000;
  }

  dailyState(agent = this.companion.ensureAgent()) {
    const today = dayKey();
    if (!agent.daily || agent.daily.dayKey !== today) {
      agent.daily = {
        dayKey: today,
        explorations: 0,
        proactive: 0,
        llmCalls: 0
      };
    }
    return agent.daily;
  }

  markProactive() {
    const now = Date.now();
    const agent = this.companion.ensureAgent();
    this.lastProactiveAt = now;
    agent.lastProactiveAt = now;
    if (!agent.counters || typeof agent.counters !== 'object') agent.counters = {};
    agent.counters.proactive = Number(agent.counters.proactive || 0) + 1;
    this.dailyState(agent).proactive += 1;
    this.metrics.proactive += 1;
    this.store.save();
  }

  async explore(percept, appraisal) {
    this.record('EXPLORE', {
      salience: appraisal.salience,
      scores: appraisal.components,
      restraint: appraisal.restraint,
      intent: 'EXPLORE',
      detail: '带着自己的问题出去看看',
      thought: null
    });
    const started = Date.now();
    const agent = this.companion.ensureAgent();
    const beforeDiscoveries = (agent.discoveries || []).length;
    this.lastExploreAt = Date.now();
    agent.lastExploreAt = this.lastExploreAt;
    try {
      const result = await this.companion.explore(percept, appraisal);
      const thought = String(result?.thought || '').trim();
      if (!thought) throw new Error('探索没有返回想法');
      this.lastThoughtAt = Date.now();
      this.lastThought = { text: thought, source: 'explore', at: this.lastThoughtAt, acted: true };
      this.metrics.explorations += 1;
      this.dailyState(agent).explorations += 1;
      needs.applyEvent(agent, 'exploration_completed', { percept, now: Date.now() });
      if ((agent.discoveries || []).length > beforeDiscoveries) {
        needs.applyEvent(agent, 'discovery', { percept, now: Date.now() });
      }
      if (result?.usage) {
        this.dailyState(agent).llmCalls += 1;
        this.metrics.llmCalls += 1;
      }
      const toolNames = (result?.toolEvents || []).map((event) => event.name).filter(Boolean);
      let spoke = false;
      if (result?.speak && result?.message && this.canShareNow(percept, appraisal)) {
        this.companion.say(result.message, {
          loop: true,
          source: 'explore',
          intent: 'EXPLORE',
          intentType: 'share',
          need: 'curiosity',
          tools: toolNames
        });
        outreach.record(agent, {
          intent: { type: 'share', need: 'curiosity', id: `explore_${Date.now()}` },
          message: result.message,
          presence: appraisal.presenceView?.state || '',
          contextCategory: percept.context?.category || '',
          now: Date.now()
        });
        needs.applyEvent(agent, 'shared', { percept, now: Date.now() });
        if (result?.performance) {
          this.companion.emit('performance', { ...result.performance, speaking: true });
        }
        this.markProactive();
        spoke = true;
      }
      this.record('ACT', {
        salience: appraisal.salience,
        scores: appraisal.components,
        restraint: appraisal.restraint,
        intent: 'EXPLORE',
        intentType: 'explore',
        need: 'curiosity',
        detail: [
          `探索 ${formatDuration(Date.now() - started)}`,
          toolNames.length ? `工具：${toolNames.join('、')}` : '未调用工具',
          result?.usage ? `${result.usage.total_tokens || 0} tokens` : ''
        ].filter(Boolean).join(' · '),
        thought,
        source: 'explore',
        action: spoke ? 'speak' : 'inner',
        tools: toolNames
      });
      this.store.save();
    } catch (error) {
      this.metrics.llmErrors += 1;
      this.record('ERROR', {
        salience: appraisal.salience,
        scores: appraisal.components,
        restraint: appraisal.restraint,
        intent: 'EXPLORE',
        detail: `探索失败：${error.message || String(error)}`,
        thought: null
      });
      this.sayLocalThought(percept, appraisal);
    }
  }

  async proactive(percept, appraisal) {
    const chosen = appraisal.chosen || {};
    this.record('PROACTIVE', {
      salience: appraisal.salience,
      scores: appraisal.components,
      restraint: appraisal.restraint,
      intent: 'PROACTIVE',
      intentType: chosen.type || null,
      need: chosen.need || null,
      detail: this.restraintDetail(appraisal, chosen.reason || '有一点想主动靠近'),
      thought: null
    });
    const started = Date.now();
    const agent = this.companion.ensureAgent();
    try {
      const result = await this.companion.proactive(percept, appraisal, chosen);
      const text = String(result?.text || '').trim();
      if (!text) throw new Error('主动互动没有返回内容');
      this.companion.say(text, {
        loop: true,
        source: 'proactive',
        intent: 'PROACTIVE',
        intentType: chosen.type || null,
        need: chosen.need || null
      });
      if (result?.performance) {
        this.companion.emit('performance', { ...result.performance, speaking: true });
      }
      outreach.record(agent, {
        intent: chosen,
        message: text,
        presence: appraisal.presenceView?.state || '',
        contextCategory: percept.context?.category || '',
        now: Date.now()
      });
      if (chosen.need === 'expression' || chosen.type === 'share') {
        needs.applyEvent(agent, 'shared', { percept, now: Date.now() });
      }
      this.lastProactiveAt = Date.now();
      this.lastThoughtAt = this.lastProactiveAt;
      this.lastThought = { text, source: 'proactive', at: this.lastProactiveAt, acted: true };
      this.markProactive();
      this.metrics.llmCalls += 1;
      this.record('OUTREACH', {
        salience: appraisal.salience,
        scores: appraisal.components,
        restraint: appraisal.restraint,
        intent: 'PROACTIVE',
        intentType: chosen.type || null,
        need: chosen.need || null,
        detail: `${chosen.label || '主动互动'} · ${text}`,
        thought: text,
        source: 'proactive',
        action: 'speak'
      });
      this.record('ACT', {
        salience: appraisal.salience,
        scores: appraisal.components,
        restraint: appraisal.restraint,
        intent: 'PROACTIVE',
        intentType: chosen.type || null,
        need: chosen.need || null,
        detail: `主动互动 ${formatDuration(Date.now() - started)}`,
        thought: text,
        source: 'proactive',
        action: 'speak'
      });
      this.store.save();
    } catch (error) {
      this.metrics.llmErrors += 1;
      this.record('ERROR', {
        salience: appraisal.salience,
        scores: appraisal.components,
        restraint: appraisal.restraint,
        intent: 'PROACTIVE',
        intentType: chosen.type || null,
        need: chosen.need || null,
        detail: `主动互动失败：${error.message || String(error)}`,
        thought: null
      });
      this.sayLocalThought(percept, appraisal);
    }
  }

  canShareNow(percept, appraisal) {
    if (!this.canProactive(percept, appraisal)) return false;
    const agent = this.companion.ensureAgent();
    if (outreach.latestPending(agent, Date.now())) return false;
    if (Number(appraisal.restraint) >= 0.90) return false;
    return true;
  }

  sayLocalThought(percept, appraisal) {
    const activity = percept.activity?.label || '发呆';
    const category = percept.context?.categoryLabel || '电脑前';
    const idleMin = Math.round((percept.idleSec || 0) / 60);
    const hour = new Date(percept.now).getHours();
    const candidates = [];

    if (idleMin >= 10) candidates.push(`他已经 ${idleMin} 分钟没动了，可能在想事情。`);
    if (hour >= 23 || hour < 4) candidates.push('很晚了，他还没睡。我先安静一点。');
    if (hour >= 6 && hour < 10) candidates.push('早上好。今天会是什么样的一天呢。');
    if ((Number(percept.world.energy) || 0) < 30) candidates.push('我有点困了，但还是想再陪一会儿。');
    if (category.includes('写代码') || category.includes('工作')) candidates.push('他在忙工作，我不打扰，先记着。');
    if (percept.openCuriosities?.length) {
      candidates.push(`我还在想：${String(percept.openCuriosities[percept.openCuriosities.length - 1].text).slice(0, 42)}`);
    }
    if (percept.recentMemories?.length) candidates.push(`我记得他说过：${String(percept.recentMemories[0].text).slice(0, 28)}`);
    candidates.push(`他正在${activity}。我也在做我自己的事。`);
    candidates.push('现在很安静。安静的时候，脑子反而会冒出一些东西。');

    const text = candidates[this.tick % candidates.length] || candidates[0];
    if (this.lastThought?.text === text) {
      this.record('IDLE', {
        salience: appraisal.salience,
        scores: appraisal.components,
        restraint: appraisal.restraint,
        detail: '想法重复，保持安静',
        thought: null
      });
      return;
    }

    this.lastLocalAt = Date.now();
    this.lastThoughtAt = this.lastLocalAt;
    this.lastThought = { text, source: 'local', at: this.lastThoughtAt, acted: true };
    this.metrics.localThoughts += 1;
    this.record('LOCAL_THOUGHT', {
      salience: appraisal.salience,
      scores: appraisal.components,
      restraint: appraisal.restraint,
      intent: 'LOCAL_THOUGHT',
      detail: '本地想法，不调用 LLM',
      thought: text,
      source: 'local'
    });
    this.emitState();
  }

  async reflect(percept, appraisal) {
    const started = Date.now();
    this.record('LLM_REFLECT', {
      salience: appraisal.salience,
      scores: appraisal.components,
      restraint: appraisal.restraint,
      intent: 'REFLECT',
      detail: '调用 LLM 做一次内部反思',
      thought: null
    });
    try {
      const result = await this.companion.reflect(percept, appraisal);
      const thought = String(result?.thought || '').trim().slice(0, 220);
      if (!thought) throw new Error('LLM 没有返回想法');
      this.lastReflectAt = Date.now();
      this.lastThoughtAt = this.lastReflectAt;
      this.lastThought = { text: thought, source: 'llm', at: this.lastThoughtAt, acted: true };
      this.metrics.llmCalls += 1;
      const daily = this.dailyState(this.companion.ensureAgent());
      daily.llmCalls += 1;
      let spoke = false;
      if (result?.speak && this.canShareNow(percept, appraisal)) {
        this.companion.say(thought, {
          loop: true,
          source: 'reflect',
          intent: 'REFLECT',
          intentType: 'share',
          need: 'expression'
        });
        outreach.record(this.companion.ensureAgent(), {
          intent: { type: 'share', need: 'expression', id: `reflect_${Date.now()}` },
          message: thought,
          presence: appraisal.presenceView?.state || '',
          contextCategory: percept.context?.category || '',
          now: Date.now()
        });
        needs.applyEvent(this.companion.ensureAgent(), 'shared', { percept, now: Date.now() });
        this.markProactive();
        spoke = true;
      }
      this.record('ACT', {
        salience: appraisal.salience,
        scores: appraisal.components,
        restraint: appraisal.restraint,
        intent: 'REFLECT',
        detail: `LLM ${Date.now() - started}ms · ${result?.tokens || 0} tokens`,
        thought,
        source: 'llm',
        action: spoke ? 'speak' : 'inner'
      });
      if (result?.memory?.text) {
        this.companion.action('remember', {
          type: result.memory.type || 'fact',
          text: result.memory.text
        }).catch(() => {});
      }
      this.store.save();
    } catch (error) {
      this.metrics.llmErrors += 1;
      this.record('ERROR', {
        salience: appraisal.salience,
        scores: appraisal.components,
        restraint: appraisal.restraint,
        intent: 'REFLECT',
        detail: error.message || String(error),
        thought: null
      });
      this.sayLocalThought(percept, appraisal);
    }
  }

  record(phase, payload = {}) {
    const event = {
      id: `loop_${Date.now()}_${this.tick}_${Math.random().toString(36).slice(2, 6)}`,
      at: Date.now(),
      tick: this.tick,
      phase,
      intent: payload.intent || null,
      intentType: payload.intentType || null,
      need: payload.need || null,
      salience: Number(payload.salience) || 0,
      scores: payload.scores || null,
      restraint: Number.isFinite(payload.restraint) ? payload.restraint : null,
      detail: payload.detail || '',
      thought: payload.thought || null,
      source: payload.source || null,
      action: payload.action || null,
      tools: Array.isArray(payload.tools) ? payload.tools : null
    };
    this.phase = phase;
    this.lastEvent = event;
    this.events = [...this.events, event].slice(-300);
    this.emit('loop:event', event);
  }

  setQuiet(ms = 2 * 3600_000) {
    const agent = this.companion.ensureAgent();
    relationship.setQuiet(agent, Date.now() + Math.max(60_000, Number(ms) || 2 * 3600_000));
    this.store.save();
    this.emitState();
    return this.getState();
  }

  setQuietUntil(until) {
    const agent = this.companion.ensureAgent();
    relationship.setQuiet(agent, Number(until) || 0);
    this.store.save();
    this.emitState();
    return this.getState();
  }

  resumeProactive() {
    const agent = this.companion.ensureAgent();
    relationship.resume(agent);
    this.store.save();
    this.emitState();
    return this.getState();
  }

  getEvents(limit = 120) {
    const n = Math.max(1, Math.min(300, Number(limit) || 120));
    return this.events.slice(-n);
  }

  getState() {
    const now = Date.now();
    const agent = this.companion.ensureAgent();
    const daily = this.dailyState(agent);
    const context = this.companion.context?.snapshot?.() || {};
    const world = this.companion.data.world || {};
    const messages = this.companion.data.messages || [];
    const lastHumanInteraction = [...messages]
      .filter((message) => (message.role === 'user' || message.role === 'assistant') && !message.meta?.loop)
      .sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0))[0];
    const today = dayKey(now);
    const percept = {
      now,
      context,
      world,
      idleSec: Number(context.idleSec) || 0,
      userAtComputer: (Number(context.idleSec) || 0) < 120,
      activity: life.activityById(world.activity),
      busy: Boolean(this.companion.busy),
      openCuriosities: (agent.curiosities || []).filter((item) => item.status === 'open'),
      commitments: (this.companion.data.memories?.commitments || []).filter((item) => item && !item.validTo && !item.done),
      todos: (this.companion.data.planner?.todos || []).filter((item) => item && item.date === today && !item.done),
      sinceHumanInteractionSec: lastHumanInteraction
        ? Math.max(0, (now - Number(lastHumanInteraction.ts || 0)) / 1000)
        : Infinity
    };
    const needView = this.lastNeedView || needs.view(agent, percept, now);
    const presenceView = this.lastPresence || presence.derive(percept, agent.presence);
    const relView = relationship.view(agent, now);
    const open = (agent.curiosities || [])
      .filter((item) => item.status === 'open')
      .slice(-8)
      .map((item) => ({ id: item.id, text: item.text, source: item.source, createdAt: item.createdAt }));
    const discoveries = (agent.discoveries || []).slice(-8).reverse();
    return {
      running: this.running,
      paused: this.paused,
      tick: this.tick,
      startedAt: this.startedAt,
      uptimeMs: this.startedAt ? now - this.startedAt : 0,
      phase: this.phase,
      intent: this.lastEvent?.intent || this.lastIntent || 'REST',
      intentType: this.lastEvent?.intentType || this.lastIntentType || null,
      need: this.lastEvent?.need || null,
      intentLabel: INTENT_LABELS[this.lastEvent?.intent || this.lastIntent] || '安静',
      lastTickMs: this.lastTickMs,
      lastEvent: this.lastEvent,
      lastThought: this.lastThought,
      lastReflectAt: this.lastReflectAt,
      lastThoughtAt: this.lastThoughtAt,
      lastExploreAt: this.lastExploreAt || agent.lastExploreAt || 0,
      lastProactiveAt: this.lastProactiveAt || agent.lastProactiveAt || 0,
      scores: needView.tensions,
      salience: this.lastEvent?.salience || 0,
      restraint: this.lastEvent?.restraint,
      weights: needView.weights,
      thresholds: THRESHOLDS,
      metrics: { ...this.metrics },
      needs: {
        rows: needView.rows,
        top: needView.top,
        narratives: needView.narratives,
        updatedAt: needView.updatedAt
      },
      relationship: relView,
      presence: {
        state: presenceView.state,
        reason: presenceView.reason,
        idleMin: presenceView.idleMin,
        opportunity: presenceView.opportunity,
        canText: presenceView.canText,
        since: presenceView.since,
        returnedAt: presenceView.returnedAt
      },
      intentions: (agent.intentions || []).map((item) => ({
        id: item.id,
        type: item.type,
        label: item.label,
        kind: item.kind,
        need: item.need,
        reason: item.reason,
        status: item.status,
        score: Number(Number(item.score || 0).toFixed(2)),
        expiresAt: item.expiresAt
      })),
      outreach: outreach.view(agent, 8),
      selfPlan: {
        dayKey: agent.selfPlan?.dayKey || '',
        items: Array.isArray(agent.selfPlan?.items) ? agent.selfPlan.items : []
      },
      budget: {
        dayKey: daily.dayKey,
        explorations: daily.explorations,
        proactive: daily.proactive,
        llmCalls: daily.llmCalls,
        note: '不设配额'
      },
      agent: {
        curiosities: open,
        discoveries,
        counters: { ...(agent.counters || {}) }
      }
    };
  }

  emitState() {
    this.emit('loop:state', this.getState());
  }
}

module.exports = { CognitiveLoop, WEIGHTS, THRESHOLDS, PHASES, INTENT_LABELS };
