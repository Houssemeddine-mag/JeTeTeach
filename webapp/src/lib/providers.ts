import { ChatMessage, ChatOptions, ModelConfig } from '../types';

function messagesToPlain(messages: ChatMessage[]): string {
  return messages.map((m) => `${m.role.toUpperCase()}:\n${m.content}`).join('\n\n');
}

/** Free models can stall; a request that gets no answer in time is abandoned so the caller can retry it. */
const REQUEST_TIMEOUT_MS = 120000;

async function request(url: string, init: RequestInit, label: string, timeoutMs = REQUEST_TIMEOUT_MS): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let raw: string;
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    raw = await res.text();
    if (!res.ok) {
      let data: any;
      try { data = JSON.parse(raw); } catch { data = null; }
      throw new Error(`${label}: ${data?.error?.message || data?.message || raw.slice(0, 240)}`);
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw new Error(`${label}: request timed out after ${Math.round(timeoutMs / 1000)} s`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
  let data: any;
  try { data = JSON.parse(raw); } catch { throw new Error(`${label}: non-JSON response (${raw.slice(0, 160)})`); }
  return data;
}

async function gemini(messages: ChatMessage[], config: ModelConfig, opts: ChatOptions): Promise<string> {
  if (!config.apiKey?.trim()) throw new Error('Gemini API key is missing. Open Settings and paste your free Google AI Studio key.');
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const contents = messages.filter((m) => m.role !== 'system').map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }],
  }));
  const generationConfig: Record<string, unknown> = {
    temperature: opts.temperature ?? 0.4,
    maxOutputTokens: opts.maxTokens ?? 2048,
    ...(opts.jsonMode ? { responseMimeType: 'application/json' } : {}),
  };
  const data = await request(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.apiKey || '' },
      body: JSON.stringify({
        contents,
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        generationConfig,
      }),
    },
    'Gemini',
  );
  return (data.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
}

async function openAICompatible(messages: ChatMessage[], config: ModelConfig, opts: ChatOptions): Promise<string> {
  if (!config.apiKey?.trim()) throw new Error('OpenRouter API key is missing. Open Settings and paste your free key.');
  if (config.provider === 'openrouter' && !config.apiKey.trim().startsWith('sk-or-')) {
    throw new Error('This is not an OpenRouter key. OpenRouter keys start with "sk-or-" (create one at openrouter.ai/keys). Google keys only work with Gemini.');
  }
  if (/embed/i.test(config.model || '')) {
    throw new Error(`${config.model} is an embedding model and cannot write course text. Choose a chat model in Settings, for example openrouter/free.`);
  }
  let base = config.baseUrl || 'https://openrouter.ai/api/v1';
  if (config.provider === 'openrouter') base = 'https://openrouter.ai/api/v1';
  base = base.replace(/\/$/, '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.apiKey || ''}`,
  };
  if (config.provider === 'openrouter') {
    headers['HTTP-Referer'] = location.origin;
    headers['X-Title'] = 'JeTeTeach AI';
  }
  const body: Record<string, unknown> = {
    model: config.model,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    temperature: opts.temperature ?? 0.4,
    max_tokens: opts.maxTokens ?? 2048,
  };
  if (opts.jsonMode) body.response_format = { type: 'json_object' };
  const url = base.includes('/chat/completions') ? base : `${base}/chat/completions`;
  const data = await request(url, { method: 'POST', headers, body: JSON.stringify(body) }, config.provider, opts.timeoutMs);
  return data.choices?.[0]?.message?.content ?? '';
}

async function huggingFace(messages: ChatMessage[], config: ModelConfig, opts: ChatOptions): Promise<string> {
  if (!config.apiKey?.trim()) throw new Error('Hugging Face token is missing. Open Settings.');
  const body: Record<string, unknown> = {
    model: config.model,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    temperature: opts.temperature ?? 0.4,
    max_tokens: opts.maxTokens ?? 2048,
  };
  if (opts.jsonMode) body.response_format = { type: 'json_object' };
  const data = await request('https://router.huggingface.co/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey || ''}` },
    body: JSON.stringify(body),
  }, 'Hugging Face');
  return data.choices?.[0]?.message?.content ?? '';
}

async function ollama(messages: ChatMessage[], config: ModelConfig, opts: ChatOptions): Promise<string> {
  const base = (config.baseUrl || 'http://localhost:11434').replace(/\/$/, '');
  const data = await request(`${base}/api/chat`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: config.model, messages, stream: false, options: { temperature: opts.temperature ?? 0.4 } }),
  }, 'Ollama');
  return data?.message?.content ?? '';
}

/** Direct, key-based model call from the browser. No backend, no storage. */
export async function chat(messages: ChatMessage[], config: ModelConfig, opts: ChatOptions = {}): Promise<string> {
  switch (config.provider) {
    case 'gemini': return gemini(messages, config, opts);
    case 'openrouter': return openAICompatible(messages, config, opts);
    case 'huggingface': return huggingFace(messages, config, opts);
    case 'ollama': return ollama(messages, config, opts);
    case 'openai':
    case 'anthropic':
    case 'opencode': return openAICompatible(messages, config, opts);
    default: throw new Error(`Unknown provider: ${config.provider}`);
  }
}

/** Preflight check used by the Settings "Test key" button. */
export async function testModel(config: ModelConfig): Promise<{ ok: boolean; message: string }> {
  try {
    const text = await chat([{ role: 'user', content: 'Reply with exactly: OK' }], config, { temperature: 0, maxTokens: 16 });
    return { ok: true, message: `Connected to ${config.model}. Reply: ${text.trim().slice(0, 40) || '(empty)'}` };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}

export { messagesToPlain };
