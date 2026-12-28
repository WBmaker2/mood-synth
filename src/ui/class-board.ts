import type { ViewContext } from '../app/context';
import { moodLine, moodName } from '../domain/name';
import { AXES, makeId } from '../domain/recipe';
import { hashSeed } from '../domain/rng';
import { decodeShare } from '../domain/share';
import type { AxisKey, MoodRecipe } from '../domain/types';
import { downloadBlob } from '../export/download';
import { dateStamp } from '../export/download';
import { getLocale, t } from '../i18n';
import { axisInlineSummary, axisLabel } from '../i18n/labels';
import { readSaved } from '../storage/local';
import { renderScene } from '../visual/mood-scene';
import { announce, el, iconSpan, toast } from './dom';

const MAX_BOARD_CODES = 12;
const AXIS_KEYS: readonly AxisKey[] = ['energy', 'temperature', 'brightness', 'weight'];

/** 여러 공유 코드에서 장면과 축 평균·범위·합성 기분을 계산한다(순수 함수). */
export interface ClassBoardEntry {
  code: string;
  recipe: MoodRecipe;
}

export interface ClassBoardSummary {
  count: number;
  average: MoodRecipe;
  perAxis: Record<AxisKey, { average: number; min: number; max: number }>;
}

export function parseBoardCodes(input: string): { entries: ClassBoardEntry[]; invalid: number } {
  const tokens = input
    .split(/[\s,;]+/)
    .map((token) => token.trim())
    .filter(Boolean);
  const entries: ClassBoardEntry[] = [];
  let invalid = 0;
  const seen = new Set<string>();
  for (const token of tokens) {
    const candidate = token.startsWith('#') ? token : `#${token}`;
    const recipe = decodeShare(candidate);
    if (!recipe) {
      invalid += 1;
      continue;
    }
    const canonical = `#m=1.${recipe.energy}.${recipe.temperature}.${recipe.brightness}.${recipe.weight}.${recipe.seed.toString(36)}`;
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    if (entries.length < MAX_BOARD_CODES) entries.push({ code: canonical, recipe });
    else invalid += 1;
  }
  return { entries, invalid };
}

export function summarizeBoard(entries: readonly ClassBoardEntry[]): ClassBoardSummary | null {
  if (entries.length === 0) return null;
  const perAxis = {} as ClassBoardSummary['perAxis'];
  for (const key of AXIS_KEYS) {
    const values = entries.map((entry) => entry.recipe[key]);
    const average = Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);
    perAxis[key] = { average, min: Math.min(...values), max: Math.max(...values) };
  }
  const seed = hashSeed(...entries.map((entry) => entry.recipe.seed), 'class-board') & 0xffff;
  return {
    count: entries.length,
    average: {
      energy: perAxis.energy.average,
      temperature: perAxis.temperature.average,
      brightness: perAxis.brightness.average,
      weight: perAxis.weight.average,
      seed,
    },
    perAxis,
  };
}

/** 우리 반 기분 보드: 코드 여러 개를 붙여넣어 장면 그리드·축 평균·합성 기분을 만든다. */
export function createClassBoard(ctx: ViewContext): { element: HTMLElement; destroy(): void } {
  const locale = getLocale();
  let entries: ClassBoardEntry[] = [];
  let summary: ClassBoardSummary | null = null;

  const input = el('textarea', {
    class: 'text-input board-input',
    attrs: {
      id: 'class-board-input',
      rows: 3,
      placeholder: t('board.placeholder'),
      'aria-label': t('board.inputLabel'),
    },
  });
  const buildBtn = el(
    'button',
    { class: 'btn btn-primary btn-pulse', attrs: { type: 'button', id: 'class-board-build' } },
    iconSpan('sparkle', 16),
    el('span', { text: t('board.build') }),
  );
  const clearBtn = el(
    'button',
    { class: 'btn btn-ghost btn-small', attrs: { type: 'button', id: 'class-board-clear' } },
    el('span', { text: t('board.clear') }),
  );
  const statusEl = el('p', {
    class: 'field-hint board-status',
    attrs: { role: 'status', 'aria-live': 'polite' },
  });
  const resultHost = el('div', { class: 'board-result' });

  const renderResult = (): void => {
    resultHost.replaceChildren();
    if (!summary) return;
    const grid = el(
      'div',
      { class: 'board-grid' },
      entries.map((entry, index) => {
        const canvas = el('canvas', {
          class: 'board-card-canvas',
          attrs: { width: 220, height: 124, 'aria-hidden': 'true' },
        });
        const cctx = canvas.getContext('2d');
        if (cctx) renderScene(cctx, entry.recipe, 8.4, 'low', ctx.store.state.settings.sceneTheme);
        return el(
          'div',
          { class: 'board-card panel' },
          canvas,
          el('strong', { class: 'board-card-name', text: moodName(entry.recipe, locale) }),
          el('span', { class: 'field-hint', text: axisInlineSummary(entry.recipe) }),
          el('span', { class: 'sr-only', text: t('board.cardIndex', { index: index + 1 }) }),
        );
      }),
    );
    const stats = el(
      'div',
      { class: 'board-stats panel' },
      el('h3', { class: 'section-label', text: t('board.statsTitle', { count: summary.count }) }),
      AXES.map((axis) => {
        const stat = summary!.perAxis[axis.key];
        const bar = el('span', { class: 'board-bar', attrs: { 'aria-hidden': 'true' } });
        const fill = el('span', { class: 'board-bar-fill' });
        fill.style.setProperty('width', `${stat.average}%`);
        bar.appendChild(fill);
        return el(
          'div',
          { class: 'board-stat-row', dataset: { axis: axis.key } },
          el('span', { class: 'board-stat-label', text: axisLabel(axis.key) }),
          bar,
          el('span', {
            class: 'board-stat-value',
            text: t('board.statRange', { avg: stat.average, min: stat.min, max: stat.max }),
          }),
        );
      }),
    );
    const comboCanvas = el('canvas', {
      class: 'board-combo-canvas',
      attrs: { width: 320, height: 180, 'aria-hidden': 'true' },
    });
    const cctx = comboCanvas.getContext('2d');
    if (cctx) renderScene(cctx, summary.average, 8.4, 'low', ctx.store.state.settings.sceneTheme);
    const adoptBtn = el(
      'button',
      { class: 'btn btn-secondary', attrs: { type: 'button', id: 'class-board-adopt' } },
      iconSpan('refresh', 16),
      el('span', { text: t('classroom.toStudio') }),
    );
    adoptBtn.addEventListener('click', () => {
      ctx.store.loadMood({ recipe: summary!.average, note: '', nameLocked: false });
      announce(t('board.adopted'));
      ctx.navigate('#studio');
    });
    const saveBtn = el(
      'button',
      { class: 'btn btn-soft', attrs: { type: 'button', id: 'class-board-save' } },
      iconSpan('download', 16),
      el('span', { text: t('board.savePng') }),
    );
    saveBtn.addEventListener('click', () => saveBoardImage());

    const combo = el(
      'div',
      { class: 'board-combined panel' },
      comboCanvas,
      el(
        'div',
        { class: 'board-combined-info' },
        el('p', { class: 'eyebrow eyebrow-muted', text: t('board.combinedLabel') }),
        el('h3', { class: 'board-combined-name', text: moodName(summary.average, locale) }),
        el('p', { class: 'field-hint', text: moodLine(summary.average, locale) }),
        el('p', { class: 'field-hint', text: axisInlineSummary(summary.average) }),
        el('div', { class: 'board-combined-actions' }, adoptBtn, saveBtn),
      ),
    );
    resultHost.appendChild(
      el('div', { class: 'board-layout' }, grid, el('div', { class: 'board-side' }, stats, combo)),
    );
  };

  const saveBoardImage = (): void => {
    if (!summary) return;
    try {
      const width = 1080;
      const cols = 3;
      const cardW = 300;
      const cardH = 196;
      const gap = 24;
      const rows = Math.ceil(entries.length / cols);
      const headerH = 150;
      const footerH = 220;
      const height = headerH + rows * (cardH + gap) + footerH;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const g = canvas.getContext('2d');
      if (!g) throw new Error('canvas');
      g.fillStyle = '#0a0d1a';
      g.fillRect(0, 0, width, height);
      g.fillStyle = '#ffffff';
      g.font = '700 44px system-ui, sans-serif';
      g.textAlign = 'left';
      g.fillText(t('board.imageTitle'), 56, 78);
      g.font = '500 24px system-ui, sans-serif';
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.fillText(t('board.statsTitle', { count: summary.count }), 56, 118);
      entries.forEach((entry, index) => {
        const col = index % cols;
        const row = Math.floor(index / cols);
        const x = 56 + col * (cardW + gap);
        const y = headerH + row * (cardH + gap);
        const tmp = document.createElement('canvas');
        tmp.width = cardW;
        tmp.height = 160;
        const tctx = tmp.getContext('2d');
        if (tctx) {
          renderScene(tctx, entry.recipe, 8.4, 'low', ctx.store.state.settings.sceneTheme);
          g.drawImage(tmp, x, y, cardW, 160);
        }
        g.fillStyle = 'rgba(255,255,255,0.92)';
        g.font = '600 22px system-ui, sans-serif';
        g.fillText(moodName(entry.recipe, locale), x + 4, y + 186);
      });
      const fy = height - footerH + 58;
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.font = '600 26px system-ui, sans-serif';
      g.fillText(t('board.combinedLabel'), 56, fy);
      g.fillStyle = '#ffffff';
      g.font = '700 40px system-ui, sans-serif';
      g.fillText(moodName(summary.average, locale), 56, fy + 52);
      g.font = '500 24px system-ui, sans-serif';
      g.fillStyle = 'rgba(255,255,255,0.72)';
      g.fillText(axisInlineSummary(summary.average), 56, fy + 92);
      g.font = '500 18px system-ui, sans-serif';
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.fillText(t('shell.disclaimer'), 56, height - 28);
      canvas.toBlob((blob) => {
        if (!blob) {
          toast(t('board.saveFailed'));
          return;
        }
        downloadBlob(blob, `mood-synth-class-board_${dateStamp(new Date())}.png`);
        toast(t('board.saved'));
      }, 'image/png');
    } catch {
      toast(t('board.saveFailed'));
    }
  };

  buildBtn.addEventListener('click', () => {
    const parsed = parseBoardCodes(input.value);
    entries = parsed.entries;
    summary = summarizeBoard(entries);
    if (entries.length === 0) {
      statusEl.textContent = t('board.noValid');
    } else if (parsed.invalid > 0) {
      statusEl.textContent = t('board.builtPartial', { count: entries.length, invalid: parsed.invalid });
    } else {
      statusEl.textContent = t('board.built', { count: entries.length });
    }
    renderResult();
  });
  clearBtn.addEventListener('click', () => {
    input.value = '';
    entries = [];
    summary = null;
    statusEl.textContent = '';
    resultHost.replaceChildren();
  });

  const element = el(
    'section',
    { class: 'classroom-board panel', attrs: { 'aria-labelledby': 'board-title' } },
    el('h2', { class: 'settings-title', attrs: { id: 'board-title' }, text: t('board.title') }),
    el('p', { class: 'field-hint', text: t('board.lead', { max: MAX_BOARD_CODES }) }),
    el('label', { class: 'sr-only', attrs: { for: 'class-board-input' }, text: t('board.inputLabel') }),
    input,
    el('div', { class: 'board-actions' }, buildBtn, clearBtn),
    statusEl,
    resultHost,
  );

  // 이미 저장한 기분을 빠르게 채워 넣는 버튼(선택)
  const saved = readSaved();
  if (saved.length > 0) {
    const fillBtn = el('button', {
      class: 'btn btn-ghost btn-small',
      attrs: { type: 'button', id: 'class-board-fill' },
      text: t('board.fillSaved'),
    });
    fillBtn.addEventListener('click', () => {
      input.value = saved
        .slice(0, MAX_BOARD_CODES)
        .map(
          (m, i) =>
            (i === 0 ? '' : '') +
            `#m=1.${m.recipe.energy}.${m.recipe.temperature}.${m.recipe.brightness}.${m.recipe.weight}.${m.recipe.seed.toString(36)}`,
        )
        .join('\n');
    });
    element.insertBefore(fillBtn, element.querySelector('.board-actions'));
  }

  return {
    element,
    destroy(): void {
      // 요소가 DOM에서 제거되면 이벤트 리스너도 함께 정리된다.
    },
  };
}

// 보드 코드 생성 도우미(테스트·다른 화면 공용)
export function boardCodeId(): string {
  return makeId('board');
}
