'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

const { Store } = require('../src/main/store');
const life = require('../src/main/life');
const memory = require('../src/main/memory');
const director = require('../src/main/director');
const { Companion } = require('../src/main/companion');
const mood = require('../src/main/mood');

const root = path.join(__dirname, '..');
const tmp = path.join(root, '.tmp-smoke');
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });

const persona = JSON.parse(fs.readFileSync(path.join(root, 'data', 'persona.json'), 'utf8'));
const store = new Store(tmp, { persona });
store.data.settings.llm.enabled = false;

const start = Date.now() - 72 * 3600000;
store.data.world.lastTick = start;
store.data.world.dayKey = '';

for (let i = 0; i < 144; i++) {
  const now = start + i * 30 * 60000;
  const result = life.advance(store, now, { userActive: i % 6 === 0 });
  assert.ok(store.data.world.energy >= 0 && store.data.world.energy <= 100, 'energy bounds');
  assert.ok(store.data.world.mood >= 0 && store.data.world.mood <= 100, 'mood bounds');
  assert.ok(store.data.world.valence >= -1 && store.data.world.valence <= 1, 'valence bounds');
  assert.ok(store.data.world.arousal >= 0 && store.data.world.arousal <= 1, 'arousal bounds');
  assert.ok(store.data.world.talkativity >= 0 && store.data.world.talkativity <= 1, 'talkativity bounds');
  assert.ok(life.activityById(store.data.world.activity), 'activity exists');
}

memory.addMemory(store, { type: 'fact', text: '用户在做一款桌面陪伴应用，最近经常熬夜。', importance: 4 });
memory.addMemory(store, { type: 'episode', text: '上周三你说面试很紧张，后来没有再说结果。', importance: 4 });
memory.addMemory(store, { type: 'commitment', text: '你答应过今晚十二点前睡。', importance: 3 });
memory.addMemory(store, { type: 'fact', text: '用户喜欢雨天和热可可。', importance: 3 });
const recalled = memory.retrieve(store, '面试 紧张 结果', 5);
assert.ok(recalled.length > 0, 'memory recall');
assert.ok(recalled.some((m) => m.text.includes('面试')), 'memory recall relevance');

const parsed = director.parseJsonLoose('```json\n{"reply":"我在。","emotion":"soft","intensity":0.6,"gesture":"nod","gaze":"user"}\n```');
assert.equal(parsed.emotion, 'soft');
const perf = director.normalizePerformance(parsed, '我在。');
assert.equal(perf.emotion, 'soft');
assert.ok(perf.intensity > 0 && perf.intensity <= 1);

(async () => {
  const stubContext = {
    snapshot: () => ({
      ts: Date.now(),
      title: 'companion.js - OpenFriend - Visual Studio Code',
      process: 'Code',
      category: 'coding',
      categoryLabel: '写代码 / 工作',
      fullscreen: false,
      idleSec: 0,
      interruptibility: 0.35,
      available: true,
      line: '用户正在用 Code，窗口标题是「companion.js - OpenFriend」，可能正在专注。'
    }),
    isUserActive: () => true,
    canInterrupt: () => true,
    start: () => {},
    stop: () => {},
    setEnabled: () => {}
  };
  const stubLlm = {
    isConfigured: () => true,
    chat: async () => '{"reply":"我在。","emotion":"soft","intensity":0.5,"gesture":"none","gaze":"user","memory_write":[]}',
    test: async () => 'ok',
    lastUsage: null,
    lastModel: 'deepseek-flash'
  };
  const companion = new Companion({ store, llm: stubLlm, context: stubContext, emit: () => {} });
  await companion.init();
  const response = await companion.handleUserMessage('我今天有点累。');
  assert.ok(response.ok, 'companion reply ok');
  assert.ok(response.message.text.length > 0, 'companion reply text');
  const remembered = await companion.action('remember', { type: 'fact', text: '用户喜欢在深夜写代码。' });
  assert.ok(remembered.ok, 'remember action');
  const moodState = mood.describe(store.data.world);
  assert.ok(moodState.label && moodState.mood >= 0);
  const modelSwitch = await companion.action('set_model', { preset: 'ds-whale-medium' });
  assert.ok(modelSwitch.ok && store.data.settings.live2d.modelPath.includes('ds-whale-medium'), 'model switch');
  const publicState = companion.getState();
  assert.ok(publicState.world && publicState.world.activity, 'public world state');
  assert.ok(!('relationship' in publicState), 'no relationship state');
  companion.destroy();

  console.log('[smoke] OK');
  console.log(`  world: ${life.describeWorld(store.data.world).activity}, energy=${Math.round(store.data.world.energy)}, mood=${Math.round(store.data.world.mood)}`);
  console.log(`  memory: facts=${store.data.memories.facts.length}, episodes=${store.data.memories.episodes.length}, commitments=${store.data.memories.commitments.length}`);
  console.log(`  reply: ${response.message.text.slice(0, 80)}`);
})().catch((error) => {
  console.error('[smoke] FAILED', error);
  process.exit(1);
});
