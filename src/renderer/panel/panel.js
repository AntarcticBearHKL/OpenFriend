(function () {
  'use strict';

  const api = window.openfriend;
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const LIST_FIELD_IDS = [
    'persona-likes',
    'persona-dislikes',
    'persona-boundaries',
    'persona-desires',
    'persona-fears'
  ];
  const listEditors = new Map();

  let state = null;
  let currentTab = 'home';
  let settingsSection = 'window';
  let personaView = 'edit';
  let memoryFilter = 'all';
  let memoryGraphData = null;
  let memoryGraphLoading = false;
  let settingsDirty = false;
  let settingsSaveTimer = null;
  let personaSaveTimer = null;
  let animationScaleSaveTimer = null;
  let selectedLogDate = null;
  let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let selectedCalendarDate = dayKeyOf(Date.now());
  let streamPreview = null;
  let streamRenderTimer = null;
  let logModalTrace = null;
  let logModalMessage = null;
  let logModalTab = 'request';
  const logTraceCache = new Map();
  let toastTimer = null;
  let lastMessageKey = '';
  let lastRenderedSignature = '';
  let modelBalances = null;
  let modelBalanceBusy = false;
  let fishVoices = [];
  let activeFishVoiceId = '';
  let fishVoicesLoaded = false;
  let editingFishVoiceId = '';
  let loopState = null;
  let loopEvents = [];

  const emotionLabels = {
    neutral: '平静', happy: '开心', soft: '温柔', sad: '低落', angry: '生气',
    surprised: '惊讶', shy: '害羞', thinking: '思考', tired: '困倦', playful: '调皮'
  };

  const kindLabels = { fact: '事实', episode: '片段', commitment: '约定' };
  const loopLabels = {
    connection: '连接',
    curiosity: '好奇',
    care: '照顾',
    expression: '表达',
    competence: '胜任',
    rest: '休息'
  };
  const loopIntentLabels = {
    REST: '安静',
    LOCAL_THOUGHT: '记下一个念头',
    REFLECT: '内部反思',
    EXPLORE: '自由探索',
    PROACTIVE: '主动互动',
    AMBIENT: '靠近一点'
  };
  const loopPhaseLabels = {
    SENSE: '感知',
    NEED: '需求',
    APPRAISE: '评估',
    INTENT: '意图',
    DELIBERATE: '决策',
    EXPLORE: '自由探索',
    PROACTIVE: '主动互动',
    OUTREACH: '主动表达',
    OUTCOME: '互动结果',
    LOCAL_THOUGHT: '本地想法',
    LLM_REFLECT: 'LLM 反思',
    ACT: '行动',
    IDLE: '空闲',
    ERROR: '错误',
    PAUSED: '暂停'
  };

  function toast(text, duration = 3200) {
    const el = $('#toast');
    if (!el || !text) return;
    el.textContent = text;
    el.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('visible'), duration);
  }

  function timeLabel(ts) {
    try {
      return new Intl.DateTimeFormat('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      }).format(new Date(ts));
    } catch {
      return '';
    }
  }

  function dateTimeLabel(ts) {
    try {
      return new Intl.DateTimeFormat('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(ts));
    } catch {
      return '';
    }
  }

  function dayLabel(ts) {
    const d = new Date(ts);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    if (sameDay) return '今天';
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return '昨天';
    return new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' }).format(d);
  }

  function formatTokens(value) {
    const n = Number(value) || 0;
    return n ? n.toLocaleString('en-US') : '—';
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function setText(selector, value) {
    const el = $(selector);
    if (el) el.textContent = value == null ? '' : String(value);
  }

  function dayKeyOf(ts) {
    const date = new Date(ts);
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function dateParts(dateStr) {
    const match = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return {
      year: match[1],
      month: Number(match[2]),
      day: Number(match[3]),
      weekday: new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(date),
      full: `${match[1]}年${Number(match[2])}月${Number(match[3])}日`
    };
  }

  function messageLabel(message) {
    if (message.meta?.screen) return '屏幕';
    if (message.role === 'user') return '你';
    if (message.role === 'system') return '系统';
    return '她';
  }

  function logChip(text, tone = '') {
    const chip = document.createElement('span');
    chip.className = `log-chip${tone ? ` ${tone}` : ''}`;
    chip.textContent = text;
    return chip;
  }

  function formatTraceContent(content) {
    if (content === undefined || content === null) return '';
    if (typeof content !== 'string') {
      try {
        return JSON.stringify(content, null, 2);
      } catch {
        return String(content);
      }
    }
    let text = content.replace(/\r\n/g, '\n');
    const trimmed = text.trim();
    if ((trimmed.startsWith('{') && trimmed.endsWith('}'))
      || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        return JSON.stringify(JSON.parse(trimmed), null, 2);
      } catch {
        // Keep prose/prompt text that merely starts with a bracket.
      }
    }
    if (/^".*"$/s.test(trimmed)) {
      try {
        const parsed = JSON.parse(trimmed);
        if (typeof parsed === 'string') text = parsed;
      } catch {
        // not a JSON string
      }
    }
    if (!text.includes('\n') && text.includes('\\n')) {
      text = text.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
    }
    return text;
  }

  function traceMessageContent(message) {
    return formatTraceContent(message?.content);
  }

  function traceMessageLabel(role) {
    if (role === 'system') return '系统提示词';
    if (role === 'user') return '用户输入';
    if (role === 'assistant') return '历史回复';
    if (role === 'tool') return '工具返回';
    return role || '消息';
  }

  function debugSection(parent, title, note = '') {
    const section = document.createElement('section');
    section.className = 'log-debug-section';
    const head = document.createElement('div');
    head.className = 'log-debug-section-head';
    const heading = document.createElement('h4');
    heading.textContent = title;
    head.appendChild(heading);
    if (note) {
      const meta = document.createElement('span');
      meta.className = 'log-debug-section-note';
      meta.textContent = note;
      head.appendChild(meta);
    }
    section.appendChild(head);
    const content = document.createElement('div');
    content.className = 'log-debug-section-content';
    section.appendChild(content);
    parent.appendChild(section);
    return content;
  }

  function appendDebugMessage(parent, message, index) {
    const item = document.createElement('article');
    item.className = `log-debug-message ${message?.role || 'unknown'}`;
    const head = document.createElement('header');
    const role = document.createElement('b');
    role.textContent = traceMessageLabel(message?.role);
    const order = document.createElement('span');
    order.textContent = `#${index + 1}`;
    head.append(role, order);
    const content = document.createElement('pre');
    content.className = 'log-debug-content';
    const text = traceMessageContent(message);
    const calls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
    content.textContent = [text, calls.length ? `工具调用：${JSON.stringify(calls, null, 2)}` : '']
      .filter(Boolean)
      .join('\n\n');
    item.append(head, content);
    parent.appendChild(item);
  }

  function appendRawDetails(parent, title, value) {
    if (value === undefined) return;
    const details = document.createElement('details');
    details.className = 'log-debug-raw';
    const summary = document.createElement('summary');
    summary.textContent = title;
    const body = document.createElement('div');
    body.className = 'log-debug-json';
    renderJsonTree(body, value);
    details.append(summary, body);
    parent.appendChild(details);
  }

  function renderToolCalls(container, trace) {
    const calls = Array.isArray(trace.toolCalls) ? trace.toolCalls : [];
    if (!calls.length) return;
    const section = debugSection(
      container,
      '中间工具调用',
      `${calls.length} 次 · ${trace.toolRounds || 1} 轮`
    );
    const results = Array.isArray(trace.toolResults) ? trace.toolResults : [];
    calls.forEach((call, index) => {
      const card = document.createElement('article');
      card.className = 'log-debug-tool';
      const head = document.createElement('header');
      const title = document.createElement('b');
      title.textContent = `#${index + 1} ${call.name || 'tool'}`;
      const status = document.createElement('span');
      status.textContent = call.status || '';
      head.append(title, status);
      const argsLabel = document.createElement('div');
      argsLabel.className = 'log-debug-label';
      argsLabel.textContent = '工具参数';
      const args = document.createElement('pre');
      args.className = 'log-debug-content';
      args.textContent = JSON.stringify(call.arguments || {}, null, 2);
      const result = results[index]?.result;
      const resultLabel = document.createElement('div');
      resultLabel.className = 'log-debug-label';
      resultLabel.textContent = '工具返回';
      const resultPre = document.createElement('pre');
      resultPre.className = 'log-debug-content';
      resultPre.textContent = result === undefined
        ? '（没有返回数据）'
        : JSON.stringify(result, null, 2);
      card.append(head, argsLabel, args, resultLabel, resultPre);
      section.appendChild(card);
    });
  }

  function renderInlineTrace(trace, container) {
    container.textContent = '';
    const response = trace.response || {};
    const request = trace.request || {};
    const body = request.body || {};
    const usage = response.usage || {};
    const summary = document.createElement('div');
    summary.className = 'log-debug-summary';
    summary.append(
      logChip(String(trace.kind || 'chat').toUpperCase(), 'kind'),
      logChip(String(trace.provider || 'LLM').toUpperCase(), 'provider')
    );
    if (response.status != null) summary.appendChild(logChip(`HTTP ${response.status}`, response.status >= 400 ? 'error' : 'ok'));
    if (trace.durationMs != null) summary.appendChild(logChip(`${Math.round(trace.durationMs)} ms`, 'duration'));
    if (usage.total_tokens != null) summary.appendChild(logChip(`${usage.total_tokens} tokens`, 'tokens'));
    if (body.model) summary.appendChild(logChip(String(body.model), 'model'));
    container.appendChild(summary);
    if (trace.endpoint) {
      const endpoint = document.createElement('div');
      endpoint.className = 'log-debug-endpoint';
      endpoint.textContent = trace.endpoint;
      container.appendChild(endpoint);
    }
    if (trace.reason) {
      const reason = document.createElement('div');
      reason.className = 'log-debug-reason';
      reason.textContent = `本次沟通原因：${trace.reason}`;
      container.appendChild(reason);
    }

    const messages = Array.isArray(body.messages) ? body.messages : [];
    const context = debugSection(container, '发送给 LLM 的完整上下文', `${messages.length} 条消息`);
    if (!messages.length) {
      const empty = document.createElement('p');
      empty.className = 'log-debug-empty';
      empty.textContent = '这条 API 记录没有保存请求消息。';
      context.appendChild(empty);
    } else {
      messages.forEach((message, index) => appendDebugMessage(context, message, index));
    }
    renderToolCalls(container, trace);

    const params = {};
    for (const [key, value] of Object.entries(body)) {
      if (key !== 'messages') params[key] = value;
    }
    if (request.method || request.headers) {
      params.method = request.method || '';
      params.headers = request.headers || {};
    }
    const paramsBox = debugSection(container, '请求参数');
    const paramsGrid = document.createElement('div');
    paramsGrid.className = 'log-debug-params';
    for (const [key, value] of Object.entries(params)) {
      const row = document.createElement('div');
      const keyEl = document.createElement('span');
      keyEl.textContent = key;
      const valEl = document.createElement('code');
      valEl.textContent = typeof value === 'string' ? value : JSON.stringify(value);
      row.append(keyEl, valEl);
      paramsGrid.appendChild(row);
    }
    paramsBox.appendChild(paramsGrid);

    const responseBox = debugSection(container, 'LLM 返回数据');
    if (trace.initialError) {
      const error = document.createElement('pre');
      error.className = 'log-debug-error';
      error.textContent = `初始请求错误：${trace.initialError}`;
      responseBox.appendChild(error);
    }
    if (response.error) {
      const error = document.createElement('pre');
      error.className = 'log-debug-error';
      error.textContent = String(response.error);
      responseBox.appendChild(error);
    }
    if (response.content !== undefined) {
      const rawLabel = document.createElement('div');
      rawLabel.className = 'log-debug-label';
      rawLabel.textContent = '原始返回内容';
      const raw = document.createElement('pre');
      raw.className = 'log-debug-content';
      raw.textContent = formatTraceContent(response.content);
      responseBox.append(rawLabel, raw);
    }
    if (response.parsed !== undefined && response.parsed !== null) {
      const parsedLabel = document.createElement('div');
      parsedLabel.className = 'log-debug-label';
      parsedLabel.textContent = '解析后的结构化数据';
      const parsed = document.createElement('div');
      parsed.className = 'log-debug-json';
      renderJsonTree(parsed, response.parsed);
      responseBox.append(parsedLabel, parsed);
    }
    if (Object.keys(usage).length) {
      const usageLabel = document.createElement('div');
      usageLabel.className = 'log-debug-label';
      usageLabel.textContent = 'Token 用量';
      const usageGrid = document.createElement('div');
      usageGrid.className = 'log-debug-usage';
      for (const [key, value] of Object.entries(usage)) {
        const item = document.createElement('div');
        const k = document.createElement('span');
        k.textContent = key;
        const v = document.createElement('b');
        v.textContent = value !== null && typeof value === 'object'
          ? JSON.stringify(value)
          : String(value);
        item.append(k, v);
        usageGrid.appendChild(item);
      }
      responseBox.append(usageLabel, usageGrid);
    }

    appendRawDetails(container, '完整请求 JSON', trace.request);
    appendRawDetails(container, '完整返回 JSON', trace.response);
  }

  function renderRequestView(container, trace) {
    container.textContent = '';
    const request = trace.request || {};
    const body = request.body || {};
    const usage = trace.response?.usage || {};
    const summary = document.createElement('div');
    summary.className = 'log-debug-summary';
    summary.append(
      logChip(String(trace.kind || 'chat').toUpperCase(), 'kind'),
      logChip(String(trace.provider || 'LLM').toUpperCase(), 'provider')
    );
    if (trace.response?.status != null) {
      summary.appendChild(logChip(`HTTP ${trace.response.status}`, trace.response.status >= 400 ? 'error' : 'ok'));
    }
    if (trace.durationMs != null) summary.appendChild(logChip(`${Math.round(trace.durationMs)} ms`, 'duration'));
    if (usage.total_tokens != null) summary.appendChild(logChip(`${usage.total_tokens} tokens`, 'tokens'));
    if (body.model) summary.appendChild(logChip(String(body.model), 'model'));
    container.appendChild(summary);
    if (trace.endpoint) {
      const endpoint = document.createElement('div');
      endpoint.className = 'log-debug-endpoint';
      endpoint.textContent = trace.endpoint;
      container.appendChild(endpoint);
    }
    if (trace.reason) {
      const reason = document.createElement('div');
      reason.className = 'log-debug-reason';
      reason.textContent = `本次沟通原因：${trace.reason}`;
      container.appendChild(reason);
    }

    const messages = Array.isArray(body.messages) ? body.messages : [];
    const context = debugSection(container, '请求 messages（已格式化）', `${messages.length} 条消息`);
    if (!messages.length) {
      const empty = document.createElement('p');
      empty.className = 'log-debug-empty';
      empty.textContent = '这条请求没有保存 messages。';
      context.appendChild(empty);
    } else {
      messages.forEach((message, index) => appendDebugMessage(context, message, index));
    }
    renderToolCalls(container, trace);

    const params = {};
    for (const [key, value] of Object.entries(body)) {
      if (key !== 'messages') params[key] = value;
    }
    if (request.method || request.headers) {
      params.method = request.method || '';
      params.headers = request.headers || {};
    }
    const paramsBox = debugSection(container, '请求参数');
    const paramsGrid = document.createElement('div');
    paramsGrid.className = 'log-debug-params';
    for (const [key, value] of Object.entries(params)) {
      const row = document.createElement('div');
      const keyEl = document.createElement('span');
      keyEl.textContent = key;
      const valEl = document.createElement('code');
      valEl.textContent = typeof value === 'string' ? value : JSON.stringify(value);
      row.append(keyEl, valEl);
      paramsGrid.appendChild(row);
    }
    paramsBox.appendChild(paramsGrid);
    appendRawDetails(container, '完整请求 JSON', trace.request);
  }

  function renderResponseView(container, trace) {
    container.textContent = '';
    const response = trace.response || {};
    const usage = response.usage || {};
    const summary = document.createElement('div');
    summary.className = 'log-debug-summary';
    if (response.status != null) {
      summary.appendChild(logChip(`HTTP ${response.status}`, response.status >= 400 ? 'error' : 'ok'));
    }
    if (response.model) summary.appendChild(logChip(String(response.model), 'model'));
    if (trace.durationMs != null) summary.appendChild(logChip(`${Math.round(trace.durationMs)} ms`, 'duration'));
    if (usage.total_tokens != null) summary.appendChild(logChip(`${usage.total_tokens} tokens`, 'tokens'));
    if (response.fallback) summary.appendChild(logChip('fallback', 'error'));
    container.appendChild(summary);
    if (trace.reason) {
      const reason = document.createElement('div');
      reason.className = 'log-debug-reason';
      reason.textContent = `本次沟通原因：${trace.reason}`;
      container.appendChild(reason);
    }
    const responseBox = debugSection(container, '返回内容');
    if (trace.initialError) {
      const error = document.createElement('pre');
      error.className = 'log-debug-error';
      error.textContent = `初始请求错误：${trace.initialError}`;
      responseBox.appendChild(error);
    }
    if (response.error) {
      const error = document.createElement('pre');
      error.className = 'log-debug-error';
      error.textContent = String(response.error);
      responseBox.appendChild(error);
    }
    if (response.content !== undefined) {
      const rawLabel = document.createElement('div');
      rawLabel.className = 'log-debug-label';
      rawLabel.textContent = '原始返回内容';
      const raw = document.createElement('pre');
      raw.className = 'log-debug-content';
      raw.textContent = formatTraceContent(response.content);
      responseBox.append(rawLabel, raw);
    }
    if (response.parsed !== undefined && response.parsed !== null) {
      const parsedLabel = document.createElement('div');
      parsedLabel.className = 'log-debug-label';
      parsedLabel.textContent = '解析后的结构化数据';
      const parsed = document.createElement('div');
      parsed.className = 'log-debug-json';
      renderJsonTree(parsed, response.parsed);
      responseBox.append(parsedLabel, parsed);
    }
    if (Object.keys(usage).length) {
      const usageLabel = document.createElement('div');
      usageLabel.className = 'log-debug-label';
      usageLabel.textContent = 'Token 用量';
      const usageGrid = document.createElement('div');
      usageGrid.className = 'log-debug-usage';
      for (const [key, value] of Object.entries(usage)) {
        const item = document.createElement('div');
        const k = document.createElement('span');
        k.textContent = key;
        const v = document.createElement('b');
        v.textContent = value !== null && typeof value === 'object'
          ? JSON.stringify(value)
          : String(value);
        item.append(k, v);
        usageGrid.appendChild(item);
      }
      responseBox.append(usageLabel, usageGrid);
    }
    appendRawDetails(container, '完整返回 JSON', trace.response);
  }

  async function loadLogTrace(apiId) {
    if (!apiId) return null;
    if (logTraceCache.has(apiId)) return logTraceCache.get(apiId);
    const result = await api.action('get_api_trace', { id: apiId });
    const trace = result?.ok ? result.trace : null;
    if (trace) logTraceCache.set(apiId, trace);
    return trace || null;
  }

  function createLogDebugPanel(message) {
    const wrap = document.createElement('div');
    wrap.className = 'log-debug';
    wrap.hidden = true;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'log-debug-toggle';
    button.textContent = '查看 LLM 请求 / 返回';
    button.title = '展开系统提示词、全部上下文和返回数据';
    let loaded = false;
    let loading = false;
    const toggle = async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!wrap.hidden) {
        wrap.hidden = true;
        button.textContent = '查看 LLM 请求 / 返回';
        return;
      }
      wrap.hidden = false;
      button.textContent = '收起调试详情';
      if (loaded || loading) return;
      loading = true;
      wrap.textContent = '正在读取 LLM 请求记录…';
      try {
        const trace = await loadLogTrace(message.meta?.apiId);
        if (!trace) {
          wrap.textContent = '没有找到这条消息关联的 LLM 请求记录。';
        } else {
          renderInlineTrace(trace, wrap);
          loaded = true;
        }
      } catch (error) {
        wrap.textContent = `读取失败：${error.message || error}`;
      } finally {
        loading = false;
      }
    };
    button.addEventListener('click', toggle);
    button.addEventListener('dblclick', (event) => event.stopPropagation());
    return { button, wrap };
  }

  function createLogEntryEl(message) {
    const row = document.createElement('article');
    row.className = `log-entry ${message.role === 'user' ? 'user' : message.role === 'system' ? 'system' : 'assistant'}`;
    if (message.meta?.screen) row.classList.add('screen');
    if (message.meta?.streaming) row.classList.add('streaming');
    row.title = message.meta?.streaming ? '正在生成…' : '双击查看 API 请求与返回数据';

    const head = document.createElement('div');
    head.className = 'log-entry-head';
    const role = document.createElement('span');
    role.className = `log-role ${message.role || 'assistant'}`;
    role.textContent = messageLabel(message);
    const time = document.createElement('time');
    time.textContent = timeLabel(message.ts);
    const meta = document.createElement('div');
    meta.className = 'log-entry-meta';
    if (message.meta?.screen) meta.appendChild(logChip('截图', 'screen'));
    if (message.meta?.source === 'llm') meta.appendChild(logChip('LLM', 'llm'));
    if (message.meta?.apiId) meta.appendChild(logChip('API', 'api'));
    if (message.meta?.emotion && emotionLabels[message.meta.emotion]) {
      meta.appendChild(logChip(emotionLabels[message.meta.emotion], 'emotion'));
    }
    const actions = document.createElement('div');
    actions.className = 'log-entry-actions';

    const debug = (message.role === 'assistant' && message.meta?.apiId && !message.meta?.streaming)
      ? createLogDebugPanel(message)
      : null;
    if (debug) actions.appendChild(debug.button);
    head.append(role, time, meta, actions);

    const body = document.createElement('div');
    body.className = 'log-body';
    const text = document.createElement('p');
    text.className = 'log-text';
    text.textContent = message.text || '';
    body.appendChild(text);
    if (message.meta?.image) {
      const image = document.createElement('img');
      image.className = 'log-thumb';
      image.src = message.meta.image;
      image.alt = '屏幕截图';
      image.loading = 'lazy';
      body.appendChild(image);
    }
    if (debug) body.appendChild(debug.wrap);

    row.append(head, body);
    if (!message.meta?.streaming) {
      row.addEventListener('dblclick', (event) => {
        if (event.target.closest('button, .log-debug')) return;
        openLogModal(message);
      });
    }
    return row;
  }

  function appendJsonValue(parent, key, value, depth = 0) {
    const isObject = value !== null && typeof value === 'object';
    if (!isObject) {
      const line = document.createElement('div');
      line.className = 'json-leaf';
      if (key !== '') {
        const keyEl = document.createElement('span');
        keyEl.className = 'json-key';
        keyEl.textContent = `${key}: `;
        line.appendChild(keyEl);
      }
      const valueEl = document.createElement('span');
      if (typeof value === 'string') {
        valueEl.className = 'json-string';
        valueEl.textContent = JSON.stringify(value);
      } else if (typeof value === 'number') {
        valueEl.className = 'json-number';
        valueEl.textContent = String(value);
      } else if (typeof value === 'boolean') {
        valueEl.className = 'json-boolean';
        valueEl.textContent = String(value);
      } else {
        valueEl.className = 'json-null';
        valueEl.textContent = String(value);
      }
      line.appendChild(valueEl);
      parent.appendChild(line);
      return;
    }

    const entries = Array.isArray(value)
      ? value.map((item, index) => [String(index), item])
      : Object.entries(value);
    const label = Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`;
    const details = document.createElement('details');
    details.className = 'json-node';
    details.open = depth < 2;
    const summary = document.createElement('summary');
    summary.textContent = `${key === '' ? 'root' : key} ${label}`;
    details.appendChild(summary);
    const children = document.createElement('div');
    children.className = 'json-children';
    for (const [childKey, childValue] of entries) {
      appendJsonValue(children, childKey, childValue, depth + 1);
    }
    details.appendChild(children);
    parent.appendChild(details);
  }

  function renderJsonTree(container, value) {
    container.textContent = '';
    if (value === undefined) {
      const empty = document.createElement('div');
      empty.className = 'json-empty';
      empty.textContent = '没有可用的数据';
      container.appendChild(empty);
      return;
    }
    const tree = document.createElement('div');
    tree.className = 'json-tree';
    appendJsonValue(tree, 'root', value, 0);
    container.appendChild(tree);
  }

  function recordForModal(message) {
    const record = {
      id: message.id,
      role: message.role,
      text: message.text || '',
      ts: message.ts,
      meta: { ...(message.meta || {}) }
    };
    if (record.meta.image) record.meta.image = `[截图 data URL · ${String(message.meta.image).length} chars]`;
    return record;
  }

  function renderLogModal() {
    const body = $('#log-modal-body');
    if (!body) return;
    body.textContent = '';
    const trace = logModalTrace;
    const message = logModalMessage;
    const tabs = $$('#log-modal-tabs button');
    tabs.forEach((button) => {
      const key = button.dataset.logTab;
      button.hidden = !trace && key !== 'record';
      button.classList.toggle('active', key === logModalTab);
    });
    if (!trace && logModalTab !== 'record') logModalTab = 'record';
    if (logModalTab === 'request' && trace) {
      renderRequestView(body, trace);
    } else if (logModalTab === 'response' && trace) {
      renderResponseView(body, trace);
    } else {
      renderJsonTree(body, recordForModal(message));
      if (message?.meta?.image) {
        const image = document.createElement('img');
        image.className = 'log-modal-image';
        image.src = message.meta.image;
        image.alt = '屏幕截图';
        body.prepend(image);
      }
    }
    const title = $('#log-modal-title');
    const subtitle = $('#log-modal-subtitle');
    if (title) title.textContent = message ? `${dateTimeLabel(message.ts)} · ${messageLabel(message)}` : '记录';
    if (subtitle) {
      subtitle.textContent = trace
        ? `${String(trace.provider || 'API').toUpperCase()} · ${trace.endpoint || ''}`
        : '这条记录没有直接关联的 API 请求';
    }
  }

  async function openLogModal(message) {
    logModalMessage = message;
    logModalTrace = null;
    logModalTab = 'request';
    const modal = $('#log-modal');
    const title = $('#log-modal-title');
    const subtitle = $('#log-modal-subtitle');
    if (title) title.textContent = `${dateTimeLabel(message.ts)} · ${messageLabel(message)}`;
    if (subtitle) subtitle.textContent = '读取 API 记录…';
    if (modal) modal.hidden = false;
    renderLogModal();
    const apiId = message?.meta?.apiId;
    if (!apiId) return;
    try {
      const trace = await loadLogTrace(apiId);
      if (trace) {
        logModalTrace = trace;
        logModalTab = 'request';
        renderLogModal();
      } else if (subtitle) {
        subtitle.textContent = '没有找到这条记录关联的 API 请求';
      }
    } catch {
      if (subtitle) subtitle.textContent = 'API 记录读取失败';
    }
  }

  function closeLogModal() {
    const modal = $('#log-modal');
    if (modal) modal.hidden = true;
    logModalTrace = null;
    logModalMessage = null;
  }

  function pushMessage(message) {
    if (!state) return;
    if (message.role === 'assistant') streamPreview = null;
    if (!state.messages) state.messages = [];
    if (message.id && state.messages.some((m) => m.id === message.id)) return;
    state.messages.push(message);
    if (state.messages.length > 200) state.messages = state.messages.slice(-200);
    renderLog();
  }

  function setTyping(value) {
    const el = $('#typing');
    if (el) el.classList.toggle('hidden', !value);
    const dot = $('#live-dot');
    if (dot) dot.classList.toggle('busy', Boolean(value));
  }

  /* ---------------- header / sidebar / state ---------------- */

  function scheduleStreamRender() {
    if (currentTab !== 'log' || streamRenderTimer) return;
    streamRenderTimer = setTimeout(() => {
      streamRenderTimer = null;
      renderLog();
    }, 60);
  }

  function renderLog() {
    const timeline = $('#log-timeline');
    const detail = $('#log-detail');
    if (!timeline || !detail) return;
    const previousScrollTop = detail.scrollTop;
    const messages = Array.isArray(state?.messages) ? [...state.messages] : [];
    if (streamPreview?.text) messages.push(streamPreview);
    const groups = new Map();
    for (const message of messages) {
      const key = dayKeyOf(message.ts);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(message);
    }
    const days = [...groups.keys()].sort((a, b) => b.localeCompare(a));
    setText('#log-count', `${messages.length} 条`);
    timeline.textContent = '';
    detail.textContent = '';

    if (!days.length) {
      const empty = document.createElement('div');
      empty.className = 'diary-empty';
      empty.textContent = '还没有日志。';
      detail.appendChild(empty);
      return;
    }
    if (!selectedLogDate || !groups.has(selectedLogDate)) selectedLogDate = days[0];

    let currentYear = null;
    let currentMonth = null;
    for (const date of days) {
      const parts = dateParts(date);
      if (!parts) continue;
      if (parts.year !== currentYear) {
        currentYear = parts.year;
        const year = document.createElement('div');
        year.className = 'diary-year';
        year.textContent = `${parts.year}年`;
        timeline.appendChild(year);
        currentMonth = null;
      }
      if (parts.month !== currentMonth) {
        currentMonth = parts.month;
        const month = document.createElement('div');
        month.className = 'diary-month';
        month.textContent = `${parts.month}月`;
        timeline.appendChild(month);
      }
      const entries = groups.get(date);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `diary-day${date === selectedLogDate ? ' active' : ''}`;
      const day = document.createElement('b');
      day.textContent = String(parts.day).padStart(2, '0');
      const meta = document.createElement('span');
      meta.textContent = `${parts.weekday} · ${entries.length} 条`;
      const preview = document.createElement('em');
      preview.textContent = String(entries[entries.length - 1]?.text || '').slice(0, 28);
      button.append(day, meta, preview);
      button.addEventListener('click', () => {
        selectedLogDate = date;
        renderLog();
      });
      timeline.appendChild(button);
    }

    const chosenDate = groups.has(selectedLogDate) ? selectedLogDate : days[0];
    const parts = dateParts(chosenDate);
    const entries = [...(groups.get(chosenDate) || [])].sort((a, b) => b.ts - a.ts);
    const header = document.createElement('header');
    header.className = 'diary-detail-head';
    const eyebrow = document.createElement('span');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = '交互记录';
    const heading = document.createElement('h2');
    heading.textContent = parts.full;
    const weekday = document.createElement('span');
    weekday.className = 'diary-weekday';
    weekday.textContent = parts.weekday;
    header.append(eyebrow, heading, weekday);
    detail.appendChild(header);

    for (const message of entries) detail.appendChild(createLogEntryEl(message));
    detail.scrollTop = previousScrollTop;
  }

  function renderBanners() {
    const box = $('#banners');
    if (!box) return;
    box.textContent = '';
    if (!state) return;

    if (!state.llm?.configured) {
      const banner = document.createElement('div');
      banner.className = 'banner';
      banner.textContent = '还没有配置 LLM，当前使用离线人格。';
      const btn = document.createElement('button');
      btn.textContent = '去设置';
      btn.addEventListener('click', () => switchPage('settings'));
      banner.appendChild(btn);
      box.appendChild(banner);
    } else if (state.llm?.lastError) {
      const banner = document.createElement('div');
      banner.className = 'banner error';
      banner.textContent = `上次 LLM 调用失败：${state.llm.lastError}`;
      const btn = document.createElement('button');
      btn.textContent = '检查设置';
      btn.addEventListener('click', () => switchPage('settings'));
      banner.appendChild(btn);
      box.appendChild(banner);
    }
  }

  /* ---------------- calendar / todos ---------------- */

  function calendarDateLabel(dateKey) {
    const parts = dateParts(dateKey);
    if (!parts) return dateKey;
    return `${parts.month}月${parts.day}日 ${parts.weekday}`;
  }

  function renderTodoList() {
    const list = $('#todo-list');
    const empty = $('#todo-empty');
    if (!list) return;
    const todos = (state?.planner?.todos || [])
      .filter((todo) => todo.date === selectedCalendarDate)
      .sort((a, b) => Number(a.done) - Number(b.done) || a.createdAt - b.createdAt);
    setText('#todo-date', calendarDateLabel(selectedCalendarDate));
    setText('#todo-day-count', String(todos.length));
    list.textContent = '';
    if (empty) empty.classList.toggle('visible', todos.length === 0);
    for (const todo of todos) {
      const row = document.createElement('div');
      row.className = `todo-item${todo.done ? ' done' : ''}`;
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.className = 'todo-check';
      check.checked = Boolean(todo.done);
      check.setAttribute('aria-label', todo.text);
      check.addEventListener('change', () => todoAction('todo_toggle', { id: todo.id, done: check.checked }));
      const text = document.createElement('span');
      text.className = 'todo-text';
      text.textContent = todo.text;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'todo-delete';
      remove.textContent = '×';
      remove.title = '删除待办';
      remove.addEventListener('click', () => todoAction('todo_delete', { id: todo.id }));
      row.append(check, text, remove);
      list.appendChild(row);
    }
  }

  function renderCalendar() {
    const grid = $('#calendar-grid');
    if (!grid) return;
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    setText('#calendar-title', `${year}年${month + 1}月`);
    const todos = state?.planner?.todos || [];
    setText('#calendar-todo-count', `${todos.length} 条待办`);
    const counts = new Map();
    for (const todo of todos) counts.set(todo.date, (counts.get(todo.date) || 0) + 1);

    const first = new Date(year, month, 1);
    const start = new Date(year, month, 1 - first.getDay());
    const today = dayKeyOf(Date.now());
    grid.textContent = '';
    for (let index = 0; index < 42; index += 1) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      const key = dayKeyOf(date.getTime());
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'calendar-day';
      button.dataset.date = key;
      if (date.getMonth() !== month) button.classList.add('other-month');
      if (key === today) button.classList.add('today');
      if (key === selectedCalendarDate) button.classList.add('selected');
      const number = document.createElement('span');
      number.className = 'calendar-day-number';
      number.textContent = String(date.getDate());
      button.appendChild(number);
      const count = counts.get(key) || 0;
      if (count) {
        const dot = document.createElement('span');
        dot.className = 'calendar-dot';
        button.appendChild(dot);
      }
      button.title = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 · ${count} 条待办`;
      button.addEventListener('click', () => {
        selectedCalendarDate = key;
        if (date.getMonth() !== month) calendarMonth = new Date(date.getFullYear(), date.getMonth(), 1);
        renderCalendar();
      });
      grid.appendChild(button);
    }
    renderTodoList();
  }

  async function todoAction(name, payload) {
    try {
      const result = await api.action(name, payload);
      if (result?.ok === false) {
        toast(result.error || '待办操作失败');
        return;
      }
      applyState(await api.getState());
    } catch (error) {
      toast(error.message || '待办操作失败');
    }
  }

  /* ---------------- memory ---------------- */

  function allMemories() {
    if (!state?.memories) return [];
    return [
      ...(state.memories.facts || []).map((m) => ({ ...m, kind: 'fact' })),
      ...(state.memories.episodes || []).map((m) => ({ ...m, kind: 'episode' })),
      ...(state.memories.commitments || []).map((m) => ({ ...m, kind: 'commitment' })),
    ].sort((a, b) => b.ts - a.ts);
  }

  function renderMemory() {
    const list = $('#memory-list');
    if (!list || !state) return;
    const memories = allMemories().filter((m) => memoryFilter === 'all' || m.kind === memoryFilter);
    setText('#memory-count', String(allMemories().length));
    list.textContent = '';

    if (!memories.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = '还没有值得记住的事。\n聊久一点，她会自己留下一些。';
      list.appendChild(empty);
      return;
    }

    for (const item of memories) {
      const el = document.createElement('div');
      el.className = `memory-item ${item.kind}`;
      const top = document.createElement('div');
      top.className = 'm-top';
      const kind = document.createElement('span');
      kind.className = 'm-kind';
      kind.textContent = kindLabels[item.kind] || item.kind;
      const time = document.createElement('span');
      time.className = 'm-time';
      time.textContent = dateTimeLabel(item.ts);
      top.append(kind, time);
      const p = document.createElement('p');
      p.textContent = item.text;
      el.append(top, p);
      list.appendChild(el);
    }
  }

  async function loadMemoryGraph() {
    if (memoryGraphLoading) return;
    memoryGraphLoading = true;
    const stats = $('#memory-graph-stats');
    if (stats) stats.textContent = '读取中…';
    try {
      const result = await api.action('memory_graph');
      if (result?.ok && result.graph) {
        memoryGraphData = result.graph;
        renderMemoryGraph();
      } else if (stats) {
        stats.textContent = result?.error || '无法读取记忆图';
      }
    } catch (error) {
      if (stats) stats.textContent = error.message || '无法读取记忆图';
    } finally {
      memoryGraphLoading = false;
    }
  }

  function svgNode(name, attrs = {}) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  }

  function renderMemoryGraph() {
    const svg = $('#memory-graph');
    if (!svg) return;
    svg.textContent = '';
    const graph = memoryGraphData || { nodes: [], edges: [], stats: {} };
    const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
    const edges = Array.isArray(graph.edges) ? graph.edges : [];
    const stats = graph.stats || {};
    setText('#memory-graph-stats', `${stats.memories || 0} 个记忆 · ${stats.concepts || 0} 个概念 · ${stats.semanticEdges || 0} 条语义关联`);

    const W = 900;
    const H = 520;
    const cx = W / 2;
    const cy = H / 2;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const bg = svgNode('circle', { cx, cy, r: 236, fill: 'none', stroke: 'rgba(225,194,204,0.28)', 'stroke-dasharray': '3 7' });
    svg.appendChild(bg);
    if (!nodes.length) {
      const text = svgNode('text', { x: cx, y: cy, 'text-anchor': 'middle', fill: '#a08a91', 'font-size': '12' });
      text.textContent = '还没有可绘制的记忆概念。';
      svg.appendChild(text);
      return;
    }

    const memoryNodes = nodes.filter((node) => node.type !== 'concept');
    const conceptNodes = nodes.filter((node) => node.type === 'concept');
    const conceptPositions = new Map();
    conceptNodes.forEach((node, index) => {
      const angle = -Math.PI / 2 + (index / Math.max(1, conceptNodes.length)) * Math.PI * 2;
      const radius = 185 + (index % 2) * 18;
      conceptPositions.set(node.id, {
        x: cx + Math.cos(angle) * radius * 1.55,
        y: cy + Math.sin(angle) * radius,
        angle
      });
    });

    const positions = new Map();
    memoryNodes.forEach((node, index) => {
      const tagPositions = (node.tags || [])
        .map((tag) => conceptPositions.get(`concept:${String(tag).trim().slice(0, 20)}`))
        .filter(Boolean);
      let angle = tagPositions.length
        ? Math.atan2(
          tagPositions.reduce((sum, p) => sum + Math.sin(p.angle), 0) / tagPositions.length,
          tagPositions.reduce((sum, p) => sum + Math.cos(p.angle), 0) / tagPositions.length
        )
        : -Math.PI / 2 + (index / Math.max(1, memoryNodes.length)) * Math.PI * 2;
      angle += ((index % 5) - 2) * 0.13;
      const radius = 100 + (index % 3) * 42;
      positions.set(node.id, {
        x: cx + Math.cos(angle) * radius * 1.55,
        y: cy + Math.sin(angle) * radius,
        angle
      });
    });

    const edgeColors = { tag: 'rgba(214,178,142,0.42)', semantic: 'rgba(172,145,196,0.55)', keyword: 'rgba(154,194,211,0.45)' };
    for (const edge of edges) {
      const a = positions.get(edge.source) || conceptPositions.get(edge.source);
      const b = positions.get(edge.target) || conceptPositions.get(edge.target);
      if (!a || !b) continue;
      svg.appendChild(svgNode('line', {
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        stroke: edgeColors[edge.kind] || edgeColors.keyword,
        'stroke-width': Math.max(1, Number(edge.weight || 0.5) * 1.8)
      }));
    }

    const colors = { fact: '#eaa5b8', episode: '#a9cfe4', commitment: '#e8c58d', concept: '#a6d8be' };
    for (const node of nodes) {
      const pos = node.type === 'concept' ? conceptPositions.get(node.id) : positions.get(node.id);
      if (!pos) continue;
      const isConcept = node.type === 'concept';
      const radius = isConcept ? 7 + Math.min(3, node.count || 1) : 8 + Math.min(6, node.importance || 2);
      const group = svgNode('g', { class: 'memory-graph-node' });
      const title = svgNode('title');
      title.textContent = isConcept ? `概念：${node.label}` : `${kindLabels[node.kind] || node.kind}：${node.label}`;
      group.appendChild(title);
      group.appendChild(svgNode('circle', {
        cx: pos.x,
        cy: pos.y,
        r: radius,
        fill: colors[node.kind] || (isConcept ? colors.concept : '#d8b9c6'),
        stroke: 'rgba(255,255,255,0.88)',
        'stroke-width': 2
      }));
      const label = svgNode('text', {
        x: pos.x,
        y: pos.y + radius + 12,
        'text-anchor': 'middle',
        fill: isConcept ? '#6c8d7d' : '#755f5a',
        'font-size': isConcept ? 10 : 9,
        'font-weight': isConcept ? 600 : 400
      });
      label.textContent = String(node.label || '').slice(0, isConcept ? 12 : 18) + (String(node.label || '').length > (isConcept ? 12 : 18) ? '…' : '');
      group.appendChild(label);
      svg.appendChild(group);
    }
  }

  /* ---------------- settings ---------------- */

  function personaLines(selector) {
    return String($(selector)?.value || '')
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  function setupListEditor(id) {
    const source = document.getElementById(id);
    if (!source || source.dataset.listReady) return;
    source.dataset.listReady = '1';
    source.classList.add('list-source');
    source.hidden = true;
    const editor = document.createElement('div');
    editor.className = 'list-editor';
    editor.dataset.for = id;
    const items = document.createElement('div');
    items.className = 'list-items';
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'list-add';
    add.textContent = '＋ 添加一项';
    editor.append(items, add);
    source.insertAdjacentElement('afterend', editor);

    const values = () => String(source.value || '')
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean);

    const updateSource = () => {
      const next = [...items.querySelectorAll('.list-row input')]
        .map((input) => input.value.trim())
        .filter(Boolean);
      source.value = next.join('\n');
      source.dispatchEvent(new Event('input', { bubbles: true }));
    };

    const addRow = (value = '', focus = false) => {
      const row = document.createElement('div');
      row.className = 'list-row';
      const input = document.createElement('input');
      input.className = 'list-input';
      input.type = 'text';
      input.value = value;
      input.placeholder = '输入一项';
      input.autocomplete = 'off';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'list-remove';
      remove.textContent = '×';
      remove.setAttribute('aria-label', '删除这一项');
      input.addEventListener('input', updateSource);
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.isComposing) {
          event.preventDefault();
          addRow('', true);
        } else if (event.key === 'Backspace' && !input.value && items.querySelectorAll('.list-row').length > 1) {
          event.preventDefault();
          row.remove();
          updateSource();
        }
      });
      remove.addEventListener('click', () => {
        row.remove();
        if (!items.querySelectorAll('.list-row').length) addRow('', false);
        updateSource();
      });
      row.append(input, remove);
      items.appendChild(row);
      if (focus) input.focus();
      return row;
    };

    const render = () => {
      items.textContent = '';
      const current = values();
      if (!current.length) addRow('', false);
      else current.forEach((value) => addRow(value, false));
    };

    add.addEventListener('click', () => {
      const empty = [...items.querySelectorAll('.list-row input')].find((input) => !input.value.trim());
      if (empty) {
        empty.focus();
        return;
      }
      addRow('', true);
    });
    listEditors.set(id, {
      refresh() {
        render();
      }
    });
    render();
  }

  function setupListEditors() {
    LIST_FIELD_IDS.forEach(setupListEditor);
  }

  function syncListEditors() {
    listEditors.forEach((editor) => editor.refresh());
  }

  function resizeTextarea(textarea) {
    if (!textarea || textarea.classList.contains('list-source')) return;
    if (textarea.offsetParent === null) return;
    textarea.style.height = 'auto';
    const nextHeight = Math.min(360, Math.max(96, textarea.scrollHeight));
    textarea.style.height = `${nextHeight}px`;
    textarea.style.overflowY = textarea.scrollHeight > 360 ? 'auto' : 'hidden';
  }

  function updateTextareaMeta(textarea) {
    const meta = textarea.nextElementSibling;
    if (!meta || !meta.classList.contains('field-meta')) return;
    const value = textarea.value || '';
    const lines = value ? value.split('\n').length : 1;
    meta.textContent = `${value.length} 字 · ${lines} 行`;
  }

  function enhanceTextarea(textarea) {
    if (!textarea || textarea.dataset.enhanced || textarea.classList.contains('list-source')) return;
    textarea.dataset.enhanced = '1';
    textarea.classList.add('auto-grow');
    const meta = document.createElement('div');
    meta.className = 'field-meta';
    textarea.insertAdjacentElement('afterend', meta);
    const refresh = () => {
      resizeTextarea(textarea);
      updateTextareaMeta(textarea);
    };
    textarea.addEventListener('input', refresh);
    refresh();
  }

  function enhanceTextareas() {
    $$('textarea').forEach(enhanceTextarea);
  }

  function refreshTextareaEnhancements() {
    $$('textarea').forEach((textarea) => {
      if (textarea.offsetParent === null) return;
      resizeTextarea(textarea);
      updateTextareaMeta(textarea);
    });
  }

  function createLorebookRow(entry = {}) {
    const row = document.createElement('div');
    row.className = 'lorebook-row';
    row.dataset.lorebookRow = '1';
    const head = document.createElement('div');
    head.className = 'lorebook-row-head';
    const keysLabel = document.createElement('label');
    keysLabel.className = 'field lorebook-keys-field';
    const keysTitle = document.createElement('span');
    keysTitle.textContent = '关键词';
    const keys = document.createElement('input');
    keys.className = 'lorebook-keys';
    keys.placeholder = '例如：大白饭，吃饭，饿';
    keys.value = Array.isArray(entry.keys) ? entry.keys.join('，') : '';
    keysLabel.append(keysTitle, keys);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'ghost-btn lorebook-remove';
    remove.textContent = '删除';
    remove.addEventListener('click', () => {
      row.remove();
      schedulePersonaSave();
    });
    head.append(keysLabel, remove);
    const contentLabel = document.createElement('label');
    contentLabel.className = 'field';
    const contentTitle = document.createElement('span');
    contentTitle.textContent = '触发后注入的内容';
    const content = document.createElement('textarea');
    content.className = 'lorebook-content';
    content.rows = 3;
    content.placeholder = '例如：她最喜欢大白饭，看到白米饭会眼睛发亮。';
    content.value = entry.content || '';
    contentLabel.append(contentTitle, content);
    enhanceTextarea(content);
    row.append(head, contentLabel);
    return row;
  }

  function renderPersonaLorebook(entries = []) {
    const list = $('#persona-lorebook-list');
    if (!list) return;
    list.textContent = '';
    const items = Array.isArray(entries) ? entries : [];
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'hint lorebook-empty';
      empty.textContent = '还没有世界设定条目。';
      list.appendChild(empty);
      return;
    }
    items.forEach((entry) => list.appendChild(createLorebookRow(entry)));
  }

  function collectLorebook() {
    return $$('#persona-lorebook-list .lorebook-row')
      .map((row) => {
        const keys = String(row.querySelector('.lorebook-keys')?.value || '')
          .split(/[,，、\n]/)
          .map((item) => item.trim())
          .filter(Boolean);
        const content = String(row.querySelector('.lorebook-content')?.value || '').trim();
        return { keys, content };
      })
      .filter((entry) => entry.keys.length || entry.content);
  }

  const BIG_FIVE_KEYS = ['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'neuroticism'];

  function updateBigFiveRange(input) {
    if (!input) return;
    const value = Math.max(0, Math.min(100, Number(input.value) || 0));
    input.value = String(value);
    input.style.setProperty('--pct', `${value}%`);
    const valueEl = document.getElementById(`${input.id}-value`);
    if (valueEl) valueEl.textContent = String(value);
  }

  function fillBigFive(raw = {}) {
    const values = raw && typeof raw === 'object' ? raw : {};
    BIG_FIVE_KEYS.forEach((key) => {
      const input = document.getElementById(`persona-bigfive-${key}`);
      if (!input) return;
      const rawValue = Number(values[key]);
      input.value = String(Math.max(0, Math.min(100, Number.isFinite(rawValue) ? Math.round(rawValue) : Number(input.value) || 0)));
      updateBigFiveRange(input);
    });
  }

  function collectBigFive() {
    const out = {};
    BIG_FIVE_KEYS.forEach((key) => {
      const input = document.getElementById(`persona-bigfive-${key}`);
      out[key] = Math.max(0, Math.min(100, Math.round(Number(input?.value) || 0)));
    });
    return out;
  }

  function setPersonaView(view = 'edit') {
    personaView = view === 'preview' ? 'preview' : 'edit';
    $$('.persona-view-tab').forEach((button) => {
      const active = button.dataset.personaView === personaView;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    const edit = $('#persona-edit-view');
    const preview = $('#persona-preview-view');
    if (edit) edit.hidden = personaView !== 'edit';
    if (preview) preview.hidden = personaView !== 'preview';
    if (personaView === 'preview') refreshPersonaPreview(true);
  }

  async function refreshPersonaPreview(saveFirst = true) {
    const pre = $('#persona-preview');
    if (!pre) return;
    if (saveFirst) await savePersona(false);
    const count = $('#persona-preview-count');
    pre.textContent = '正在读取…';
    try {
      const result = await api.previewPersona();
      if (result?.ok && result.prompt) {
        pre.textContent = result.prompt;
        setText('#persona-preview-count', `${result.prompt.length} 字`);
      } else {
        pre.textContent = result?.error || '读取失败';
        setText('#persona-preview-count', '—');
      }
    } catch (error) {
      pre.textContent = error.message || '读取失败';
      setText('#persona-preview-count', '—');
    }
  }

  function fillPersona() {
    if (!state) return;
    const persona = state.persona || {};
    $('#persona-name').value = persona.name || '';
    $('#persona-style').value = persona.style || '';
    $('#persona-likes').value = Array.isArray(persona.likes) ? persona.likes.join(String.fromCharCode(10)) : '';
    $('#persona-dislikes').value = Array.isArray(persona.dislikes) ? persona.dislikes.join(String.fromCharCode(10)) : '';
    $('#persona-boundaries').value = Array.isArray(persona.boundaries)
      ? persona.boundaries.join(String.fromCharCode(10))
      : '';
    $('#persona-existence').value = persona.existence || '';
    $('#persona-inner-life').value = persona.innerLife || '';
    $('#persona-desires').value = Array.isArray(persona.desires) ? persona.desires.join(String.fromCharCode(10)) : '';
    $('#persona-fears').value = Array.isArray(persona.fears) ? persona.fears.join(String.fromCharCode(10)) : '';
    const autonomyRaw = Number(persona.autonomy);
    const autonomy = Math.max(0, Math.min(100, Number.isFinite(autonomyRaw) ? autonomyRaw : 65));
    $('#persona-autonomy').value = String(autonomy);
    $('#persona-autonomy-value').textContent = `${autonomy}%`;
    $('#persona-system-prompt').value = persona.systemPrompt || '';
    fillBigFive(persona.bigFive || {});
    renderPersonaLorebook(persona.lorebook || []);
    syncListEditors();
    refreshTextareaEnhancements();
    setText('#persona-note', '修改后自动保存');
    if (personaView === 'preview') refreshPersonaPreview(false);
  }

  function normalizeFishVoiceEntries(raw, activeId) {
    const list = [];
    const seen = new Set();
    for (const item of Array.isArray(raw) ? raw : []) {
      const rawId = item && typeof item === 'object' ? (item.id ?? item.voiceId) : item;
      const id = String(rawId ?? '').trim().slice(0, 160);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      list.push({ id, name: String(item?.name || '').trim().slice(0, 80) });
    }
    const active = String(activeId || '').trim().slice(0, 160);
    if (active && !seen.has(active)) list.unshift({ id: active, name: '当前音色' });
    return { voices: list, active: active || list[0]?.id || '' };
  }

  function loadFishVoices(fish = {}) {
    const normalized = normalizeFishVoiceEntries(fish.voices, fish.voiceId);
    fishVoices = normalized.voices;
    activeFishVoiceId = normalized.active;
    editingFishVoiceId = '';
    fishVoicesLoaded = true;
    renderFishVoices();
  }

  function renderFishVoices() {
    const list = $('#tts-fish-voice-list');
    if (!list) return;
    setText('#tts-fish-voice-count', `${fishVoices.length} 个`);
    list.textContent = '';
    if (!fishVoices.length) {
      const empty = document.createElement('div');
      empty.className = 'tts-voice-empty';
      empty.textContent = '还没有添加音色。填入 Fish Audio 的 reference_id 后点“添加”。';
      list.appendChild(empty);
      return;
    }
    for (const voice of fishVoices) {
      const active = voice.id === activeFishVoiceId;
      const editing = voice.id === editingFishVoiceId;
      const row = document.createElement('div');
      row.className = `tts-voice-item${active ? ' active' : ''}${editing ? ' editing' : ''}`;
      row.dataset.voiceId = voice.id;
      if (editing) {
        row.title = '修改音色备注名';
        row.innerHTML = `
          <div class="tts-voice-main tts-voice-edit">
            <input class="tts-voice-rename-input" type="text" maxlength="80"
              value="${escapeHtml(voice.name || '')}" placeholder="输入音色名" aria-label="音色名" />
            <code>${escapeHtml(voice.id)}</code>
          </div>
          <div class="tts-voice-actions">
            <button type="button" class="text-btn tts-voice-rename-save">保存</button>
            <button type="button" class="text-btn tts-voice-rename-cancel">取消</button>
          </div>`;
        list.appendChild(row);
        const input = row.querySelector('.tts-voice-rename-input');
        const save = () => saveFishVoiceName(voice.id, input?.value || '');
        const cancel = () => cancelFishVoiceRename();
        row.querySelector('.tts-voice-rename-save')?.addEventListener('click', (event) => {
          event.stopPropagation();
          save();
        });
        row.querySelector('.tts-voice-rename-cancel')?.addEventListener('click', (event) => {
          event.stopPropagation();
          cancel();
        });
        input?.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' && !event.isComposing) {
            event.preventDefault();
            save();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            cancel();
          }
        });
        setTimeout(() => {
          input?.focus();
          input?.select();
        }, 0);
        continue;
      }
      row.setAttribute('role', 'button');
      row.tabIndex = 0;
      row.title = active ? '当前使用中的音色' : '点击切换到这个音色';
      row.innerHTML = `
        <div class="tts-voice-main">
          <b>${escapeHtml(voice.name || '未命名音色')}</b>
          <code>${escapeHtml(voice.id)}</code>
        </div>
        <div class="tts-voice-actions">
          ${active
            ? '<span class="tts-voice-active">使用中</span>'
            : '<button type="button" class="text-btn tts-voice-use">使用</button>'}
          <button type="button" class="text-btn tts-voice-rename">改名</button>
          <button type="button" class="tts-voice-delete" aria-label="删除音色" title="删除">×</button>
        </div>`;
      const activate = () => setActiveFishVoice(voice.id);
      row.addEventListener('click', (event) => {
        if (event.target.closest('.tts-voice-delete, .tts-voice-rename')) return;
        activate();
      });
      row.addEventListener('keydown', (event) => {
        if (event.target.closest('button, input')) return;
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        activate();
      });
      row.querySelector('.tts-voice-use')?.addEventListener('click', (event) => {
        event.stopPropagation();
        activate();
      });
      row.querySelector('.tts-voice-rename')?.addEventListener('click', (event) => {
        event.stopPropagation();
        beginFishVoiceRename(voice.id);
      });
      row.querySelector('.tts-voice-delete')?.addEventListener('click', (event) => {
        event.stopPropagation();
        removeFishVoice(voice.id);
      });
      list.appendChild(row);
    }
  }

  function beginFishVoiceRename(id) {
    if (!fishVoices.some((voice) => voice.id === id)) return;
    editingFishVoiceId = id;
    renderFishVoices();
  }

  function cancelFishVoiceRename() {
    if (!editingFishVoiceId) return;
    editingFishVoiceId = '';
    renderFishVoices();
  }

  function saveFishVoiceName(id, value) {
    const voice = fishVoices.find((item) => item.id === id);
    if (!voice) return;
    const name = String(value || '').trim().slice(0, 80);
    if (!name) {
      toast('音色名不能为空');
      return;
    }
    voice.name = name;
    editingFishVoiceId = '';
    renderFishVoices();
    scheduleSettingsSave();
  }

  function setActiveFishVoice(id) {
    if (!fishVoices.some((voice) => voice.id === id)) return;
    if (activeFishVoiceId === id) return;
    editingFishVoiceId = '';
    activeFishVoiceId = id;
    renderFishVoices();
    scheduleSettingsSave();
  }

  function removeFishVoice(id) {
    const index = fishVoices.findIndex((voice) => voice.id === id);
    if (index < 0) return;
    const wasActive = activeFishVoiceId === id;
    fishVoices.splice(index, 1);
    if (wasActive) activeFishVoiceId = fishVoices[0]?.id || '';
    if (editingFishVoiceId === id) editingFishVoiceId = '';
    renderFishVoices();
    scheduleSettingsSave();
  }

  function addFishVoice() {
    const idInput = $('#tts-fish-voice-id');
    const nameInput = $('#tts-fish-voice-name');
    if (!idInput) return;
    const id = idInput.value.trim().slice(0, 160);
    const name = nameInput?.value.trim().slice(0, 80) || '';
    if (!id) {
      toast('请填入 Fish Audio 音色 ID');
      idInput.focus();
      return;
    }
    editingFishVoiceId = '';
    const existing = fishVoices.find((voice) => voice.id === id);
    if (existing) {
      activeFishVoiceId = existing.id;
      toast('这个音色已经在列表里，已切换');
    } else {
      fishVoices.push({ id, name });
      activeFishVoiceId = id;
    }
    idInput.value = '';
    if (nameInput) nameInput.value = '';
    renderFishVoices();
    scheduleSettingsSave();
    idInput.focus();
  }

  function balanceSet(provider, status, value, note) {
    setText(`#balance-${provider}-status`, status);
    setText(`#balance-${provider}-value`, value);
    setText(`#balance-${provider}-note`, note);
  }

  function renderModelBalances(payload = {}) {
    const deepseek = payload.deepseek || {};
    if (deepseek.ok) {
      const balances = Array.isArray(deepseek.balances) ? deepseek.balances : [];
      const value = balances.length
        ? balances.map((item) => `${item.currency || 'CNY'} ${Number(item.total || 0).toFixed(2)}`).join(' · ')
        : '无余额信息';
      balanceSet('deepseek', '已查询', value, deepseek.isAvailable === false ? '账户当前不可用' : 'DeepSeek 语言模型');
    } else {
      balanceSet('deepseek', deepseek.configured ? '查询失败' : '未配置', '—', deepseek.error || '未配置 API Key');
    }

    const fish = payload.fish || {};
    if (fish.ok) {
      const credit = fish.credit == null ? '—' : String(fish.credit);
      const free = fish.hasFreeCredit == null ? '' : fish.hasFreeCredit ? ' · 有免费额度' : ' · 无免费额度';
      balanceSet('fish', '已查询', credit, `Fish Audio 额度${free}`);
    } else {
      balanceSet('fish', fish.configured ? '查询失败' : '未配置', '—', fish.error || '未配置 API Key');
    }
  }

  async function refreshModelBalances() {
    if (modelBalanceBusy) return;
    modelBalanceBusy = true;
    const button = $('#refresh-model-balances');
    if (button) button.disabled = true;
    for (const provider of ['deepseek', 'fish']) {
      setText(`#balance-${provider}-status`, '查询中…');
    }
    try {
      const result = await api.getModelBalances();
      if (result?.ok) {
        modelBalances = result.data;
        renderModelBalances(modelBalances);
      } else {
        for (const provider of ['deepseek', 'fish']) {
          balanceSet(provider, '查询失败', '—', result?.error || '余额查询失败');
        }
      }
    } catch (error) {
      for (const provider of ['deepseek', 'fish']) {
        balanceSet(provider, '查询失败', '—', error.message || '余额查询失败');
      }
    } finally {
      modelBalanceBusy = false;
      if (button) button.disabled = false;
    }
  }

  function fillSettings() {
    if (!state) return;
    const s = state.settings || {};
    const llm = s.llm || {};
    const chat = s.chat || {};
    const windowSettings = s.window || {};

    $('#llm-key').value = '';
    $('#llm-key').placeholder = llm.hasApiKey ? '已保存，留空不修改' : 'sk-...';
    $('#llm-temp').value = llm.temperature ?? 0.9;
    $('#llm-max').value = llm.maxTokens ?? 900;
    $('#chat-type-speed').value = chat.typeSpeed ?? 32;


    const tts = s.tts || {};
    const fish = tts.fish || {};
    const ttsEnabled = tts.enabled === true
      || (tts.enabled === undefined && tts.provider === 'fish');
    $('#tts-enabled').checked = Boolean(ttsEnabled);
    $('#tts-fish-key').value = '';
    $('#tts-fish-key').placeholder = fish.hasApiKey ? '已保存，留空不修改' : 'Fish Audio API Key';
    $('#tts-fish-model').value = fish.model || 's2.1-pro';
    loadFishVoices(fish);

    const windowLayer = $('#window-always-on-top');
    if (windowLayer) windowLayer.value = windowSettings.alwaysOnTop === false ? 'normal' : 'top';


    setText('#llm-hint', llm.hasApiKey
      ? '已保存 DeepSeek 密钥。留空会保留原密钥；点击“清除密钥”可删除。'
      : '只使用 DeepSeek 官方 API；当前最新模型为 deepseek-flash（V4.1 Flash）。');
    setText('#settings-state', state.llm?.configured ? '已配置' : '未配置');
    setText('#models-state', state.llm?.configured ? 'DeepSeek 已配置' : '未配置语言模型');
    settingsDirty = false;
    setText('#save-note', '修改后自动保存');
  }

  function collectSettings() {
    const llmKey = $('#llm-key').value.trim();
    if (!fishVoicesLoaded) {
      loadFishVoices(state?.settings?.tts?.fish || {});
    }
    return {
      llm: {
        ...(llmKey ? { apiKey: llmKey } : {}),
        temperature: Number($('#llm-temp').value || 0.9),
        maxTokens: Number($('#llm-max').value || 900)
      },
      chat: {
        typeSpeed: Number($('#chat-type-speed').value || 32)
      },
      tts: {
        enabled: $('#tts-enabled').checked,
        fish: {
          ...($('#tts-fish-key').value.trim() ? { apiKey: $('#tts-fish-key').value.trim() } : {}),
          model: $('#tts-fish-model').value || 's2.1-pro',
          voiceId: activeFishVoiceId,
          voices: fishVoices.map((voice) => ({ id: voice.id, name: voice.name }))
        }
      },
      window: {
        alwaysOnTop: $('#window-always-on-top').value !== 'normal'
      }
    };
  }

  async function saveSettings(showToast = false) {
    if (settingsSaveTimer) {
      clearTimeout(settingsSaveTimer);
      settingsSaveTimer = null;
    }
    try {
      const result = await api.updateSettings(collectSettings());
      if (!result?.ok) {
        setText('#save-note', '保存失败');
        return false;
      }
      state = result.state;
      settingsDirty = false;
      setText('#settings-state', state.llm?.configured ? '已配置' : '未配置');
      setText('#models-state', state.llm?.configured ? 'DeepSeek 已配置' : '未配置语言模型');
      setText('#save-note', '已自动保存');
      if (showToast) toast('设置已保存');
      return true;
    } catch (error) {
      setText('#save-note', '保存失败');
      return false;
    }
  }

  function scheduleSettingsSave() {
    settingsDirty = true;
    setText('#save-note', '保存中…');
    if (settingsSaveTimer) clearTimeout(settingsSaveTimer);
    settingsSaveTimer = setTimeout(() => saveSettings(false), 450);
    if (settingsSaveTimer.unref) settingsSaveTimer.unref();
  }

  async function savePersona(showToast = false) {
    if (personaSaveTimer) {
      clearTimeout(personaSaveTimer);
      personaSaveTimer = null;
    }
    const lorebook = collectLorebook();
    const autonomyValue = Number($('#persona-autonomy').value);
    const autonomy = Number.isFinite(autonomyValue)
      ? Math.max(0, Math.min(100, autonomyValue))
      : 65;
    try {
      const result = await api.updatePersona({
        name: $('#persona-name').value.trim() || '大肥鱼',
        style: $('#persona-style').value.trim(),
        likes: personaLines('#persona-likes'),
        dislikes: personaLines('#persona-dislikes'),
        boundaries: personaLines('#persona-boundaries'),
        existence: $('#persona-existence').value.trim(),
        innerLife: $('#persona-inner-life').value.trim(),
        desires: personaLines('#persona-desires'),
        fears: personaLines('#persona-fears'),
        autonomy,
        bigFive: collectBigFive(),
        systemPrompt: $('#persona-system-prompt').value.trim(),
        lorebook
      });
      if (result?.ok) {
        state = result.state;
        setText('#persona-note', '已自动保存');
        if (showToast) toast('人格已保存');
      } else {
        setText('#persona-note', '保存失败');
      }
    } catch (error) {
      setText('#persona-note', '保存失败');
    }
  }

  function schedulePersonaSave() {
    setText('#persona-note', '保存中…');
    if (personaSaveTimer) clearTimeout(personaSaveTimer);
    personaSaveTimer = setTimeout(() => savePersona(false), 500);
  }

  /* ---------------- cognitive loop ---------------- */

  function renderLoopScores(state) {
    const box = $('#loop-scores');
    if (!box) return;
    const scores = state?.scores || state?.lastEvent?.scores || {};
    const weights = state?.weights || {};
    const rows = Object.keys(loopLabels).map((key) => {
      const value = Math.max(0, Math.min(1, Number(scores[key]) || 0));
      const weight = Number(weights[key]) || 0;
      const contribution = value * weight;
      return `<div class="loop-score-row">
        <span class="loop-score-name">${loopLabels[key]}</span>
        <div class="loop-score-track"><i class="loop-score-fill" style="width:${(value * 100).toFixed(1)}%"></i></div>
        <span class="loop-score-meta">${value.toFixed(2)} × ${weight.toFixed(2)} = ${contribution.toFixed(3)}</span>
      </div>`;
    });
    const restraint = Math.max(0, Math.min(1, Number(state?.restraint ?? state?.lastEvent?.restraint) || 0));
    rows.push(`<div class="loop-score-row loop-restraint-row">
      <span class="loop-score-name">克制</span>
      <div class="loop-score-track"><i class="loop-score-fill restraint" style="width:${(restraint * 100).toFixed(1)}%"></i></div>
      <span class="loop-score-meta">${restraint.toFixed(2)} · 降低行动</span>
    </div>`);
    box.innerHTML = rows.join('');
    const total = Number(state?.salience || state?.lastEvent?.salience || 0);
    setText('#loop-salience', total.toFixed(2));
    const fill = $('#loop-total-fill');
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, total * 100))}%`;
  }

  function renderLoopDecision(state) {
    const phase = state?.phase || 'IDLE';
    const detail = state?.lastEvent?.detail || '';
    setText('#loop-decision', detail || phase);
    setText('#loop-intent', loopIntentLabels[state?.intent] || state?.intentLabel || '安静');
    const order = ['SENSE', 'NEED', 'APPRAISE', 'INTENT', 'DELIBERATE', 'EXPLORE', 'PROACTIVE', 'OUTREACH', 'OUTCOME', 'LLM_REFLECT', 'LOCAL_THOUGHT', 'ACT', 'IDLE'];
    const activeIndex = order.indexOf(phase);
    const box = $('#loop-decision-path');
    if (!box) return;
    box.innerHTML = order.map((item) => {
      const active = item === phase || (activeIndex === -1 && item === 'IDLE');
      return `<span class="loop-step${active ? ' active' : ''}"><b>${loopPhaseLabels[item] || item}</b></span>`;
    }).join('');
  }

  function renderLoopAgent(state) {
    const curiosityBox = $('#loop-curiosity-list');
    const discoveryBox = $('#loop-discovery-list');
    const agent = state?.agent || {};
    const curiosities = Array.isArray(agent.curiosities) ? agent.curiosities : [];
    const discoveries = Array.isArray(agent.discoveries) ? agent.discoveries : [];
    if (curiosityBox) {
      curiosityBox.innerHTML = curiosities.length
        ? curiosities.map((item) => `<div class="loop-agent-item"><span class="loop-agent-dot"></span><span>${escapeHtml(item.text)}</span></div>`).join('')
        : '<div class="loop-agent-empty">还没有开放问题。下一次探索会自己找一个。</div>';
    }
    if (discoveryBox) {
      discoveryBox.innerHTML = discoveries.length
        ? discoveries.map((item) => `<div class="loop-agent-item"><span class="loop-agent-dot discovery"></span><span>${escapeHtml(item.text)}</span></div>`).join('')
        : '<div class="loop-agent-empty">还没有留下新的发现。</div>';
    }
    setText('#loop-curiosity-count', `${curiosities.length} 条开放问题`);
    const budget = state?.budget || {};
    setText('#loop-budget', `今天：探索 ${budget.explorations || 0} · 主动 ${budget.proactive || 0} · 不设配额`);
  }

  function renderLoopTimeline() {
    const box = $('#loop-timeline');
    if (!box) return;
    const events = loopEvents.slice(-80).reverse();
    if (!events.length) {
      box.innerHTML = '<p class="hint">还没有循环事件。</p>';
      return;
    }
    box.innerHTML = events.map((event) => {
      const time = new Date(event.at).toLocaleTimeString('zh-CN', { hour12: false });
      const phase = loopPhaseLabels[event.phase] || event.phase;
      const text = event.thought ? `“${escapeHtml(event.thought)}”` : escapeHtml(event.detail || '');
      const meta = event.salience ? Number(event.salience).toFixed(2) : '';
      return `<div class="loop-event${event.phase === 'ERROR' ? ' error' : ''}">
        <span class="time">${time}</span>
        <span class="phase">${phase}</span>
        <span class="detail ${event.thought ? 'thought' : ''}">${text}</span>
        <span class="meta">${meta}</span>
      </div>`;
    }).join('');
  }

  function renderLoopNeeds(state) {
    const box = $('#loop-needs-rows');
    if (!box) return;
    const rows = Array.isArray(state?.needs?.rows) ? state.needs.rows : [];
    if (!rows.length) {
      box.innerHTML = '<div class="loop-need-empty">还没有需求数据。</div>';
    } else {
      box.innerHTML = rows.map((row) => {
        const tension = Math.max(0, Math.min(1, Number(row.tension) || 0));
        const key = String(row.key || 'connection');
        const label = loopLabels[key] || row.label || key;
        const note = tension >= 0.65 ? '很明显' : tension >= 0.42 ? '有一点' : '还好';
        return `<div class="loop-need-row">
          <span class="loop-need-name">${escapeHtml(label)}</span>
          <div class="loop-need-track"><i class="loop-need-fill ${key}" style="width:${(tension * 100).toFixed(1)}%"></i></div>
          <span class="loop-need-value">${Math.round(tension * 100)}</span>
          <span class="loop-need-note">${note}</span>
        </div>`;
      }).join('');
    }
    const updated = state?.needs?.updatedAt ? new Date(state.needs.updatedAt) : null;
    setText('#loop-needs-updated', updated
      ? updated.toLocaleTimeString('zh-CN', { hour12: false })
      : '—');
    const chosen = (Array.isArray(state?.intentions) ? state.intentions : [])
      .find((item) => item.status === 'chosen');
    const intentText = chosen
      ? `${chosen.label || chosen.type} · ${chosen.reason || ''}`
      : (state?.presence?.reason || '先安静待着');
    setText('#loop-need-intent', intentText);
    const why = [
      state?.presence?.reason,
      state?.relationship?.quietReason,
      chosen ? `评分 ${Number(chosen.score || 0).toFixed(2)}` : ''
    ].filter(Boolean).join(' · ');
    setText('#loop-need-why', why);
    const plan = (Array.isArray(state?.selfPlan?.items) ? state.selfPlan.items : [])
      .filter((item) => item && !item.done)
      .slice(0, 3)
      .map((item) => `${item.type === 'curiosity' ? '想弄明白' : item.type === 'competence' ? '想完成' : '想做'}：${item.text}`);
    setText('#loop-self-plan', plan.length ? `她今天想做：${plan.join(' · ')}` : '');
  }

  function renderLoopState(next) {
    if (!next) return;
    loopState = next;
    const status = next.paused ? 'PAUSED' : (next.running ? 'RUNNING' : 'STOPPED');
    setText('#loop-status', status);
    setText('#loop-phase', loopPhaseLabels[next.phase] || next.phase || '—');
    setText('#loop-last-detail', next.lastEvent?.thought || next.lastEvent?.detail || '');
    const pause = $('#loop-pause');
    if (pause) pause.textContent = next.paused ? '继续' : '暂停';
    const pulse = $('#loop-pulse');
    if (pulse) pulse.classList.toggle('paused', Boolean(next.paused));
    renderLoopScores(next);
    renderLoopNeeds(next);
    renderLoopDecision(next);
    renderLoopAgent(next);
  }

  function renderLoopEvents(events) {
    if (!Array.isArray(events)) return;
    loopEvents = events.slice(-120);
    renderLoopTimeline();
  }

  async function loadLoop() {
    try {
      const state = await api.getLoopState();
      const events = await api.getLoopEvents(120);
      renderLoopEvents(events);
      renderLoopState(state);
    } catch (error) {
      setText('#loop-last-detail', error.message || '循环状态读取失败');
    }
  }

  /* ---------------- tool calling ---------------- */

  function toolTestField(key, schema, required) {
    const type = schema?.type || 'string';
    const requiredMark = required ? ' <b>*</b>' : '';
    const label = String(key);
    if (Array.isArray(schema?.enum)) {
      return `<label class="tool-test-field"><span>${escapeHtml(label)}${requiredMark}</span><select name="${escapeHtml(key)}"><option value="">默认</option>${schema.enum.map((value) => `<option value="${escapeHtml(String(value))}">${escapeHtml(String(value))}</option>`).join('')}</select></label>`;
    }
    if (type === 'boolean') {
      return `<label class="tool-test-field"><span>${escapeHtml(label)}${requiredMark}</span><select name="${escapeHtml(key)}"><option value="">默认</option><option value="true">true</option><option value="false">false</option></select></label>`;
    }
    if (type === 'integer' || type === 'number') {
      const min = Number.isFinite(Number(schema.minimum)) ? ` min="${Number(schema.minimum)}"` : '';
      const max = Number.isFinite(Number(schema.maximum)) ? ` max="${Number(schema.maximum)}"` : '';
      return `<label class="tool-test-field"><span>${escapeHtml(label)}${requiredMark}</span><input name="${escapeHtml(key)}" type="number" step="1"${min}${max} autocomplete="off" /></label>`;
    }
    const inputType = key === 'date' ? 'date' : key === 'url' ? 'url' : 'text';
    return `<label class="tool-test-field"><span>${escapeHtml(label)}${requiredMark}</span><input name="${escapeHtml(key)}" type="${inputType}" autocomplete="off" /></label>`;
  }

  function toolTestForm(tool) {
    const params = tool.parameters || {};
    const props = params.properties || {};
    const required = new Set(Array.isArray(params.required) ? params.required : []);
    const fields = Object.entries(props).map(([key, schema]) => toolTestField(key, schema, required.has(key))).join('');
    return `<div class="tool-test">
      <div class="tool-test-head">
        <b>手动测试</b>
        <span>调用一次并查看真实返回</span>
      </div>
      <form class="tool-test-form" data-tool="${escapeHtml(tool.name)}">
        ${fields ? `<div class="tool-test-fields">${fields}</div>` : '<div class="tool-test-fields tool-test-no-params">无需参数</div>'}
        <button type="submit" class="primary-btn tool-test-submit">${tool.name === 'take_screenshot' ? '测试截图' : '测试'}</button>
      </form>
      <div class="tool-test-result" hidden></div>
    </div>`;
  }

  function renderToolTestResult(output, payload) {
    if (!output) return;
    const result = payload?.result ?? payload;
    const preview = result && typeof result === 'object' ? result.preview : '';
    const clean = result && typeof result === 'object' ? { ...result } : result;
    if (clean && typeof clean === 'object') delete clean.preview;
    const ok = payload?.ok !== false && (result?.ok !== false);
    const raw = typeof clean === 'string' ? clean : JSON.stringify(clean, null, 2);
    const summary = result?.summary ? String(result.summary) : '';
    const text = result?.text ? String(result.text) : '';
    const error = result?.error || payload?.error || '';
    output.hidden = false;
    output.innerHTML = `
      <div class="tool-test-result-head">
        <b class="${ok ? 'ok' : 'error'}">${ok ? '返回' : '失败'}</b>
        <span>${escapeHtml(payload?.name || '')}</span>
      </div>
      ${preview ? `<img class="tool-test-preview" src="${escapeHtml(preview)}" alt="屏幕测试预览" />` : ''}
      ${summary ? `<div class="tool-test-block"><span>屏幕摘要</span><p>${escapeHtml(summary)}</p></div>` : ''}
      ${text ? `<div class="tool-test-block"><span>识别文本</span><pre>${escapeHtml(text)}</pre></div>` : ''}
      ${error ? `<div class="tool-test-block error"><span>错误</span><p>${escapeHtml(error)}</p></div>` : ''}
      <details class="tool-test-raw">
        <summary>原始返回</summary>
        <pre>${escapeHtml(raw || '—')}</pre>
      </details>`;
  }

  function bindToolTest(body, tool) {
    const form = body.querySelector('.tool-test-form');
    const output = body.querySelector('.tool-test-result');
    if (!form || !output) return;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = form.querySelector('.tool-test-submit');
      const original = button?.textContent || '测试';
      const args = {};
      const formData = new FormData(form);
      for (const [key, value] of formData.entries()) {
        if (String(value).trim() === '') continue;
        const schema = tool.parameters?.properties?.[key] || {};
        args[key] = schema.type === 'integer' || schema.type === 'number'
          ? Number(value)
          : schema.type === 'boolean'
            ? value === 'true'
            : String(value);
      }
      if (button) {
        button.disabled = true;
        button.textContent = '测试中…';
      }
      output.hidden = false;
      output.innerHTML = '<div class="tool-test-loading">正在执行…</div>';
      try {
        const result = await api.testTool(tool.name, args);
        renderToolTestResult(output, result);
      } catch (error) {
        renderToolTestResult(output, { ok: false, error: error.message || String(error) });
      } finally {
        if (button) {
          button.disabled = false;
          button.textContent = original;
        }
      }
    });
  }

  function renderTools(tools, categories) {
    const box = $('#tools-list');
    if (!box) return;
    const list = Array.isArray(tools) ? tools : [];
    const categoryList = Array.isArray(categories) && categories.length
      ? categories
      : [...new Set(list.map((tool) => tool.category).filter(Boolean))].map((id) => ({ id, label: id, glyph: '·', description: '' }));
    const grouped = categoryList
      .map((category) => ({
        ...category,
        tools: list.filter((tool) => tool.category === category.id)
      }))
      .filter((category) => category.tools.length);
    const other = list.filter((tool) => !categoryList.some((category) => category.id === tool.category));
    if (other.length) grouped.push({ id: 'other', label: '其他', glyph: '·', description: '', tools: other });
    setText('#tools-count', `${list.length} 个 · ${grouped.length} 类`);
    box.innerHTML = '';
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'tools-empty';
      empty.textContent = '当前没有可调用的工具。';
      box.appendChild(empty);
      return;
    }

    const itemFor = (tool) => {
      const params = tool.parameters || {};
      const props = Object.keys(params.properties || {});
      const required = Array.isArray(params.required) && params.required.length
        ? params.required.join(', ')
        : '无';
      const scopes = Array.isArray(tool.scopes) ? tool.scopes : ['chat'];
      const usedBy = [
        scopes.includes('agent') ? '自主循环' : '',
        scopes.includes('chat') ? '聊天' : ''
      ].filter(Boolean).join(' / ');
      const item = document.createElement('details');
      item.className = 'tool-item';
      const summary = document.createElement('summary');
      summary.className = 'tool-item-head';
      summary.innerHTML = `
        <span class="tool-item-label">${escapeHtml(tool.label || tool.name)}</span>
        <code class="tool-item-name">${escapeHtml(tool.name)}</code>
        <span class="tool-scope">${escapeHtml(usedBy || '—')}</span>
        <span class="tool-item-chevron" aria-hidden="true"></span>`;
      const body = document.createElement('div');
      body.className = 'tool-item-body';
      const schemaDetails = `
        <details class="tool-schema">
          <summary>参数 Schema</summary>
          <pre>${escapeHtml(JSON.stringify(params, null, 2))}</pre>
        </details>`;
      body.innerHTML = `
        <p class="tool-desc">${escapeHtml(tool.description || '（没有描述）')}</p>
        <div class="tool-meta">
          <div class="tool-meta-row"><b>触发条件</b><span>${escapeHtml(tool.when || '—')}</span></div>
          <div class="tool-meta-row"><b>参数</b><span>${props.length ? props.map((key) => `<code>${escapeHtml(key)}</code>`).join(' ') : '无'}</span></div>
          <div class="tool-meta-row"><b>必需</b><span>${escapeHtml(required)}</span></div>
        </div>
        ${schemaDetails}
        <div class="tool-speech">
          <div><span>调用时她会说</span><p>${escapeHtml(tool.statusText || '—')}</p></div>
          <div><span>完成后她会说</span><p>${escapeHtml(tool.doneText || '—')}</p></div>
        </div>
        ${toolTestForm(tool)}`;
      bindToolTest(body, tool);
      item.append(summary, body);
      return item;
    };

    grouped.forEach((category, index) => {
      const group = document.createElement('details');
      group.className = 'tool-group';
      group.dataset.toolCategory = category.id || '';
      group.open = index === 0;
      const summary = document.createElement('summary');
      summary.className = 'tool-group-head';
      summary.innerHTML = `
        <span class="tool-group-glyph">${escapeHtml(category.glyph || '·')}</span>
        <span class="tool-group-title">
          <b>${escapeHtml(category.label || category.id)}</b>
          <small>${escapeHtml(category.description || '')}</small>
        </span>
        <span class="tool-group-count">${category.tools.length} 个</span>
        <span class="tool-group-chevron" aria-hidden="true"></span>`;
      const body = document.createElement('div');
      body.className = 'tool-group-body';
      category.tools.forEach((tool) => body.appendChild(itemFor(tool)));
      group.append(summary, body);
      box.appendChild(group);
    });
  }

  async function loadTools() {
    try {
      const result = await api.getTools();
      renderTools(result?.tools || [], result?.categories || []);
    } catch (error) {
      setText('#tools-count', '读取失败');
      const box = $('#tools-list');
      if (box) {
        box.innerHTML = `<div class="tools-empty">${escapeHtml(error.message || '工具列表读取失败')}</div>`;
      }
    }
  }

  /* ---------------- character studio ---------------- */

  function currentLive2d() {
    return state?.settings?.live2d || {};
  }

  function panelAssetUrl(value) {
    const path = String(value || '').trim();
    if (!path) return '';
    if (/^(https?:|file:|data:)/i.test(path)) return path;
    return `../../../${path.replace(/^\.?\//, '')}`;
  }

  function animationManifest() {
    return window.PC2005_ANIMATIONS || null;
  }

  function panelAnimationUrl(file) {
    return panelAssetUrl(`assets/pet-animations/pc2005/${String(file || '').replace(/^\/+/, '')}`);
  }

  function fillAnimationLibrary() {
    const select = $('#avatar-animation-select');
    if (!select) return;
    const manifest = animationManifest();
    const clips = Array.isArray(manifest?.clips) ? manifest.clips : [];
    if (!clips.length) {
      select.innerHTML = '<option value="">动画库读取失败</option>';
      setText('#avatar-animation-count', '—');
      return;
    }
    if (select.dataset.ready === '1' && select.options.length > 1) return;
    select.textContent = '';
    const groups = new Map();
    for (const clip of clips) {
      const category = clip.category || '其他';
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(clip);
    }
    for (const [category, items] of groups) {
      const group = document.createElement('optgroup');
      group.label = category;
      for (const clip of items) {
        const option = document.createElement('option');
        option.value = clip.id;
        option.dataset.file = clip.file;
        option.textContent = clip.name;
        group.appendChild(option);
      }
      select.appendChild(group);
    }
    select.dataset.ready = '1';
    const idle = clips.find((clip) => clip.name === '待机呼吸休闲') || clips[0];
    if (idle) {
      select.value = idle.id;
      const preview = $('.avatar-animation-preview');
      if (preview) {
        preview.src = panelAnimationUrl(idle.file);
        try {
          preview.play()?.catch?.(() => {});
        } catch {
          // ignore
        }
      }
    }
    setText('#avatar-animation-count', `${clips.length} 个`);
  }

  function setAnimationPreviewFromSelect() {
    const select = $('#avatar-animation-select');
    const preview = $('.avatar-animation-preview');
    const option = select?.selectedOptions?.[0];
    if (!select || !preview || !option) return;
    const file = option.dataset.file || '';
    if (!file) return;
    const next = panelAnimationUrl(file);
    if (preview.src !== next) {
      preview.src = next;
      try {
        preview.play()?.catch?.(() => {});
      } catch {
        // ignore
      }
    }
  }

  function syncAnimationScale() {
    const input = $('#avatar-animation-scale');
    if (!input) return;
    const raw = Number(currentLive2d().scale);
    const value = Math.max(0.6, Math.min(1.2, Number.isFinite(raw) ? raw : 1));
    input.value = String(value);
    setText('#avatar-animation-scale-value', `${Math.round(value * 100)}%`);
  }

  function queueAnimationScale(value) {
    if (animationScaleSaveTimer) clearTimeout(animationScaleSaveTimer);
    animationScaleSaveTimer = setTimeout(async () => {
      animationScaleSaveTimer = null;
      try {
        const result = await api.updateSettings({ live2d: { scale: value } });
        if (result?.ok) state = result.state;
      } catch {
        // keep the slider responsive; the next settings change retries
      }
    }, 120);
  }

  function renderAvatarPage() {
    setText('#avatar-character-count', '动图桌宠');
    fillAnimationLibrary();
    syncAnimationScale();
  }

  /* ---------------- tabs ---------------- */

  function switchPage(page) {
    currentTab = page;
    $$('.page').forEach((section) => section.classList.toggle('active', section.dataset.page === page));
    $$('.tab').forEach((button) => button.classList.toggle('active', button.dataset.tab === page));
    if (page === 'log') renderLog();
    if (page === 'calendar') renderCalendar();
    if (page === 'memory') renderMemory();
    if (page === 'graph') loadMemoryGraph();
    if (page === 'loop') loadLoop();
    if (page === 'tools') loadTools();
    if (page === 'avatar') {
      renderAvatarPage();
    }
    if (page === 'persona') fillPersona();
    if (page === 'models') {
      if (!settingsDirty) fillSettings();
      refreshModelBalances();
    }
    if (page === 'settings') {
      if (!settingsDirty) fillSettings();
      selectSettingsSection(settingsSection);
    }
    refreshTextareaEnhancements();
  }

  function selectSettingsSection(section) {
    settingsSection = section || 'window';
    $$('#settings-nav button').forEach((button) => {
      button.classList.toggle('active', button.dataset.settingsSection === settingsSection);
    });
    $$('.settings-section').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `settings-${settingsSection}`);
    });
    const content = $('.settings-content');
    if (content) content.scrollTop = 0;
  }

  function openSettingsSection(section) {
    if (!section || section === 'llm') {
      switchPage('models');
      return;
    }
    switchPage('settings');
    selectSettingsSection(section);
  }

  function closeMenus() {
    $$('.menu.open').forEach((menu) => menu.classList.remove('open'));
  }

  async function handleMenuAction(action) {
    if (!action) return;
    try {
      if (action === 'data_dir') { await runAction('open_data_dir'); return; }
      if (action === 'settings') { openSettingsSection('window'); return; }
      if (action === 'clear_memory') { await runAction('clear_memory'); return; }
      if (action === 'persona') { switchPage('persona'); return; }
      if (action === 'test_llm') { await runAction('test_llm'); return; }
      if (action.startsWith('tab_')) { switchPage(action.slice(4)); return; }
      if (action === 'hide_panel') { api.closePanel(); return; }
    } catch (error) {
      toast(error.message || '操作失败');
    }
  }

  /* ---------------- actions ---------------- */

  async function runAction(name, payload = {}) {
    if (!name) return;
    if (name === 'clear_memory' && !window.confirm('清空所有长期记忆？这个操作不能撤销。')) return;
    try {
      const result = await api.action(name, payload);
      if (result?.ok === false) {
        toast(result.error || '操作失败');
        return;
      }
      if (name === 'test_llm') {
        toast(result?.ok ? `LLM 连接正常：${result.reply || ''}` : `LLM 连接失败：${result.error || ''}`, 5000);
      } else if (name === 'open_data_dir') {
        toast('已打开数据目录');
      }
      const next = await api.getState();
      applyState(next);
    } catch (error) {
      toast(error.message || '操作失败');
    }
  }

  /* ---------------- send ---------------- */

  /* ---------------- render all ---------------- */

  function applyState(next) {
    if (!next) return;
    state = next;
    setText('#model-hint', state.llm?.configured ? `LLM · ${state.settings?.llm?.model || '已配置'}` : '离线人格 · 未配置 LLM');
    setText('#models-state', state.llm?.configured ? 'DeepSeek 已配置' : '未配置语言模型');
    setText('#settings-state', state.llm?.configured ? '已配置' : '未配置');
    renderBanners();
    renderLog();
    if (!settingsDirty) {
      setText('#llm-hint', state.llm?.configured ? 'DeepSeek 已连接。修改后记得保存。' : '只使用 DeepSeek 官方 API；当前最新模型为 deepseek-flash（V4.1 Flash）。');
    }
    if (currentTab === 'calendar') renderCalendar();
    if (currentTab === 'memory') renderMemory();
    if (currentTab === 'avatar') renderAvatarPage();
  }

  function renderAll() {
    if (!state) return;
    setText('#model-hint', state.llm?.configured ? `LLM · ${state.settings?.llm?.model || '已配置'}` : '离线人格 · 未配置 LLM');
    setText('#models-state', state.llm?.configured ? 'DeepSeek 已配置' : '未配置语言模型');
    setText('#settings-state', state.llm?.configured ? '已配置' : '未配置');
    renderBanners();
    renderLog();
    if (currentTab === 'calendar') renderCalendar();
    if (currentTab === 'memory') renderMemory();
  }

  /* ---------------- events ---------------- */

  function bind() {
    if (!api) {
      toast('预加载脚本没有加载成功。', 8000);
      return;
    }

    $$('.tab').forEach((button) => {
      button.addEventListener('click', () => switchPage(button.dataset.tab));
    });
    setupListEditors();
    enhanceTextareas();

    const animationSelect = $('#avatar-animation-select');
    if (animationSelect) {
      animationSelect.addEventListener('change', setAnimationPreviewFromSelect);
    }

    const animationPlay = $('#avatar-animation-play');
    if (animationPlay) {
      animationPlay.addEventListener('click', async () => {
        const select = $('#avatar-animation-select');
        const option = select?.selectedOptions?.[0];
        const file = option?.dataset?.file;
        if (!file) return;
        const result = await api.playPetAnimation({ file, name: option.textContent });
        if (result?.ok === false) toast(result.error || '动画播放失败');
      });
    }

    const animationScale = $('#avatar-animation-scale');
    if (animationScale) {
      animationScale.addEventListener('input', () => {
        const value = Math.max(0.6, Math.min(1.2, Number(animationScale.value) || 1));
        setText('#avatar-animation-scale-value', `${Math.round(value * 100)}%`);
        queueAnimationScale(value);
      });
    }

    document.addEventListener('contextmenu', (event) => {
      const modal = $('#log-modal');
      if (modal && !modal.hidden) {
        event.preventDefault();
        closeLogModal();
        return;
      }
      if (document.querySelector('.menu.open')) {
        event.preventDefault();
        closeMenus();
        return;
      }
      // 没有弹窗/菜单时，右键不再关闭面板。
      // 保留系统默认右键行为（输入框复制/粘贴等）。
    });
    api.on('menu:action', (action) => handleMenuAction(action));

    $$('.menu-trigger').forEach((trigger) => {
      trigger.addEventListener('click', (event) => {
        event.stopPropagation();
        const menu = trigger.closest('.menu');
        const wasOpen = menu?.classList.contains('open');
        closeMenus();
        if (menu && !wasOpen) menu.classList.add('open');
      });
      trigger.addEventListener('mouseenter', () => {
        if (!document.querySelector('.menu.open')) return;
        const menu = trigger.closest('.menu');
        closeMenus();
        menu?.classList.add('open');
      });
    });
    $$('[data-menu-action]').forEach((item) => {
      item.addEventListener('click', (event) => {
        event.stopPropagation();
        closeMenus();
        handleMenuAction(item.dataset.menuAction);
      });
    });
    document.addEventListener('click', (event) => {
      if (!event.target.closest('#menubar')) closeMenus();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if ($('#log-modal') && !$('#log-modal').hidden) {
          closeLogModal();
          return;
        }
        closeMenus();
        api.closePanel();
        return;
      }
      if (!event.ctrlKey && !event.metaKey) return;
      if (event.key === ',' && !event.shiftKey) { event.preventDefault(); openSettingsSection('llm'); }
      if (event.shiftKey && event.key.toLowerCase() === 'd') { event.preventDefault(); handleMenuAction('data_dir'); }
    });

    $('#btn-min').addEventListener('click', () => api.panelControl('minimize'));
    $('#btn-max').addEventListener('click', () => api.panelControl('maximize'));
    $('#btn-close').addEventListener('click', () => api.closePanel());

    const logModal = $('#log-modal');
    if (logModal) {
      logModal.addEventListener('click', (event) => {
        if (event.target === logModal) closeLogModal();
      });
    }
    const logModalClose = $('#log-modal-close');
    if (logModalClose) logModalClose.addEventListener('click', closeLogModal);
    $$('#log-modal-tabs button').forEach((button) => {
      button.addEventListener('click', () => {
        logModalTab = button.dataset.logTab;
        renderLogModal();
      });
    });

    $('#clear-chat').addEventListener('click', async () => {
      if (!window.confirm('清空全部聊天记录？长期记忆不会被删除。')) return;
      const result = await api.action('clear_chat');
      if (!result?.ok) {
        toast(result?.error || '清空失败');
        return;
      }
      closeLogModal();
      applyState(await api.getState());
      toast('日志已清空');
    });

    document.addEventListener('click', (event) => {
      const openEl = event.target.closest('[data-open-url]');
      if (openEl) {
        event.preventDefault();
        api.openExternal(openEl.dataset.openUrl)
          .then((result) => {
            if (result?.ok === false) toast(result.error || '无法打开官网');
          })
          .catch((error) => toast(error.message || '无法打开官网'));
        return;
      }
      const actionEl = event.target.closest('[data-action]');
      if (actionEl) {
        const payload = {};
        if (actionEl.dataset.hours) payload.hours = Number(actionEl.dataset.hours);
        runAction(actionEl.dataset.action, payload);
        return;
      }
      const modelEl = event.target.closest('[data-model]');
      if (modelEl) {
        runAction('set_model', { preset: modelEl.dataset.model });
        return;
      }
    });

    const resetExpression = $('#reset-expression');
    if (resetExpression) {
      resetExpression.addEventListener('click', async () => {
        document.querySelectorAll('.expression-btn.active').forEach((el) => el.classList.remove('active'));
        try {
          const result = await api.resetExpression();
          if (result?.ok === false) toast(result.error || '重置失败');
        } catch (error) {
          toast(error.message || '重置失败');
        }
      });
    }

    $('#calendar-prev').addEventListener('click', () => {
      calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1);
      renderCalendar();
    });
    $('#calendar-next').addEventListener('click', () => {
      calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1);
      renderCalendar();
    });
    $('#calendar-today').addEventListener('click', () => {
      const now = new Date();
      calendarMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      selectedCalendarDate = dayKeyOf(now.getTime());
      renderCalendar();
    });
    $('#todo-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const input = $('#todo-input');
      const text = input.value.trim();
      if (!text) return;
      await todoAction('todo_add', { date: selectedCalendarDate, text });
      input.value = '';
      input.focus();
    });

    const desktopFolderCreate = $('#desktop-folder-create');
    const desktopFolderName = $('#desktop-folder-name');
    async function createDesktopFolder() {
      const name = desktopFolderName?.value.trim();
      if (!name) {
        toast('请输入文件夹名称');
        return;
      }
      if (desktopFolderCreate) desktopFolderCreate.disabled = true;
      try {
        const result = await api.createDesktopFolder(name);
        if (result?.ok) {
          if (desktopFolderName) desktopFolderName.value = '';
          setText('#desktop-folder-status', `已创建：${result.path}`);
          toast('桌面文件夹已创建');
        } else {
          setText('#desktop-folder-status', result?.error || '创建失败');
          toast(result?.error || '创建失败', 6000);
        }
      } catch (error) {
        setText('#desktop-folder-status', error.message || '创建失败');
        toast(error.message || '创建失败', 6000);
      } finally {
        if (desktopFolderCreate) desktopFolderCreate.disabled = false;
      }
    }
    if (desktopFolderCreate) desktopFolderCreate.addEventListener('click', createDesktopFolder);
    if (desktopFolderName) {
      desktopFolderName.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          createDesktopFolder();
        }
      });
    }

    $('#memory-add-btn').addEventListener('click', async () => {
      const text = $('#memory-input').value.trim();
      if (!text) return;
      const result = await api.action('remember', {
        type: $('#memory-type').value,
        text,
        importance: 3
      });
      if (result?.ok) {
        $('#memory-input').value = '';
        toast('记住了');
        applyState(await api.getState());
      } else {
        toast(result?.error || '没有记住');
      }
    });

    const toolsRefresh = $('#tools-refresh');
    if (toolsRefresh) toolsRefresh.addEventListener('click', () => loadTools());

    const runLoopControl = async (action, fallback) => {
      const result = await api.loopControl(action);
      if (result?.state) renderLoopState(result.state);
      if (result?.ok === false) toast(result.error || fallback);
    };
    const loopQuiet2h = $('#loop-quiet2h');
    if (loopQuiet2h) loopQuiet2h.addEventListener('click', () => runLoopControl('quiet2h', '安静操作失败'));
    const loopQuietToday = $('#loop-quietToday');
    if (loopQuietToday) loopQuietToday.addEventListener('click', () => runLoopControl('quietToday', '安静操作失败'));
    const loopResumeProactive = $('#loop-resumeProactive');
    if (loopResumeProactive) loopResumeProactive.addEventListener('click', () => runLoopControl('resumeProactive', '恢复操作失败'));

    const loopPause = $('#loop-pause');
    if (loopPause) {
      loopPause.addEventListener('click', async () => {
        const action = loopState?.paused ? 'resume' : 'pause';
        const result = await api.loopControl(action);
        if (result?.state) renderLoopState(result.state);
        if (result?.ok === false) toast(result.error || '循环操作失败');
      });
    }
    const loopStep = $('#loop-step');
    if (loopStep) {
      loopStep.addEventListener('click', async () => {
        const result = await api.loopControl('step');
        if (result?.state) renderLoopState(result.state);
        if (result?.ok === false) toast(result.error || '单步失败');
      });
    }
    const loopForce = $('#loop-force');
    if (loopForce) {
      loopForce.addEventListener('click', async () => {
        const result = await api.loopControl('force');
        if (result?.state) renderLoopState(result.state);
        if (result?.ok === false) toast(result.error || '立即思考失败');
      });
    }

    $('#settings-form').addEventListener('input', scheduleSettingsSave);
    const modelsForm = $('#models-form');
    if (modelsForm) {
      modelsForm.addEventListener('input', scheduleSettingsSave);
      modelsForm.addEventListener('change', scheduleSettingsSave);
      modelsForm.addEventListener('submit', (event) => event.preventDefault());
    }
    const refreshBalances = $('#refresh-model-balances');
    if (refreshBalances) refreshBalances.addEventListener('click', () => refreshModelBalances());
    $('#settings-form').addEventListener('change', scheduleSettingsSave);
    [
      '#persona-name',
      '#persona-style',
      '#persona-likes',
      '#persona-dislikes',
      '#persona-boundaries',
      '#persona-existence',
      '#persona-inner-life',
      '#persona-desires',
      '#persona-fears',
      '#persona-autonomy',
      '#persona-system-prompt'
    ].forEach((selector) => {
      const el = $(selector);
      if (el) el.addEventListener('input', schedulePersonaSave);
    });
    $$('.persona-view-tab').forEach((button) => {
      button.addEventListener('click', () => setPersonaView(button.dataset.personaView));
    });
    const personaPreviewRefresh = $('#persona-preview-refresh');
    if (personaPreviewRefresh) personaPreviewRefresh.addEventListener('click', () => refreshPersonaPreview(true));
    $$('.bigfive-range').forEach((input) => {
      updateBigFiveRange(input);
      input.addEventListener('input', () => {
        updateBigFiveRange(input);
        schedulePersonaSave();
      });
    });
    const lorebookList = $('#persona-lorebook-list');
    if (lorebookList) lorebookList.addEventListener('input', schedulePersonaSave);
    const addLorebook = $('#persona-lorebook-add');
    if (addLorebook) {
      addLorebook.addEventListener('click', () => {
        const list = $('#persona-lorebook-list');
        if (!list) return;
        const empty = list.querySelector('.lorebook-empty');
        if (empty) empty.remove();
        const row = createLorebookRow();
        list.appendChild(row);
        row.querySelector('.lorebook-keys')?.focus();
        schedulePersonaSave();
      });
    }
    const autonomyInput = $('#persona-autonomy');
    if (autonomyInput) {
      autonomyInput.addEventListener('input', () => {
        setText('#persona-autonomy-value', `${autonomyInput.value}%`);
      });
    }

    const fishVoiceAdd = $('#tts-fish-voice-add');
    if (fishVoiceAdd) fishVoiceAdd.addEventListener('click', addFishVoice);
    ['#tts-fish-voice-id', '#tts-fish-voice-name'].forEach((selector) => {
      const input = $(selector);
      if (!input) return;
      input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        addFishVoice();
      });
    });

    const testTtsButton = $('#test-tts');
    if (testTtsButton) {
      testTtsButton.addEventListener('click', async () => {
        const saved = await saveSettings(false);
        if (!saved) return;
        testTtsButton.disabled = true;
        try {
          const result = await api.testVoice();
          if (!result?.ok) toast(result?.error || '语音测试失败', 6500);
        } catch (error) {
          toast(error.message || '语音测试失败', 6500);
        } finally {
          testTtsButton.disabled = false;
        }
      });
    }

    $('#test-llm').addEventListener('click', async () => {
      const saved = await saveSettings(false);
      if (saved) runAction('test_llm');
    });

    $$('[data-jump]').forEach((button) => {
      button.addEventListener('click', () => switchPage(button.dataset.jump));
    });
    $$('#settings-nav button').forEach((button) => {
      button.addEventListener('click', () => selectSettingsSection(button.dataset.settingsSection));
    });


    $('#clear-key').addEventListener('click', async () => {
      if (!window.confirm('清除已保存的 API Key？')) return;
      const result = await api.updateSettings({ llm: { apiKey: null } });
      if (result?.ok) {
        state = result.state;
        toast('密钥已清除');
        fillSettings();
      }
    });


    api.on('state', (next) => applyState(next));
    api.on('loop:state', (next) => renderLoopState(next));
    api.on('loop:event', (event) => {
      if (!event) return;
      loopEvents = [...loopEvents, event].slice(-120);
      if (currentTab === 'loop') renderLoopTimeline();
    });
    api.on('message', (message) => {
      if (!message) return;
      pushMessage(message);
      if (message.role === 'assistant') setTyping(false);
    });
    api.on('stream', (payload) => {
      if (!payload || payload.role !== 'assistant') return;
      if (payload.reset || payload.done) {
        if (streamPreview) {
          streamPreview = null;
          if (streamRenderTimer) {
            clearTimeout(streamRenderTimer);
            streamRenderTimer = null;
          }
          if (currentTab === 'log') renderLog();
        }
        return;
      }
      const text = String(payload.text || '').trim();
      if (!text) return;
      streamPreview = {
        id: payload.id || 'stream',
        role: 'assistant',
        text,
        ts: streamPreview?.ts || Date.now(),
        meta: { streaming: true }
      };
      scheduleStreamRender();
    });
    api.on('typing', (value) => {
      setTyping(value);
      if (!value && streamPreview) {
        streamPreview = null;
        if (streamRenderTimer) {
          clearTimeout(streamRenderTimer);
          streamRenderTimer = null;
        }
        if (currentTab === 'log') renderLog();
      }
    });
    api.on('notice', (notice) => {
      if (notice?.level === 'error' && streamPreview) {
        streamPreview = null;
        renderLog();
      }
      if (notice?.text) toast(notice.text, notice.level === 'error' ? 6500 : 3600);
    });

    api.getVersion().then((version) => setText('#version', `v${version}`)).catch(() => {});
  }

  async function init() {
    bind();
    if (!api) return;
    try {
      const initial = await api.getState();
      applyState(initial);
      switchPage('home');
      renderLog();
    } catch (error) {
      toast(`无法读取状态：${error.message}`, 6000);
    }
  }

  init();
})();
