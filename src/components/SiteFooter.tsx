/* 站点页脚：只放现在真实存在的入口与法务页。 */
import React from 'react';
import { go } from '../ui';
import { useLang } from '../i18n';
import { SiteLogo } from '../site/SiteNav';

export default function SiteFooter() {
  const { t } = useLang();
  return <footer className="site-footer">
    <div className="site-wrap sf-in">
      <div className="sf-brand">
        <SiteLogo />
        <p>{t('一个更轻的 AI 工作台。', 'A lighter AI workspace.')}</p>
      </div>
      <nav className="sf-nav" aria-label={t('页脚导航', 'Footer')}>
        <button onClick={() => go('/')}>{t('首页', 'Home')}</button>
        <button onClick={() => go('/luna')}>Luna AI</button>
        <button onClick={() => go('/about')}>{t('关于', 'About')}</button>
        <button onClick={() => go('/settings')}>{t('AI 设置', 'AI settings')}</button>
      </nav>
      <div className="sf-legal">
        <a href="./terms/">{t('服务条款', 'Terms')}</a>
        <a href="./privacy/">{t('隐私说明', 'Privacy')}</a>
        <a href="./aup/">{t('使用规范', 'Acceptable use')}</a>
        <a href="mailto:solyoungwork@gmail.com">{t('联系我们', 'Contact')}</a>
        <span>© 2026 LunaSol</span>
      </div>
    </div>
  </footer>;
}
