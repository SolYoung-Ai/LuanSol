/* LunaSol 精简版共享类型：只保留账号、AI 设置与对话。 */

/** AI 接入模式：当前只有「关闭」和「浏览器自带 Key 直连」。
 *  proxy 仅用于识别老配置，迁移后不会再生效。 */
export type AIProviderMode = 'off' | 'browser' | 'proxy';

export interface AISettings {
  mode: AIProviderMode;
  /** 选中的厂商预设 id（见 cloud/vendors.ts） */
  vendor?: string;
  baseUrl: string;
  apiKey: string;
  /** 历史字段，保留以兼容老 localStorage；新配置恒为空 */
  proxyToken: string;
  textModel: string;
  temperature: number;
  retries: number;
  lastTest: { ok: boolean; at: number; message: string } | null;
  /** 配置版本，用于一次性清理老代理配置 */
  rev?: number;
}

export interface LunaMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  at: number;
  error?: boolean;
  cancelled?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  messages: LunaMessage[];
  createdAt: number;
  updatedAt: number;
}
