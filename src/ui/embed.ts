import { t } from '../i18n';
import { copyText, el, iconSpan, toast } from './dom';
import { openModal } from './modal';

/** 현재 기분을 다른 웹페이지에 iframe으로 넣는 스니펫을 만든다. */
export function embedSnippet(url: string, title: string): string {
  return `<iframe src="${url}" width="480" height="760" loading="lazy" title="${title.replace(/"/g, '&quot;')}" style="border:0;border-radius:16px;max-width:100%"></iframe>`;
}

/** 임베드 코드 모달: iframe 스니펫 복사 + 미리보기 안내. */
export function openEmbedModal(url: string, title = 'Mood Synth'): void {
  const code = embedSnippet(url, title);
  const area = el('textarea', {
    class: 'text-input embed-code',
    attrs: { id: 'embed-code', readonly: true, rows: 4, 'aria-label': t('embed.codeLabel') },
  });
  area.value = code;
  const copyBtn = el(
    'button',
    { class: 'btn btn-primary', attrs: { type: 'button', id: 'embed-copy-btn' } },
    iconSpan('copy', 16),
    el('span', { text: t('common.copy') }),
  );
  copyBtn.addEventListener('click', () => {
    void copyText(code).then((ok) => {
      if (ok) toast(t('embed.copied'));
      else {
        area.focus();
        area.select();
        toast(t('studio.copyFailed'));
      }
    });
  });
  const body = el(
    'div',
    { class: 'embed-body' },
    el('p', { class: 'field-hint', text: t('embed.intro') }),
    area,
    el('p', { class: 'field-hint', text: t('embed.hint') }),
  );
  openModal({ title: t('embed.title'), body, actions: [copyBtn], className: 'modal-wide modal-embed' });
}
