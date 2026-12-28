import type { ViewContext } from '../app/context';
import { el, iconSpan, toast } from './dom';

interface AxisRow {
  labels: string;
  sound: string;
  visual: string;
}

/** 축별 설명(교사 활동 카드 표). */
export const TEACHER_AXIS_ROWS: Array<{ axis: string; range: string } & AxisRow> = [
  {
    axis: '에너지',
    range: '차분함 ↔ 활발함',
    labels: '차분함 ↔ 활발함',
    sound: '빠르기(분당 50~78박), 멜로디 음 개수(한 마디 1~6개), 패드 소리의 느린 물결',
    visual: '구름과 들풀의 흔들림 속도, 별 반짝임, 물결의 움직임',
  },
  {
    axis: '온도',
    range: '차가움 ↔ 따뜻함',
    labels: '차가움 ↔ 따뜻함',
    sound: '조성(단조·도리안 ↔ 장조·리디안), 화음의 여린 음(7도·9도), 음색 밝기',
    visual: '하늘 색(청록·남색 ↔ 주황·복숭아), 해와 달의 색',
  },
  {
    axis: '밝기',
    range: '어두움 ↔ 환함',
    labels: '어두움 ↔ 환함',
    sound: '로우패스 컷오프(500Hz~6kHz), 높은 벨 소리 양, 노이즈 밝기',
    visual: '해·달·지평선 밝기, 별의 수, 안개',
  },
  {
    axis: '무게',
    range: '가벼움 ↔ 묵직함',
    labels: '가벼움 ↔ 묵직함',
    sound: '저음 드론(55~110Hz), 잔향 길이(1.2~3.5초), 노이즈 양',
    visual: '구름·안개 두께, 비·눈 입자의 양, 물결 높이',
  },
];

export const TEACHER_QUESTIONS: string[] = [
  '이 기분을 색으로 바꾸면 어떤 색인가요? 왜 그 색을 골랐나요?',
  '빠르기(에너지)를 바꾸면 어떤 감정이나 장면이 될까요?',
  '무게를 바꾸면 소리와 화면은 어떻게 달라질까요?',
  '친구가 만든 기분을 듣고 어떤 장면이 떠오르나요?',
  '같은 기분을 소리 대신 다른 재료(색종이, 몸짓, 낱말)로 표현한다면?',
];

const STEPS: string[] = [
  '스튜디오에서 슬라이더 네 개를 움직여 지금의 기분을 만들어 봅니다. 프리셋으로 시작해도 좋아요.',
  '소리를 켜고 슬라이더를 하나씩 바꾸며 소리와 화면이 어떻게 달라지는지 살펴봅니다.',
  '마음에 드는 기분에 이름을 붙이고 카드 PNG로 저장하거나 공유 코드로 친구에게 보냅니다.',
  '친구의 기분을 들어 보고, 아래 질문으로 느낌과 표현 방식을 이야기합니다.',
];

/**
 * 교사 활동 카드: A4 1장으로 인쇄·PDF 저장할 수 있는 수업 자료.
 * 인쇄 범위는 이 화면의 `.teacher-sheet`만이다(@media print).
 */
export function renderTeacherView(root: HTMLElement, ctx: ViewContext): () => void {
  const printBtn = el(
    'button',
    { class: 'btn btn-primary no-print', attrs: { type: 'button', id: 'teacher-print-btn' } },
    iconSpan('print', 18),
    el('span', { text: '인쇄 / PDF로 저장' }),
  );
  printBtn.addEventListener('click', () => {
    try {
      window.print();
    } catch {
      toast('이 브라우저에서는 인쇄 창을 열 수 없어요.');
    }
  });

  const table = el(
    'table',
    { class: 'teacher-table' },
    el(
      'thead',
      null,
      el('tr', null, el('th', { attrs: { scope: 'col' }, text: '축' }), el('th', { attrs: { scope: 'col' }, text: '낮음 ↔ 높음' }), el('th', { attrs: { scope: 'col' }, text: '소리에서' }), el('th', { attrs: { scope: 'col' }, text: '화면에서' })),
    ),
    el(
      'tbody',
      null,
      TEACHER_AXIS_ROWS.map((row) =>
        el(
          'tr',
          null,
          el('th', { attrs: { scope: 'row' }, text: row.axis }),
          el('td', { text: row.range }),
          el('td', { text: row.sound }),
          el('td', { text: row.visual }),
        ),
      ),
    ),
  );

  const sheet = el(
    'article',
    { class: 'teacher-sheet', attrs: { 'aria-label': '무드 신스 교실 활동 카드' } },
    el(
      'header',
      { class: 'teacher-head' },
      el('p', { class: 'teacher-kicker', text: 'Mood Synth · 음악 × 미술 × 감정 표현' }),
      el('h2', { class: 'teacher-title', text: '무드 신스 교실 활동 카드' }),
      el('p', { class: 'teacher-lead', text: '슬라이더 네 개로 오늘의 기분을 소리와 하늘로 표현해 보세요. 정답도 점수도 없고, 각자 느낀 것을 나누는 것이 목표예요.' }),
    ),
    el('section', { class: 'teacher-section' }, el('h3', { text: '네 가지 축' }), table),
    el(
      'section',
      { class: 'teacher-section' },
      el('h3', { text: '활동 순서 (20~30분)' }),
      el('ol', { class: 'teacher-steps' }, STEPS.map((step) => el('li', { text: step }))),
    ),
    el(
      'section',
      { class: 'teacher-section' },
      el('h3', { text: '이야기해 볼 질문' }),
      el('ol', { class: 'teacher-questions' }, TEACHER_QUESTIONS.map((q) => el('li', { text: q }))),
    ),
    el(
      'footer',
      { class: 'teacher-foot' },
      el('p', { text: '함께 쓰는 방법 · 친구의 기분은 공유 코드(#m=…)나 카드 PNG로 나눌 수 있어요. 링크에는 메모가 담기지 않아요.' }),
      el('p', { text: '무드 신스는 재미와 표현을 위한 기분 놀이이며 의학적 진단이나 치료가 아니에요. · 계정·서버 없이 브라우저에서만 동작해요.' }),
    ),
  );

  // 인쇄 시 이 화면만 보이도록 표시
  document.body.classList.add('printing-teacher');

  const view = el(
    'section',
    { class: 'view teacher-view' },
    el(
      'div',
      { class: 'view-head no-print' },
      el('button', { class: 'btn btn-ghost back-btn', attrs: { type: 'button' }, on: { click: () => ctx.navigate('#studio') } }, iconSpan('arrow-left', 18), el('span', { text: '스튜디오' })),
      el('h1', { class: 'view-title', text: '교사 활동 카드' }),
      el('div', { class: 'head-actions' }, printBtn),
    ),
    el('p', { class: 'view-lead no-print', text: 'A4 한 장으로 인쇄하거나 PDF로 저장해 음악·미술·감정 표현 수업에 써 보세요.' }),
    sheet,
  );
  root.replaceChildren(view);

  return () => {
    document.body.classList.remove('printing-teacher');
  };
}
