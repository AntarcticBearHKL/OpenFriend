'use strict';

function endpoint(baseUrl) {
  const base = String(baseUrl || 'http://127.0.0.1:11434/v1').replace(/\/+$/, '');
  return /\/chat\/completions$/i.test(base) ? base : `${base}/chat/completions`;
}

async function analyzeImage({ imageBuffer, baseUrl, apiKey, model, prompt, timeoutMs = 45000 }) {
  if (!imageBuffer) throw new Error('没有屏幕图像');
  if (!model) throw new Error('还没有配置视觉模型');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const promptText = prompt || '你在看用户的屏幕。屏幕角落里的透明动画桌宠是你自己，不是别人的立绘、素材或第三方内容；不要点评、强调或把自己当成屏幕重点，除非用户正在直接和你互动。用 1 到 2 句中文描述用户正在做什么，以及屏幕上真正值得注意的内容。不要逐字朗读所有文字。';
  const request = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: {
      model,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: promptText },
            {
              type: 'image_url',
              image_url: {
                url: `[screenshot/png base64 omitted; ${imageBuffer.length} bytes]`
              }
            }
          ]
        }
      ],
      max_tokens: 900,
      temperature: 0.4
    }
  };
  try {
    const response = await fetch(endpoint(baseUrl), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: promptText },
              {
                type: 'image_url',
                image_url: { url: `data:image/png;base64,${imageBuffer.toString('base64')}` }
              }
            ]
          }
        ],
        max_tokens: 900,
        temperature: 0.4
      }),
      signal: controller.signal
    });
    const text = await response.text();
    if (!response.ok) {
      const error = new Error(`视觉模型失败 (${response.status}) ${text.slice(0, 160)}`);
      error.status = response.status;
      error.request = request;
      error.body = text.slice(0, 600);
      throw error;
    }
    const data = JSON.parse(text);
    const message = data?.choices?.[0]?.message || {};
    const content = message.content;
    if (!content) throw new Error('视觉模型返回了空内容');
    const usage = data?.usage || null;
    return {
      text: String(content).trim(),
      usage: usage ? {
        promptTokens: Number(usage.prompt_tokens) || 0,
        completionTokens: Number(usage.completion_tokens) || 0,
        totalTokens: Number(usage.total_tokens) || 0,
        cachedTokens: Number(usage.prompt_tokens_details?.cached_tokens) || 0
      } : null,
      model: data?.model || model,
      request,
      response: data
    };
  } catch (error) {
    if (!error.request) error.request = request;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { analyzeImage, endpoint };
