/* /login —— 邮箱 + 密码登录 / 注册。
 * 只保留真实可用的两条路径：已有账号登录、同邮箱密码注册。
 * 不发验证码、不接第三方 OAuth、不展示不存在的入口。 */
import React, { useEffect, useMemo, useState } from 'react';
import { go } from '../ui';
import { useAuth, isEmail } from '../cloud/auth';
import { humanizeAuthError } from '../cloud/authErrors';
import { useLang } from '../i18n';
import BrandLoop from '../site/BrandLoop';

type Mode = 'in' | 'up';

function nextTarget(): string {
  const q = window.location.hash.split('?')[1] || '';
  const raw = new URLSearchParams(q).get('next') || '';
  return raw.startsWith('/') && !raw.startsWith('//') ? raw : '/luna';
}

function BrandField() {
  return <div className="lg-visual" aria-hidden><div className="lg-v-loop"><BrandLoop /></div></div>;
}

export default function Login() {
  const a = useAuth();
  const { t, lang } = useLang();
  const next = useMemo(nextTarget, []);
  const fromSignup = /(^|&)mode=signup/.test(window.location.hash.split('?')[1] || '');
  const [mode, setMode] = useState<Mode>(fromSignup ? 'up' : 'in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (a.user && a.ready) {
      const id = window.setTimeout(() => go(next), done ? 420 : 120);
      return () => window.clearTimeout(id);
    }
  }, [a.user, a.ready, done, next]);

  const say = (r: { ok: boolean; message: string }, fallback: string) => {
    const text = r.ok ? r.message : (humanizeAuthError(r.message, fallback, lang) || fallback);
    setMsg({ ok: r.ok, text });
    return r.ok;
  };

  const reset = (m: Mode) => {
    setMode(m); setMsg(null); setPassword(''); setConfirm('');
  };

  const signIn = async () => {
    if (!isEmail(email.trim())) { setMsg({ ok: false, text: t('请输入正确的邮箱地址', 'Enter a valid email address') }); return; }
    if (!password) { setMsg({ ok: false, text: t('请输入密码', 'Enter your password') }); return; }
    const r = await a.signInWithPassword(email.trim(), password);
    if (say(r, t('登录失败，请检查邮箱与密码', 'Sign-in failed — check your email and password'))) setDone(true);
  };

  const signUp = async () => {
    if (!isEmail(email.trim())) { setMsg({ ok: false, text: t('请输入正确的邮箱地址', 'Enter a valid email address') }); return; }
    if (password.length < 8) { setMsg({ ok: false, text: t('密码至少 8 位', 'Passwords must be at least 8 characters') }); return; }
    if (password !== confirm) { setMsg({ ok: false, text: t('两次输入的密码不一致', 'The two passwords do not match') }); return; }
    const r = await a.startSignup(email.trim(), password);
    if (say(r, t('注册失败，请稍后重试', 'Sign-up failed — please try again'))) setDone(true);
  };

  const busy = a.busy;
  const title = mode === 'in' ? t('登录', 'Sign in') : t('创建账户', 'Create account');

  return <div className="lg">
    <BrandField />
    <section className="lg-panel">
      <header className="lg-top">
        <a className="lg-brand" href="#/" onClick={(e) => { e.preventDefault(); go('/'); }}>
          <span className="lg-brand-name">Luna<i>Sol</i></span>
        </a>
        <div className="lg-toggle" role="tablist" aria-label={t('登录或创建账户', 'Sign in or create account')}>
          <button role="tab" aria-selected={mode === 'in'} className={mode === 'in' ? 'is-on' : ''} onClick={() => reset('in')}>{t('登录', 'Sign in')}</button>
          <button role="tab" aria-selected={mode === 'up'} className={mode === 'up' ? 'is-on' : ''} onClick={() => reset('up')}>{t('创建账户', 'Create account')}</button>
        </div>
      </header>

      <div className="lg-form">
        <h1 className="lg-h1">{title}</h1>

        {!a.configured && <p className="lg-msg is-warn">
          {t('当前构建未配置 Supabase 公开参数，登录不可用。', 'This build has no Supabase credentials, so signing in is unavailable.')}
        </p>}
        {a.configured && !a.originOk && <p className="lg-msg is-warn">
          {t('Supabase 的站点地址与回跳白名单还没配好，登录可能失败。', 'Supabase site URL / redirect allow list is not configured, so sign-in may fail.')}
        </p>}

        <p className="lg-sub">
          {mode === 'in'
            ? t('用注册时的邮箱和密码继续。', 'Continue with the email and password you registered.')
            : t('同一个邮箱可以创建新账号，创建后直接进入。', 'Create an account with an email; you are signed in right after.')}
        </p>

        <label className="lg-label" htmlFor="lg-email">{t('邮箱地址', 'Email address')}</label>
        <input id="lg-email" className="lg-input" type="email" inputMode="email" autoComplete="email"
          spellCheck={false} value={email} placeholder={t('请输入您的电子邮件地址', 'Enter your email address')}
          onChange={(e) => { setEmail(e.target.value); setMsg(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter') void (mode === 'in' ? signIn() : undefined); }} />

        <label className="lg-label" htmlFor="lg-pw">{mode === 'in' ? t('密码', 'Password') : t('设置密码', 'Password')}</label>
        <input id="lg-pw" className="lg-input" type="password"
          autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password}
          placeholder={mode === 'in' ? t('你的登录密码', 'Your password') : t('至少 8 位', 'At least 8 characters')}
          onChange={(e) => { setPassword(e.target.value); setMsg(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && mode === 'in') void signIn(); }} />

        {mode === 'up' && <>
          <label className="lg-label" htmlFor="lg-pw2">{t('确认密码', 'Confirm password')}</label>
          <input id="lg-pw2" className="lg-input" type="password" autoComplete="new-password" value={confirm}
            placeholder={t('再次输入密码', 'Enter the password again')}
            onChange={(e) => { setConfirm(e.target.value); setMsg(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') void signUp(); }} />
        </>}

        <button className="lg-primary" disabled={busy || !email.trim() || !password} onClick={() => void (mode === 'in' ? signIn() : signUp())}>
          {busy ? t('处理中…', 'Working…') : (mode === 'in' ? t('登录', 'Sign in') : t('创建账户', 'Create account'))}<span aria-hidden>→</span>
        </button>

        <p className="lg-hint">
          {mode === 'in'
            ? <>{t('还没有账号？', 'New here?')} <button onClick={() => reset('up')}>{t('创建账户', 'Create account')}</button></>
            : <>{t('已有账号？', 'Already registered?')} <button onClick={() => reset('in')}>{t('去登录', 'Sign in')}</button></>}
        </p>

        {msg && <p className={`lg-msg ${msg.ok ? 'is-ok' : 'is-bad'}`}>{msg.text}</p>}
        {a.error && a.error !== msg?.text && <p className="lg-msg is-bad">{a.error}</p>}

        <p className="lg-legal">
          {t('继续即表示你已阅读并同意', 'By continuing you agree to the')}
          <a href="./terms/">{t('《服务条款》', 'Terms of Service')}</a>
          {t('与', 'and')}
          <a href="./privacy/">{t('《隐私说明》', 'Privacy Notice')}</a>
        </p>
      </div>

      <footer className="lg-foot">
        <span className="lg-foot-word">Luna<i>Sol</i></span>
        <span className="lg-foot-help">
          {t('需要帮助？', 'Need help?')} <a href="mailto:solyoungwork@gmail.com">solyoungwork@gmail.com</a>
        </span>
      </footer>
    </section>
  </div>;
}
