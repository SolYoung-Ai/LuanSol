/* Luna AI —— 纯文本对话，本地存档，用户自带 Key 直连。 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/icons';
import { useAuth } from '../cloud/auth';
import { useChatStore } from '../cloud/useChatStore';
import { aiEnabled, loadAI } from '../engine/llm';
import { go } from '../ui';
import { useLang } from '../i18n';
import './luna.css';

function LoginGate() {
  const { t } = useLang();
  return <div className="lc-gate">
    <div className="lc-gate-card">
      <div className="lc-gate-mark"><span /><span /></div>
      <h1>{t('登录后使用 Luna AI', 'Log in to use Luna AI')}</h1>
      <p>{t('对话只保存在你自己的浏览器里，不会上传到我们的服务器。', 'Conversations stay in your browser — they are never uploaded to our servers.')}</p>
      <button className="site-btn" onClick={() => go('/login?next=%2Fluna')}>
        {t('登录 / 注册', 'Log in / Sign up')}
      </button>
    </div>
  </div>;
}

function Message({ m, onReasoning }: { m: { id: string; role: 'user' | 'assistant'; content: string; reasoning?: string; error?: boolean; cancelled?: boolean }; onReasoning?: () => void }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  if (m.cancelled) return <div className="lc-msg assistant"><div className="lc-msg-avatar">L</div><div className="lc-cancelled">{t('已取消', 'Cancelled')}</div></div>;
  return <div className={`lc-msg ${m.role}`}>
    <div className="lc-msg-avatar">{m.role === 'user' ? 'U' : 'L'}</div>
    <div className="lc-msg-body">
      {m.reasoning && <div className="lc-reason">
        <button className="lc-reason-btn" onClick={() => { setOpen((v) => !v); onReasoning?.(); }}>
          <Icon name="brain" size={13} />{t('思考过程', 'Reasoning')}<Icon name={open ? 'chevronUp' : 'chevronDown'} size={13} />
        </button>
        {open && <div className="lc-reason-text">{m.reasoning}</div>}
      </div>}
      <div className={`lc-msg-text ${m.error ? 'is-error' : ''}`}>{m.content}</div>
    </div>
  </div>;
}

export default function Luna() {
  const auth = useAuth();
  const chat = useChatStore();
  const { t } = useLang();
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [drawer, setDrawer] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const ai = useMemo(() => loadAI(), [auth.user?.id]);

  useEffect(() => {
    document.body.classList.add('on-luna');
    return () => document.body.classList.remove('on-luna');
  }, []);

  const messages = chat.active?.messages || [];
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages.length, chat.busy, chat.activeId]);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 200)}px`;
  }, [input]);

  if (!auth.ready) return <div className="lc-gate" aria-hidden />;
  if (!auth.user) return <LoginGate />;

  const filtered = chat.conversations.filter((c) => !search.trim() || c.title.toLowerCase().includes(search.trim().toLowerCase()));
  const initial = (auth.user.label || auth.user.email || 'U').slice(0, 1).toUpperCase();

  const send = () => {
    if (chat.busy) return;
    const text = input.trim();
    if (!text) return;
    setInput('');
    void chat.sendText(text);
  };

  const pickExample = (text: string) => {
    setInput(text);
    taRef.current?.focus();
  };

  return <div className="lc-shell">
    <aside className={`lc-side ${drawer ? 'drawer-open' : ''}`}>
      <div className="lc-side-head">
        <div className="lc-side-brand">Luna<span>AI</span></div>
        <button className="lc-side-icon" onClick={() => setDrawer(false)} aria-label={t('关闭菜单', 'Close menu')}><Icon name="close" size={16} /></button>
      </div>
      <div className="lc-side-inner">
        <button className="lc-new" onClick={() => { chat.newConversation(); setDrawer(false); }}>
          <Icon name="plus" size={16} />{t('新建对话', 'New chat')}
        </button>
        <label className="lc-search">
          <Icon name="search" size={15} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('搜索对话', 'Search chats')} />
        </label>
        <div className="lc-list">
          {filtered.length === 0 && <div className="lc-empty">{t('还没有对话', 'No chats yet')}</div>}
          {filtered.map((c) => <div key={c.id} className={`lc-item ${c.id === chat.activeId ? 'on' : ''}`}>
            <button className="lc-item-main" onClick={() => { chat.selectConversation(c.id); setDrawer(false); }}>
              <span>{c.title}</span>
              <small>{new Date(c.updatedAt).toLocaleDateString()}</small>
            </button>
            <button className="lc-item-del" onClick={() => chat.deleteConversation(c.id)} title={t('删除对话', 'Delete chat')} aria-label={t('删除对话', 'Delete chat')}>
              <Icon name="trash" size={14} />
            </button>
          </div>)}
        </div>
        <div className="lc-side-foot">
          <div className="lc-user-avatar">{initial}</div>
          <div className="lc-user-meta">
            <div className="lc-user-name">{auth.user.label || auth.user.email}</div>
            <div className="lc-user-sub">{t('本机保存', 'Saved locally')}</div>
          </div>
        </div>
      </div>
    </aside>

    <div className={`lc-mask ${drawer ? 'show' : ''}`} onClick={() => setDrawer(false)} />

    <section className="lc-main">
      <div className="lc-mobile-top">
        <button className="lc-side-icon" onClick={() => setDrawer(true)} aria-label={t('打开对话列表', 'Open chat list')}><Icon name="menu" size={20} /></button>
        <span>Luna</span>
      </div>

      {!aiEnabled(ai) && <div className="lc-setup">
        <span>{t('AI 还没接入。填入你自己的厂商 Key 即可开始对话，Key 只存本机。', 'AI is not connected. Add your own vendor key to start; it stays in this browser.')}</span>
        <button onClick={() => go('/settings')}>{t('去设置', 'Open settings')}</button>
      </div>}

      <div className="lc-scroll" ref={scrollRef}>
        {messages.length === 0 ? <div className="lc-welcome">
          <div className="lc-welcome-mark">L</div>
          <h1>{t('今天想聊什么？', 'What is on your mind?')}</h1>
          <p>{t('直接说人话。Luna 会给你具体、可执行的回答。', 'Say it plainly. Luna gives concrete, actionable answers.')}</p>
          <div className="lc-examples">
            {[
              t('帮我把这段想法整理成三条可执行步骤', 'Turn this rough idea into three actionable steps'),
              t('帮我改一版更直接、更少套话的文案', 'Rewrite this copy to be sharper and less clichéd'),
              t('这个决定我该怎么权衡？', 'How should I weigh this decision?'),
            ].map((s) => <button key={s} onClick={() => pickExample(s)}>{s}</button>)}
          </div>
        </div> : <div className="lc-thread">
          {messages.map((m) => <Message key={m.id} m={m} />)}
          {chat.busy && <div className="lc-msg assistant"><div className="lc-msg-avatar">L</div><div className="lc-busy"><span /><span /><span /></div></div>}
        </div>}
      </div>

      <div className="lc-composer-wrap">
        <div className="lc-composer">
          <textarea ref={taRef} rows={1} value={input} placeholder={t('给 Luna 发消息…', 'Message Luna…')}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
          {chat.busy
            ? <button className="lc-send is-stop" onClick={chat.cancel} title={t('停止', 'Stop')}><Icon name="close" size={18} /></button>
            : <button className="lc-send" disabled={!input.trim()} onClick={send} title={t('发送', 'Send')}><Icon name="send" size={18} /></button>}
        </div>
        <div className="lc-hint">{t('Enter 发送 · Shift + Enter 换行', 'Enter to send · Shift + Enter for a new line')}</div>
      </div>
    </section>
  </div>;
}
