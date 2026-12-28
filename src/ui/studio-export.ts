import { deriveAudioParams } from '../audio/mapping';
import type { ViewContext } from '../app/context';
import { buildShareUrl } from '../domain/share';
import type { CardTemplate, MoodRecipe, SceneTheme } from '../domain/types';
import { downloadBlob } from '../export/download';
import { loopSeconds, renderOfflineWav, wavFilename, wavSupported } from '../export/wav';
import { MoodVideoRecorder, videoFilename, videoSupport } from '../export/video';
import { getLocale, t, type MessageKey } from '../i18n';
import { renderScene } from '../visual/mood-scene';
import { announce, el, iconSpan, toast } from './dom';
import { openModal, type ModalHandle } from './modal';
import type { SceneView } from './scene-controller';

export interface StudioExportDeps {
  ctx: ViewContext;
  canvas: HTMLCanvasElement;
  sceneView: SceneView;
  signal: AbortSignal;
  onWavBusyChange?: (busy: boolean) => void;
}

export interface StudioExportApi {
  openCardDialog(): void;
  openVideoDialog(): void;
  openWavDialog(): void;
  openWallpaperDialog(): void;
  cleanup(): void;
}

type VideoFormat = 'screen' | 'portrait' | 'square';
type VideoDuration = 15 | 30 | 60;
type VideoQuality = 'standard' | 'light';
type WavModeChoice = 'fixed' | 'loop';
type WallpaperSizeChoice = 'phone' | 'desktop';
type RadioRow = { row: HTMLLabelElement; input: HTMLInputElement };

function radioRow(
  name: string,
  value: string,
  checked: boolean,
  title: string,
  hint?: string,
  id?: string,
): RadioRow {
  const input = el('input', { attrs: { type: 'radio', name, value, ...(id ? { id } : {}) } });
  input.checked = checked;
  const row = el(
    'label',
    { class: 'radio-row' },
    input,
    el(
      'span',
      { class: 'radio-text' },
      el('span', { class: 'radio-title', text: title }),
      hint ? el('span', { class: 'radio-hint', text: hint }) : null,
    ),
  );
  return { row, input };
}

function cardCanShareFiles(): boolean {
  try {
    const nav = navigator as Navigator & { share?: unknown; canShare?: (data?: ShareData) => boolean };
    if (typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
    return nav.canShare({ files: [new File(['x'], 'probe.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
}

/** 스튜디오의 내보내기(카드·영상·WAV·월페이퍼) 다이얼로그와 녹화를 담당한다. */
export function createStudioExport(deps: StudioExportDeps): StudioExportApi {
  const { ctx, canvas, sceneView, signal } = deps;
  let recordingAbort: AbortController | null = null;
  let wavBusy = false;

  // ───────────── 카드 ─────────────
  const openCardDialog = (): void => {
    if (ctx.store.state.recording) return;
    void (async () => {
      try {
        const cardMod = await import('../export/card');
        const nav = navigator as Navigator & {
          share?: (data: ShareData) => Promise<void>;
          canShare?: (data?: ShareData) => boolean;
        };
        const canShare = cardCanShareFiles();
        let selectedTemplate: CardTemplate = ctx.store.state.settings.cardTemplate;
        let qrOn = ctx.store.state.settings.cardQr;
        let latestCanvas: HTMLCanvasElement | null = null;
        const locale = getLocale();

        const templateLabels: Record<CardTemplate, string> = {
          classic: t('card.templateClassic'),
          minimal: t('card.templateMinimal'),
          diary: t('card.templateDiary'),
        };
        const templateHints: Record<CardTemplate, string> = {
          classic: t('card.templateClassicHint'),
          minimal: t('card.templateMinimalHint'),
          diary: t('card.templateDiaryHint'),
        };
        let modal: ModalHandle | null = null;

        const buildCanvas = (): HTMLCanvasElement => {
          const s = ctx.store.state;
          const now = new Date();
          return cardMod.renderCardCanvas(s.recipe, {
            name: s.name,
            date: s.settings.showDateOnCard ? now : null,
            sceneTime: sceneView.currentTime(),
            locale,
            template: selectedTemplate,
            note: s.note,
            qrUrl: qrOn ? buildShareUrl(location.href, s.recipe) : undefined,
            theme: s.settings.sceneTheme,
          });
        };

        const previewCanvas = el('canvas', {
          class: 'card-preview-canvas',
          attrs: {
            id: 'card-preview',
            width: 270,
            height: 338,
            role: 'img',
            'aria-label': t('card.previewAria'),
          },
        });
        const previewCtx = previewCanvas.getContext('2d');
        const noteHint = el('p', { class: 'field-hint card-note-hint', text: t('card.diaryNoteHint') });
        const refreshPreview = (): void => {
          try {
            latestCanvas = buildCanvas();
            if (previewCtx) {
              previewCtx.clearRect(0, 0, 270, 338);
              previewCtx.drawImage(latestCanvas, 0, 0, 270, 338);
            }
            noteHint.hidden = selectedTemplate !== 'diary';
          } catch {
            latestCanvas = null;
          }
        };

        const templateRadios = (['classic', 'minimal', 'diary'] as CardTemplate[]).map((tpl) =>
          radioRow(
            'card-template',
            tpl,
            tpl === selectedTemplate,
            templateLabels[tpl],
            templateHints[tpl],
            `card-template-${tpl}`,
          ),
        );
        for (const item of templateRadios) {
          item.input.addEventListener('change', () => {
            if (!item.input.checked) return;
            selectedTemplate = item.input.value as CardTemplate;
            refreshPreview();
          });
        }
        const qrInput = el('input', { attrs: { id: 'card-qr-toggle', type: 'checkbox' } });
        qrInput.checked = qrOn;
        qrInput.addEventListener('change', () => {
          qrOn = qrInput.checked;
          refreshPreview();
        });

        const saveBtn = el(
          'button',
          { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'card-save-btn' } },
          iconSpan('image', 16),
          el('span', { text: t('card.savePng') }),
        );
        const shareBtn = el(
          'button',
          { class: 'btn btn-secondary', attrs: { type: 'button', id: 'card-share-btn', hidden: !canShare } },
          iconSpan('share', 16),
          el('span', { text: t('studio.cardShare') }),
        );
        const cancelBtn = el('button', {
          class: 'btn btn-ghost',
          attrs: { type: 'button' },
          text: t('common.cancel'),
        });
        cancelBtn.addEventListener('click', () => modal?.close());
        saveBtn.addEventListener('click', () => {
          void (async () => {
            if (!latestCanvas) refreshPreview();
            if (!latestCanvas) {
              toast(t('studio.cardFailed'));
              return;
            }
            ctx.store.updateSettings({ cardTemplate: selectedTemplate, cardQr: qrOn });
            try {
              await cardMod.downloadCard(latestCanvas, cardMod.cardFilename(new Date()));
              toast(t('studio.cardSaved'));
              modal?.close();
            } catch (error) {
              toast(error instanceof Error ? error.message : t('studio.cardFailed'));
            }
          })();
        });
        shareBtn.addEventListener('click', () => {
          void (async () => {
            if (!latestCanvas) refreshPreview();
            if (!latestCanvas || typeof nav.share !== 'function') return;
            try {
              const blob = await cardMod.cardToBlob(latestCanvas);
              const now = new Date();
              const file = new File([blob], cardMod.cardFilename(now), { type: 'image/png' });
              if (typeof nav.canShare === 'function' && !nav.canShare({ files: [file] })) {
                toast(t('studio.cardShareFailed'));
                return;
              }
              ctx.store.updateSettings({ cardTemplate: selectedTemplate, cardQr: qrOn });
              await nav.share({
                files: [file],
                title: t('studio.cardShareTitle'),
                text: t('studio.cardShareText', { name: ctx.store.state.name }),
              });
              modal?.close();
            } catch (error) {
              if ((error as { name?: string } | null)?.name === 'AbortError') return;
              toast(t('studio.cardShareFailed'));
            }
          })();
        });

        const body = el(
          'div',
          { class: 'card-dialog' },
          el(
            'div',
            { class: 'card-dialog-preview' },
            previewCanvas,
            el('p', { class: 'field-hint', text: t('card.previewHint') }),
          ),
          el(
            'div',
            { class: 'card-dialog-options' },
            el(
              'div',
              { class: 'setting' },
              el('p', { class: 'setting-title', text: t('card.template') }),
              el(
                'div',
                { class: 'radio-list', attrs: { role: 'radiogroup', 'aria-label': t('card.template') } },
                templateRadios.map((item) => item.row),
              ),
            ),
            el(
              'label',
              { class: 'switch-row', attrs: { for: 'card-qr-toggle' } },
              qrInput,
              el(
                'span',
                { class: 'switch-text' },
                el('span', { class: 'switch-title', text: t('card.qrToggle') }),
                el('span', { class: 'switch-hint', text: t('card.qrToggleHint') }),
              ),
            ),
            noteHint,
          ),
        );
        refreshPreview();
        modal = openModal({
          title: t('card.dialogTitle'),
          body,
          actions: [cancelBtn, shareBtn, saveBtn],
          className: 'modal-wide modal-card',
          initialFocus: saveBtn,
        });
      } catch {
        toast(t('common.chunkError'));
      }
    })();
  };

  // ───────────── 영상 ─────────────
  const startRecording = (format: VideoFormat, duration: VideoDuration, quality: VideoQuality): void => {
    if (ctx.store.state.recording) return;
    const support = videoSupport();
    if (!support.supported) return;
    const abort = new AbortController();
    recordingAbort = abort;

    let offscreen: HTMLCanvasElement | null = null;
    let offscreenCtx: CanvasRenderingContext2D | null = null;
    let raf = 0;
    let last = 0;
    const recipeSnapshot: MoodRecipe = { ...ctx.store.state.recipe };
    const theme: SceneTheme = ctx.store.state.settings.sceneTheme;
    const startedAt = performance.now();
    const stopOffscreen = (): void => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    if (format === 'portrait' || format === 'square') {
      offscreen = document.createElement('canvas');
      offscreen.width = format === 'portrait' ? 1080 : 1080;
      offscreen.height = format === 'portrait' ? 1350 : 1080;
      offscreenCtx = offscreen.getContext('2d');
      const draw = (now: number): void => {
        if (!offscreenCtx) return;
        if (now - last >= 1000 / 30 - 1) {
          last = now;
          const reduced = ctx.store.state.reducedMotion;
          const time = reduced ? 8.4 : (now - startedAt) / 1000 + 3;
          renderScene(offscreenCtx, recipeSnapshot, time, 'high', theme);
        }
        raf = requestAnimationFrame(draw);
      };
      if (offscreenCtx) renderScene(offscreenCtx, recipeSnapshot, 3, 'high', theme);
      raf = requestAnimationFrame(draw);
    }
    const captureCanvas = offscreen ?? canvas;
    const bitrate = quality === 'light' ? 1_800_000 : 4_000_000;
    const audioBitrate = quality === 'light' ? 96_000 : 128_000;

    const numberEl = el('div', { class: 'record-number', attrs: { 'aria-hidden': 'true' }, text: '3' });
    const labelEl = el('p', {
      class: 'record-label',
      attrs: { 'aria-live': 'polite' },
      text: t('video.startingSoon'),
    });
    const fill = el('div', { class: 'record-fill' });
    const bar = el(
      'div',
      {
        class: 'record-bar',
        attrs: {
          role: 'progressbar',
          'aria-label': t('studio.recordProgress'),
          'aria-valuemin': 0,
          'aria-valuemax': duration,
          'aria-valuenow': 0,
        },
      },
      fill,
    );
    const cancelBtn = el('button', {
      class: 'btn btn-secondary',
      attrs: { type: 'button', id: 'record-cancel-btn' },
      text: t('common.cancel'),
      on: { click: () => abort.abort() },
    });
    const body = el(
      'div',
      { class: 'record-body' },
      numberEl,
      labelEl,
      bar,
      el('p', { class: 'field-hint', text: t('studio.recordHint') }),
    );
    const modal = openModal({
      title: t('video.optionsTitle'),
      body,
      actions: [cancelBtn],
      dismissible: false,
      className: 'modal-record',
    });

    ctx.store.setRecording(true);
    if (!offscreen) sceneView.setForceFrames(ctx.store.state.reducedMotion);

    void (async () => {
      try {
        if (!ctx.store.state.playing && ctx.engine.isSupported()) {
          ctx.engine.setRecipe(ctx.store.state.recipe);
          await ctx.engine.start();
          if (ctx.engine.isPlaying) ctx.store.setPlaying(true);
        }
        const recorder = new MoodVideoRecorder();
        const blob = await recorder.record({
          canvas: captureCanvas,
          audioStream: ctx.engine.isSupported() ? ctx.engine.getMediaStream() : null,
          fps: 30,
          durationSec: duration,
          countdownSec: 3,
          signal: abort.signal,
          videoBitsPerSecond: bitrate,
          audioBitsPerSecond: audioBitrate,
          onPhase: (phase, remaining) => {
            if (phase === 'countdown') {
              numberEl.textContent = String(remaining);
              labelEl.textContent = t('video.startingSoon');
              fill.style.setProperty('width', '0%');
              bar.setAttribute('aria-valuenow', '0');
            } else {
              const done = Math.min(duration, Math.max(0, duration - remaining));
              numberEl.textContent = String(Math.max(0, remaining));
              labelEl.textContent = t('video.recording', { seconds: Math.max(0, remaining) });
              fill.style.setProperty('width', `${(done / duration) * 100}%`);
              bar.setAttribute('aria-valuenow', String(done));
            }
          },
        });
        if (blob) {
          downloadBlob(blob, videoFilename(new Date(), blob.type || support.mimeType || 'video/webm'));
          labelEl.textContent = t('studio.recordDone');
          toast(t('video.saved'));
        } else {
          announce(t('video.cancelled'));
        }
      } catch (error) {
        toast(error instanceof Error ? error.message : t('video.failed'));
      } finally {
        stopOffscreen();
        recordingAbort = null;
        ctx.store.setRecording(false);
        sceneView.setForceFrames(false);
        modal.close();
      }
    })();
  };

  const openVideoDialog = (): void => {
    if (ctx.store.state.recording) return;
    if (!videoSupport().supported) return;
    let format: VideoFormat = 'screen';
    let duration: VideoDuration = 15;
    let quality: VideoQuality = 'standard';
    let modal: ModalHandle | null = null;

    const formats: Array<{ id: VideoFormat; titleKey: MessageKey; hintKey: MessageKey }> = [
      { id: 'screen', titleKey: 'video.formatScreen', hintKey: 'video.formatScreenHint' },
      { id: 'portrait', titleKey: 'video.formatPortrait', hintKey: 'video.formatPortraitHint' },
      { id: 'square', titleKey: 'video.formatSquare', hintKey: 'video.formatSquareHint' },
    ];
    const formatRows = formats.map((item) =>
      radioRow(
        'video-format',
        item.id,
        item.id === format,
        t(item.titleKey),
        t(item.hintKey),
        `video-format-${item.id}`,
      ),
    );
    formats.forEach((item, index) => {
      formatRows[index]!.input.addEventListener('change', () => {
        if (formatRows[index]!.input.checked) format = item.id;
      });
    });
    const durations: VideoDuration[] = [15, 30, 60];
    const durationRows = durations.map((value) =>
      radioRow(
        'video-duration',
        String(value),
        value === duration,
        t('video.durationOption', { seconds: value }),
        undefined,
        `video-duration-${value}`,
      ),
    );
    durations.forEach((value, index) => {
      durationRows[index]!.input.addEventListener('change', () => {
        if (durationRows[index]!.input.checked) duration = value;
      });
    });
    const standardRow = radioRow(
      'video-quality',
      'standard',
      true,
      t('video.qualityStandard'),
      undefined,
      'video-quality-standard',
    );
    const lightRow = radioRow(
      'video-quality',
      'light',
      false,
      t('video.qualityLight'),
      undefined,
      'video-quality-light',
    );
    standardRow.input.addEventListener('change', () => {
      if (standardRow.input.checked) quality = 'standard';
    });
    lightRow.input.addEventListener('change', () => {
      if (lightRow.input.checked) quality = 'light';
    });
    const cancelBtn = el('button', {
      class: 'btn btn-secondary',
      attrs: { type: 'button' },
      text: t('common.cancel'),
    });
    cancelBtn.addEventListener('click', () => modal?.close());
    const startBtn = el(
      'button',
      { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'video-start-btn' } },
      iconSpan('video', 17),
      el('span', { text: t('video.start') }),
    );
    startBtn.addEventListener('click', () => {
      modal?.close();
      startRecording(format, duration, quality);
    });
    const body = el(
      'div',
      { class: 'video-options' },
      el(
        'div',
        { class: 'setting' },
        el('p', { class: 'setting-title', text: t('video.format') }),
        el(
          'div',
          { class: 'radio-list', attrs: { role: 'radiogroup', 'aria-label': t('video.format') } },
          formatRows.map((row) => row.row),
        ),
      ),
      el(
        'div',
        { class: 'setting' },
        el('p', { class: 'setting-title', text: t('video.duration') }),
        el(
          'div',
          {
            class: 'radio-list radio-list-row',
            attrs: { role: 'radiogroup', 'aria-label': t('video.duration') },
          },
          durationRows.map((row) => row.row),
        ),
      ),
      el(
        'div',
        { class: 'setting' },
        el('p', { class: 'setting-title', text: t('video.quality') }),
        el(
          'div',
          { class: 'radio-list', attrs: { role: 'radiogroup', 'aria-label': t('video.quality') } },
          standardRow.row,
          lightRow.row,
        ),
      ),
      el('p', { class: 'field-hint', text: t('studio.recordHint') }),
    );
    modal = openModal({
      title: t('video.optionsTitleDynamic', { seconds: duration }),
      body,
      actions: [cancelBtn, startBtn],
      className: 'modal-video',
      initialFocus: startBtn,
    });
  };

  // ───────────── WAV ─────────────
  const handleWav = async (mode: WavModeChoice, bars: number): Promise<void> => {
    if (ctx.store.state.recording || wavBusy) return;
    wavBusy = true;
    deps.onWavBusyChange?.(true);
    try {
      const s = ctx.store.state;
      const blob = await renderOfflineWav(s.recipe, {
        instrument: s.settings.instrument,
        volume: s.settings.volume,
        mode,
        loopBars: bars,
        layers: s.settings.layers,
      });
      downloadBlob(blob, wavFilename(new Date()));
      toast(mode === 'loop' ? t('studio.wavSavedLoop') : t('studio.wavSaved'));
    } catch (error) {
      toast(error instanceof Error ? error.message : t('studio.wavFailed'));
    } finally {
      wavBusy = false;
      deps.onWavBusyChange?.(false);
    }
  };

  const openWavDialog = (): void => {
    if (ctx.store.state.recording || wavBusy) return;
    if (!wavSupported()) return;
    const bpm = deriveAudioParams(ctx.store.state.recipe).bpm;
    let mode: WavModeChoice = 'fixed';
    let bars = 8;
    let modal: ModalHandle | null = null;
    const fixedRow = radioRow(
      'wav-mode',
      'fixed',
      true,
      t('wav.fixed'),
      t('wav.fixedHint'),
      'wav-mode-fixed',
    );
    const loopRow = radioRow(
      'wav-mode',
      'loop',
      false,
      t('wav.loop', { seconds: Math.round(loopSeconds(bpm, 8) * 10) / 10 }),
      t('wav.loopHint'),
      'wav-mode-loop',
    );
    const barsGroup = el(
      'div',
      { class: 'segmented wav-bars', attrs: { role: 'group', 'aria-label': t('wav.loopBars') } },
      [2, 4, 8].map((value) => {
        const btn = el('button', {
          class: 'seg-btn',
          attrs: {
            type: 'button',
            'aria-pressed': String(value === bars),
            'data-wav-bars': String(value),
          },
          text: t('wav.barsOption', { bars: value }),
        });
        btn.addEventListener('click', () => {
          bars = value;
          for (const b of Array.from(barsGroup.querySelectorAll<HTMLButtonElement>('.seg-btn'))) {
            b.setAttribute('aria-pressed', String(Number(b.dataset.wavBars) === bars));
          }
          const title = loopRow.row.querySelector('.radio-title');
          if (title)
            title.textContent = t('wav.loop', { seconds: Math.round(loopSeconds(bpm, bars) * 10) / 10 });
        });
        return btn;
      }),
    );
    const syncBars = (): void => {
      for (const b of Array.from(barsGroup.querySelectorAll<HTMLButtonElement>('.seg-btn')))
        b.disabled = mode !== 'loop';
      barsGroup.classList.toggle('is-disabled', mode !== 'loop');
    };
    fixedRow.input.addEventListener('change', () => {
      if (fixedRow.input.checked) {
        mode = 'fixed';
        syncBars();
      }
    });
    loopRow.input.addEventListener('change', () => {
      if (loopRow.input.checked) {
        mode = 'loop';
        syncBars();
      }
    });
    const cancelBtn = el('button', {
      class: 'btn btn-secondary',
      attrs: { type: 'button' },
      text: t('common.cancel'),
    });
    cancelBtn.addEventListener('click', () => modal?.close());
    const saveBtn = el(
      'button',
      { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'wav-save-btn' } },
      iconSpan('wave', 16),
      el('span', { text: t('wav.save') }),
    );
    saveBtn.addEventListener('click', () => {
      modal?.close();
      void handleWav(mode, bars);
    });
    syncBars();
    const body = el(
      'div',
      { class: 'wav-dialog' },
      el(
        'div',
        { class: 'radio-list', attrs: { role: 'radiogroup', 'aria-label': t('wav.dialogTitle') } },
        fixedRow.row,
        loopRow.row,
      ),
      el('p', { class: 'setting-title', text: t('wav.loopBars') }),
      barsGroup,
    );
    modal = openModal({
      title: t('wav.dialogTitle'),
      body,
      actions: [cancelBtn, saveBtn],
      className: 'modal-wav',
      initialFocus: saveBtn,
    });
  };

  // ───────────── 월페이퍼 ─────────────
  const openWallpaperDialog = (): void => {
    if (ctx.store.state.recording) return;
    void (async () => {
      try {
        const mod = await import('../export/wallpaper');
        let size: WallpaperSizeChoice = 'phone';
        let modal: ModalHandle | null = null;
        const phoneRow = radioRow(
          'wallpaper-size',
          'phone',
          true,
          t('wallpaper.phone'),
          t('wallpaper.phoneHint'),
          'wallpaper-size-phone',
        );
        const desktopRow = radioRow(
          'wallpaper-size',
          'desktop',
          false,
          t('wallpaper.desktop'),
          t('wallpaper.desktopHint'),
          'wallpaper-size-desktop',
        );
        phoneRow.input.addEventListener('change', () => {
          if (phoneRow.input.checked) size = 'phone';
        });
        desktopRow.input.addEventListener('change', () => {
          if (desktopRow.input.checked) size = 'desktop';
        });
        const cancelBtn = el('button', {
          class: 'btn btn-secondary',
          attrs: { type: 'button' },
          text: t('common.cancel'),
        });
        cancelBtn.addEventListener('click', () => modal?.close());
        const saveBtn = el(
          'button',
          { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'wallpaper-save-btn' } },
          iconSpan('download', 16),
          el('span', { text: t('wallpaper.save') }),
        );
        saveBtn.addEventListener('click', () => {
          void (async () => {
            try {
              const s = ctx.store.state;
              await mod.downloadWallpaper(s.recipe, { size, theme: s.settings.sceneTheme }, new Date());
              toast(t('wallpaper.saved'));
              modal?.close();
            } catch (error) {
              toast(error instanceof Error ? error.message : t('wallpaper.failed'));
            }
          })();
        });
        const body = el(
          'div',
          { class: 'wallpaper-dialog' },
          el(
            'div',
            { class: 'radio-list', attrs: { role: 'radiogroup', 'aria-label': t('wallpaper.size') } },
            phoneRow.row,
            desktopRow.row,
          ),
          el('p', { class: 'field-hint', text: t('wallpaper.hint') }),
        );
        modal = openModal({
          title: t('wallpaper.dialogTitle'),
          body,
          actions: [cancelBtn, saveBtn],
          className: 'modal-wallpaper',
          initialFocus: saveBtn,
        });
      } catch {
        toast(t('common.chunkError'));
      }
    })();
  };

  signal.addEventListener(
    'abort',
    () => {
      if (recordingAbort) recordingAbort.abort();
    },
    { once: true },
  );

  return {
    openCardDialog,
    openVideoDialog,
    openWavDialog,
    openWallpaperDialog,
    cleanup(): void {
      if (recordingAbort) recordingAbort.abort();
    },
  };
}
