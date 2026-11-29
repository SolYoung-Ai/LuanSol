/* 全站顶部导航：首页 / Luna AI / 关于，右侧只放语言与账户。 */
import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../cloud/auth';
import { go, useHash } from '../ui';
import { useLang } from '../i18n';

export function SiteLogo({ onClick, sub = false }: { onClick?: () => void; sub?: boolean }) {
  const { t } = useLang();
  return <button className="site-logo" onClick={onClick || (() => go('/'))} aria-label={t('LunaSol 首页', 'LunaSol home')}>
    <svg className="site-logo-mark" viewBox="0 0 64 64" aria-hidden>
      <circle cx="37" cy="35" r="21.5" fill="#161616" />
      <circle cx="27" cy="29" r="21.5" fill="#F47735" />
    </svg>
    <b>Luna<i>Sol</i></b>
    {sub && <span>{t('AI 助手与创意工具', 'AI assistant and creative tools')}</span>}
  </button>;
}

export default function SiteNav({ onLogin }: { onLogin: () => void }) {
  const hash = useHash();
  const auth = useAuth();
  const { lang, setLang, t } = useLang();
  const [stuck, setStuck] = useState(false);
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const path = hash.split('?')[0];
  const user = auth.user;
  const name = user?.label || '';

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMenu(false); setSheet(false);
  }, [path]);

  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [menu]);

  return <>
    <nav className={`site-nav ${stuck ? 'is-stuck' : ''} ${menu ? 'has-pop' : ''}`} aria-label={t('主导航', 'Main')}>
      <div className="site-wrap site-nav-in">
        <SiteLogo />
        <div className="site-links">
          <button className={`site-link ${path === '/' ? 'is-on' : ''}`} onClick={() => go('/')}>{t('首页', 'Home')}</button>
          <button className={`site-link ${path.startsWith('/luna') ? 'is-on' : ''}`} onClick={() => go('/luna')}>Luna AI</button>
          <button className={`site-link ${path === '/about' ? 'is-on' : ''}`} onClick={() => go('/about')}>{t('关于', 'About')}</button>
        </div>

        <div className="site-actions" ref={menuRef}>
          {!user && <button className="site-login" onClick={() => onLogin()}>{t('登录', 'Log in')}</button>}
          {user && <>
            <button className="site-user" onClick={() => setMenu((v) => !v)} aria-expanded={menu} aria-haspopup="menu">
              <span className="site-user-av">{name ? name.slice(0, 1).toUpperCase() : 'U'}</span>
              <span className="site-user-name">{name || user.email}</span>
              <svg className="site-user-caret" viewBox="0 0 12 12" aria-hidden>
                <path d="M3 4.6 6 7.6 9 4.6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {menu && <div className="site-menu" role="menu">
              <div className="site-menu-head">
                <div className="site-menu-name">{name || t('已登录', 'Signed in')}</div>
                <div className="site-menu-mail">{user.email || user.account || ''}</div>
              </div>
              <button className="site-menu-item" role="menuitem" onClick={() => { setMenu(false); go('/account'); }}>
                {t('账户设置', 'Account')} <em>→</em>
              </button>
              <button className="site-menu-item" role="menuitem" onClick={() => { setMenu(false); go('/settings'); }}>
                {t('AI 设置', 'AI settings')} <em>→</em>
              </button>
              <button className="site-menu-item" role="menuitem" onClick={() => { setMenu(false); go('/about'); }}>
                {t('关于与帮助', 'About & help')} <em>→</em>
              </button>
              <button className="site-menu-item is-danger" role="menuitem"
                onClick={async () => { setMenu(false); await auth.signOut(); go('/'); }}>
                {t('退出登录', 'Log out')}
              </button>
            </div>}
          </>}

          {!user && <button className="site-lang" onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')} aria-label={t('切换语言', 'Switch language')}>
            {lang === 'zh' ? 'EN' : '中'}
          </button>}

          <button className="site-burger" aria-expanded={sheet} aria-label={t('菜单', 'Menu')} onClick={() => setSheet((v) => !v)}><i /></button>
        </div>
      </div>
    </nav>

    {sheet && <div className="site-sheet">
      <button className="site-sheet-link" onClick={() => go('/')}>{t('首页', 'Home')}<span>→</span></button>
      <button className="site-sheet-link" onClick={() => go('/luna')}>Luna AI<span>→</span></button>
      <button className="site-sheet-link" onClick={() => go('/about')}>{t('关于', 'About')}<span>→</span></button>
      {user
        ? <>
          <button className="site-sheet-link" onClick={() => go('/account')}>{t('账户设置', 'Account')}<span>→</span></button>
          <button className="site-sheet-link" onClick={() => go('/settings')}>{t('AI 设置', 'AI settings')}<span>→</span></button>
          <button className="site-sheet-link" onClick={async () => { setSheet(false); await auth.signOut(); go('/'); }}>
            {t('退出登录', 'Log out')}<span>→</span>
          </button>
        </>
        : <button className="site-sheet-link" onClick={() => { setSheet(false); onLogin(); }}>
          {t('登录 / 注册', 'Log in')}<span>→</span>
        </button>}
      <div className="site-sheet-foot">
        <span>LunaSol © 2026</span>
        <button className="site-lang" onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}>
          {lang === 'zh' ? 'EN' : '中文'}
        </button>
      </div>
    </div>}
  </>;
}
