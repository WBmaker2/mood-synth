import type { ViewContext } from '../app/context';
import { moodName } from '../domain/name';
import { buildRelayUrl, relayMix } from '../domain/relay';
import type { MoodRecipe } from '../domain/types';
import { getLocale, t } from '../i18n';
import { axisInlineSummary } from '../i18n/labels';
import { renderScene } from '../visual/mood-scene';
import { copyText, el, iconSpan, toast } from './dom';
import { openModal, type ModalHandle } from './modal';

export interface RelayTarget {
  recipe: MoodRecipe;
  name: string;
}

function miniScene(
  recipe: MoodRecipe,
  theme: ViewContext['store']['state']['settings']['sceneTheme'],
): HTMLCanvasElement {
  const canvas = el('canvas', {
    class: 'relay-mini-canvas',
    attrs: { width: 180, height: 110, 'aria-hidden': 'true' },
  });
  const ctx = canvas.getContext('2d');
  if (ctx) renderScene(ctx, recipe, 8.4, 'low', theme);
  return canvas;
}

/**
 * 내 답장 보내기 모달: 상대 기분(theirs)과 지금 내 기분을 합쳐 기분 릴레이 링크(#r=…)를 만든다.
 * 복사·QR·공유하기를 제공한다.
 */
export function openReplyComposer(ctx: ViewContext, theirs: RelayTarget): void {
  const { store } = ctx;
  const locale = getLocale();
  const theme = store.state.settings.sceneTheme;
  const mine: MoodRecipe = { ...store.state.recipe };
  const mineName = store.state.name;
  const mixed = relayMix({ mine, reply: theirs.recipe });
  const url = buildRelayUrl(location.href, mine, theirs.recipe);
  let modal: ModalHandle | null = null;

  const copyBtn = el(
    'button',
    { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'relay-copy-btn' } },
    iconSpan('copy', 16),
    el('span', { text: t('relay.copyLink') }),
  );
  copyBtn.addEventListener('click', () => {
    void copyText(url).then((ok) => toast(ok ? t('relay.copied') : t('studio.copyFailed')));
  });
  const qrBtn = el(
    'button',
    { class: 'btn btn-secondary', attrs: { type: 'button', id: 'relay-qr-btn' } },
    iconSpan('grid', 16),
    el('span', { text: t('qr.button') }),
  );
  qrBtn.addEventListener('click', () => {
    void import('./qr')
      .then((m) => m.openQrModal(url, { title: t('relay.qrTitle') }))
      .catch(() => toast(t('studio.qrOpenFailed')));
  });
  const closeBtn = el('button', {
    class: 'btn btn-ghost',
    attrs: { type: 'button' },
    text: t('common.close'),
  });
  closeBtn.addEventListener('click', () => modal?.close());

  const actions: HTMLElement[] = [closeBtn];
  const nav = navigator as Navigator & { share?: (data: ShareData) => Promise<void> };
  if (typeof nav.share === 'function') {
    const shareBtn = el(
      'button',
      { class: 'btn btn-secondary', attrs: { type: 'button', id: 'relay-share-btn' } },
      iconSpan('share', 16),
      el('span', { text: t('studio.shareNative') }),
    );
    shareBtn.addEventListener('click', () => {
      void nav
        .share?.({
          title: 'Mood Synth',
          text: t('relay.shareText', { name: mineName }),
          url,
        })
        .catch(() => undefined);
    });
    actions.push(shareBtn);
  }
  actions.push(qrBtn, copyBtn);

  const body = el(
    'div',
    { class: 'relay-compose' },
    el('p', { class: 'field-hint', text: t('relay.composeIntro') }),
    el(
      'div',
      { class: 'relay-pair' },
      el(
        'div',
        { class: 'relay-side panel' },
        miniScene(theirs.recipe, theme),
        el('strong', { text: theirs.name }),
        el('span', { class: 'field-hint', text: t('relay.theirsLabel') }),
      ),
      el('span', { class: 'relay-plus', attrs: { 'aria-hidden': 'true' }, text: '✦' }),
      el(
        'div',
        { class: 'relay-side panel' },
        miniScene(mine, theme),
        el('strong', { text: mineName }),
        el('span', { class: 'field-hint', text: t('relay.mineLabel') }),
      ),
    ),
    el(
      'div',
      { class: 'relay-mixed panel' },
      el('p', { class: 'eyebrow eyebrow-muted', text: t('relay.betweenLabel') }),
      el('strong', { class: 'relay-mixed-name', text: moodName(mixed, locale) }),
      el('span', { class: 'field-hint', text: axisInlineSummary(mixed) }),
    ),
    el('code', { class: 'relay-code', attrs: { id: 'relay-code' }, text: url }),
  );
  modal = openModal({
    title: t('relay.composeTitle'),
    body,
    actions,
    className: 'modal-wide modal-relay-compose',
    initialFocus: copyBtn,
  });
}
