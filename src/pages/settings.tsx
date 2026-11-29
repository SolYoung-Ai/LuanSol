/* AI 设置：只配置文本模型 BYOK，Key 只存本机。 */
import React, { useState } from 'react';
import { useApp } from '../store';
import { go } from '../ui';
import { useLang } from '../i18n';
import { DEFAULT_AI, loadAI, saveAI, testConnection } from '../engine/llm';
import type { AISettings } from '../types';
import { VENDORS, applyVendor, findVendor } from '../cloud/vendors';
import './settings.css';

export default function Settings() {
  const { t } = useLang();
  const { setToast } = useApp();
  const [ai, setAI] = useState<AISettings>(() => loadAI());
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const vendor = findVendor(ai.vendor || 'custom');

  const update = (patch: Partial<AISettings>) => {
    const next = { ...ai, ...patch, lastTest: null };
    setAI(next);
    saveAI(next);
  };

  const pickVendor = (id: string) => {
    const v = findVendor(id);
    if (!v) return;
    const filled = applyVendor(v, { baseUrl: '', textModel: '' });
    update({ vendor: id, baseUrl: filled.baseUrl, textModel: filled.textModel, mode: 'browser' });
  };

  const test = async () => {
    setTesting(true); setTestMsg(null);
    const r = await testConnection(ai);
    setTesting(false);
    setTestMsg(r.message);
    const next = { ...ai, lastTest: r };
    setAI(next); saveAI(next);
    setToast(r.ok ? t('连接正常', 'Connection works') : r.message);
  };

  const clear = () => {
    const next = { ...DEFAULT_AI, rev: 5 };
    setAI(next); saveAI(next);
    setTestMsg(null);
  };

  return <div className="page page-narrow settings-page">
    <header className="set-head">
      <span className="set-kicker">AI SETTINGS</span>
      <h1>{t('接入你自己的模型', 'Connect your own model')}</h1>
      <p>{t('LunaSol 不托管 Key。下面填的是你自己的厂商账号，请求从浏览器直接发往厂商，不经过我们的服务器。', 'LunaSol does not hold keys. You connect your own vendor account; requests go from this browser directly to the vendor, never through our servers.')}</p>
    </header>

    <section className="set-card">
      <h2>{t('厂商', 'Vendor')}</h2>
      <p className="set-hint">{t('选择预设会自动填好接口地址和默认模型，之后仍可手改。', 'A preset fills the endpoint and default model; both stay editable.')}</p>
      <div className="set-vendors">
        {VENDORS.map((v) => <button key={v.id} className={`set-vendor ${ai.vendor === v.id ? 'on' : ''}`} onClick={() => pickVendor(v.id)}>
          <b>{v.name}</b><span>{v.note}</span>
        </button>)}
      </div>
      {vendor?.keyUrl && <a className="set-key-link" href={vendor.keyUrl} target="_blank" rel="noreferrer">{t('去申请 Key', 'Get an API key')} ↗</a>}
    </section>

    <section className="set-card">
      <h2>{t('连接参数', 'Connection')}</h2>
      <div className="set-fields">
        <label>
          <span>{t('Base URL', 'Base URL')}</span>
          <input value={ai.baseUrl} spellCheck={false} onChange={(e) => update({ baseUrl: e.target.value })} placeholder="https://api.deepseek.com/v1" />
        </label>
        <label>
          <span>{t('模型名', 'Model')}</span>
          <input value={ai.textModel} spellCheck={false} onChange={(e) => update({ textModel: e.target.value })} placeholder="deepseek-chat" />
        </label>
        <label>
          <span>API Key</span>
          <input type="password" autoComplete="off" value={ai.apiKey} spellCheck={false} onChange={(e) => update({ apiKey: e.target.value.trim(), mode: 'browser' })} placeholder="sk-..." />
        </label>
        <label>
          <span>{t('温度', 'Temperature')} · {ai.temperature.toFixed(1)}</span>
          <input type="range" min="0" max="1.2" step="0.1" value={ai.temperature} onChange={(e) => update({ temperature: Number(e.target.value) })} />
        </label>
      </div>
      {vendor?.hints?.note && <p className="set-note">{vendor.hints.note}</p>}
      <div className="set-actions">
        <button className="set-btn" disabled={testing || !ai.apiKey.trim()} onClick={test}>{testing ? t('测试中…', 'Testing…') : t('测试连接', 'Test connection')}</button>
        <button className="set-btn set-quiet" onClick={clear}>{t('清除配置', 'Clear')}</button>
        <button className="set-btn set-quiet" onClick={() => go('/luna')}>{t('去对话', 'Go to chat')} →</button>
      </div>
      {testMsg && <p className={`set-test ${ai.lastTest?.ok ? 'ok' : 'bad'}`}>{testMsg}</p>}
    </section>

    <p className="set-foot">{t('Key 只保存在当前浏览器的 localStorage。清除浏览器数据或换设备后需要重新填写。', 'The key lives only in this browser’s localStorage. Clearing browser data or switching devices means entering it again.')}</p>
  </div>;
}
