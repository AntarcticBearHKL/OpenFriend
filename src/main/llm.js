'use strict';

const { isDeepSeek } = require('./deepseek');

const DEEPSEEK_BASE_URL = 'https://api.deepseek.com/v1';
const DEEPSEEK_MODEL = 'deepseek-flash';

class LLMError extends Error {
  constructor(message, status = 0, body = '') {
    super(message);
    this.name = 'LLMError';
    this.status = status;
    this.body = body;
  }
}

class LLMClient {
  constructor(getConfig) {
    this.getConfig = typeof getConfig === 'function' ? getConfig : () => getConfig;
    this.lastUsage = null;
    this.lastModel = null;
  }

  config() {
    const cfg = this.getConfig() || {};
    return {
      enabled: true,
      baseUrl: DEEPSEEK_BASE_URL,
      apiKey: String(cfg.apiKey || '').trim(),
      model: DEEPSEEK_MODEL,
      temperature: Number.isFinite(Number(cfg.temperature)) ? Number(cfg.temperature) : 0.9,
      maxTokens: Number.isFinite(Number(cfg.maxTokens)) ? Number(cfg.maxTokens) : 900
    };
  }

  endpoint() {
    const { baseUrl } = this.config();
    if (!baseUrl) return '';
    if (/\/chat\/completions\/?$/.test(baseUrl)) return baseUrl;
    return `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  }

  isConfigured() {
    const cfg = this.config();
    return Boolean(cfg.apiKey && isDeepSeek(cfg.baseUrl));
  }

  async chat(messages, options = {}) {
    const cfg = this.config();
    if (!cfg.apiKey) throw new LLMError('还没有配置 DeepSeek API Key');
    if (!isDeepSeek(cfg.baseUrl)) throw new LLMError('当前项目只允许 DeepSeek API');
    if (!cfg.model) throw new LLMError('还没有配置模型名');
    if (!/^deepseek-/i.test(cfg.model)) throw new LLMError('当前项目只允许 DeepSeek 模型');

    const endpoint = this.endpoint();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 75000);

    const body = {
      model: cfg.model,
      messages,
      temperature: options.temperature ?? cfg.temperature,
      max_tokens: options.maxTokens ?? cfg.maxTokens,
      stream: false
    };
    if (options.json) body.response_format = { type: 'json_object' };

    const headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;

    const attempt = async (payload) => {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        const error = new LLMError(`LLM 请求失败 (${response.status})`, response.status, text.slice(0, 600));
        error.retryWithoutJson = response.status === 400 && Boolean(payload.response_format);
        throw error;
      }
      return response.json();
    };

    try {
      let data;
      try {
        data = await attempt(body);
      } catch (error) {
        if (error.retryWithoutJson) {
          const fallback = { ...body };
          delete fallback.response_format;
          data = await attempt(fallback);
        } else {
          throw error;
        }
      }

      const content =
        data?.choices?.[0]?.message?.content ??
        data?.choices?.[0]?.text ??
        data?.message?.content ??
        '';
      this.lastUsage = data?.usage || null;
      this.lastModel = data?.model || cfg.model;
      if (!content) throw new LLMError('LLM 返回了空内容');
      return String(content);
    } catch (error) {
      if (error.name === 'AbortError') throw new LLMError('LLM 请求超时');
      if (error instanceof LLMError) throw error;
      throw new LLMError(error.message || 'LLM 请求失败');
    } finally {
      clearTimeout(timeout);
    }
  }

  async chatWithTools(messages, tools, options = {}) {
    const cfg = this.config();
    if (!cfg.apiKey) throw new LLMError('还没有配置 DeepSeek API Key');
    if (!isDeepSeek(cfg.baseUrl)) throw new LLMError('当前项目只允许 DeepSeek API');
    if (!cfg.model) throw new LLMError('还没有配置模型名');
    if (!/^deepseek-/i.test(cfg.model)) throw new LLMError('当前项目只允许 DeepSeek 模型');

    const endpoint = this.endpoint();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 90000);
    const requestBody = {
      model: cfg.model,
      messages,
      temperature: options.temperature ?? cfg.temperature,
      max_tokens: options.maxTokens ?? cfg.maxTokens,
      stream: false
    };
    if (Array.isArray(tools) && tools.length) {
      requestBody.tools = tools;
      requestBody.tool_choice = options.toolChoice || 'auto';
    }
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`
    };
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(requestBody),
        signal: controller.signal
      });
      const text = await response.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }
      if (!response.ok) {
        const detail = data?.error?.message || data?.message || text.slice(0, 600);
        throw new LLMError(`LLM 请求失败 (${response.status})`, response.status, detail);
      }
      if (!data) throw new LLMError('LLM 返回了非 JSON 内容');
      const message = data?.choices?.[0]?.message || {};
      const content = message.content ?? data?.choices?.[0]?.text ?? '';
      const toolCalls = Array.isArray(message.tool_calls)
        ? message.tool_calls.map((call) => ({
          id: call.id || '',
          type: call.type || 'function',
          function: {
            name: call.function?.name || '',
            arguments: call.function?.arguments || ''
          }
        }))
        : [];
      this.lastUsage = data?.usage || null;
      this.lastModel = data?.model || cfg.model;
      if (!String(content).trim() && !toolCalls.length) {
        throw new LLMError('LLM 没有返回内容或工具调用');
      }
      return {
        content: String(content || ''),
        message,
        toolCalls,
        request: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: requestBody
        },
        response: {
          status: 200,
          model: this.lastModel,
          content: String(content || ''),
          parsed: null,
          toolCalls
        },
        usage: this.lastUsage
      };
    } catch (error) {
      if (error.name === 'AbortError') throw new LLMError('LLM 请求超时');
      if (error instanceof LLMError) throw error;
      throw new LLMError(error.message || 'LLM 请求失败');
    } finally {
      clearTimeout(timeout);
    }
  }

  async chatStream(messages, options = {}) {
    const cfg = this.config();
    if (!cfg.apiKey) throw new LLMError('还没有配置 DeepSeek API Key');
    if (!isDeepSeek(cfg.baseUrl)) throw new LLMError('当前项目只允许 DeepSeek API');
    if (!cfg.model) throw new LLMError('还没有配置模型名');
    if (!/^deepseek-/i.test(cfg.model)) throw new LLMError('当前项目只允许 DeepSeek 模型');

    const endpoint = this.endpoint();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 90000);
    this.lastUsage = null;
    this.lastModel = null;

    const body = {
      model: cfg.model,
      messages,
      temperature: options.temperature ?? cfg.temperature,
      max_tokens: options.maxTokens ?? cfg.maxTokens,
      stream: true,
      stream_options: { include_usage: true }
    };
    if (options.json) body.response_format = { type: 'json_object' };

    const headers = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream'
    };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;

    const readEventStream = async (response) => {
      if (!response.body) throw new LLMError('LLM 流式响应没有内容');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let content = '';
      let usage = null;
      let model = cfg.model;

      const processLine = (line) => {
        const value = line.trim();
        if (!value || value.startsWith(':')) return;
        if (!value.startsWith('data:')) return;
        const dataText = value.slice(5).trim();
        if (!dataText || dataText === '[DONE]') return;
        let data;
        try {
          data = JSON.parse(dataText);
        } catch {
          return;
        }
        if (data.usage) usage = data.usage;
        if (data.model) model = data.model;
        const choice = data.choices?.[0];
        const delta = choice?.delta?.content ?? choice?.message?.content ?? '';
        if (delta) {
          content += delta;
          if (typeof options.onDelta === 'function') options.onDelta(delta, content);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const newlineChar = String.fromCharCode(10);
        const crChar = String.fromCharCode(13);
        let newline = buffer.indexOf(newlineChar);
        while (newline >= 0) {
          let lineText = buffer.slice(0, newline);
          if (lineText.endsWith(crChar)) lineText = lineText.slice(0, -1);
          buffer = buffer.slice(newline + 1);
          processLine(lineText);
          newline = buffer.indexOf(newlineChar);
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) processLine(buffer);

      this.lastUsage = usage;
      this.lastModel = model;
      return content;
    };

    const attempt = async (payload) => {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        const error = new LLMError(`LLM 请求失败 (${response.status})`, response.status, text.slice(0, 600));
        error.retryWithoutJson = response.status === 400 && Boolean(payload.response_format);
        throw error;
      }

      const contentType = response.headers.get('content-type') || '';
      if (!/text\/event-stream/i.test(contentType)) {
        // Some proxies buffer the response and return a normal JSON object.
        const data = await response.json();
        const content =
          data?.choices?.[0]?.message?.content ??
          data?.choices?.[0]?.text ??
          data?.message?.content ??
          '';
        this.lastUsage = data?.usage || null;
        this.lastModel = data?.model || cfg.model;
        if (content && typeof options.onDelta === 'function') options.onDelta(String(content), String(content));
        return String(content);
      }
      return readEventStream(response);
    };

    try {
      let content;
      try {
        content = await attempt(body);
      } catch (error) {
        if (error.retryWithoutJson) {
          const fallback = { ...body };
          delete fallback.response_format;
          content = await attempt(fallback);
        } else {
          throw error;
        }
      }
      if (!content) throw new LLMError('LLM 返回了空内容');
      return String(content);
    } catch (error) {
      if (error.name === 'AbortError') throw new LLMError('LLM 请求超时');
      if (error instanceof LLMError) throw error;
      throw new LLMError(error.message || 'LLM 请求失败');
    } finally {
      clearTimeout(timeout);
    }
  }

  async test() {
    const content = await this.chat(
      [
        { role: 'system', content: '只回复一个词。' },
        { role: 'user', content: '回复 ok' }
      ],
      { maxTokens: 12, temperature: 0, timeoutMs: 25000 }
    );
    return content.trim().slice(0, 80);
  }
}

module.exports = { LLMClient, LLMError };
