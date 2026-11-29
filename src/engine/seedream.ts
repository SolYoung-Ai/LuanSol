/* ============================================================
 * 生图入口（2026-11-30）
 * ------------------------------------------------------------
 * 原来的生图/拆图全部由自有云函数代理，云函数已随 CloudBase 一起下线。
 * 现在前端不再保留任何代理地址、平台令牌或登录态请求头。
 *
 * 没有服务端就没有可信的计费与审核，因此这里不做「假成功」：
 * 相关入口会直接返回明确的不可用原因。
 * 文本 AI 仍走用户自带 Key 的浏览器直连（见 engine/llm.ts）。
 * ============================================================ */
import type { ImageTier } from '../types';

const UNAVAILABLE = '生图服务已下线：当前版本不再提供云端生图（原云函数后端已移除）';

export async function callImage(_prompt: string, _opts: {
  tier: ImageTier;
  referenceImage?: string;
  referenceImages?: string[];
  uid?: string;
  size?: string;
  signal?: AbortSignal;
}): Promise<string> {
  throw new Error(UNAVAILABLE);
}

/** 旧名字保留一个别名，避免遗漏的引用直接炸掉；新代码一律用 callImage。 */
export const callSeedream = callImage;

export interface StudioAIOpts {
  mode: 'concept' | 'asset';
  prompt: string;
  size?: string;
  signal?: AbortSignal;
  jobId?: string;
  uid?: string;
  projectId?: string;
}

export interface StudioAIResult {
  jobId: string;
  dataUrl: string;
  cost: number;
  balance: number;
  model: string;
  assetUrl?: string;
  assetId?: string;
}

/** 5.5 完整概念图 / 独立透明素材：依赖已下线的云函数，明确不可用。 */
export async function callStudioAI(_opt: StudioAIOpts): Promise<StudioAIResult> {
  throw new Error(UNAVAILABLE);
}

export interface LayerSplitOpts {
  image: string;
  prompt?: string;
  maxImages?: number;
  textRecognition?: boolean;
  size?: string;
  signal?: AbortSignal;
  jobId?: string;
  uid?: string;
}

/** 官方图层拆分：依赖已下线的云函数，明确不可用。 */
export async function callLayerSplit(_opt: LayerSplitOpts): Promise<unknown> {
  throw new Error(UNAVAILABLE);
}
