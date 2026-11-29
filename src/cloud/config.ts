/* ============================================================
 * LunaSol 公开配置（2026-11-30）
 * ------------------------------------------------------------
 * 后端已从 CloudBase 换成 Supabase（仅用 Auth，不建业务表）：
 *   - SUPABASE.url / anonKey：可随前端发布的公开参数，
 *     真正的权限由 Supabase 的 RLS 与会话令牌控制；
 *   - 不要在这里放 service_role key、数据库密码或任何后端密钥。
 *
 * 数据库、积分、云同步仍然关闭：项目与对话只存本机。
 * 登录态是真实的（Supabase Auth），但登录不改变数据存在哪里。
 * ============================================================ */
/** Node 测试环境没有 import.meta.env，这里做一次兜底，避免测试挂掉 */
const env: Record<string, string> =
  ((import.meta as unknown as { env?: Record<string, string> }).env) || {};

export const SUPABASE = {
  url: (env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, ''),
  anonKey: (env.VITE_SUPABASE_ANON_KEY || '').trim(),
} as const;

/** Supabase 认证是否可用：两个公开值齐全即视为已配置 */
export const supabaseConfigured = Boolean(SUPABASE.url && SUPABASE.anonKey);

/** 旧 CloudBase 配置只剩 AI 代理地址（当前为空，BYOK 直连厂商时不使用）。 */
export const CLOUD = {
  // 本地 dev 走 Vite 代理（相对路径，规避 CORS）；生产构建用完整网关地址。
  aiBaseUrl: env.DEV
    ? '/lunasol-ai'
    : (env.VITE_LUNASOL_AI_BASE_URL || '').trim().replace(/\/+$/, ''),
  aiToken: (env.VITE_LUNASOL_AI_TOKEN || '').trim(),
} as const;

/** 云同步开关（2026-11-26）。
 *  false = 设计稿与对话只存本机（localStorage），完全不读写云端；
 *  登录态与 AI 调用不受影响 —— 它们各自走 Supabase Auth / 用户自己的 Key。 */
export const CLOUD_SYNC = false;

/** 本地数据模式（2026-11-28）：LunaSol 现在是「纯静态工具 + 自带 AI Key」。
 *  数据库、积分、聊天同步一律不发请求；登录（Supabase Auth）不受此开关影响。 */
export const LOCAL_ONLY = true;

/** 正式站点（GitHub Pages 自定义域名 luna.solyoung.top）。OAuth 回跳与邮件链接都指到这里。 */
export const CLOUD_SITE_URL = 'https://luna.solyoung.top/';

/** 数据库 / 云同步是否可用。
 *  2026-11-30 起只接了 Supabase Auth，没有建任何业务表，所以这里恒为 false ——
 *  调用点据此走本地分支，不会因为「登录了」就去查余额或拉聊天记录。 */
export function cloudOriginSupported(): boolean {
  return false;
}

/** DeepSeek 后台代理 preset：切到 proxy 模式，模型名留空由后台决定。 */
export function deepSeekPreset() {
  return {
    mode: 'proxy' as const,
    baseUrl: CLOUD.aiBaseUrl,
    proxyToken: CLOUD.aiToken,
    apiKey: '',
    textModel: '',
    imageModel: '',
    imageEnabled: false,
  };
}

export const deepSeekReady = Boolean(CLOUD.aiBaseUrl && CLOUD.aiToken);
