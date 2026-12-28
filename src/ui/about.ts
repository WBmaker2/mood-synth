import type { ViewContext } from '../app/context';
import { t } from '../i18n';
import { el, iconSpan } from './dom';

interface AboutSection {
  title: string;
  paragraphs: string[];
}

/** 이용 안내·개인정보·이용 약관·오픈소스 고지 화면. */
export function renderAboutView(root: HTMLElement, ctx: ViewContext): () => void {
  const sections: AboutSection[] = [
    {
      title: t('about.privacyTitle'),
      paragraphs: [t('about.privacy1'), t('about.privacy2'), t('about.privacy3'), t('about.privacy4')],
    },
    {
      title: t('about.termsTitle'),
      paragraphs: [t('about.terms1'), t('about.terms2'), t('about.terms3'), t('about.terms4')],
    },
    {
      title: t('about.ossTitle'),
      paragraphs: [t('about.oss1'), t('about.oss2')],
    },
  ];

  const view = el(
    'section',
    { class: 'view about-view' },
    el(
      'div',
      { class: 'view-head' },
      el(
        'button',
        {
          class: 'btn btn-ghost back-btn',
          attrs: { type: 'button' },
          on: { click: () => ctx.navigate('#studio') },
        },
        iconSpan('arrow-left', 18),
        el('span', { text: t('common.back') }),
      ),
      el('h1', { class: 'view-title', text: t('about.title') }),
    ),
    el('p', { class: 'view-lead', text: t('about.lead') }),
    el(
      'div',
      { class: 'about-grid' },
      sections.map((section) =>
        el(
          'section',
          { class: 'panel settings-card about-card' },
          el('h2', { class: 'settings-title', text: section.title }),
          section.paragraphs.map((paragraph) => el('p', { class: 'about-text', text: paragraph })),
        ),
      ),
    ),
    el('p', { class: 'field-hint about-more', text: t('about.more') }),
  );
  root.replaceChildren(view);
  return () => undefined;
}
