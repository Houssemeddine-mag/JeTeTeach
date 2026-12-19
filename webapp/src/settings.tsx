import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { ModelConfig, ProviderId, SearchConfig } from './types';

/** Google AI Studio free tier — free input & output tokens, with per-project rate limits. */
export const FREE_GEMINI_CHAT = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite — recommended ⭐', note: 'Free tier with the highest practical quota (~15 req/min, 500 req/day). Best for a full course.' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite', note: 'Also free, similar limits to 3.5 Flash-Lite.' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash — smarter', note: 'Free but tighter limits (~5 req/min, 20 req/day). Good for short courses.' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen — strongest', note: 'Free tier, but very low daily quota. Use for one-off hard topics.' },
];
/** The "file understanding" step uses a chat model to write a course brief. */
export const FREE_GEMINI_EMBED = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite — free ⭐', note: 'Reads your material once and writes a course brief used by every lesson.' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash — deeper read', note: 'Stronger brief, lower free daily quota.' },
];

/** OpenRouter free variants (:free) — open-source models, $0 per token, 20 req/min & 50 req/day. */
export const FREE_OR_CHAT = [
  { id: 'openrouter/free', label: 'openrouter/free — auto free ⭐', note: 'Automatically routes to any available free model. Best default on a free account.' },
  { id: 'google/gemma-4-26b-a4b-it:free', label: 'Gemma 4 26B (open)', note: 'Free open-weight model, strong instruction following.' },
  { id: 'nvidia/nemotron-3.5-lightning:free', label: 'Nemotron 3.5 Lightning (open)', note: 'Free, very fast, 1M context.' },
  { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', label: 'Nemotron 3 Ultra (open)', note: 'Free and powerful, slower.' },
];
export const FREE_OR_EMBED = [
  { id: 'openrouter/free', label: 'openrouter/free — same free model ⭐', note: 'Reads your material once and writes the course brief. No embedding API needed.' },
  { id: 'google/gemma-4-26b-a4b-it:free', label: 'Gemma 4 26B (open)', note: 'Free open model for the course brief.' },
  { id: 'nvidia/nemotron-3.5-lightning:free', label: 'Nemotron Lightning (open)', note: 'Fast free model for the course brief.' },
];

export const PROVIDERS: {
  id: ProviderId; label: string; models: string[]; needsKey: boolean; embeddings: boolean; hint: string;
}[] = [
  { id: 'gemini', label: 'Google Gemini — free tier ⭐', models: FREE_GEMINI_CHAT.map((m) => m.id), needsKey: true, embeddings: true, hint: 'Free API key from Google AI Studio. One key for chat + reading your files.' },
  { id: 'openrouter', label: 'OpenRouter — free models', models: FREE_OR_CHAT.map((m) => m.id), needsKey: true, embeddings: true, hint: 'Uses openrouter/free ($0). Key starts with sk-or-. 50 req/day on a free account.' },
  { id: 'huggingface', label: 'Hugging Face (paid since 2026)', models: ['Qwen/Qwen3.5-9B', 'deepseek-ai/DeepSeek-V4-Flash'], needsKey: true, embeddings: true, hint: 'HF retired its free credit in 2026 — this now requires credits.' },
  { id: 'openai', label: 'OpenAI', models: ['gpt-4o-mini', 'gpt-4o'], needsKey: true, embeddings: true, hint: 'Paid.' },
  { id: 'anthropic', label: 'Anthropic Claude', models: ['claude-3-5-haiku-latest'], needsKey: true, embeddings: false, hint: 'Paid, chat only.' },
  { id: 'opencode', label: 'OpenCode server', models: ['anthropic/claude-3-5-sonnet'], needsKey: false, embeddings: false, hint: 'Local server / compatible gateway.' },
  { id: 'ollama', label: 'Ollama (local, free)', models: ['llama3.2', 'qwen2.5'], needsKey: false, embeddings: true, hint: 'Free on your own hardware; unreachable from hosted functions unless tunnelled.' },
];

const DEFAULT_CHAT: ModelConfig = { provider: 'openrouter', model: FREE_OR_CHAT[0].id, apiKey: '', baseUrl: '' };
const DEFAULT_EMBED: ModelConfig = { provider: 'openrouter', model: FREE_OR_EMBED[0].id, apiKey: '', baseUrl: '' };
const DEFAULT_SEARCH: SearchConfig = { provider: 'none', apiKey: '' };
const STORAGE_KEY = 'jeteeteach.settings.v3';

interface SettingsValue {
  chat: ModelConfig;
  embedding: ModelConfig;
  search: SearchConfig;
  remember: boolean;
  setChat: (c: ModelConfig) => void;
  setEmbedding: (c: ModelConfig) => void;
  setSearch: (s: SearchConfig) => void;
  setRemember: (v: boolean) => void;
  ready: boolean;
  reason: string;
}

const SettingsContext = createContext<SettingsValue | null>(null);

/** Saved settings may hold an embedding model (a stale value); chat calls need a chat model. */
function sanitize(base: ModelConfig, saved?: Partial<ModelConfig>): ModelConfig {
  const merged = { ...base, ...saved };
  if (/embed/i.test(merged.model || '')) merged.model = base.model;
  return merged;
}

function load(): { chat: ModelConfig; embedding: ModelConfig; search: SearchConfig; remember: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        chat: sanitize(DEFAULT_CHAT, p.chat),
        embedding: sanitize(DEFAULT_EMBED, p.embedding),
        search: { ...DEFAULT_SEARCH, ...p.search },
        remember: true,
      };
    }
  } catch { /* ignore corrupt settings */ }
  return { chat: DEFAULT_CHAT, embedding: DEFAULT_EMBED, search: DEFAULT_SEARCH, remember: false };
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const initial = useMemo(load, []);
  const [chat, setChat] = useState<ModelConfig>(initial.chat);
  const [embedding, setEmbedding] = useState<ModelConfig>(initial.embedding);
  const [search, setSearch] = useState<SearchConfig>(initial.search);
  const [remember, setRemember] = useState(initial.remember);

  useEffect(() => {
    if (remember) localStorage.setItem(STORAGE_KEY, JSON.stringify({ chat, embedding, search }));
    else localStorage.removeItem(STORAGE_KEY);
  }, [remember, chat, embedding, search]);

  const readyState = useMemo(() => {
    const check = (c: ModelConfig) => {
      const p = PROVIDERS.find((x) => x.id === c.provider);
      if (!p || !c.model) return false;
      if (p.needsKey && !c.apiKey?.trim()) return false;
      if (['opencode', 'ollama'].includes(c.provider) && !c.baseUrl?.trim()) return false;
      return true;
    };
    if (!check(chat)) return { ready: false, reason: 'Paste one free API key (Google AI Studio or OpenRouter) to get started.' };
    if (!check(embedding)) return { ready: false, reason: 'Your free embeddings provider needs the same key.' };
    return { ready: true, reason: '' };
  }, [chat, embedding]);

  return (
    <SettingsContext.Provider value={{
      chat, embedding, search, remember,
      setChat, setEmbedding, setSearch, setRemember,
      ready: readyState.ready, reason: readyState.reason,
    }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider');
  return ctx;
}

export function providerLabel(id: ProviderId) {
  return PROVIDERS.find((p) => p.id === id)?.label || id;
}
