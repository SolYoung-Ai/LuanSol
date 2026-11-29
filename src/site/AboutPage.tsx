/* 关于与帮助：只说明现在真实存在的东西，不再写已下线的功能。 */
import React from 'react';
import { go } from '../ui';
import { useLang } from '../i18n';
import { SiteLogo } from './SiteNav';
import './about.css';

const SUPPORT = 'solyoungwork@gmail.com';

export default function AboutPage() {
  const { t } = useLang();
  return <div className="site-page about-page">
    <div className="site-wrap about-wrap">
      <header className="about-head">
        <span className="about-kicker">ABOUT LUNASOL</span>
        <h1>{t('一个更轻的 AI 工作台', 'A lighter AI workspace')}</h1>
        <p>{t('LunaSol 现在只保留两件真实可用的东西：一个干净的对话助手，和一个不替你编造答案的 AI 接入方式。', 'LunaSol now keeps only two real things: a clean chat assistant, and an AI connection that does not invent answers for you.')}</p>
      </header>

      <section className="about-grid">
        <article>
          <h2>{t('账号', 'Account')}</h2>
          <p>{t('邮箱 + 密码登录，身份由 Supabase Auth 负责。我们只保存登录所需的最小信息，不建项目库、不做代充。', 'Email and password sign-in handled by Supabase Auth. We keep only what is needed to sign in — no project database, no credits.')}</p>
        </article>
        <article>
          <h2>{t('对话', 'Chat')}</h2>
          <p>{t('会话与消息只存在你当前浏览器的 localStorage，按账号分开。换浏览器或清缓存后不会自动恢复。', 'Chats live only in this browser’s localStorage, separated by account. They do not follow you to another browser.')}</p>
        </article>
        <article>
          <h2>{t('AI', 'AI')}</h2>
          <p>{t('没有平台代充、没有共享额度。你在设置里填自己的厂商 Key，浏览器直接请求厂商接口，Key 不上传。', 'No platform proxy, no shared quota. You add your own vendor key in settings; the browser calls the vendor directly and the key is never uploaded.')}</p>
        </article>
        <article>
          <h2>{t('费用', 'Cost')}</h2>
          <p>{t('当前没有收费入口，也没有预付额度。所有站内功能免费使用；AI 产生的费用由你直接付给模型厂商。', 'There is no checkout and no prepaid balance. Current features are free; AI usage is billed by your own model vendor.')}</p>
        </article>
      </section>

      <section className="about-block">
        <h2>{t('数据与隐私', 'Data and privacy')}</h2>
        <p>{t('我们不收集对话内容，也不把它们上传到自己的服务器。登录状态保存在浏览器；退出登录会清除本机会话。', 'We do not collect or upload conversation content to our servers. Sign-in state stays in the browser and is cleared when you log out.')}</p>
        <div className="about-links">
          <a href="./privacy/">{t('隐私说明', 'Privacy')}</a>
          <a href="./terms/">{t('服务条款', 'Terms')}</a>
          <a href="./aup/">{t('使用规范', 'Acceptable use')}</a>
        </div>
      </section>

      <section className="about-block">
        <h2>{t('帮助', 'Help')}</h2>
        <p>{t('AI 不回复：先到「AI 设置」检查厂商地址、Key 和模型名。账号问题：用注册邮箱联系我们。', 'AI not replying: check the vendor URL, key and model name in AI settings. Account issues: email us from your sign-up address.')}</p>
        <a className="about-mail" href={`mailto:${SUPPORT}`}>{SUPPORT}</a>
      </section>

      <footer className="about-foot">
        <SiteLogo />
        <button onClick={() => go('/luna')}>{t('去 Luna AI', 'Go to Luna AI')} →</button>
      </footer>
    </div>
  </div>;
}
