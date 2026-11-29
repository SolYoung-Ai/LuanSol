/* OpenAI 兼容接口客户端。
 * 只有一种接入方式：用户自带厂商 Key，浏览器直连厂商接口。
 * 没有自有代理、没有后端密钥；Key 只存在用户自己浏览器的 localStorage。 */
import type { AISettings } from '../types';
import { getAIGate, reportAIUsage } from '../ai/gate';
import { CancelledError } from './cancel';

const preset = null;

/** 不可重试的失败：内容审核拦截、参数错误。
 *  重试只会把同一段违规提示词再送审一次，对用户没有任何帮助。 */
export class FatalAIError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FatalAIError';
  }
}

export const DEFAULT_AI: AISettings = {
  mode: 'off',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  proxyToken: '',
  textModel: 'gpt-4o-mini',
  imageModel: 'gpt-image-1',
  imageEnabled: false,
  temperature: 0.7,
  retries: 2,
  lastTest: null,
};

/** 配置版本：V3.3 起只有 BYOK 直连，老的代理配置一次性迁移到直连/关闭。 */
export const AI_REV = 4;

export function migrateAI(s: AISettings): AISettings {
  const rev = s.rev ?? 1;
  if (rev >= AI_REV) return s;
  const next: AISettings = { ...s, rev: AI_REV };
  // 旧「平台代理」配置不再有任何后端可用：有本机 Key 就直连，没有就关闭。
  if (next.mode === 'proxy') {
    next.mode = next.apiKey.trim() ? 'browser' : 'off';
    next.proxyToken = '';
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
    // 兼容旧版本配置：以前没有 mode 字段，按是否填过 Key 推断
    if (!parsed.mode) merged.mode = merged.apiKey.trim() ? 'browser' : 'off';
    return migrateAI(merged);
  } catch { return { ...DEFAULT_AI }; }
}
export function saveAI(s: AISettings) { localStorage.setItem(KEY, JSON.stringify(s)); }

/** 当前接入模式：只有「关」和「浏览器直连」两种。
 *  旧的平台代理模式在主迁移里已经改成直连或关闭。 */
export const aiMode = (s: AISettings): AISettings['mode'] => {
  if (s.mode === 'off') return 'off';
  if (s.apiKey.trim()) return 'browser';
  return 'off';
};

/** 全站唯一的「AI 是否已启用」判定。 */
export function aiEnabled(s: AISettings): boolean {
  return aiMode(s) === 'browser' && Boolean(s.baseUrl.trim()) && Boolean(s.apiKey.trim());
}
/** 保持原有导出名，让旧调用点自动获得相同判断 */
export const aiConfigured = aiEnabled;

export const aiStatusLabel = (s: AISettings, en = false): string => {
  if (!aiEnabled(s)) return en ? 'Local suggestions · AI not called' : '本地建议 · 未调用 AI';
  return en ? `AI connected · ${s.textModel.trim() || 'custom model'}` : `AI 已接入 · ${s.textModel.trim() || '自定义模型'}`;
};

/** 构造鉴权头：只带用户自己的厂商 Key，不带任何平台令牌。 */
function authHeaders(s: AISettings): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (aiMode(s) === 'browser') h.Authorization = `Bearer ${s.apiKey.trim()}`;
  return h;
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
      // 用户点了取消 / 超时 / 命中审核：立刻结束，不要偷偷再发一次请求（那会照样扣钱）
      if (e instanceof CancelledError || e instanceof FatalAIError || signal?.aborted) throw e;
      if (i < retries) await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw last;
}

export type LLMMessage = { role: 'system' | 'user' | 'assistant'; content: string };

export interface ChatResult {
  content: string;
  /** 思考过程；非思考模型返回空串 */
  reasoning: string;
  /** 本次调用在上游的真实花费（元），由云函数按 usage × 单价算好后回传。
   *  浏览器直连模式没有这个字段，「今日额度」只在代理模式下有意义。 */
  cost?: number;
  /** 上游返回的 token 用量，用于界面展示与对账 */
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

/** 底层对话请求：返回正文与思考过程，统一处理重试 / 超时 / 错误文案。 */
async function requestChatRaw(messages: LLMMessage[], s: AISettings, json: boolean, signal?: AbortSignal): Promise<ChatResult> {
  if (!aiEnabled(s)) throw new Error('尚未启用 AI 接入');
  const model = s.textModel.trim();
  // Reasoner 不支持 temperature 等采样参数，前端也不发送
  const isReasoner = model === 'deepseek-reasoner';
  return withRetry(async () => {
    const ctrl = new AbortController();
    // 超时和用户取消都会让 fetch 抛 AbortError，靠这个标记区分文案：
    // 超时要说「响应太慢」，取消不能报错（用户自己按的）。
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
          // 代理模式下留空则由后台决定模型，前端不假设具体模型名
          ...(model ? { model } : {}),
          messages,
          ...(isReasoner ? {} : { temperature: s.temperature }),
          ...(json ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        const t = await res.text().catch(() => '');
        // 优化错误提示，让用户更容易理解
        if (res.status === 401) throw new Error('登录已过期，请重新登录');
        if (res.status === 402) throw new Error(`积分不足：${t.slice(0, 100)}`);
        if (res.status === 429) throw new Error('请求太频繁，请稍后再试');
        if (res.status >= 500) throw new Error('AI 服务暂时不可用，请稍后再试');
        throw new Error(`接口返回 ${res.status}：${t.slice(0, 120)}`);
      }
      const data = await res.json();
      const msg = data?.choices?.[0]?.message;
      const content = msg?.content;
      if (typeof content !== 'string') throw new Error('AI 没有返回内容，请换个说法试试');
      const reasoning = typeof msg?.reasoning_content === 'string' ? msg.reasoning_content : '';
      // 云函数会带回 cost（元）与 usage：额度记账以服务端算的数为准，
      // 前端不再自己拿 token × 单价估一遍，避免两边口径漂移。
      const cost = typeof data?.cost === 'number' && Number.isFinite(data.cost) ? data.cost : undefined;
      const usage = data?.usage && typeof data.usage === 'object' ? data.usage : undefined;
      return { content, reasoning, ...(cost !== undefined ? { cost } : {}), ...(usage ? { usage } : {}) };
    } catch (e) {
      // 网络错误（Failed to fetch）优化提示
      if (e instanceof TypeError && e.message.includes('Failed to fetch')) {
        throw new Error('网络连接失败，请检查网络后重试');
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

export async function llmChat(messages: LLMMessage[], s: AISettings, json = false): Promise<string> {
  return (await requestChatRaw(messages, s, json)).content;
}

/** 带思考过程的对话：返回正文 + Reasoner 思考内容。 */
/** 带思考过程的对话：返回正文 + Reasoner 思考内容。
 *  opts.signal 用于「用户点取消」——中止后不再扣额度、不再重试。 */
export async function llmChatWithReasoning(messages: LLMMessage[], s: AISettings, opts?: { signal?: AbortSignal }): Promise<ChatResult> {
  return requestChatRaw(messages, s, false, opts?.signal);
}

export async function llmJson<T>(messages: LLMMessage[], s: AISettings): Promise<T> {
  const raw = await llmChat(messages, s, true);
  const cleaned = raw.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = cleaned.indexOf('{'), end = cleaned.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('模型未返回 JSON');
  return JSON.parse(cleaned.slice(start, end + 1)) as T;
}

export async function llmImage(prompt: string, s: AISettings): Promise<{ src: string; naturalW: number; naturalH: number }> {
  if (!aiEnabled(s)) throw new Error('尚未启用 AI 接入');
  // 登录 / 积分闸门：图像生成按档位扣积分
  const gate = getAIGate();
  if (gate) {
    const g = await gate('image');
    if (!g.ok) throw new Error(g.reason || '积分不足，无法生成图片');
  }
  return withRetry(async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 120000);
    try {
      // 直连用户自己的厂商接口；不经过任何平台代理，也不带平台令牌。
      const headers = authHeaders(s);
      const res = await fetch(endpoint(s.baseUrl, '/images/generations'), {
        method: 'POST',
        headers,
        body: JSON.stringify({ model: s.imageModel.trim() || 'gpt-image-1', prompt, n: 1, size: '1024x1024', response_format: 'b64_json' }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        // 云函数在出图前会做内容审核：403 = 提示词被拦，400 = 参数问题，都不该重试
        const raw = await res.text();
        let msg = '';
        try {
          const j = JSON.parse(raw);
          msg = String(j?.error?.message || j?.message || '');
        } catch { /* 不是 JSON，用原文 */ }
        const text = msg || raw.slice(0, 180);
        if (res.status === 403 || res.status === 400) throw new FatalAIError(text);
        throw new Error(`图像接口返回 ${res.status}：${text}`);
      }
      const data = await res.json();
      const item = data?.data?.[0];
      let src: string | undefined;
      if (item?.b64_json) src = `data:image/png;base64,${item.b64_json}`;
      else if (item?.url) {
        const imgRes = await fetch(item.url);
        const blob = await imgRes.blob();
        src = await new Promise<string>((resolve, reject) => {
          const fr = new FileReader(); fr.onload = () => resolve(String(fr.result)); fr.onerror = reject; fr.readAsDataURL(blob);
        });
      }
      if (!src) throw new Error('图像接口未返回图片');
      const img = new Image();
      await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = reject; img.src = src!; });
      reportAIUsage('image');
      return { src, naturalW: img.naturalWidth, naturalH: img.naturalHeight };
    } finally { clearTimeout(timer); }
  // 服务端已改为「每次请求预扣积分、失败原路退回」，重试等于重复预扣，
  // 网络抖动时还可能「第一次成功但响应丢了」再扣一次。图像请求一律不重试。
  }, 0);
}

export async function testConnection(s: AISettings) {
  try {
    const t = await llmChat([{ role: 'user', content: '只回复两个字：正常' }], { ...s, retries: 0 });
    return { ok: true, at: Date.now(), message: `连接正常 · 模型回复：${t.trim().slice(0, 30)}` };
  } catch (e) {
    return { ok: false, at: Date.now(), message: e instanceof Error ? e.message : String(e) };
  }
}
