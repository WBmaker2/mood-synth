import type { MoodAudioEngine } from '../audio/mood-audio';
import type { Locale } from '../domain/types';
import type { AppStore } from './store';

/** 뷰들이 공유하는 앱 서비스 묶음. */
export interface ViewContext {
  store: AppStore;
  engine: MoodAudioEngine;
  navigate(hash: string): void;
  openHelp(): void;
  openUpdates(): void;
  openBreathing(): void;
  openMix(): void;
  /** 도움말의 ‘처음 안내 다시 보기’ — 스튜디오 온보딩 카드를 다시 띄운다. */
  replayOnboarding(): void;
  /** 언어를 바꾸고 현재 화면을 새 언어로 다시 그린다. */
  setLanguage(locale: Locale): Promise<void>;
}
