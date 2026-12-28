import type { MoodAudioEngine } from '../audio/mood-audio';
import type { AppStore } from './store';

/** 뷰들이 공유하는 앱 서비스 묶음. */
export interface ViewContext {
  store: AppStore;
  engine: MoodAudioEngine;
  navigate(hash: string): void;
  openHelp(): void;
  openUpdates(): void;
  openBreathing(): void;
}
