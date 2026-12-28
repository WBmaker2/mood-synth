import { t } from '../i18n';
import { el } from './dom';
import { openModal } from './modal';

export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface PwaState {
  canInstall: boolean;
  installed: boolean;
}

/** 홈 화면 앱(standalone)으로 실행 중인지. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return window.matchMedia?.('(display-mode: standalone)').matches === true || iosStandalone;
}

/** iOS Safari(홈 화면 추가 안내가 필요한 환경)인지. */
export function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return ios && safari;
}

/** iOS에서 공유 시트의 "홈 화면에 추가" 안내 모달. */
export function openInstallHelpModal(): void {
  const body = el(
    'div',
    { class: 'install-help' },
    el('ol', { class: 'install-steps' }, [
      el('li', { text: t('pwa.iosStep1') }),
      el('li', { text: t('pwa.iosStep2') }),
      el('li', { text: t('pwa.iosStep3') }),
    ]),
    el('p', { class: 'field-hint', text: t('pwa.iosHint') }),
  );
  openModal({ title: t('pwa.helpTitle'), body, className: 'modal-install' });
}

/**
 * PWA 설치 버튼·오프라인 표시를 관리한다.
 * - beforeinstallprompt를 보관했다가 설치 버튼에서 prompt()를 호출한다.
 * - iOS Safari 등 네이티브 설치 이벤트가 없는 환경에서는 안내 모달을 띄운다.
 * - online/offline 이벤트와 서비스 워커 준비 상태를 콜백으로 알린다.
 */
export interface PwaController {
  destroy(): void;
  promptInstall(): Promise<void>;
  isInstalled(): boolean;
}

export function setupPwa(opts: {
  onInstallAvailable: (available: boolean) => void;
  onOfflineChange: (offline: boolean) => void;
  onSwReady: () => void;
}): PwaController {
  let deferred: InstallPromptEvent | null = null;
  const iOSInstallable = isIosSafari() && !isStandalone();
  const installed = isStandalone();

  const report = (): void => {
    opts.onInstallAvailable(!installed && (deferred !== null || iOSInstallable));
  };

  const onBeforeInstall = (event: Event): void => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    report();
  };
  const onInstalled = (): void => {
    deferred = null;
    report();
  };
  const onOnline = (): void => opts.onOfflineChange(false);
  const onOffline = (): void => opts.onOfflineChange(true);

  window.addEventListener('beforeinstallprompt', onBeforeInstall);
  window.addEventListener('appinstalled', onInstalled);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  opts.onOfflineChange(typeof navigator !== 'undefined' && navigator.onLine === false);

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(() => opts.onSwReady()).catch(() => undefined);
  }
  report();

  return {
    destroy(): void {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    },
    promptInstall: async (): Promise<void> => {
      if (deferred) {
        const event = deferred;
        deferred = null;
        try {
          await event.prompt();
          await event.userChoice;
        } catch {
          // ignore
        }
        report();
        return;
      }
      if (iOSInstallable) openInstallHelpModal();
    },
    isInstalled: (): boolean => installed,
  };
}
