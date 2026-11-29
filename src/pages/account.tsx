/* ============================================================
 * 账户信息（原「个人资料」+「账号安全」合并页）
 * ------------------------------------------------------------
 * 一页管完：头像 / 昵称 / 生日、登录密码、绑定换绑邮箱。
 * 交互按 iOS 设置页组织：分组玻璃卡 + 可展开的行，默认看不到一堆
 * 输入框与分割线；点开某行才出现对应编辑区。
 *
 * 云端项目列表不在这里重复：工作台已经是项目的唯一入口，
 * 两处各放一份列表只会让「取回 / 删除」出现两套口径。
 *
 * 所有写操作都走真实的 Supabase Auth：
 *  - 改密：先用「当前密码」真实登录一次校验身份，再设置新密码。
 *  - 资料：昵称 / 头像写进 Supabase user_metadata，换设备登录也能看到。
 *  - 生日：Supabase Auth 没有这个字段，按 uid 存在本机。
 *  - 换绑邮箱：需要 SMTP 发确认邮件，当前未开通，面板如实说明、不给假入口。
 * 失败原样展示服务端消息，不做假入口。
 * ============================================================ */
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../store';
import { Notice, go } from '../ui';
import { useLang } from '../i18n';
import { useAuth, getBirthday, setBirthday } from '../cloud/auth';
import { useSubscription } from '../cloud/subscription';
import { supabaseConfigured } from '../cloud/config';
import { Icon, type IconName } from '../components/icons';

/** Creem 的客户自助门户：用购买时的邮箱登录即可查订单、下载发票、取消续费。
 *  条款里承诺「可在账户页取消续费」，所以这里必须给出真实可点的入口——
 *  由我们代客点「取消」既做不到也说不清，交给 MoR 的自助门户最稳。 */
const CREEM_PORTAL = 'https://creem.io/my-orders/login';

type Panel = 'profile' | 'password' | 'email' | null;

/** 分组里的一个图标胶囊：颜色由 CSS 变量控制，浅深色自动适配 */
function Ico({ name }: { name: IconName }) {
  return <span className="ag-ico"><Icon name={name} size={17} /></span>;
}

export default function Account() {
  const a = useAuth();
  const sub = useSubscription();
  const { setToast } = useApp();
  const { lang, t } = useLang();
  const [panel, setPanel] = useState<Panel>(null);
  const toggle = (p: Exclude<Panel, null>) => setPanel((cur) => (cur === p ? null : p));

  /* ---- 个人资料 ---- */
  const [nick, setNick] = useState('');
  const [avatar, setAvatar] = useState('');
  const [birthday, setBirthdayLocal] = useState('');
  const [saving, setSaving] = useState(false);
  const avatarFileRef = useRef<HTMLInputElement>(null);

  /* ---- 改密（验证码 + 新密码 + 确认） ---- */
  const [pwdOld, setPwdOld] = useState('');
  const [pwdNew, setPwdNew] = useState('');
  const [pwdConfirm, setPwdConfirm] = useState('');

  const onPickAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // 压缩到 128x128，转 base64
        const canvas = document.createElement('canvas');
        const size = 128;
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d')!;
        const min = Math.min(img.width, img.height);
        const sx = (img.width - min) / 2, sy = (img.height - min) / 2;
        ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
        setAvatar(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (!a.user) return;
    setNick(a.user.label === a.user.id ? '' : a.user.label);
    setAvatar(a.user.avatarUrl || '');
    setBirthdayLocal(getBirthday(a.user.id));
  }, [a.user?.id, a.user?.label, a.user?.avatarUrl]);

  const saveProfile = async () => {
    if (!a.user) return;
    setSaving(true);
    try {
      const r = await a.updateProfile({ nickName: nick.trim() || undefined, avatarUrl: avatar.trim() });
      if (!r.ok) { setToast(r.message); return; }
      setBirthday(a.user.id, birthday);
      setToast(t('个人资料已保存', 'Profile saved.'));
    } catch (e) {
      setToast(t('保存失败：', 'Save failed: ') + ((e as Error).message || t('未知错误', 'unknown error')));
    } finally {
      setSaving(false);
    }
  };

  const submitPwd = async () => {
    if (pwdNew !== pwdConfirm) { setToast(t('两次输入的新密码不一致', 'The two new passwords do not match.')); return; }
    const r = await a.changePassword(pwdOld, pwdNew);
    setToast(r.message);
    if (r.ok) { setPwdOld(''); setPwdNew(''); setPwdConfirm(''); }
  };

  const avatarUrl = avatar.trim();
  const initial = (a.user?.label || '?').slice(0, 1).toUpperCase();

  // 纯积分制：不再读取 plan / period_end，积分余额直接取 sub.usedLeft

  return <div className="page page-narrow ag-page">
    <input ref={avatarFileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onPickAvatar} />

    <header className="ag-head">
      <span className="ag-kicker">ACCOUNT</span>
      <h1>{t('账户信息', 'Account')}</h1>
      <p>{t('资料、密码与邮箱，都在这里。', 'Profile, password and email — all in one place.')}</p>
    </header>

    {!supabaseConfigured && <Notice tone="warn">
      {t('未配置 Supabase 公开参数，登录不可用。', 'Supabase public credentials are missing, so sign-in is unavailable.')}
    </Notice>}

    {!a.user ? (
      <section className="ag-card ag-guest">
        <span className="ag-guest-ico"><Icon name="user" size={26} /></span>
        <h2>{t('登录后管理账户信息', 'Sign in to manage your account')}</h2>
        <p>{t('登录后可修改头像与称呼、设置密码、换绑邮箱。项目管理在工作台。',
          'Once signed in you can change your avatar and name, set a password and swap your email. Projects live in the workspace.')}</p>
        <button className="ag-btn" onClick={() => go(`/login?next=${encodeURIComponent('/account')}`)}>{t('登录 / 注册', 'Sign in')}</button>
      </section>
    ) : <>
      {/* ---------- 身份卡 ---------- */}
      <section className="ag-card ag-identity">
        {/* 身份卡上的头像只作展示：这里选完文件不会落库（保存入口在下面「头像与称呼」里），
            所以不给点击、也不挂笔形角标，避免「改了没保存上」的错觉 */}
        <div className="ag-avatar">
          {avatarUrl
            ? <img src={avatarUrl} alt={t('头像', 'Avatar')} />
            : <span>{initial}</span>}
        </div>
        <div className="ag-identity-text">
          <strong>{a.user.label.includes('@') ? t('未设置昵称', 'No nickname yet') : a.user.label}</strong>
          <span>{a.user.email || a.user.account || t('本地账号', 'Local account')}</span>
        </div>
        <span className="ag-pill">{t('已登录', 'Signed in')}</span>
      </section>

      {/* ---------- 个人资料 ---------- */}
      <div className="ag-group-label">{t('个人资料', 'Profile')}</div>
      <section className="ag-card ag-group">
        <button className={`ag-row ${panel === 'profile' ? 'open' : ''}`} onClick={() => toggle('profile')}>
          <Ico name="user" />
          <span className="ag-row-main">
            <strong>{t('头像与称呼', 'Avatar & name')}</strong>
            <small>{t('更换照片、修改昵称与生日', 'Change your photo, display name and birthday')}</small>
          </span>
          <Icon name="chevronRight" size={16} className="ag-chev" />
        </button>
        {panel === 'profile' && <div className="ag-panel">
          <div className="ag-avatar-row">
            <button className="ag-avatar ag-avatar-sm" onClick={() => avatarFileRef.current?.click()}
              title={t('点击更换头像', 'Click to change your avatar')}>
              {avatarUrl ? <img src={avatarUrl} alt={t('头像', 'Avatar')} /> : <span>{initial}</span>}
            </button>
            <span className="ag-row-main">
              <strong>{t('个人头像', 'Avatar')}</strong>
              <small>{t('点击更换，自动压缩为 128 × 128', 'Click to change — resized to 128 × 128 automatically')}</small>
            </span>
          </div>
          <div className="ag-fields">
            <label className="ag-field"><span>{t('称呼', 'Display name')}</span>
              <input value={nick} onChange={(e) => setNick(e.target.value)} placeholder={t('例如：Sol Young', 'e.g. Sol Young')} /></label>
            <label className="ag-field"><span>{t('生日', 'Birthday')}</span>
              <input type="date" value={birthday} onChange={(e) => setBirthdayLocal(e.target.value)} /></label>
          </div>
          <div className="ag-actions">
            <button className="ag-btn" onClick={() => void saveProfile()} disabled={saving}>
              {saving ? t('保存中…', 'Saving…') : t('保存资料', 'Save profile')}
            </button>
          </div>
        </div>}
      </section>

      {/* ---------- 积分 ---------- */}
      <div className="ag-group-label">{t('积分', 'Credits')}</div>
      <section className="ag-card ag-group">
        <div className="ag-row ag-row-static">
          <Ico name="badge" />
          <span className="ag-row-main">
            <strong>{t('积分余额', 'Credit balance')}</strong>
            <small>{t('AI 生图按档位扣积分；对话、编辑与印刷级导出都不额外收费',
              'AI image generation spends credits per tier; chat, editing and print-grade export are included')}</small>
          </span>
          <span className="ag-value">{sub.usedLeft ?? '—'}</span>
        </div>

        <button className="ag-row" onClick={() => go('/credits')}>
          <Ico name="spark" />
          <span className="ag-row-main">
            <strong>{t('购买积分包 / 每日签到', 'Buy credits / daily check-in')}</strong>
            <small>{t('在线支付，积分自动到账；没有海外卡可用兑换码或微信',
              'Pay online — credits arrive automatically. No overseas card? Use a redeem code or WeChat.')}</small>
          </span>
          <Icon name="chevronRight" size={16} className="ag-chev" />
        </button>

        {/* 支付由 Creem 作为记录商户（MoR）处理，订单与发票在它的自助门户里。 */}
        <button className="ag-row" onClick={() => window.open(CREEM_PORTAL, '_blank', 'noopener,noreferrer')}>
          <Ico name="cloud" />
          <span className="ag-row-main">
            <strong>{t('订单与发票', 'Orders & invoices')}</strong>
            <small>{t('用付款时的邮箱登录 Creem 自助门户查看历史订单',
              'Sign in to the Creem portal with your payment email to see past orders')}</small>
          </span>
          <Icon name="chevronRight" size={16} className="ag-chev" />
        </button>
      </section>

      {/* ---------- 登录与安全 ---------- */}
      <div className="ag-group-label">{t('登录与安全', 'Sign-in & security')}</div>
      <section className="ag-card ag-group">
        <div className="ag-row ag-row-static">
          <Ico name="shield" />
          <span className="ag-row-main">
            <strong>{t('登录账号', 'Sign-in account')}</strong><small>{t('邮箱', 'Email')}</small>
          </span>
          <span className="ag-value">{a.user.email || t('无邮箱', 'No email')}</span>
        </div>
        {a.user.phone && <div className="ag-row ag-row-static">
          <Ico name="message" />
          <span className="ag-row-main">
            <strong>{t('手机号', 'Phone')}</strong>
            <small>{t('历史绑定，仅作只读展示', 'Legacy binding — shown read-only')}</small>
          </span>
          <span className="ag-value">{a.user.phone}</span>
        </div>}

        <button className={`ag-row ${panel === 'password' ? 'open' : ''}`} onClick={() => toggle('password')}>
          <Ico name="key" />
          <span className="ag-row-main">
            <strong>{t('登录密码', 'Password')}</strong>
            <small>{t('用当前密码验证后设置新密码', 'Verify with your current password')}</small>
          </span>
          <Icon name="chevronRight" size={16} className="ag-chev" />
        </button>
        {panel === 'password' && <div className="ag-panel">
          <p className="ag-hint">
            {t('输入当前密码验证身份，再设置新密码。当前密码不正确时不会改密。',
              'Enter your current password to confirm it is you, then choose a new one.')}
          </p>
          <div className="ag-fields ag-fields-single">
            <label className="ag-field"><span>{t('当前密码', 'Current password')}</span>
              <input type="password" autoComplete="current-password" value={pwdOld}
                onChange={(e) => setPwdOld(e.target.value)} /></label>
            <label className="ag-field"><span>{t('新密码', 'New password')}</span>
              <input type="password" value={pwdNew} onChange={(e) => setPwdNew(e.target.value)}
                autoComplete="new-password" placeholder={t('至少 8 位', 'At least 8 characters')} /></label>
            <label className="ag-field"><span>{t('确认新密码', 'Confirm new password')}</span>
              <input type="password" value={pwdConfirm} onChange={(e) => setPwdConfirm(e.target.value)}
                autoComplete="new-password" /></label>
          </div>
          <div className="ag-actions">
            <button className="ag-btn" onClick={() => void submitPwd()} disabled={a.busy || !pwdOld || !pwdNew}>
              {a.busy ? t('提交中…', 'Submitting…') : t('确认修改', 'Confirm change')}
            </button>
          </div>
        </div>}

        <button className={`ag-row ${panel === 'email' ? 'open' : ''}`} onClick={() => toggle('email')}>
          <Ico name="mail" />
          <span className="ag-row-main">
            <strong>{t('绑定 / 换绑邮箱', 'Bind / change email')}</strong>
            <small>{t('当前：', 'Current: ')}{a.user.email || t('未绑定', 'none')}</small>
          </span>
          <Icon name="chevronRight" size={16} className="ag-chev" />
        </button>
        {panel === 'email' && <div className="ag-panel">
          <p className="ag-hint">
            {t('当前邮箱：', 'Current email: ')}<strong>{a.user.email || t('未绑定', 'none')}</strong>
          </p>
          <p className="ag-hint">
            {t('换绑邮箱需要向新地址发送确认邮件；Supabase 的邮件服务（SMTP）尚未接入，所以这里暂不开放，避免出现点了没反应的假入口。',
              'Changing your email needs a confirmation email; SMTP is not connected yet, so this is disabled rather than shown as a fake button.')}
          </p>
        </div>}
      </section>

      <button className="ag-signout" onClick={async () => {
        const r = await a.signOut();
        setToast(r.message);
      }}><Icon name="logOut" size={15} /> {t('退出登录', 'Sign out')}</button>
    </>}
  </div>;
}
