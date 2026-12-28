import type { ViewContext } from '../app/context';
import {
  ACTIVITY_STEPS,
  CURRICULUM_LINKS,
  CURRICULUM_SOURCE,
  LESSON_PLAN,
  OBSERVATION_RUBRIC,
  TEACHER_AXIS_ROWS,
  TEACHER_QUESTIONS,
  WORKSHEET_PROMPTS,
} from '../content/teacher';
import { getLocale, t } from '../i18n';
import { el, iconSpan, toast } from './dom';

/** 단위 테스트·다른 모듈 호환용 재수출. */
export { TEACHER_AXIS_ROWS, TEACHER_QUESTIONS };

type PrintScope = 'card' | 'lesson' | 'all';
const PRINT_SCOPE_CLASSES = ['print-card', 'print-lesson', 'print-all'];

function sheetHeader(kicker: string, title: string, lead: string): HTMLElement {
  return el(
    'header',
    { class: 'teacher-head' },
    el('p', { class: 'teacher-kicker', text: kicker }),
    el('h2', { class: 'teacher-title', text: title }),
    el('p', { class: 'teacher-lead', text: lead }),
  );
}

/**
 * 교사 자료: 활동 카드(1p) + 40분 수업안 + 모둠 활동지·관찰 루브릭.
 * 인쇄 범위(활동 카드 / 수업안·활동지 / 전체)를 골라 A4로 인쇄하거나 PDF로 저장한다.
 */
export function renderTeacherView(root: HTMLElement, ctx: ViewContext): () => void {
  const locale = getLocale();

  // ── 인쇄 범위 ──
  const printWithScope = (scope: PrintScope): void => {
    document.body.classList.remove(...PRINT_SCOPE_CLASSES);
    document.body.classList.add(
      scope === 'card' ? 'print-card' : scope === 'lesson' ? 'print-lesson' : 'print-all',
    );
    const cleanup = (): void => {
      document.body.classList.remove(...PRINT_SCOPE_CLASSES);
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    try {
      window.print();
    } catch {
      toast(t('common.error'));
    }
    window.setTimeout(cleanup, 1500);
  };

  const printCardBtn = el(
    'button',
    { class: 'btn btn-ghost no-print', attrs: { type: 'button', id: 'teacher-print-card' } },
    iconSpan('print', 17),
    el('span', { text: t('teacher.printCard') }),
  );
  const printLessonBtn = el(
    'button',
    { class: 'btn btn-ghost no-print', attrs: { type: 'button', id: 'teacher-print-lesson' } },
    iconSpan('print', 17),
    el('span', { text: t('teacher.printLesson') }),
  );
  const printAllBtn = el(
    'button',
    { class: 'btn btn-primary no-print', attrs: { type: 'button', id: 'teacher-print-all' } },
    iconSpan('print', 18),
    el('span', { text: t('teacher.printAll') }),
  );
  printCardBtn.addEventListener('click', () => printWithScope('card'));
  printLessonBtn.addEventListener('click', () => printWithScope('lesson'));
  printAllBtn.addEventListener('click', () => printWithScope('all'));

  // ── 1) 활동 카드 ──
  const axisTable = el(
    'table',
    { class: 'teacher-table' },
    el(
      'thead',
      null,
      el(
        'tr',
        null,
        el('th', { attrs: { scope: 'col' }, text: '축' }),
        el('th', { attrs: { scope: 'col' }, text: '낮음 ↔ 높음' }),
        el('th', { attrs: { scope: 'col' }, text: '소리에서' }),
        el('th', { attrs: { scope: 'col' }, text: '화면에서' }),
      ),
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

  const curriculumTable = el(
    'table',
    { class: 'teacher-table teacher-table-small' },
    el(
      'thead',
      null,
      el(
        'tr',
        null,
        el('th', { attrs: { scope: 'col' }, text: '교과' }),
        el('th', { attrs: { scope: 'col' }, text: '성취기준' }),
        el('th', { attrs: { scope: 'col' }, text: '활동 예시' }),
      ),
    ),
    el(
      'tbody',
      null,
      CURRICULUM_LINKS.map((link) =>
        el(
          'tr',
          null,
          el('th', { attrs: { scope: 'row' }, text: link.subject }),
          el('td', null, el('strong', { text: link.code }), ' ', link.text),
          el('td', { text: link.activity }),
        ),
      ),
    ),
  );

  const cardSheet = el(
    'article',
    { class: 'teacher-sheet sheet-card', attrs: { 'aria-label': '무드 신스 교실 활동 카드' } },
    sheetHeader(
      'Mood Synth · 음악 × 미술 × 감정 표현',
      '무드 신스 교실 활동 카드',
      '슬라이더 네 개로 오늘의 기분을 소리와 하늘로 표현해 보세요. 정답도 점수도 없고, 각자 느낀 것을 나누는 것이 목표예요.',
    ),
    el('section', { class: 'teacher-section' }, el('h3', { text: '네 가지 축' }), axisTable),
    el(
      'section',
      { class: 'teacher-section' },
      el('h3', { text: '활동 순서 (20~30분)' }),
      el(
        'ol',
        { class: 'teacher-steps' },
        ACTIVITY_STEPS.map((step) => el('li', { text: step })),
      ),
    ),
    el(
      'section',
      { class: 'teacher-section' },
      el('h3', { text: '이야기해 볼 질문' }),
      el(
        'ol',
        { class: 'teacher-questions' },
        TEACHER_QUESTIONS.map((q) => el('li', { text: q })),
      ),
    ),
    el(
      'section',
      { class: 'teacher-section' },
      el('h3', { text: '2022 개정 교육과정 성취기준 연계' }),
      curriculumTable,
      el('p', { class: 'teacher-fine', text: CURRICULUM_SOURCE }),
    ),
    el(
      'footer',
      { class: 'teacher-foot' },
      el('p', {
        text: '함께 쓰는 방법 · 친구의 기분은 공유 코드(#m=…)나 QR, 카드 PNG로 나눌 수 있어요. 링크에는 메모가 담기지 않아요.',
      }),
      el('p', {
        text: '무드 신스는 재미와 표현을 위한 기분 놀이이며 의학적 진단이나 치료가 아니에요. · 계정·서버 없이 브라우저에서만 동작해요.',
      }),
    ),
  );

  // ── 2) 40분 수업안 ──
  const lessonSheet = el(
    'article',
    { class: 'teacher-sheet sheet-lesson', attrs: { 'aria-label': '무드 신스 40분 수업안' } },
    sheetHeader(
      'Mood Synth · 수업안',
      '무드 신스 40분 수업안',
      '음악·미술·도덕을 잇는 기분 표현 수업입니다. 프로젝터에 수업 모드(#classroom)를 띄워 두면 진행이 쉬워요.',
    ),
    el(
      'section',
      { class: 'teacher-section' },
      el('h3', { text: '수업 목표' }),
      el(
        'ul',
        { class: 'teacher-list' },
        el('li', { text: '네 가지 축(에너지·온도·밝기·무게)이 소리와 화면의 어떤 요소로 바뀌는지 안다.' }),
        el('li', { text: '자신의 기분을 소리·색·이름으로 표현하고 그 까닭을 말한다.' }),
        el('li', { text: '친구의 기분 표현을 존중하며 듣고 공감·배려의 말로 응답한다.' }),
      ),
    ),
    el(
      'section',
      { class: 'teacher-section' },
      el('h3', { text: '수업 흐름' }),
      el(
        'table',
        { class: 'teacher-table' },
        el(
          'thead',
          null,
          el(
            'tr',
            null,
            el('th', { attrs: { scope: 'col' }, text: '시간' }),
            el('th', { attrs: { scope: 'col' }, text: '단계' }),
            el('th', { attrs: { scope: 'col' }, text: '활동 내용' }),
          ),
        ),
        el(
          'tbody',
          null,
          LESSON_PLAN.map((step) =>
            el(
              'tr',
              null,
              el('th', { attrs: { scope: 'row' }, text: step.time }),
              el('td', { text: step.title }),
              el('td', { text: step.detail }),
            ),
          ),
        ),
      ),
    ),
    el(
      'section',
      { class: 'teacher-section teacher-two-col' },
      el(
        'div',
        null,
        el('h3', { text: '준비물' }),
        el(
          'ul',
          { class: 'teacher-list' },
          el('li', { text: '인터넷이 되는 교실 컴퓨터·프로젝터(첫 방문 뒤에는 오프라인에서도 동작)' }),
          el('li', { text: '학생용 기기(태블릿·노트북·휴대폰) 또는 모둠별 기기 1대' }),
          el('li', { text: '모둠 활동지, 필기도구' }),
        ),
      ),
      el(
        'div',
        null,
        el('h3', { text: '운영 유의점' }),
        el(
          'ul',
          { class: 'teacher-list' },
          el('li', { text: '소리는 ‘기분 듣기’를 눌러야만 나요. 수업 전 기기 볼륨을 낮게 맞춰 주세요.' }),
          el('li', {
            text: '계정·개인정보를 받지 않아요. 메모는 기기에만 저장되고 공유 링크에 들어가지 않아요.',
          }),
          el('li', { text: '의학적 진단·치료가 아니므로 감정을 평가하거나 점수화하지 않아요.' }),
        ),
      ),
    ),
  );

  // ── 3) 모둠 활동지 + 관찰 루브릭 ──
  const worksheetSheet = el(
    'article',
    { class: 'teacher-sheet sheet-worksheet', attrs: { 'aria-label': '모둠 활동지와 관찰 루브릭' } },
    sheetHeader(
      'Mood Synth · 모둠 활동지',
      '우리 모둠의 기분 만들기',
      '아래 빈칸을 채우며 모둠의 기분을 소리와 하늘로 표현해 보세요.',
    ),
    el(
      'div',
      { class: 'teacher-fields' },
      el('p', null, '모둠 이름: ', el('span', { class: 'teacher-blank' })),
      el('p', null, '날짜: ', el('span', { class: 'teacher-blank teacher-blank-short' })),
      el('p', null, '우리 모둠 기분 이름: ', el('span', { class: 'teacher-blank teacher-blank-wide' })),
    ),
    el(
      'ol',
      { class: 'teacher-worksheet' },
      WORKSHEET_PROMPTS.map((prompt) =>
        el(
          'li',
          null,
          el('p', { text: prompt }),
          el('div', { class: 'teacher-lines', attrs: { 'aria-hidden': 'true' } }),
        ),
      ),
    ),
    el(
      'section',
      { class: 'teacher-section teacher-rubric' },
      el('h3', { text: '관찰 루브릭 (점수 없음 · 서술형 피드백용)' }),
      el(
        'table',
        { class: 'teacher-table teacher-table-small' },
        el(
          'thead',
          null,
          el(
            'tr',
            null,
            el('th', { attrs: { scope: 'col' }, text: '관찰 항목' }),
            el('th', { attrs: { scope: 'col' }, text: '잘하고 있어요' }),
            el('th', { attrs: { scope: 'col' }, text: '자라나는 중' }),
            el('th', { attrs: { scope: 'col' }, text: '시작하는 중' }),
          ),
        ),
        el(
          'tbody',
          null,
          OBSERVATION_RUBRIC.map((row) =>
            el(
              'tr',
              null,
              el('th', { attrs: { scope: 'row' }, text: row.aspect }),
              el('td', { text: row.looks }),
              el('td', { text: row.growing }),
              el('td', { text: row.starting }),
            ),
          ),
        ),
      ),
      el('p', {
        class: 'teacher-fine',
        text: '학생을 줄 세우거나 점수를 매기지 않고, 수업 중 관찰한 모습을 다음 대화의 출발점으로 삼아요.',
      }),
    ),
  );

  document.body.classList.add('printing-teacher');

  const view = el(
    'section',
    { class: 'view teacher-view' },
    el(
      'div',
      { class: 'view-head no-print' },
      el(
        'button',
        {
          class: 'btn btn-ghost back-btn',
          attrs: { type: 'button' },
          on: { click: () => ctx.navigate('#studio') },
        },
        iconSpan('arrow-left', 18),
        el('span', { text: t('common.back') }),
      ),
      el('h1', { class: 'view-title', text: t('teacher.title') }),
      el('div', { class: 'head-actions' }, printCardBtn, printLessonBtn, printAllBtn),
    ),
    el('p', { class: 'view-lead no-print', text: t('teacher.lead') }),
    locale === 'ko' ? null : el('p', { class: 'field-hint no-print', text: t('teacher.koreanOnly') }),
    el(
      'nav',
      { class: 'subnav no-print', attrs: { 'aria-label': t('list.subnavLabel') } },
      el(
        'a',
        { class: 'subnav-link', attrs: { href: '#classroom' } },
        iconSpan('grid', 16),
        el('span', { text: t('classroom.title') }),
      ),
      el(
        'a',
        { class: 'subnav-link', attrs: { href: '#radio' } },
        iconSpan('radio', 16),
        el('span', { text: t('radio.title') }),
      ),
    ),
    el('div', { class: 'teacher-stack' }, cardSheet, lessonSheet, worksheetSheet),
  );
  root.replaceChildren(view);

  return () => {
    document.body.classList.remove('printing-teacher', ...PRINT_SCOPE_CLASSES);
  };
}
