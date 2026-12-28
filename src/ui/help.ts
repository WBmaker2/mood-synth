import type { ViewContext } from '../app/context';
import { getLocale, t } from '../i18n';
import { el, iconSpan } from './dom';
import { openModal, type ModalHandle } from './modal';

function helpSection(title: string, body: string): HTMLElement {
  return el('section', { class: 'help-section' }, el('h3', { text: title }), el('p', { text: body }));
}

/** 도움말 모달: 사용법·소리·공유·개인정보·키보드 + 처음 안내 다시 보기 + 이용 안내 링크. */
export function openHelpModal(ctx?: ViewContext): void {
  let modal: ModalHandle | null = null;
  const replayBtn = el(
    'button',
    { class: 'btn btn-secondary btn-small', attrs: { type: 'button', id: 'help-replay-onboarding' } },
    iconSpan('refresh', 16),
    el('span', { text: t('help.replayOnboarding') }),
  );
  replayBtn.addEventListener('click', () => {
    modal?.close();
    ctx?.replayOnboarding();
  });
  const aboutBtn = el(
    'a',
    { class: 'btn btn-soft btn-small', attrs: { href: '#about' }, on: { click: () => modal?.close() } },
    iconSpan('lock', 16),
    el('span', { text: t('help.aboutLink') }),
  );

  const body = el(
    'div',
    { class: 'help-body' },
    helpSection(t('help.axesTitle'), t('help.axesBody')),
    helpSection(t('help.soundTitle'), t('help.soundBody')),
    helpSection(t('help.saveTitle'), t('help.saveBody')),
    helpSection(t('help.privacyTitle'), t('help.privacyBody')),
    helpSection(t('help.keysTitle'), t('help.keysBody')),
    helpSection(t('help.shortcutsTitle'), t('help.shortcutsBody')),
    el('div', { class: 'help-actions' }, replayBtn, aboutBtn),
  );
  modal = openModal({ title: t('help.title'), body, className: 'modal-wide' });
}

/** 업데이트 내역 모달: 처음 제작한 날부터 날짜순으로 보여 준다(본문은 한국어 우선, 지연 로딩). */
export function openUpdatesModal(): void {
  const locale = getLocale();
  void import('../content/updates')
    .then(({ sortedUpdates }) => {
      const entries = sortedUpdates();
      const body = el(
        'div',
        { class: 'updates-body' },
        locale === 'ko' ? null : el('p', { class: 'field-hint', text: t('updates.koreanOnly') }),
        entries.map((entry) =>
          el(
            'section',
            { class: 'update-entry' },
            el('h3', { class: 'update-date', text: entry.date }),
            el(
              'ul',
              { class: 'update-list' },
              entry.items.map((item) => el('li', { text: item })),
            ),
          ),
        ),
      );
      openModal({ title: t('updates.title'), body, className: 'modal-wide' });
    })
    .catch(() => {
      // 청크 로드 실패 시 전역 preloadError 안내가 처리한다.
    });
}
