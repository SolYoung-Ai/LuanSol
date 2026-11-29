/* 全局 UI 状态：精简版只保留 toast。
 * 项目、积分、云同步等业务状态已随包装工作台一起移除。 */
import React, { createContext, useContext, useState } from 'react';

interface AppCtx {
  toast: string | null;
  setToast: (t: string | null) => void;
}

const Ctx = createContext<AppCtx | null>(null);

export const useApp = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('AppContext missing');
  return c;
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<string | null>(null);
  return <Ctx.Provider value={{ toast, setToast }}>{children}</Ctx.Provider>;
}

/** toast 语气：仅用于样式，不改变文案。 */
export const toastTone = (t: string | null): 'ok' | 'warn' => (t && /失败|错误|不可用|请填|请输入/.test(t) ? 'warn' : 'ok');
