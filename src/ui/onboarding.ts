import { t } from '../i18n';
import { isOnboarded, setOnboarded } from '../storage/local';
import { el, iconSpan } from './dom';

const FORCE_KEY = 'mood-synth:force-onboarding';

/** 첫 방문(또는 ‘다시 보기’)이면 온보딩 카드를 보여 줄지 결정한다. */
export function shouldShowOnboarding(): boolean {
  if (!isOnboarded()) return true;
  try {
    return sessionStorage.getItem(FORCE_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissOnboarding(): void {
  setOnboarded(true);
  try {
    sessionStorage.removeItem(FORCE_KEY);
  } catch {
    // ignore
  }
}

/** 도움말의 ‘처음 안내 다시 보기’: 이번 탭에서만 강제로 다시 보여 준다. */
export function replayOnboarding(): void {
  try {
    sessionStorage.setItem(FORCE_KEY, '1');
  } catch {
    // ignore
  }
}

/** 스튜디오 상단에 들어가는 인라인 온보딩 카드(모달이 아니라 조작을 막지 않는다). */
export function createOnboardingCard(onDismiss?: () => void): HTMLElement {
  const steps: Array<{ n: string; title: string; body: string }> = [
    { n: '1', title: t('onboarding.step1.title'), body: t('onboarding.step1.body') },
    { n: '2', title: t('onboarding.step2.title'), body: t('onboarding.step2.body') },
    { n: '3', title: t('onboarding.step3.title'), body: t('onboarding.step3.body') },
  ];
  const dismissBtn = el(
    'button',
    { class: 'btn btn-primary btn-pulse onboarding-dismiss', attrs: { type: 'button' } },
    iconSpan('check', 16),
    el('span', { text: t('onboarding.dismiss') }),
  );
  const card = el(
    'section',
    { class: 'onboarding panel', attrs: { 'aria-labelledby': 'onboarding-title' } },
    el('h2', { class: 'onboarding-title', attrs: { id: 'onboarding-title' }, text: t('onboarding.title') }),
    el(
      'ol',
      { class: 'onboarding-steps' },
      steps.map((step) =>
        el(
          'li',
          { class: 'onboarding-step' },
          el('span', { class: 'onboarding-num', attrs: { 'aria-hidden': 'true' }, text: step.n }),
          el(
            'span',
            { class: 'onboarding-text' },
            el('strong', { class: 'onboarding-step-title', text: step.title }),
            el('span', { class: 'onboarding-step-body', text: step.body }),
          ),
        ),
      ),
    ),
    el('div', { class: 'onboarding-actions' }, dismissBtn),
  );
  dismissBtn.addEventListener('click', () => {
    dismissOnboarding();
    card.remove();
    onDismiss?.();
  });
  return card;
}
