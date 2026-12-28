import type { MoodAudioEngine } from '../audio/mood-audio';
import type { AppStore } from '../app/store';
import { moodLine } from '../domain/name';
import { getLocale, t } from '../i18n';
import { renderScene } from '../visual/mood-scene';

interface MediaSessionLike {
  metadata: unknown;
  playbackState: 'none' | 'paused' | 'playing';
  setActionHandler: (action: string, handler: (() => void) | null) => void;
}

type MediaMetadataCtor = new (init: {
  title: string;
  artist: string;
  album: string;
  artwork: Array<{ src: string; sizes: string; type: string }>;
}) => MediaMetadata;

/** 256×256 장면 아트워크를 data URL로 만든다. */
function artworkDataUrl(
  recipe: AppStore['state']['recipe'],
  theme: AppStore['state']['settings']['sceneTheme'],
): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    renderScene(ctx, recipe, 8.4, 'low', theme);
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

/**
 * Media Session(잠금화면·알림 미디어 카드) 연동.
 * 재생 중일 때 기분 이름·장면 아트워크를 표시하고, 재생/일시정지 동작을 연결한다.
 */
export function setupMediaSession(store: AppStore, engine: MoodAudioEngine): () => void {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return () => undefined;
  const session = (navigator as Navigator & { mediaSession?: MediaSessionLike }).mediaSession;
  const Metadata = (window as unknown as { MediaMetadata?: MediaMetadataCtor }).MediaMetadata;
  if (!session || typeof session.setActionHandler !== 'function' || !Metadata) {
    return () => undefined;
  }

  const FOUR = 'mood-synth:media-play';
  const safeHandler = (action: string, handler: (() => void) | null): void => {
    try {
      session.setActionHandler(action, handler);
    } catch {
      // 지원하지 않는 동작
    }
  };
  safeHandler('play', () => window.dispatchEvent(new CustomEvent(FOUR)));
  safeHandler('pause', () => {
    if (engine.isPlaying) {
      engine.stop();
      store.setPlaying(false);
    }
  });
  safeHandler('stop', () => {
    if (engine.isPlaying) {
      engine.stop();
      store.setPlaying(false);
    }
  });

  let lastKey = '';
  let timer: ReturnType<typeof setTimeout> | null = null;

  const update = (): void => {
    const s = store.state;
    if (!s.playing) {
      session.playbackState = 'paused';
      lastKey = '';
      return;
    }
    const r = s.recipe;
    const key = `${s.name}|${r.energy}|${r.temperature}|${r.brightness}|${r.weight}|${r.seed}|${s.settings.sceneTheme}|${getLocale()}`;
    if (key === lastKey) {
      session.playbackState = 'playing';
      return;
    }
    lastKey = key;
    const art = artworkDataUrl(r, s.settings.sceneTheme);
    try {
      session.metadata = new Metadata({
        title: s.name,
        artist: `${t('shell.brandName')} · ${moodLine(r, getLocale())}`,
        album: t('shell.title'),
        artwork: art ? [{ src: art, sizes: '256x256', type: 'image/png' }] : [],
      });
    } catch {
      // ignore
    }
    session.playbackState = 'playing';
  };

  const schedule = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      update();
    }, 180);
  };

  const unsubscribe = store.subscribe((s, prev) => {
    if (s.playing !== prev.playing) {
      if (!s.playing) update();
      else schedule();
      return;
    }
    if (
      s.playing &&
      (s.recipe !== prev.recipe || s.name !== prev.name || s.settings.sceneTheme !== prev.settings.sceneTheme)
    ) {
      schedule();
    }
  });
  update();

  return () => {
    if (timer !== null) clearTimeout(timer);
    unsubscribe();
    safeHandler('play', null);
    safeHandler('pause', null);
    safeHandler('stop', null);
    try {
      session.metadata = null;
      session.playbackState = 'none';
    } catch {
      // ignore
    }
  };
}
