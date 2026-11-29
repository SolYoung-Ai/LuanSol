/* 账户：只保留真实可用的身份、改昵称、改密码、退出。 */
import React, { useEffect, useState } from 'react';
import { useApp } from '../store';
import { go } from '../ui';
import { useLang } from '../i18n';
import { useAuth } from '../cloud/auth';
import './account.css';

export default function Account() {
  const auth = useAuth();
  const { t } = useLang();
  const { setToast } = useApp();
  const [name, setName] = useState('');
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(auth.user?.label || '');
  }, [auth.user?.id]);

  if (!auth.ready) return <div className="page page-narrow" />;
  if (!auth.user) return <div className="page page-narrow account-guest">
    <h1>{t('请先登录', 'Please log in')}</h1>
    <button className="ac-btn" onClick={() => go('/login?next=%2Faccount')}>{t('去登录', 'Log in')}</button>
  </div>;

  const saveName = async () => {
    const v = name.trim();
    if (!v || v === auth.user?.label) return;
    setBusy(true);
    const r = await auth.updateProfile({ nickName: v });
    setBusy(false);
    setToast(r.ok ? t('昵称已更新', 'Nickname updated') : r.message);
  };

  const changePassword = async () => {
    if (!oldPwd.trim() || !newPwd.trim()) {
      setToast(t('请填写旧密码和新密码', 'Enter both the old and new password'));
      return;
    }
    setBusy(true);
    const r = await auth.changePassword(oldPwd, newPwd);
    setBusy(false);
    setToast(r.ok ? t('密码已更新', 'Password updated') : r.message);
    if (r.ok) { setOldPwd(''); setNewPwd(''); }
  };

  return <div className="page page-narrow account-page">
    <div className="ac-head">
      <div className="ac-avatar">{(auth.user.label || auth.user.email || 'U').slice(0, 1).toUpperCase()}</div>
      <div>
        <h1>{t('账户', 'Account')}</h1>
        <p>{auth.user.email || auth.user.account}</p>
      </div>
    </div>

    <section className="ac-card">
      <h2>{t('昵称', 'Nickname')}</h2>
      <p className="ac-hint">{t('只影响站内显示，不影响登录。', 'Used only for display, not for sign-in.')}</p>
      <div className="ac-row">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder={t('你的昵称', 'Your nickname')} />
        <button className="ac-btn" disabled={busy} onClick={saveName}>{t('保存', 'Save')}</button>
      </div>
    </section>

    <section className="ac-card">
      <h2>{t('修改密码', 'Change password')}</h2>
      <p className="ac-hint">{t('旧密码只用于本次校验，不会被保存。', 'The old password is used only for this check and is never stored.')}</p>
      <div className="ac-fields">
        <input type="password" autoComplete="current-password" value={oldPwd} onChange={(e) => setOldPwd(e.target.value)} placeholder={t('旧密码', 'Current password')} />
        <input type="password" autoComplete="new-password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} placeholder={t('新密码（至少 6 位）', 'New password (min 6 chars)')} />
        <button className="ac-btn" disabled={busy} onClick={changePassword}>{busy ? t('处理中…', 'Working…') : t('更新密码', 'Update password')}</button>
      </div>
    </section>

    <section className="ac-card">
      <h2>{t('登录状态', 'Session')}</h2>
      <p className="ac-hint">{t('退出后本机登录状态清除，对话记录仍按账号留在本浏览器。', 'Logging out clears the session; chats remain in this browser per account.')}</p>
      <button className="ac-btn ac-danger" onClick={async () => { await auth.signOut(); go('/'); }}>{t('退出登录', 'Log out')}</button>
    </section>

    <section className="ac-card">
      <h2>{t('AI 设置', 'AI settings')}</h2>
      <p className="ac-hint">{t('模型密钥与厂商地址在独立页面配置，只存本机。', 'Model key and vendor URL live in a separate page and stay in this browser.')}</p>
      <button className="ac-btn ac-quiet" onClick={() => go('/settings')}>{t('打开设置', 'Open settings')} →</button>
    </section>
  </div>;
}
