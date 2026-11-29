/* ============================================================
 * LunaSol 真实登录系统（Supabase Auth）
 * ------------------------------------------------------------
 *  - 会话判定只用 auth.getSession().data.session；
 *    不用已废弃的 getLoginState()/getUser() 冒充登录态。
 *  - 登录、注册、验证码、退出全部调用真实云端接口；
 *    失败原样展示 error.message，不伪造成功、不静默降级成本地假登录。
 *  - 用户名/密码登录：signInWithPassword（已实测返回 session 与 uid）。
 *  - 注册 / 验证码登录：控制台已关闭「短信验证码」（成本约 0.05 元/条），
 *    因此 signUp({email}) / signInWithOtp({email}) 只接受邮箱，
 *    由 keys.emailTarget() 在数据层兜底，任何路径都不会构造 phone 参数。
 *  - 密码登录仍允许手机号作为「账号」（不走短信通道，已注册用户可继续用）。
 * ============================================================ */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { authApi, type Err, type RawSession, type RawUser, type OtpCallback, type ReauthUpdate, type LinkVerifyCallback } from './sdk';
import { CLOUD_SITE_URL, supabaseConfigured } from './config';
import { humanizeAuthError, isSessionNoise } from './authErrors';
import { currentLang, tl } from '../langStore';
import { accountKey, emailTarget, isEmail } from './keys';
import { NO_SMS_HINT, NO_SMS_HINT_EN } from './loginConfig';

export { accountKey, emailTarget, isEmail, otpTarget } from './keys';

export interface AuthUser { id: string; label: string; account: string; avatarUrl: string; email: string; phone: string }

/** 登录不可用时的真实原因。
 *  SDK 未就绪有两种完全不同的情况，不能都报「未配置环境」——那会把
 *  「域名不在白名单」说成「没配环境」，属于错误信息误导。 */
function unavailable(action: string, actionEn: string): string {
  if (!supabaseConfigured) return tl(`尚未配置 Supabase，无法${action}`, `Supabase is not configured, so ${actionEn} is unavailable`);
  return tl(`登录服务未就绪，无法${action}，请刷新页面重试`, `The sign-in service is not ready, so ${actionEn} is unavailable. Please refresh the page and try again`);
}
export type CodeKind = 'signup' | 'login';
export type ActionResult = { ok: boolean; message: string };

interface AuthCtx {
  ready: boolean;
  configured: boolean;
  originOk: boolean;
  user: AuthUser | null;
  session: RawSession;
  pending: { kind: CodeKind; target: string } | null;
  busy: boolean;
  error: string | null;
  signInWithPassword: (account: string, password: string) => Promise<ActionResult>;
  startSignup: (target: string, password: string) => Promise<ActionResult>;
  startCodeLogin: (target: string) => Promise<ActionResult>;
  signInWithWechat: () => Promise<ActionResult>;
  /** 第三方 OAuth：Google（控制台已启用 Google Web 端） */
  signInWithGoogle: () => Promise<ActionResult>;
  verifyCode: (token: string) => Promise<ActionResult>;
  cancelCode: () => void;
  signOut: () => Promise<ActionResult>;
  /** 更新昵称 / 头像（真改 Supabase user_metadata） */
  updateProfile: (p: { nickName?: string; avatarUrl?: string }) => Promise<ActionResult>;
  /** 改密：先用旧密码真实登录一次校验身份，再设置新密码（不依赖邮件验证码） */
  changePassword: (oldPassword: string, newPassword: string) => Promise<ActionResult>;
  /** 改密第一步：向注册邮箱/手机发验证码（reauthenticate） */
  startPasswordChange: () => Promise<ActionResult>;
  /** 改密第二步：验证码 + 新密码完成设置 */
  confirmPasswordChange: (nonce: string, newPassword: string) => Promise<ActionResult>;
  /** 退出改密流程 */
  cancelPasswordChange: () => void;
  /** 改密验证码是否已发送（等待输入验证码与新密码） */
  reauthPending: boolean;
  /** 绑定/换绑邮箱或手机：第一步发验证码 */
  startLink: (kind: 'email' | 'phone', target: string) => Promise<ActionResult>;
  /** 绑定/换绑：校验验证码完成绑定 */
  verifyLink: (token: string) => Promise<ActionResult>;
  /** 退出绑定/换绑流程 */
  cancelLink: () => void;
  refreshUser: () => Promise<void>;
  linkPending: { kind: 'email' | 'phone'; target: string } | null;
  clearError: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);
export const useAuth = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('AuthContext missing');
  return c;
};

const errorMessage = (e: unknown, fallback: string) => {
  const m = (e as { message?: string } | null)?.message;
  return m ? String(m) : fallback;
};

function toUser(s?: RawSession): AuthUser | null {
  const src: RawUser | undefined = s?.user;
  if (!src) return null;
  const id = String(src.id || src.sub || src.uid || '');
  if (!id) return null;
  const account = String(src.email || src.phone || src.username || '');
  const label = src.user_metadata?.name || src.user_metadata?.nickName || src.user_metadata?.username || src.username || account || id;
  return {
    id,
    label: String(label),
    account,
    avatarUrl: String(src.user_metadata?.avatarUrl || ''),
    email: String(src.email || ''),
    phone: String(src.phone || ''),
  };
}

/** 生日走本机存储（SDK 用户资料里没有生日字段）：key 按用户隔离 */
export const birthdayKey = (uid: string) => `lunasol:birthday:${uid}`;
export const getBirthday = (uid: string): string => { try { return localStorage.getItem(birthdayKey(uid)) || ''; } catch { return ''; } };
export const setBirthday = (uid: string, v: string) => { try { v ? localStorage.setItem(birthdayKey(uid), v) : localStorage.removeItem(birthdayKey(uid)); } catch { /* 隐私模式 */ } };


export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [session, setSession] = useState<RawSession>(null);
  const [pending, setPending] = useState<{ kind: CodeKind; target: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const verifyRef = useRef<OtpCallback | null>(null);
  const reauthUpdateRef = useRef<ReauthUpdate | null>(null);
  const linkVerifyRef = useRef<LinkVerifyCallback | null>(null);
  const [linkPending, setLinkPending] = useState<{ kind: 'email' | 'phone'; target: string } | null>(null);
  const [reauthPending, setReauthPending] = useState(false);
  const configured = supabaseConfigured;
  const originOk = supabaseConfigured;

  const apply = useCallback((s: RawSession) => {
    setSession(s);
    setUser(toUser(s));
  }, []);

  useEffect(() => {
    /* 未配置 Supabase：不进登录态、不恢复会话、不订阅 auth 事件 */
    if (!supabaseConfigured) { apply(null); setReady(true); return; }
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    (async () => {
      try {
        // SDK 按需加载：未配置或域名不在白名单时直接跳过，不产生跨域噪音
        const auth = await authApi();
        if (!alive) return;
        if (!auth) { setReady(true); return; }
        const r = await auth.getSession();
        if (!alive) return;
        const raw = r.error?.message;
        // 本地 refresh token 被别的标签页/设备轮换过时，SDK 会在这里抛内部英文错误
        // （invalid refresh token. for it may be has been refreshed by other process）。
        // 这是后台自动恢复旧会话失败，与用户当前操作无关，用户也无从处理：
        // 静默清掉失效会话，让人直接看到登录表单，而不是一条吓人的红色英文。
        if (raw && isSessionNoise(raw)) {
          apply(null);
          try { await auth.signOut(); } catch { /* token 已失效，清不掉也不影响 */ }
          if (!alive) return;
          setError(null);
        } else {
          if (raw) setError(humanizeAuthError(raw, undefined, currentLang()));
          apply(r.data?.session || null);
        }
        try {
          const sub = auth.onAuthStateChange((event, s) => {
            if (event === 'SIGNED_OUT') { apply(null); return; }
            if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') apply(s || null);
          });
          unsubscribe = sub?.data?.subscription?.unsubscribe;
        } catch { /* 订阅失败不影响已取得的会话 */ }
      } catch (e) {
        if (alive) setError(errorMessage(e, tl('无法连接 Supabase 登录服务', 'Could not reach the Supabase sign-in service')));
      } finally { if (alive) setReady(true); }
    })();
    return () => { alive = false; unsubscribe?.(); };
  }, [apply]);

  const signInWithPassword = useCallback(async (account: string, password: string): Promise<ActionResult> => {
    // Supabase 的账号体系只有邮箱；先做本地校验并立即进入加载态，避免按钮无反馈
    const email = account.trim();
    if (!email || !password) return { ok: false, message: tl('请填写邮箱与密码', 'Enter your email and password') };
    if (!isEmail(email)) return { ok: false, message: tl('请使用邮箱地址登录', 'Sign in with an email address') };
    setBusy(true); setError(null);
    try {
      const auth = await authApi();
      if (!auth) { const m = unavailable('登录', 'sign in'); setError(m); return { ok: false, message: m }; }
      const r = await auth.signInWithPassword({ email, password });
      if (r.error) { const m = r.error.message || tl('登录失败', 'Sign-in failed'); setError(m); return { ok: false, message: m }; }
      if (!r.data?.session) { const m = tl('登录服务未返回会话，请重试', 'The sign-in service did not return a session — please try again'); setError(m); return { ok: false, message: m }; }
      apply(r.data.session);
      return { ok: true, message: tl('登录成功', 'Signed in') };
    } catch (e) {
      const m = errorMessage(e, tl('登录请求失败，请检查网络', 'Sign-in request failed — please check your network')); setError(m); return { ok: false, message: m };
    } finally { setBusy(false); }
  }, [apply]);

  const startSignup = useCallback(async (target: string, password: string): Promise<ActionResult> => {
    const t = emailTarget(target);
    if (!t) return { ok: false, message: tl(`请输入正确的邮箱地址。${NO_SMS_HINT}`, `Enter a valid email address. ${NO_SMS_HINT_EN}`) };
    if (password.length < 8) return { ok: false, message: tl('密码至少 8 位', 'Passwords must be at least 8 characters') };
    const auth = await authApi();
    if (!auth) return { ok: false, message: unavailable('注册', 'sign up') };
    setBusy(true); setError(null);
    try {
      const r = await auth.signUp({ ...t.key, password });
      if (r.error) { const m = r.error.message || tl('注册失败', 'Sign-up failed'); setError(m); return { ok: false, message: m }; }
      // Supabase 关闭“确认邮箱”时，signUp 直接带回会话：不再走验证码，直接登录
      if (r.data?.session) {
        apply(r.data.session);
        return { ok: true, message: tl('账号已创建并登录', 'Account created — you are signed in') };
      }
      if (!r.data?.verifyOtp) { const m = tl('注册服务未返回验证码校验入口', 'The sign-up service did not open code verification'); setError(m); return { ok: false, message: m }; }
      verifyRef.current = r.data.verifyOtp;
      setPending({ kind: 'signup', target: t.key.email });
      return { ok: true, message: tl(`验证码已发送到${t.key.email}，填写后完成注册并自动登录`, `We sent a code to ${t.key.email} — enter it to finish signing up; you will be signed in automatically`) };
    } catch (e) {
      const m = errorMessage(e, tl('注册请求失败，请检查网络', 'Sign-up request failed — please check your network')); setError(m); return { ok: false, message: m };
    } finally { setBusy(false); }
  }, []);

  /** 邮箱验证码登录。控制台「注册模式 = 自动注册并登录」，未注册邮箱由云端自动建号；
   *  若云端返回「用户不存在」，登录页会降级展示邮箱注册表单。 */
  const startCodeLogin = useCallback(async (target: string): Promise<ActionResult> => {
    const t = emailTarget(target);
    if (!t) return { ok: false, message: tl(`请输入正确的邮箱地址。${NO_SMS_HINT}`, `Enter a valid email address. ${NO_SMS_HINT_EN}`) };
    const auth = await authApi();
    if (!auth) return { ok: false, message: unavailable('使用验证码', 'sign in with a code') };
    setBusy(true); setError(null);
    try {
      const r = await auth.signInWithOtp(t.key);
      if (r.error) { const m = r.error.message || tl('验证码发送失败', 'Could not send the code'); setError(m); return { ok: false, message: m }; }
      if (!r.data?.verifyOtp) { const m = tl('登录服务未返回验证码校验入口', 'The sign-in service did not open code verification'); setError(m); return { ok: false, message: m }; }
      verifyRef.current = r.data.verifyOtp;
      setPending({ kind: 'login', target: t.key.email });
      return { ok: true, message: tl(`验证码已发送到${t.key.email}`, `We sent a code to ${t.key.email}`) };
    } catch (e) {
      const m = errorMessage(e, tl('验证码请求失败，请检查网络', 'Code request failed — please check your network')); setError(m); return { ok: false, message: m };
    } finally { setBusy(false); }
  }, []);

  const verifyCode = useCallback(async (token: string): Promise<ActionResult> => {
    if (!pending) return { ok: false, message: tl('请先获取验证码', 'Request a code first') };
    if (!/^\d{4,8}$/.test(token.trim())) return { ok: false, message: tl('验证码格式不正确', 'That code is not in a valid format') };
    setBusy(true); setError(null);
    try {
      const r = await verifyRef.current?.({ token: token.trim() });
      if (!r) { const m = tl('验证码已失效，请重新发送', 'That code has expired — request a new one'); setError(m); return { ok: false, message: m }; }
      if (r.error) { const m = r.error.message || tl('校验失败', 'Verification failed'); setError(m); return { ok: false, message: m }; }
      if (!r.data?.session) { const m = tl('校验通过但未获得会话，请重新登录', 'Verified, but no session was created — please sign in again'); setError(m); return { ok: false, message: m }; }
      apply(r.data.session);
      const done = pending.kind;
      setPending(null); verifyRef.current = null;
      return { ok: true, message: done === 'signup' ? tl('注册完成，已自动登录', 'Account created — you are signed in') : tl('登录成功', 'Signed in') };
    } catch (e) {
      const m = errorMessage(e, tl('验证码校验失败', 'Code verification failed')); setError(m); return { ok: false, message: m };
    } finally { setBusy(false); }
  }, [pending, apply]);

  const cancelCode = useCallback(() => { setPending(null); verifyRef.current = null; setError(null); }, []);

  /** 第三方 OAuth 的公共流程：发起授权 → 浏览器跳走 → 回到本站后由 SDK 用 URL 里的
   *  code 自动建会话（init 里开了 detectSessionInUrl）。
   *  redirectTo 只取 origin+pathname：本站是 hash 路由，带上 # 会让 ?code= 落进 hash 里，
   *  SDK 从 location.search 读不到。 */
  const startOAuth = useCallback(async (
    provider: 'wechat' | 'google',
    labelZh: string, labelEn: string,
  ): Promise<ActionResult> => {
    const auth = await authApi();
    if (!auth) return { ok: false, message: unavailable(labelZh, labelEn) };
    setBusy(true); setError(null);
    try {
      // 回跳地址固定用正式站点：Google 那边登记的是一个确定的字符串，
      // 若按当前访问域名生成，从其他镜像域名进来就会再撞一次
      // redirect_uri_mismatch。本机开发仍用本机地址。
      const isLocal = typeof window !== 'undefined'
        && /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(window.location.hostname);
      const redirectTo = typeof window === 'undefined'
        ? undefined
        : isLocal ? `${window.location.origin}${window.location.pathname}` : CLOUD_SITE_URL;
      const r = await (auth as unknown as {
        signInWithOAuth(p: { provider: string; redirectTo?: string }): Promise<{ data?: { url?: string } | null; error?: { message?: string } | null }>;
      }).signInWithOAuth({ provider, redirectTo });
      if (r?.error) {
        const m = r.error?.message || tl(`${labelZh}发起失败`, `Could not start ${labelEn}`);
        setError(m); return { ok: false, message: m };
      }
      // 新版 SDK 只返回授权地址，需要我们自己跳；老版本会自己跳，此时这段不会执行
      const url = r?.data?.url;
      if (url) window.location.assign(url);
      return { ok: true, message: tl(`正在跳转到${labelZh}授权…`, `Redirecting to ${labelEn}…`) };
    } catch (e) {
      const m = errorMessage(e, tl(`${labelZh}发起失败，请确认已在 Supabase 控制台启用该登录方式`, `Could not start ${labelEn} — make sure it is enabled in Supabase`));
      setError(m); return { ok: false, message: m };
    } finally { setBusy(false); }
  }, []);

  const signInWithWechat = useCallback(() => startOAuth('wechat', '微信登录', 'WeChat sign-in'), [startOAuth]);
  const signInWithGoogle = useCallback(() => startOAuth('google', '谷歌登录', 'Google sign-in'), [startOAuth]);

  const signOut = useCallback(async (): Promise<ActionResult> => {
    const auth = await authApi();
    if (!auth) return { ok: false, message: unavailable('退出登录', 'sign out') };
    setBusy(true);
    try {
      const r = await auth.signOut();
      if (r.error) { const m = r.error.message || tl('退出失败', 'Sign-out failed'); setError(m); return { ok: false, message: m }; }
      apply(null);
      return { ok: true, message: tl('已退出登录', 'Signed out') };
    } catch (e) {
      const m = errorMessage(e, tl('退出请求失败', 'Sign-out request failed')); setError(m); return { ok: false, message: m };
    } finally { setBusy(false); }
  }, [apply]);

  const updateProfile = useCallback(async (p: { nickName?: string; avatarUrl?: string }): Promise<ActionResult> => {
    const auth = await authApi();
    if (!auth?.updateUserBasicInfo) return { ok: false, message: unavailable('更新资料', 'update your profile') };
    setBusy(true); setError(null);
    try {
      const r = await auth.updateUserBasicInfo(p);
      if (!r) return { ok: true, message: tl('资料已保存', 'Profile saved') }; // 某些 SDK 版本不返回结果
      if (r.error) return { ok: false, message: r.error.message || tl('更新失败', 'Update failed') };
      // 立即拉一次最新会话，让昵称/头像在导航与账户页可见
      const g = await auth.getUser?.();
      if (g?.data?.user) { const cur = session; apply({ ...(cur || null), user: g.data.user } as RawSession); }
      return { ok: true, message: tl('资料已保存', 'Profile saved') };
    } catch (e) { return { ok: false, message: errorMessage(e, tl('更新失败', 'Update failed')) }; } finally { setBusy(false); }
  }, [apply, session]);

  /** 改密：先校验旧密码（真实 signInWithPassword），再更新密码。
   *  Supabase 没有「重新认证」接口，旧密码校验等价于一次重新登录。 */
  const changePassword = useCallback(async (oldPassword: string, newPassword: string): Promise<ActionResult> => {
    if (!oldPassword) return { ok: false, message: tl('请输入当前密码', 'Enter your current password') };
    if (newPassword.length < 8) return { ok: false, message: tl('新密码至少 8 位', 'New passwords must be at least 8 characters') };
    if (oldPassword === newPassword) return { ok: false, message: tl('新密码不能与当前密码相同', 'The new password must be different') };
    const auth = await authApi();
    if (!auth?.resetPasswordForOld) return { ok: false, message: unavailable('修改密码', 'change your password') };
    setBusy(true); setError(null);
    try {
      const r = await auth.resetPasswordForOld({ old_password: oldPassword, new_password: newPassword });
      if (r.error) { const m = r.error.message || tl('修改失败', 'Could not change the password'); setError(m); return { ok: false, message: m }; }
      if (r.data?.session) apply(r.data.session);
      else { const g = await auth.getSession?.(); if (g?.data?.session) apply(g.data.session); }
      return { ok: true, message: tl('密码已更新', 'Password updated') };
    } catch (e) {
      return { ok: false, message: errorMessage(e, tl('修改失败', 'Could not change the password')) };
    } finally { setBusy(false); }
  }, [apply]);

  // 改密第一步：向注册邮箱发送身份验证码（reauthenticate）
  const startPasswordChange = useCallback(async (): Promise<ActionResult> => {
    const auth = await authApi();
    if (!auth?.reauthenticate) return { ok: false, message: unavailable('修改密码', 'change your password') };
    setBusy(true); setError(null);
    try {
      const r = await auth.reauthenticate();
      if (r.error) return { ok: false, message: r.error.message || tl('验证码发送失败', 'Could not send the code') };
      if (!r.data?.updateUser) return { ok: false, message: tl('改密服务未返回验证入口', 'The password service did not open verification') };
      reauthUpdateRef.current = r.data.updateUser;
      setReauthPending(true);
      return { ok: true, message: tl('身份验证码已发送到注册邮箱', 'We sent a verification code to your registered email') };
    } catch (e) {
      return { ok: false, message: errorMessage(e, tl('验证码发送失败', 'Could not send the code')) };
    } finally { setBusy(false); }
  }, []);

  // 改密第二步：校验验证码并设置新密码
  const confirmPasswordChange = useCallback(async (nonce: string, newPassword: string): Promise<ActionResult> => {
    if (!reauthUpdateRef.current) return { ok: false, message: tl('请先获取身份验证码', 'Request a verification code first') };
    if (!/^\d{4,8}$/.test(nonce.trim())) return { ok: false, message: tl('验证码格式不正确', 'That code is not in a valid format') };
    if (newPassword.length < 8) return { ok: false, message: tl('新密码至少 8 位', 'New passwords must be at least 8 characters') };
    setBusy(true); setError(null);
    try {
      const r = await reauthUpdateRef.current({ nonce: nonce.trim(), password: newPassword });
      if (r.error) return { ok: false, message: r.error.message || tl('设置失败', 'Could not set the password') };
      if (r.data?.session) apply(r.data.session as RawSession);
      setReauthPending(false); reauthUpdateRef.current = null;
      return { ok: true, message: tl('密码已更新，下次可用邮箱 + 密码登录', 'Password updated — you can now sign in with email and password') };
    } catch (e) {
      return { ok: false, message: errorMessage(e, tl('设置失败', 'Could not set the password')) };
    } finally { setBusy(false); }
  }, [apply]);

  const cancelPasswordChange = useCallback(() => {
    setReauthPending(false); reauthUpdateRef.current = null; setError(null);
  }, []);

  const startLink = useCallback(async (kind: 'email' | 'phone', target: string): Promise<ActionResult> => {
    const auth = await authApi();
    if (!auth?.updateUser) return { ok: false, message: unavailable('绑定', 'link an account') };
    const v = target.trim();
    if (kind === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { ok: false, message: tl('请输入正确的邮箱地址', 'Enter a valid email address') };
    // 控制台已关闭短信验证码：在 auth 层直接拒绝，保证任何 UI 路径都不会产生短信费用
    if (kind === 'phone') return { ok: false, message: tl(NO_SMS_HINT, NO_SMS_HINT_EN) };
    setBusy(true); setError(null);
    try {
      const r = await auth.updateUser(kind === 'email' ? { email: v } : { phone: v });
      if (r.error) return { ok: false, message: r.error.message || tl('验证码发送失败', 'Could not send the code') };
      if (!r.data?.verifyOtp) return { ok: false, message: tl('绑定服务未返回验证码入口', 'The linking service did not return a verification step') };
      linkVerifyRef.current = r.data.verifyOtp;
      setLinkPending({ kind, target: v });
      return { ok: true, message: tl(`验证码已发送到${kind === 'email' ? '邮箱' : '手机'}，填写后完成绑定`, `We sent a code to your ${kind === 'email' ? 'email' : 'phone'} — enter it to finish linking`) };
    } catch (e) { return { ok: false, message: errorMessage(e, tl('验证码发送失败', 'Could not send the code')) }; } finally { setBusy(false); }
  }, []);

  const verifyLink = useCallback(async (token: string): Promise<ActionResult> => {
    if (!linkPending) return { ok: false, message: tl('请先发送验证码', 'Send a code first') };
    setBusy(true); setError(null);
    try {
      const arg = linkPending.kind === 'email'
        ? { token: token.trim(), email: linkPending.target }
        : { token: token.trim(), phone: linkPending.target };
      const r = await linkVerifyRef.current?.(arg);
      if (!r) return { ok: false, message: tl('验证码已失效，请重新发送', 'That code has expired — request a new one') };
      if (r.error) return { ok: false, message: r.error.message || tl('绑定失败', 'Linking failed') };
      // 绑定成功后拉取最新会话，刷新顶部绑定状态
      const g = await authApi();
      const latest = await g?.getSession?.();
      if (latest?.data?.session) apply(latest.data.session as RawSession);
      setLinkPending(null); linkVerifyRef.current = null;
      return { ok: true, message: tl('绑定成功', 'Linked') };
    } catch (e) { return { ok: false, message: errorMessage(e, tl('绑定失败', 'Linking failed')) }; } finally { setBusy(false); }
  }, [linkPending, apply]);

  const cancelLink = useCallback(() => {
    setLinkPending(null); linkVerifyRef.current = null; setError(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const auth = await authApi();
    const g = await auth?.getUser?.();
    if (g?.data?.user) apply({ ...(session || null), user: g.data.user } as RawSession);
  }, [apply, session]);

  // 对外只暴露「用户能看懂、且能据此行动」的文案：
  // 会话噪音一律变成 null（等于没有错误），其余翻成中文，未识别的保持原文。
  const visibleError = useMemo(() => {
    if (!error) return null;
    return humanizeAuthError(error, error, currentLang()) || null;
  }, [error]);

  const value = useMemo<AuthCtx>(() => ({
    ready, configured, originOk, user, session, pending, busy, error: visibleError, linkPending, reauthPending,
    signInWithPassword, startSignup, startCodeLogin, signInWithWechat, signInWithGoogle, verifyCode, cancelCode, signOut,
    updateProfile, changePassword, startPasswordChange, confirmPasswordChange, cancelPasswordChange, startLink, verifyLink, cancelLink, refreshUser,
    clearError: () => setError(null),
  }), [ready, configured, originOk, user, session, pending, busy, visibleError, linkPending, reauthPending, signInWithPassword, startSignup, startCodeLogin, signInWithWechat, signInWithGoogle, verifyCode, cancelCode, signOut, updateProfile, changePassword, startPasswordChange, confirmPasswordChange, cancelPasswordChange, startLink, verifyLink, cancelLink, refreshUser]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
