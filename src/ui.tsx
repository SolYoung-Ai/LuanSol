/* 精简后的基础 UI：路由 hook、跳转、按钮。旧侧栏与旧导航已删除。 */
import React, { useEffect, useState } from 'react';

export function useHash() {
  const [hash, setHash] = useState(() => window.location.hash.replace(/^#/, '') || '/');
  useEffect(() => {
    const h = () => setHash(window.location.hash.replace(/^#/, '') || '/');
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  return hash;
}

export const go = (path: string) => {
  window.location.hash = path.startsWith('/') ? path : `/${path}`;
  window.scrollTo(0, 0);
};

export function Button({ variant = 'dark', size = 'md', children, className = '', ...rest }: {
  variant?: 'dark' | 'light' | 'ghost' | 'warm';
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
  className?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...rest} className={`btn btn-${variant} btn-${size} ${className}`}>{children}</button>;
}
