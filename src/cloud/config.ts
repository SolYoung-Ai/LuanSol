/* ============================================================
 * LunaSol 公开配置（2026-11-30）
 * ------------------------------------------------------------
 * 只有两样真实后端能力：
 *   1. Supabase Auth：邮箱 + 密码登录，仅此而已；
 *   2. 用户自带厂商 Key（BYOK）直连 AI，不经过任何自有服务器。
 *
 * 这里只有可以随前端发布的公开值。service_role key、数据库密码、
 * 厂商 API Key 一律不进仓库、不进前端、不进构建产物。
 * ============================================================ */

/** Supabase 公开参数（publishable key 可公开） */
const env = (import.meta.env || {}) as ImportMetaEnv;
export const SUPABASE = {
  url: (env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, ''),
  anonKey: (env.VITE_SUPABASE_ANON_KEY || '').trim(),
} as const;

/** Supabase 认证是否可用：两个公开值齐全即视为已配置 */
export const supabaseConfigured = Boolean(SUPABASE.url && SUPABASE.anonKey);

/** 云同步开关：恒为 false。项目、对话、积分只存本机，不发任何网络请求。 */
export const CLOUD_SYNC = false;

/** 本地数据模式：没有业务数据库、没有自有函数后端。 */
export const LOCAL_ONLY = true;

/** 正式站点（GitHub Pages 自定义域名 luna.solyoung.top）。 */
export const CLOUD_SITE_URL = 'https://luna.solyoung.top/';

/** 业务数据库是否可用：没有建任何业务表，恒为 false。 */
export function cloudOriginSupported(): boolean {
  return false;
}
