import { useState } from 'react';
import { testModel } from '../lib/providers';
import { ModelConfig, ProviderId } from '../types';
import {
  FREE_GEMINI_CHAT, FREE_GEMINI_EMBED, FREE_OR_CHAT, FREE_OR_EMBED, PROVIDERS, useSettings,
} from '../settings';

type FreeMode = 'gemini' | 'openrouter';

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const { chat, embedding, search, remember, setChat, setEmbedding, setSearch, setRemember } = useSettings();
  const [testResult, setTestResult] = useState('');
  const mode: FreeMode = chat.provider === 'openrouter' ? 'openrouter' : 'gemini';
  const isOr = mode === 'openrouter';
  const chatModels = isOr ? FREE_OR_CHAT : FREE_GEMINI_CHAT;
  const embedModels = isOr ? FREE_OR_EMBED : FREE_GEMINI_EMBED;
  const key = chat.apiKey || '';

  const applyPreset = (next: FreeMode) => {
    const same = (next === 'openrouter') === isOr;
    const k = same ? key : '';
    setChat({ provider: next, model: (next === 'openrouter' ? FREE_OR_CHAT : FREE_GEMINI_CHAT)[0].id, apiKey: k, baseUrl: '' });
    setEmbedding({ provider: next, model: (next === 'openrouter' ? FREE_OR_EMBED : FREE_GEMINI_EMBED)[0].id, apiKey: k, baseUrl: '' });
  };

  const applyKey = (value: string) => {
    setChat({ ...chat, provider: mode, apiKey: value });
    setEmbedding({ ...embedding, provider: mode, apiKey: value });
  };

  const selectedChat = chatModels.find((m) => m.id === chat.model) || chatModels[0];
  const selectedEmbed = embedModels.find((m) => m.id === embedding.model) || embedModels[0];

  const changeProvider = (setter: (c: ModelConfig) => void, current: ModelConfig, provider: ProviderId) => {
    const p = PROVIDERS.find((x) => x.id === provider)!;
    const defaultModel = provider === 'gemini' && current === embedding ? 'gemini-3.5-flash-lite'
      : provider === 'openai' && current === embedding ? 'text-embedding-3-small'
      : provider === 'ollama' && current === embedding ? 'nomic-embed-text'
      : p.models[0];
    setter({ provider, model: defaultModel, apiKey: '', baseUrl: defaultBase(provider, current === embedding) });
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head"><h2>⚙️ Settings</h2><button className="icon-btn" onClick={onClose}>×</button></div>

        <section className="hf-setup">
          <h3>🆓 Free setup — paste ONE key</h3>
          <p className="muted small">
            Hugging Face ended its free Inference tier in 2026, so we use free alternatives. The same key runs the
            teacher <em>and</em> the file search. No card, no payment.
          </p>

          <div className="preset-switch">
            <button className={!isOr ? 'active' : ''} onClick={() => applyPreset('gemini')}>Google AI Studio ⭐</button>
            <button className={isOr ? 'active' : ''} onClick={() => applyPreset('openrouter')}>OpenRouter (open models)</button>
          </div>

          {!isOr ? (
            <p className="muted small">
              Create a free key at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">aistudio.google.com/apikey</a>.
              Highest free quota (about 15 requests/min and 500/day).
            </p>
          ) : (
            <p className="muted small">
              Create a free key at <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">openrouter.ai/keys</a>.
              Only <code>:free</code> models are selected — $0 per token, capped at 20 requests/min and 50/day.
            </p>
          )}

          <label>{isOr ? 'OpenRouter API key' : 'Google AI Studio API key'}</label>
          <input type="password" value={key} onChange={(e) => { applyKey(e.target.value.trim()); setTestResult(''); }}
            placeholder={isOr ? 'sk-or-…' : 'AIza…'} />
          <button className="btn btn-small" disabled={!key} onClick={async () => {
            setTestResult('Testing…');
            const r = await testModel(chat);
            setTestResult(`${r.ok ? '✅' : '❌'} ${r.message}`);
          }}>Test this key</button>
          {testResult && <p className={testResult.startsWith('✅') ? 'provider-hint' : 'error'}>{testResult}</p>}

          <label>Teaching model</label>
          <select value={selectedChat.id} onChange={(e) => setChat({ ...chat, provider: mode, model: e.target.value, apiKey: key })}>
            {chatModels.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <p className="provider-hint">{selectedChat.note}</p>

          <label>File-understanding model (course brief)</label>
          <select value={selectedEmbed.id} onChange={(e) => setEmbedding({ ...embedding, provider: mode, model: e.target.value, apiKey: key })}>
            {embedModels.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <p className="provider-hint">{selectedEmbed.note}</p>
          {isOr && <p className="warn">Free models are rate-limited. If you hit 429, wait a moment or switch to Google AI Studio.</p>}
        </section>

        <details className="advanced">
          <summary>Advanced: other providers &amp; exercise search</summary>
          <ModelForm title="Chat model" subtitle="Override the free default" config={chat} onChange={setChat} onProvider={(p) => changeProvider(setChat, chat, p)} />
          <ModelForm title="Embeddings provider" subtitle="Override the free default" config={embedding} onChange={setEmbedding} onProvider={(p) => changeProvider(setEmbedding, embedding, p)} isEmbedding />

          <section className="settings-section">
            <h3>Exercise search</h3>
            <p className="muted small">Used only when you have no TDs to imitate. Optional.</p>
            <label>Provider</label>
            <select value={search.provider} onChange={(e) => setSearch({ ...search, provider: e.target.value as any })}>
              <option value="none">Best-effort (Wikipedia, no key needed)</option>
              <option value="serper">Serper (Google)</option>
              <option value="brave">Brave Search</option>
            </select>
            {search.provider !== 'none' && <>
              <label>API key</label>
              <input type="password" placeholder="search API key" value={search.apiKey || ''} onChange={(e) => setSearch({ ...search, apiKey: e.target.value })} />
            </>}
          </section>
        </details>

        <label className="check-row">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span>Remember these keys on this device <em>(only on a trusted machine)</em></span>
        </label>

        <button className="btn btn-primary btn-block" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}

function ModelForm({ title, subtitle, config, onChange, onProvider, isEmbedding }: {
  title: string; subtitle: string; config: ModelConfig;
  onChange: (c: ModelConfig) => void; onProvider: (p: ProviderId) => void; isEmbedding?: boolean;
}) {
  const p = PROVIDERS.find((x) => x.id === config.provider);
  const models = isEmbedding && config.provider === 'gemini' ? FREE_GEMINI_EMBED.map((m) => m.id)
    : isEmbedding && config.provider === 'openai' ? ['text-embedding-3-small', 'text-embedding-3-large']
    : isEmbedding && config.provider === 'ollama' ? ['nomic-embed-text', 'all-minilm']
    : isEmbedding && config.provider === 'openrouter' ? FREE_OR_EMBED.map((m) => m.id)
    : p?.models || [];
  return (
    <section className="settings-section">
      <h3>{title}</h3>
      <p className="muted small">{subtitle}</p>
      <label>Provider</label>
      <select value={config.provider} onChange={(e) => onProvider(e.target.value as ProviderId)}>
        {PROVIDERS.filter((x) => !isEmbedding || x.embeddings).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
      </select>
      <label>Model</label>
      <input list={`models-${title.replace(/\s/g, '')}`} value={config.model} onChange={(e) => onChange({ ...config, model: e.target.value })} placeholder="model id" />
      <datalist id={`models-${title.replace(/\s/g, '')}`}>{models.map((m) => <option key={m} value={m} />)}</datalist>
      {['opencode', 'ollama'].includes(config.provider) && <>
        <label>Base URL {config.provider === 'ollama' && '(default http://localhost:11434)'}</label>
        <input value={config.baseUrl || ''} onChange={(e) => onChange({ ...config, baseUrl: e.target.value })} placeholder={defaultBase(config.provider, isEmbedding)} />
      </>}
      {p?.needsKey && <>
        <label>API key</label>
        <input type="password" value={config.apiKey || ''} onChange={(e) => onChange({ ...config, apiKey: e.target.value })} placeholder="paste key" />
      </>}
      <p className="provider-hint">{p?.hint}</p>
    </section>
  );
}

function defaultBase(provider: ProviderId, _isEmbedding?: boolean): string {
  if (provider === 'ollama') return 'http://localhost:11434';
  if (provider === 'opencode') return 'http://localhost:4096';
  return '';
}
