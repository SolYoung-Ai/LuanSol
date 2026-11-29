/* OpenAI 兼容接口客户端。
 * 只有一种接入方式：用户自带厂商 Key，浏览器直连厂商接口。
 * 没有自有代理、没有后端密钥；Key 只存在用户自己浏览器的 localStorage。 */
import type { AISettings } from '../types';
import { CancelledError } from './cancel';

/** 不可重试的失败：参数错误等。 */
export class FatalAIError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FatalAIError';
  }
}

export const DEFAULT_AI: AISettings = {
  mode: 'off',
  vendor: 'custom',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  proxyToken: '',
  textModel: 'gpt-4o-mini',
  temperature: 0.7,
  retries: 2,
  lastTest: null,
};

/** 配置版本：V5 起彻底移除代理与生图配置。 */
export const AI_REV = 5;

export function migrateAI(s: AISettings): AISettings {
  const rev = s.rev ?? 1;
  if (rev >= AI_REV) return s;
  const next: AISettings = { ...s, rev: AI_REV, proxyToken: '' };
  if (next.mode === 'proxy') {
    next.mode = next.apiKey.trim() ? 'browser' : 'off';
    if (!next.apiKey.trim()) next.baseUrl = DEFAULT_AI.baseUrl;
  }
  return next;
}

const KEY = 'lunasol.ai.v1';

export function loadAI(): AISettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_AI };
    const parsed = JSON.parse(raw) as Partial<AISettings>;
    const merged = { ...DEFAULT_AI, ...parsed };
    if (!parsed.mode) merged.mode = merged.apiKey.trim() ? 'browser' : 'off';
    return migrateAI(merged);
  } catch { return { ...DEFAULT_AI }; }
}
export function saveAI(s: AISettings) { localStorage.setItem(KEY, JSON.stringify(s)); }

/** 当前接入模式：只有「关」和「浏览器直连」两种。 */
export const aiMode = (s: AISettings): AISettings['mode'] => {
  if (s.mode === 'off') return 'off';
  return s.apiKey.trim() ? 'browser' : 'off';
};

export function aiEnabled(s: AISettings): boolean {
  return aiMode(s) === 'browser' && Boolean(s.baseUrl.trim()) && Boolean(s.apiKey.trim());
}
export const aiConfigured = aiEnabled;

export const aiStatusLabel = (s: AISettings, en = false): string => {
  if (!aiEnabled(s)) return en ? 'AI not connected' : 'AI 未接入';
  return en ? `AI connected · ${s.textModel.trim() || 'custom model'}` : `AI 已接入 · ${s.textModel.trim() || '自定义模型'}`;
};

function authHeaders(s: AISettings): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${s.apiKey.trim()}`,
  };
}

function endpoint(base: string, path: string) {
  const b = base.trim().replace(/\/+$/, '');
  return b.endsWith('/chat/completions') ? b.replace(/\/chat\/completions$/, path) : b + path;
}

async function withRetry<T>(fn: () => Promise<T>, retries: number, signal?: AbortSignal): Promise<T> {
  let last: unknown;
  for (let i = 0; i <= Math.max(0, retries); i++) {
    try { return await fn(); } catch (e) {
      last = e;
      if (e instanceof CancelledError || e instanceof FatalAIError || signal?.aborted) throw e;
      if (i < retries) await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw last;
}

export type LLMMessage = { role: 'system' | 'user' | 'assistant'; content: string };

export interface ChatResult {
  content: string;
  reasoning: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

async function requestChatRaw(messages: LLMMessage[], s: AISettings, signal?: AbortSignal): Promise<ChatResult> {
  if (!aiEnabled(s)) throw new Error('尚未启用 AI 接入');
  const model = s.textModel.trim();
  const isReasoner = model === 'deepseek-reasoner';
  return withRetry(async () => {
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, 120000);
    const relay = () => ctrl.abort();
    if (signal) {
      if (signal.aborted) ctrl.abort();
      else signal.addEventListener('abort', relay, { once: true });
    }
    try {
      const res = await fetch(endpoint(s.baseUrl, '/chat/completions'), {
        method: 'POST',
        headers: authHeaders(s),
        body: JSON.stringify({
          ...(model ? { model } : {}),
          messages,
          ...(isReasoner ? {} : { temperature: s.temperature }),
        }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        const t = await res.text().catch(() => '');
        if (res.status === 401) throw new Error('厂商 Key 无效，请在设置中检查');
        if (res.status === 402) throw new Error('厂商账户额度不足，请先充值');
        if (res.status === 429) throw new Error('请求太频繁，请稍后再试');
        if (res.status >= 500) throw new Error('AI 服务暂时不可用，请稍后再试');
        throw new Error(`接口返回 ${res.status}：${t.slice(0, 120)}`);
      }
      const data = await res.json();
      const msg = data?.choices?.[0]?.message;
      if (typeof msg?.content !== 'string') throw new Error('AI 没有返回内容，请换个说法试试');
      const reasoning = typeof msg?.reasoning_content === 'string' ? msg.reasoning_content : '';
      const usage = data?.usage && typeof data.usage === 'object' ? data.usage : undefined;
      return { content: msg.content, reasoning, ...(usage ? { usage } : {}) };
    } catch (e) {
      if (e instanceof TypeError && e.message.includes('Failed to fetch')) {
        throw new Error('网络连接失败，请检查网络或厂商地址后重试');
      }
      if (e instanceof DOMException && e.name === 'AbortError') {
        if (!timedOut) throw new CancelledError();
        throw new Error('请求超时，AI 响应太慢，请稍后再试');
      }
      throw e;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', relay);
    }
  }, s.retries, signal);
}

export async function llmChat(messages: LLMMessage[], s: AISettings): Promise<string> {
  return (await requestChatRaw(messages, s)).content;
}

export async function llmChatWithReasoning(messages: LLMMessage[], s: AISettings, opts?: { signal?: AbortSignal }): Promise<ChatResult> {
  return requestChatRaw(messages, s, opts?.signal);
}

export async function testConnection(s: AISettings) {
  try {
    const t = await llmChat([{ role: 'user', content: '只回复两个字：正常' }], { ...s, retries: 0 });
    return { ok: true, at: Date.now(), message: `连接正常 · 模型回复：${t.trim().slice(0, 30)}` };
  } catch (e) {
    return { ok: false, at: Date.now(), message: e instanceof Error ? e.message : String(e) };
  }
}
