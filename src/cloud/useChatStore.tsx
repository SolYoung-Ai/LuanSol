/* ============================================================
 * Luna 对话（纯本机）
 * ------------------------------------------------------------
 * 会话与消息只存当前浏览器 localStorage，按账号分槽；不建业务表、
 * 不上传云端、不发任何自有服务器请求。
 * AI 只有一种走法：用户在设置里填自己的厂商 Key，浏览器直连。
 * ============================================================ */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Conversation, LunaMessage } from '../types';
import { uid } from '../engine/utils';
import { useAuth } from './auth';
import { loadAI, llmChatWithReasoning } from '../engine/llm';
import { isCancelled } from '../engine/cancel';

interface ChatStore {
  conversations: Conversation[];
  activeId: string | null;
  active: Conversation | null;
  busy: boolean;
  booted: boolean;
  newConversation: () => string;
  selectConversation: (id: string) => void;
  deleteConversation: (id: string) => void;
  renameConversation: (id: string, title: string) => void;
  cancel: () => void;
  sendText: (text: string) => Promise<void>;
}

const Ctx = createContext<ChatStore | null>(null);
export const useChatStore = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('ChatStore missing');
  return c;
};

const storeKey = (uidValue: string) => `lunasol.chats.v2:${uidValue}`;

function readCache(key: string): { conversations: Conversation[]; activeId: string | null } {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { conversations: [], activeId: null };
    const p = JSON.parse(raw) as { conversations?: Conversation[]; activeId?: string };
    const conversations = Array.isArray(p.conversations)
      ? p.conversations.filter((c) => Array.isArray(c.messages) && c.messages.length > 0)
      : [];
    const activeId = p.activeId && conversations.some((c) => c.id === p.activeId) ? p.activeId : null;
    return { conversations, activeId };
  } catch {
    return { conversations: [], activeId: null };
  }
}

const SYSTEM = `你是 Luna，LunaSol 的 AI 助手。回答要直接、具体、可执行，用用户的语言回复。
不确定的事实要说不知道，不要编造；不要冒充人类，也不要输出虚假的数据或承诺。`;

const titleOf = (text: string) => {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.slice(0, 28) || '新对话';
};

export function ChatStoreProvider({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const userKey = auth.user?.id || '';
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [booted, setBooted] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const activeIdRef = useRef<string | null>(null);

  activeIdRef.current = activeId;

  useEffect(() => {
    if (!auth.ready) return;
    if (!userKey) {
      setConversations([]); setActiveId(null); setBooted(true);
      return;
    }
    const cached = readCache(storeKey(userKey));
    setConversations(cached.conversations);
    setActiveId(cached.activeId || cached.conversations[0]?.id || null);
    setBooted(true);
  }, [auth.ready, userKey]);

  useEffect(() => {
    if (!booted || !userKey) return;
    try {
      localStorage.setItem(storeKey(userKey), JSON.stringify({ conversations, activeId }));
    } catch { /* 隐私模式 / 配额不足：内存里仍然可用 */ }
  }, [booted, userKey, conversations, activeId]);

  const updateConv = useCallback((id: string, fn: (c: Conversation) => Conversation) => {
    setConversations((list) => list.map((c) => (c.id === id ? fn(c) : c)));
  }, []);

  const newConversation = useCallback(() => {
    const id = uid('chat');
    setConversations((list) => {
      const draft: Conversation = { id, title: '新对话', messages: [], createdAt: Date.now(), updatedAt: Date.now() };
      return [draft, ...list];
    });
    setActiveId(id);
    return id;
  }, []);

  const selectConversation = useCallback((id: string) => setActiveId(id), []);

  const deleteConversation = useCallback((id: string) => {
    setConversations((list) => {
      const next = list.filter((c) => c.id !== id);
      setActiveId((cur) => (cur === id ? (next[0]?.id || null) : cur));
      return next;
    });
  }, []);

  const renameConversation = useCallback((id: string, title: string) => {
    const name = title.trim().slice(0, 40);
    if (!name) return;
    updateConv(id, (c) => ({ ...c, title: name, updatedAt: Date.now() }));
  }, [updateConv]);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const sendText = useCallback(async (textRaw: string) => {
    const text = textRaw.trim();
    if (!text || busy) return;

    let convId = activeIdRef.current;
    if (!convId) convId = newConversation();

    const userMsg: LunaMessage = { id: uid('msg'), role: 'user', content: text, at: Date.now() };
    updateConv(convId, (c) => ({
      ...c,
      title: c.messages.length === 0 ? titleOf(text) : c.title,
      messages: [...c.messages, userMsg],
      updatedAt: Date.now(),
    }));

    setBusy(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const ai = loadAI();
      if (!ai.apiKey.trim()) throw new Error('AI 未接入：请先在设置里填写你自己的厂商 Key');
      const conv = conversations.find((c) => c.id === convId)
        || { id: convId, title: '', messages: [], createdAt: Date.now(), updatedAt: Date.now() };
      const history = [...conv.messages, userMsg].slice(-20).map((m) => ({
        role: m.role, content: m.content,
      }));
      const result = await llmChatWithReasoning(
        [{ role: 'system', content: SYSTEM }, ...history],
        ai,
        { signal: ctrl.signal },
      );
      const assistant: LunaMessage = {
        id: uid('msg'), role: 'assistant', content: result.content,
        ...(result.reasoning ? { reasoning: result.reasoning } : {}),
        at: Date.now(),
      };
      updateConv(convId, (c) => ({ ...c, messages: [...c.messages, assistant], updatedAt: Date.now() }));
    } catch (e) {
      if (isCancelled(e)) {
        updateConv(convId, (c) => ({
          ...c,
          messages: [...c.messages, { id: uid('msg'), role: 'assistant', content: '', cancelled: true, at: Date.now() }],
          updatedAt: Date.now(),
        }));
        return;
      }
      const message = e instanceof Error ? e.message : String(e);
      updateConv(convId, (c) => ({
        ...c,
        messages: [...c.messages, { id: uid('msg'), role: 'assistant', content: message, error: true, at: Date.now() }],
        updatedAt: Date.now(),
      }));
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      setBusy(false);
    }
  }, [busy, newConversation, updateConv, conversations]);

  const active = conversations.find((c) => c.id === activeId) || null;

  return <Ctx.Provider value={{
    conversations, activeId, active, busy, booted,
    newConversation, selectConversation, deleteConversation, renameConversation, cancel, sendText,
  }}>{children}</Ctx.Provider>;
}
