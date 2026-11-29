import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useApp, toastTone } from './store';
import { Button, go, useHash } from './ui';
import { ChatStoreProvider } from './cloud/useChatStore';
import { LunaLoader } from './components/LunaLoader';
import SiteNav from './site/SiteNav';
import SiteFooter from './components/SiteFooter';
import SiteIntro from './site/SiteIntro';
import { useLang } from './i18n';
import { lazyPage } from './lazyPage';

const SiteHome = lazyPage(() => import('./site/HomePage'));
const SiteAbout = lazyPage(() => import('./site/AboutPage'));
const Luna = lazyPage(() => import('./pages/luna'));
const Account = lazyPage(() => import('./pages/account'));
const Settings = lazyPage(() => import('./pages/settings'));
const Login = lazyPage(() => import('./pages/login'));

function PageFallback() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setShow(true), 150);
    return () => window.clearTimeout(t);
  }, []);
  return show ? <LunaLoader /> : null;
}

function RouteReady({ onReady }: { onReady: () => void }) {
  useEffect(() => { onReady(); }, [onReady]);
  return null;
}

function RouteBar({ active }: { active: boolean }) {
  const [show, setShow] = useState(false);
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (!active) { setShow(false); return; }
    const t = window.setTimeout(() => { setShow(true); setRun((n) => n + 1); }, 120);
    return () => window.clearTimeout(t);
  }, [active]);
  return <div className={`route-bar ${show ? 'is-on' : 'is-done'}`} aria-hidden><i key={run} /></div>;
}

export default function App() {
  const { t } = useLang();
  const hash = useHash();
  const { toast, setToast } = useApp();
  const mainRef = useRef<HTMLElement>(null);
  const requestLogin = useCallback((target?: string) => {
    const cur = (typeof target === 'string' && target) || window.location.hash.replace(/^#/, '') || '/';
    if (cur.startsWith('/login')) return;
    go(`/login?next=${encodeURIComponent(cur)}`);
  }, []);

  useEffect(() => {
    const reset = () => {
      window.scrollTo({ top: 0 });
      if (mainRef.current) mainRef.current.scrollTop = 0;
    };
    reset();
    const t = window.setTimeout(reset, 32);
    return () => window.clearTimeout(t);
  }, [hash]);

  const path = hash.split('?')[0];
  const [shown, setShown] = useState(hash);
  const navigating = shown !== hash;
  const markShown = useCallback(() => setShown(hash), [hash]);

  const isFullBleed = path.startsWith('/luna') || path === '/login';
  const isAuthPage = path === '/login';

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void import('./pages/luna');
      void import('./pages/account');
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  let page: React.ReactNode;
  if (path === '/') page = <SiteHome />;
  else if (path === '/about') page = <SiteAbout />;
  else if (isAuthPage) page = <Login />;
  else if (path.startsWith('/luna')) page = <Luna />;
  else if (path === '/account') page = <Account />;
  else if (path === '/settings') page = <Settings />;
  else page = <div className="page page-narrow">
    <h1>{t('页面不存在', 'Page not found')}</h1>
    <Button onClick={() => go('/')}>{t('回到首页', 'Back to home')}</Button>
  </div>;

  return <ChatStoreProvider>
    <div className={isAuthPage
      ? 'app no-side is-auth'
      : `site-root app is-site ${isFullBleed ? 'is-fullbleed' : ''} ${path.startsWith('/luna') ? 'is-luna' : ''}`}>
      <RouteBar active={navigating} />
      {isAuthPage ? <>
        <Suspense fallback={<PageFallback />}>
          {page}
          <RouteReady key={`ready:${hash}`} onReady={markShown} />
        </Suspense>
      </> : <>
        <SiteNav onLogin={requestLogin} />
        <main className="main" ref={mainRef}>
          <Suspense fallback={<div className="site-page" style={{ minHeight: '72vh' }} />}>
            {page}
            <RouteReady key={`ready:${hash}`} onReady={markShown} />
          </Suspense>
        </main>
        {path !== '/luna' && <SiteFooter />}
        <SiteIntro enabled={path === '/'} />
      </>}
      {toast && <div className={`toast ${toastTone(toast)}`} onClick={() => setToast(null)}><span aria-hidden>{toastTone(toast) === 'warn' ? '!' : '✓'}</span>{toast}</div>}
    </div>
  </ChatStoreProvider>;
}
