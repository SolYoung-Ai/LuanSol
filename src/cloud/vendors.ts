/* 文本模型厂商预设（BYOK）：用户自己选厂商、粘 Key，其余自动填好。 */
export interface Vendor {
  id: string;
  name: string;
  note: string;
  /** OpenAI 兼容 base URL（不含 /chat/completions） */
  baseUrl: string;
  textModel: string;
  keyUrl: string;
  hints?: { keyPrefix?: string; note?: string };
}

export const VENDORS: Vendor[] = [
  { id: 'ark', name: '火山方舟（豆包）', note: '国内直连，模型名填你的推理接入点 ID', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', textModel: 'deepseek-v4-1-flash-261017', keyUrl: 'https://console.volcengine.com/ark', hints: { note: '模型名需与你控制台里「开通的推理接入点 ID」一致。' } },
  { id: 'deepseek', name: 'DeepSeek', note: '对话性价比高', baseUrl: 'https://api.deepseek.com/v1', textModel: 'deepseek-chat', keyUrl: 'https://platform.deepseek.com/api_keys', hints: { keyPrefix: 'sk-' } },
  { id: 'openai', name: 'OpenAI', note: 'GPT 系列', baseUrl: 'https://api.openai.com/v1', textModel: 'gpt-4o-mini', keyUrl: 'https://platform.openai.com/api-keys', hints: { keyPrefix: 'sk-', note: '国内需自备可访问的网络。' } },
  { id: 'moonshot', name: '月之暗面 Kimi', note: '长文本见长，国内可用', baseUrl: 'https://api.moonshot.cn/v1', textModel: 'moonshot-v1-8k', keyUrl: 'https://platform.moonshot.cn/console/api-keys', hints: { keyPrefix: 'sk-' } },
  { id: 'zhipu', name: '智谱 GLM', note: 'GLM 系列', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', textModel: 'glm-4-flash', keyUrl: 'https://bigmodel.cn/usercenter/apikeys', hints: {} },
  { id: 'dashscope', name: '阿里通义（DashScope）', note: 'Qwen 系列', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', textModel: 'qwen-plus', keyUrl: 'https://bailian.console.aliyun.com/', hints: { keyPrefix: 'sk-' } },
  { id: 'custom', name: '自定义（OpenAI 兼容）', note: '任何支持 /chat/completions 的服务', baseUrl: '', textModel: '', keyUrl: '', hints: { note: 'base URL 填到版本段（如 /v1）；系统会自动拼 /chat/completions。' } },
];

export function findVendor(id: string): Vendor | undefined {
  return VENDORS.find((v) => v.id === id);
}

/** 选厂商后自动填端点与模型；已经手填过的值不覆盖。 */
export function applyVendor(v: Vendor, prev?: { baseUrl: string; textModel: string }) {
  return {
    baseUrl: prev?.baseUrl?.trim() ? prev.baseUrl : v.baseUrl,
    textModel: prev?.textModel?.trim() ? prev.textModel : v.textModel,
  };
}
