import type { ViewContext } from '../app/context';
import { clearAll, clearSaved, readReceived, readSaved, writeReceived } from '../storage/local';
import type { InstrumentId, Quality, Settings } from '../domain/types';
import { el, iconSpan, toast } from './dom';
import { confirmDialog } from './modal';

const INSTRUMENT_OPTIONS: Array<{ id: InstrumentId; name: string; hint: string }> = [
  { id: 'pad', name: '패드', hint: '부드럽게 이어지는 멜로디' },
  { id: 'musicbox', name: '오르골', hint: '맑고 또렷한 종소리' },
  { id: 'epiano', name: '일렉트릭 피아노', hint: '따뜻하고 둥근 건반 소리' },
];

/** 설정 화면: 소리·화면·데이터·도움말. 모든 변경은 즉시 저장되고 엔진에 반영된다. */
export function renderSettingsView(root: HTMLElement, ctx: ViewContext): () => void {
  const { store, engine } = ctx;
  const ac = new AbortController();
  const { signal } = ac;

  // ── 소리 ──
  const volumeInput = el('input', {
    class: 'slider',
    attrs: { id: 'settings-volume', type: 'range', min: 0, max: 100, step: 1, 'aria-describedby': 'settings-volume-value' },
  });
  const volumeOut = el('output', { class: 'slider-value', attrs: { id: 'settings-volume-value', for: 'settings-volume' }, text: '60' });
  volumeInput.addEventListener('input', () => {
    store.updateSettings({ volume: Number(volumeInput.value) });
  }, { signal });

  const pauseInput = el('input', { attrs: { id: 'settings-pause-hidden', type: 'checkbox' } });
  pauseInput.addEventListener('change', () => {
    store.updateSettings({ pauseWhenHidden: pauseInput.checked });
  }, { signal });

  const instrumentInputs = new Map<InstrumentId, HTMLInputElement>();
  const instrumentRows = INSTRUMENT_OPTIONS.map((opt) => {
    const input = el('input', { attrs: { type: 'radio', name: 'settings-instrument', value: opt.id } });
    input.addEventListener('change', () => {
      if (input.checked) store.updateSettings({ instrument: opt.id });
    }, { signal });
    instrumentInputs.set(opt.id, input);
    return el(
      'label',
      { class: 'radio-row', attrs: { for: `instrument-${opt.id}` } },
      input,
      el(
        'span',
        { class: 'radio-text' },
        el('span', { class: 'radio-title', text: opt.name }),
        el('span', { class: 'radio-hint', text: opt.hint }),
      ),
    );
  });
  // id는 label의 for 대신 input에 직접 부여
  INSTRUMENT_OPTIONS.forEach((opt) => {
    instrumentInputs.get(opt.id)!.id = `instrument-${opt.id}`;
  });

  // ── 화면 ──
  const reducedInput = el('input', { attrs: { id: 'settings-reduced-motion', type: 'checkbox', 'aria-describedby': 'settings-reduced-hint' } });
  reducedInput.addEventListener('change', () => {
    store.updateSettings({ reducedMotion: reducedInput.checked });
  }, { signal });
  const reducedHint = el('p', { class: 'field-hint', attrs: { id: 'settings-reduced-hint' } });

  const qualityButtons = new Map<Quality, HTMLButtonElement>();
  for (const q of ['high', 'low'] as const) {
    const btn = el('button', {
      class: 'seg-btn',
      attrs: { type: 'button', 'aria-pressed': 'false', 'aria-label': q === 'high' ? '고화질' : '저화질' },
      text: q === 'high' ? '고화질' : '저화질',
    });
    btn.addEventListener('click', () => store.updateSettings({ quality: q }), { signal });
    qualityButtons.set(q, btn);
  }

  const dateInput = el('input', { attrs: { id: 'settings-card-date', type: 'checkbox' } });
  dateInput.addEventListener('change', () => {
    store.updateSettings({ showDateOnCard: dateInput.checked });
  }, { signal });

  // ── 데이터 ──
  const clearSavedBtn = el('button', { class: 'btn btn-secondary', attrs: { type: 'button', id: 'settings-clear-saved' } }, iconSpan('trash', 16), el('span', { text: '저장한 기분 전체 삭제' }));
  const clearReceivedBtn = el('button', { class: 'btn btn-secondary', attrs: { type: 'button', id: 'settings-clear-received' } }, iconSpan('trash', 16), el('span', { text: '받은 기분 전체 삭제' }));
  const clearAllBtn = el('button', { class: 'btn btn-danger', attrs: { type: 'button', id: 'settings-clear-all' } }, iconSpan('trash', 16), el('span', { text: '모든 데이터 삭제' }));

  clearSavedBtn.addEventListener('click', () => {
    void (async () => {
      const count = readSaved().length;
      if (count === 0) {
        toast('저장한 기분이 없어요.');
        return;
      }
      const ok = await confirmDialog({
        title: '저장한 기분을 모두 삭제할까요?',
        message: `이 기기에 저장된 기분 ${count}개가 모두 지워져요. 되돌릴 수 없어요.`,
        confirmLabel: '전체 삭제',
        danger: true,
      });
      if (!ok) return;
      clearSaved();
      syncControls();
      toast('저장한 기분을 모두 지웠어요.');
    })();
  }, { signal });

  clearReceivedBtn.addEventListener('click', () => {
    void (async () => {
      const count = readReceived().length;
      if (count === 0) {
        toast('받은 기분이 없어요.');
        return;
      }
      const ok = await confirmDialog({
        title: '받은 기분을 모두 삭제할까요?',
        message: `친구 링크로 받아 둔 기분 ${count}개가 지워져요. 되돌릴 수 없어요.`,
        confirmLabel: '전체 삭제',
        danger: true,
      });
      if (!ok) return;
      writeReceived([]);
      syncControls();
      toast('받은 기분을 모두 지웠어요.');
    })();
  }, { signal });

  clearAllBtn.addEventListener('click', () => {
    void (async () => {
      const ok = await confirmDialog({
        title: '모든 데이터를 삭제할까요?',
        message: '저장한 기분, 받은 기분, 마지막 작업 상태, 설정이 이 기기에서 모두 지워져요. 되돌릴 수 없어요.',
        confirmLabel: '모든 데이터 삭제',
        danger: true,
      });
      if (!ok) return;
      if (store.state.playing) {
        engine.stop();
        store.setPlaying(false);
      }
      clearAll();
      store.reloadFromStorage();
      syncControls();
      toast('모든 데이터를 지우고 처음 상태로 되돌렸어요.');
    })();
  }, { signal });

  const section = el(
    'section',
    { class: 'view settings-view' },
    el(
      'div',
      { class: 'view-head' },
      el('button', { class: 'btn btn-ghost back-btn', attrs: { type: 'button' }, on: { click: () => ctx.navigate('#studio') } }, iconSpan('arrow-left', 18), el('span', { text: '스튜디오' })),
      el('h1', { class: 'view-title', text: '설정' }),
    ),
    el(
      'div',
      { class: 'settings-grid' },
      el(
        'section',
        { class: 'panel settings-card', attrs: { 'aria-labelledby': 'set-sound-title' } },
        el('h2', { class: 'settings-title', attrs: { id: 'set-sound-title' }, text: '소리' }),
        el(
          'div',
          { class: 'setting' },
          el('div', { class: 'setting-label-row' }, el('label', { class: 'setting-title', attrs: { for: 'settings-volume' }, text: '볼륨' }), volumeOut),
          volumeInput,
          el('p', { class: 'field-hint', text: '기본 60%. 아무리 올려도 출력은 부드럽게 제한돼요.' }),
        ),
        el(
          'div',
          { class: 'setting' },
          el(
            'label',
            { class: 'switch-row', attrs: { for: 'settings-pause-hidden' } },
            pauseInput,
            el('span', { class: 'switch-text' }, el('span', { class: 'switch-title', text: '탭을 숨기면 소리 정지' }), el('span', { class: 'switch-hint', text: '다른 탭으로 가면 소리를 잠시 멈추고, 돌아오면 이어서 재생해요.' })),
          ),
        ),
        el(
          'div',
          { class: 'setting' },
          el('p', { class: 'setting-title', text: '악기 팔레트' }),
          el('p', { class: 'field-hint', text: '멜로디의 음색을 고릅니다. 패드·드론·노이즈는 그대로예요.' }),
          el('div', { class: 'radio-list', attrs: { role: 'radiogroup', 'aria-label': '악기 팔레트' } }, instrumentRows),
        ),
        el(
          'div',
          { class: 'setting' },
          el(
            'label',
            { class: 'switch-row', attrs: { for: 'settings-sound-default' } },
            el('input', { attrs: { id: 'settings-sound-default', type: 'checkbox', checked: true, disabled: true } }),
            el('span', { class: 'switch-text' }, el('span', { class: 'switch-title', text: '소리 기본 꺼짐 유지' }), el('span', { class: 'switch-hint', text: '자동 재생은 항상 꺼져 있어요. 소리는 ‘기분 듣기’를 눌러야 시작돼요.' })),
          ),
        ),
      ),
      el(
        'section',
        { class: 'panel settings-card', attrs: { 'aria-labelledby': 'set-screen-title' } },
        el('h2', { class: 'settings-title', attrs: { id: 'set-screen-title' }, text: '화면' }),
        el(
          'div',
          { class: 'setting' },
          el(
            'label',
            { class: 'switch-row', attrs: { for: 'settings-reduced-motion' } },
            reducedInput,
            el('span', { class: 'switch-text' }, el('span', { class: 'switch-title', text: '모션 줄이기' }), el('span', { class: 'switch-hint', text: '비·눈·구름·별 반짝임·들풀 흔들림을 멈추고 정적인 장면만 보여 줘요. 프리셋도 바로 이동해요.' })),
          ),
          reducedHint,
        ),
        el(
          'div',
          { class: 'setting' },
          el('p', { class: 'setting-title', text: '화질' }),
          el('p', { class: 'field-hint', text: '저화질은 해상도와 입자 수를 줄여 느린 기기에서도 부드럽게 그려요. 60프레임 평균이 28ms를 넘으면 자동으로 낮춰요.' }),
          el(
            'div',
            { class: 'segmented', attrs: { role: 'group', 'aria-label': '화질' } },
            qualityButtons.get('high')!,
            qualityButtons.get('low')!,
          ),
        ),
        el(
          'div',
          { class: 'setting' },
          el(
            'label',
            { class: 'switch-row', attrs: { for: 'settings-card-date' } },
            dateInput,
            el('span', { class: 'switch-text' }, el('span', { class: 'switch-title', text: '기분 카드에 날짜 표시' }), el('span', { class: 'switch-hint', text: '카드 PNG 아래에 오늘 날짜를 적어요.' })),
          ),
        ),
      ),
      el(
        'section',
        { class: 'panel settings-card', attrs: { 'aria-labelledby': 'set-data-title' } },
        el('h2', { class: 'settings-title', attrs: { id: 'set-data-title' }, text: '데이터' }),
        el('p', { class: 'field-hint', text: '계정도 서버도 없어요. 기분과 메모는 이 브라우저에만 저장돼요.' }),
        el('div', { class: 'settings-buttons' }, clearSavedBtn, clearReceivedBtn, clearAllBtn),
      ),
      el(
        'section',
        { class: 'panel settings-card', attrs: { 'aria-labelledby': 'set-help-title' } },
        el('h2', { class: 'settings-title', attrs: { id: 'set-help-title' }, text: '도움말 · 안내' }),
        el(
          'div',
          { class: 'settings-buttons' },
          el('button', { class: 'btn btn-soft', attrs: { type: 'button' }, on: { click: () => ctx.openHelp() } }, iconSpan('help', 16), el('span', { text: '도움말 열기' })),
          el('button', { class: 'btn btn-soft', attrs: { type: 'button' }, on: { click: () => ctx.openUpdates() } }, iconSpan('book', 16), el('span', { text: '업데이트 내역' })),
          el('a', { class: 'btn btn-soft', attrs: { href: '#teacher' } }, iconSpan('book', 16), el('span', { text: '교사 활동 카드' })),
          el('a', { class: 'btn btn-soft', attrs: { href: '#calendar' } }, iconSpan('calendar', 16), el('span', { text: '기분 달력' })),
        ),
        el('p', {
          class: 'field-hint disclaimer-note',
          text: '재미와 표현을 위한 기분 놀이 · 의학적 진단이나 치료가 아니에요. 공유 링크에는 슬라이더 값과 시드만 담기고 메모·고정 이름·저장 목록은 담기지 않아요.',
        }),
      ),
    ),
  );
  root.replaceChildren(section);

  const syncControls = (): void => {
    const s: Settings = store.state.settings;
    if (document.activeElement !== volumeInput) volumeInput.value = String(s.volume);
    volumeInput.style.setProperty('--val', `${s.volume}%`);
    volumeOut.textContent = String(s.volume);
    volumeInput.setAttribute('aria-valuetext', `볼륨 ${s.volume}`);

    pauseInput.checked = s.pauseWhenHidden;
    reducedInput.checked = s.reducedMotion;
    dateInput.checked = s.showDateOnCard;
    for (const [id, input] of instrumentInputs) input.checked = s.instrument === id;
    for (const [q, btn] of qualityButtons) btn.setAttribute('aria-pressed', String(s.quality === q));

    reducedHint.textContent = store.state.systemReducedMotion
      ? '이 기기의 ‘동작 줄이기’ 설정이 켜져 있어 모션이 항상 줄어든 상태예요.'
      : '';

    clearSavedBtn.querySelector('span:last-child')!.textContent = `저장한 기분 전체 삭제 (${readSaved().length}개)`;
    clearReceivedBtn.querySelector('span:last-child')!.textContent = `받은 기분 전체 삭제 (${readReceived().length}개)`;
  };

  const unsubscribe = store.subscribe(() => syncControls());
  syncControls();

  return () => {
    ac.abort();
    unsubscribe();
  };
}
