/* ============================================================
 * 登录方式开关（Supabase Auth，2026-11-30）
 * ------------------------------------------------------------
 * 为什么是手写常量而不是从控制台读：
 *   Supabase 的 Auth 配置只有管理端能读（需要 service_role / 个人令牌），
 *   这些东西绝不能进前端。所以把控制台开关手工镜像在这里，
 *   由登录页与 auth 统一读取。改了 Supabase 控制台就要同步改这里，
 *   否则会出现「界面有入口、服务端已关闭」的假按钮。
 *
 * 2026-11-30 状态：
 *   邮箱 + 密码登录 / 注册  ✅ 开启（Supabase Email provider）
 *   邮箱验证码              ❌ 关闭（免费版内置邮件只能发默认模板、
 *                              且严格限速；没有接 SMTP 前收不到 6 位验证码）
 *   Google OAuth            ❌ 关闭（Supabase provider 未配置 Client ID/Secret）
 *   短信验证码              ❌ 永久关闭（成本约 0.05 元/条）
 *   确认邮箱                ❌ 关闭（控制台 Confirm email off，注册即登录）
 *   换绑邮箱                ❌ 暂不开放（同样依赖 SMTP 确认邮件）
 * ============================================================ */

export const LOGIN_CONFIG = {
  brand: {
    name: 'LunaSol',
    tagline: '人人都能成为设计师',
    logo: '/logo.png',
  },

  methods: {
    password: true,
    sms: false,
    /** 邮箱验证码：需要先在 Supabase 配 SMTP + 改模板加入 {{ .Token }} 才能开 */
    emailCode: false,
    google: false,
    wechat: false,
  },

  register: {
    enabled: true,
    mode: 'auto' as const,
  },

  emailOnly: true,
} as const;

/** 短信关闭时给用户的统一解释，避免各处写出不同口径。 */
export const NO_SMS_HINT = '本站已关闭短信验证码，请使用邮箱接收验证码';
export const NO_SMS_HINT_EN = 'SMS codes are disabled on this site — please receive the code by email';
