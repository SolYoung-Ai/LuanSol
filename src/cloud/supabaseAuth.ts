/* ============================================================
 * Supabase Auth 适配器（2026-11-30）
 * ------------------------------------------------------------
 * 只做认证，不碰数据库：
 *   - 密码登录 / 注册（邮箱 + 密码）
 *   - 邮箱验证码（Supabase 的 email OTP，需在控制台配置 SMTP 与模板）
 *   - Google OAuth（需在 Supabase 控制台启用 provider）
 *   - 改密、改资料、退出、会话恢复
 *
 * 对外暴露的仍是 sdk.ts 里的 CloudAuthApi 接口，
 * 所以 auth.tsx / 登录页 / 账号页的调用方式不用改。
 * ============================================================ */
import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';
import { CLOUD_SITE_URL, SUPABASE, supabaseConfigured } from './config';
import type { CloudAuthApi, Err, LinkVerifyCallback, OtpCallback, RawSession, RawUser } from './sdk';

let client: SupabaseClient | null = null;

/** 单例客户端：未配置时返回 null，调用点据此走“未配置”分支 */
export function supabase(): SupabaseClient | null {
  if (!supabaseConfigured) return null;
  if (client) return client;
  client = createClient(SUPABASE.url, SUPABASE.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      // PKCE 比 implicit 安全：回调只带 code，令牌不落在 URL 里。
      flowType: 'pkce',
      storageKey: 'lunasol.auth.v1',
    },
  });
  return client;
}

const metaOf = (u: User | null | undefined): Record<string, unknown> =>
  (u?.user_metadata || {}) as Record<string, unknown>;

function rawUser(u: User | null | undefined): RawUser | undefined {
  if (!u) return undefined;
  const m = metaOf(u);
  const name = String(m.name || m.nickName || m.full_name || '');
  const username = String(m.username || '');
  return {
    id: u.id,
    email: u.email || '',
    phone: u.phone || '',
    username,
    user_metadata: {
      name,
      username,
      nickName: String(m.nickName || name),
      avatarUrl: String(m.avatarUrl || ''),
    },
  };
}

function rawSession(s: Session | null | undefined): RawSession {
  if (!s) return null;
  return { access_token: s.access_token, user: rawUser(s.user) };
}

/** Supabase 的 AuthError → 现有的 {message} 信封 */
const errOf = (e: unknown): Err => {
  if (!e) return null;
  const m = (e as { message?: string }).message;
  return { message: m ? String(m) : String(e) };
};

/** OAuth / 邮件链接统一回到站点根：本站是 hash 路由，
 *  带上 # 会让 ?code= 落进 hash 里，SDK 从 location.search 读不到。 */
function redirectTo(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const isLocal = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(window.location.hostname);
  return isLocal ? `${window.location.origin}${window.location.pathname}` : CLOUD_SITE_URL;
}

let api: CloudAuthApi | null = null;

export function createSupabaseAuth(): CloudAuthApi | null {
  const sb = supabase();
  if (!sb) return null;
  if (api) return api;

  const verifySession = async (r: { data: { user: User | null; session: Session | null }; error: unknown }) => ({
    data: { user: rawUser(r.data.user), session: rawSession(r.data.session) },
    error: errOf(r.error),
  });

  api = {
    async signInWithPassword(p) {
      const email = String(p.email || '').trim();
      const password = String(p.password || '');
      if (!email) return { error: { message: 'Email is required' } };
      const r = await sb.auth.signInWithPassword({ email, password });
      return verifySession(r);
    },

    async signUp(p) {
      const email = String(p.email || '').trim();
      const password = String(p.password || '');
      if (!email) return { error: { message: 'Email is required' } };
      const r = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo() } });
      if (r.error) return { data: null, error: errOf(r.error) };

      const verifyOtp: OtpCallback = async ({ token }) => {
        const v = await sb.auth.verifyOtp({ email, token: String(token).trim(), type: 'signup' });
        return verifySession(v);
      };
      return {
        data: { user: rawUser(r.data.user), session: rawSession(r.data.session), verifyOtp },
        error: null,
      };
    },

    async signInWithOtp(p) {
      const email = String(p.email || '').trim();
      if (!email) return { error: { message: 'Email is required' } };
      // shouldCreateUser=false：未注册的邮箱直接报错，前端据此提示去注册，
      // 避免“验证码登录”静默给别人建一个没有密码的空账号。
      const { error } = await sb.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: redirectTo() },
      });
      if (error) return { data: null, error: errOf(error) };

      const verifyOtp: OtpCallback = async ({ token }) => {
        const v = await sb.auth.verifyOtp({ email, token: String(token).trim(), type: 'email' });
        return verifySession(v);
      };
      return { data: { verifyOtp }, error: null };
    },

    async signInWithOAuth(p) {
      const r = await sb.auth.signInWithOAuth({
        // 现有 UI 只出现 Google；保留字符串透传以便将来加 provider
        provider: p.provider as 'google',
        options: { redirectTo: p.redirectTo || redirectTo() },
      });
      return { data: r.data, error: errOf(r.error) };
    },

    async getSession() {
      const r = await sb.auth.getSession();
      return { data: { session: rawSession(r.data.session) }, error: errOf(r.error) };
    },

    async getUser() {
      const r = await sb.auth.getUser();
      return { data: { user: rawUser(r.data.user) }, error: errOf(r.error) };
    },

    async reauthenticate() {
      // 改密前用邮箱 OTP 再验证一次身份（需控制台配好 SMTP 才能收到验证码）
      const email = (await sb.auth.getSession()).data.session?.user?.email || '';
      if (!email) return { data: null, error: { message: '当前账号没有邮箱' } };
      const { error } = await sb.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: redirectTo() },
      });
      if (error) return { data: null, error: errOf(error) };

      const updateUser = async ({ nonce, password }: { nonce: string | number; password: string }) => {
        const v = await sb.auth.verifyOtp({ email, token: String(nonce).trim(), type: 'email' });
        if (v.error) return { error: errOf(v.error) };
        const r = await sb.auth.updateUser({ password });
        return { data: { user: rawUser(r.data.user) }, error: errOf(r.error) };
      };
      return { data: { updateUser }, error: null };
    },

    async resetPasswordForOld(p) {
      // 从本地会话读邮箱，不额外打 /auth/v1/user：这条链路在弱网下容易超时，
      // 而且邮箱本来就在已恢复的会话里，没必要再多一次网络往返。
      const s = (await sb.auth.getSession()).data.session;
      const email = s?.user?.email || '';
      if (!email) return { error: { message: '登录状态已失效，请重新登录后再改密码' } };
      // 先用旧密码真实登录一次，密码不对就不放行改密
      const check = await sb.auth.signInWithPassword({ email, password: p.old_password });
      if (check.error) return verifySession(check);
      const r = await sb.auth.updateUser({ password: p.new_password });
      return { data: { user: rawUser(r.data.user) }, error: errOf(r.error) };
    },

    async updateUser(p) {
      if (!p.email) return { data: null, error: { message: '目前只支持换绑邮箱' } };
      const email = String(p.email).trim();
      const r = await sb.auth.updateUser({ email });
      if (r.error) return { data: null, error: errOf(r.error) };
      const verifyOtp: LinkVerifyCallback = async ({ token }) => {
        const v = await sb.auth.verifyOtp({ email, token: String(token).trim(), type: 'email_change' });
        return { data: { user: rawUser(v.data.user), session: rawSession(v.data.session) }, error: errOf(v.error) };
      };
      return { data: { user: rawUser(r.data.user), verifyOtp }, error: null };
    },

    async updateUserBasicInfo(p) {
      const data: Record<string, unknown> = {};
      if (typeof p.nickName === 'string') {
        data.name = p.nickName;
        data.nickName = p.nickName;
      }
      if (typeof p.avatarUrl === 'string') data.avatarUrl = p.avatarUrl;
      if (!Object.keys(data).length) return { error: null };
      const r = await sb.auth.updateUser({ data });
      return { error: errOf(r.error) };
    },

    async signOut() {
      const r = await sb.auth.signOut();
      return { data: r.error ? null : {}, error: errOf(r.error) };
    },

    async getAccessToken() {
      const r = await sb.auth.getSession();
      return { accessToken: r.data.session?.access_token || '', env: '' };
    },

    onAuthStateChange(cb) {
      const sub = sb.auth.onAuthStateChange((event, session) => {
        cb(event, rawSession(session));
      });
      return { data: { subscription: { unsubscribe: () => sub.data.subscription.unsubscribe() } } };
    },
  };

  return api;
}
