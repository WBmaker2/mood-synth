import type { ViewContext } from '../app/context';
import { getTeacherContent, TEACHER_AXIS_ROWS, TEACHER_QUESTIONS } from '../content/teacher';
import { getLocale, t } from '../i18n';
import { el, iconSpan, toast } from './dom';

/** 단위 테스트·다른 모듈 호환용 재수출. */
export { TEACHER_AXIS_ROWS, TEACHER_QUESTIONS };

type PrintScope = 'card' | 'lesson' | 'diary' | 'all';
const PRINT_SCOPE_CLASSES = ['print-card', 'print-lesson', 'print-diary', 'print-all'];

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
 * 교사 자료(ko/en/ja): 활동 카드 + 40분 수업안 + 모둠 활동지·관찰 루브릭 +
 * 교과 확장 활동지(과학·국어·영어) + 기분 일기 워크시트.
 * 인쇄 범위(활동 카드 / 수업안·활동지 / 기분 일기 / 전체)를 골라 A4로 인쇄하거나 PDF로 저장한다.
 */
export function renderTeacherView(root: HTMLElement, ctx: ViewContext): () => void {
  const locale = getLocale();
  const c = getTeacherContent(locale);

  const printWithScope = (scope: PrintScope): void => {
    document.body.classList.remove(...PRINT_SCOPE_CLASSES);
    document.body.classList.add(
      scope === 'card'
        ? 'print-card'
        : scope === 'lesson'
          ? 'print-lesson'
          : scope === 'diary'
            ? 'print-diary'
            : 'print-all',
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
  const printDiaryBtn = el(
    'button',
    { class: 'btn btn-ghost no-print', attrs: { type: 'button', id: 'teacher-print-diary' } },
    iconSpan('print', 17),
    el('span', { text: t('teacher.printDiary') }),
  );
  const printAllBtn = el(
    'button',
    { class: 'btn btn-primary no-print', attrs: { type: 'button', id: 'teacher-print-all' } },
    iconSpan('print', 18),
    el('span', { text: t('teacher.printAll') }),
  );
  printCardBtn.addEventListener('click', () => printWithScope('card'));
  printLessonBtn.addEventListener('click', () => printWithScope('lesson'));
  printDiaryBtn.addEventListener('click', () => printWithScope('diary'));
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
        el('th', { attrs: { scope: 'col' }, text: c.axisRows.length ? t('teacher.axisCol') : '' }),
        el('th', { attrs: { scope: 'col' }, text: t('teacher.rangeCol') }),
        el('th', { attrs: { scope: 'col' }, text: t('teacher.soundCol') }),
        el('th', { attrs: { scope: 'col' }, text: t('teacher.visualCol') }),
      ),
    ),
    el(
      'tbody',
      null,
      c.axisRows.map((row) =>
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
        el('th', { attrs: { scope: 'col' }, text: t('teacher.subjectCol') }),
        el('th', { attrs: { scope: 'col' }, text: t('teacher.standardCol') }),
        el('th', { attrs: { scope: 'col' }, text: t('teacher.activityCol') }),
      ),
    ),
    el(
      'tbody',
      null,
      c.curriculumLinks.map((link) =>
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
    { class: 'teacher-sheet sheet-card', attrs: { 'aria-label': c.card.title } },
    sheetHeader(c.card.kicker, c.card.title, c.card.lead),
    el('section', { class: 'teacher-section' }, el('h3', { text: c.card.axesTitle }), axisTable),
    el(
      'section',
      { class: 'teacher-section' },
      el('h3', { text: c.card.stepsTitle }),
      el(
        'ol',
        { class: 'teacher-steps' },
        c.activitySteps.map((step) => el('li', { text: step })),
      ),
    ),
    el(
      'section',
      { class: 'teacher-section' },
      el('h3', { text: c.card.questionsTitle }),
      el(
        'ol',
        { class: 'teacher-questions' },
        c.questions.map((q) => el('li', { text: q })),
      ),
    ),
    el(
      'section',
      { class: 'teacher-section' },
      el('h3', { text: c.card.curriculumTitle }),
      curriculumTable,
      el('p', { class: 'teacher-fine', text: c.curriculumSource }),
    ),
    el(
      'footer',
      { class: 'teacher-foot' },
      el('p', { text: c.card.footer1 }),
      el('p', { text: c.card.footer2 }),
    ),
  );

  // ── 2) 40분 수업안 ──
  const lessonSheet = el(
    'article',
    { class: 'teacher-sheet sheet-lesson', attrs: { 'aria-label': c.lesson.title } },
    sheetHeader(c.lesson.kicker, c.lesson.title, c.lesson.lead),
    el(
      'section',
      { class: 'teacher-section' },
      el('h3', { text: c.lesson.goalsTitle }),
      el(
        'ul',
        { class: 'teacher-list' },
        c.lesson.goals.map((goal) => el('li', { text: goal })),
      ),
    ),
    el(
      'section',
      { class: 'teacher-section' },
      el('h3', { text: c.lesson.flowTitle }),
      el(
        'table',
        { class: 'teacher-table' },
        el(
          'thead',
          null,
          el(
            'tr',
            null,
            c.lesson.flowCols.map((col) => el('th', { attrs: { scope: 'col' }, text: col })),
          ),
        ),
        el(
          'tbody',
          null,
          c.lessonPlan.map((step) =>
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
        el('h3', { text: c.lesson.prepTitle }),
        el(
          'ul',
          { class: 'teacher-list' },
          c.lesson.prep.map((item) => el('li', { text: item })),
        ),
      ),
      el(
        'div',
        null,
        el('h3', { text: c.lesson.notesTitle }),
        el(
          'ul',
          { class: 'teacher-list' },
          c.lesson.notes.map((item) => el('li', { text: item })),
        ),
      ),
    ),
  );

  // ── 3) 모둠 활동지 + 관찰 루브릭 ──
  const worksheetSheet = el(
    'article',
    { class: 'teacher-sheet sheet-worksheet', attrs: { 'aria-label': c.worksheet.title } },
    sheetHeader(c.worksheet.kicker, c.worksheet.title, c.worksheet.lead),
    el(
      'div',
      { class: 'teacher-fields' },
      el('p', null, `${c.worksheet.groupName}: `, el('span', { class: 'teacher-blank' })),
      el('p', null, `${c.worksheet.date}: `, el('span', { class: 'teacher-blank teacher-blank-short' })),
      el('p', null, `${c.worksheet.moodName}: `, el('span', { class: 'teacher-blank teacher-blank-wide' })),
    ),
    el(
      'ol',
      { class: 'teacher-worksheet' },
      c.worksheetPrompts.map((prompt) =>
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
      el('h3', { text: c.worksheet.rubricTitle }),
      el(
        'table',
        { class: 'teacher-table teacher-table-small' },
        el(
          'thead',
          null,
          el(
            'tr',
            null,
            c.worksheet.rubricCols.map((col) => el('th', { attrs: { scope: 'col' }, text: col })),
          ),
        ),
        el(
          'tbody',
          null,
          c.rubric.map((row) =>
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
      el('p', { class: 'teacher-fine', text: c.worksheet.rubricNote }),
    ),
  );

  // ── 4) 교과 확장 활동지 ──
  const subjectSheets = c.subjectSheets.map((sheet) =>
    el(
      'article',
      { class: 'teacher-sheet sheet-subject', attrs: { 'aria-label': sheet.title } },
      sheetHeader(`${sheet.subject} · ${c.card.kicker}`, sheet.title, sheet.lead),
      el(
        'div',
        { class: 'teacher-fields' },
        el('p', null, `${c.worksheet.groupName}: `, el('span', { class: 'teacher-blank' })),
        el('p', null, `${c.worksheet.date}: `, el('span', { class: 'teacher-blank teacher-blank-short' })),
      ),
      el(
        'ol',
        { class: 'teacher-subject-activities' },
        sheet.activities.map((activity) =>
          el(
            'li',
            { class: 'teacher-subject-activity' },
            el('strong', { text: activity.title }),
            el('p', { text: activity.detail }),
            el('div', { class: 'teacher-lines', attrs: { 'aria-hidden': 'true' } }),
          ),
        ),
      ),
      el(
        'section',
        { class: 'teacher-section' },
        el('h3', { text: c.card.questionsTitle }),
        el(
          'ul',
          { class: 'teacher-questions' },
          sheet.prompts.map((prompt) => el('li', { text: prompt })),
        ),
      ),
      el('footer', { class: 'teacher-foot' }, el('p', { text: c.card.footer2 })),
    ),
  );

  // ── 5) 기분 일기 워크시트(7일) ──
  const diaryDays = Array.from({ length: 7 }, (_, i) =>
    el(
      'section',
      { class: 'diary-day' },
      el('h3', { class: 'diary-day-title', text: c.diary.dayLabel.replace('{n}', String(i + 1)) }),
      el(
        'p',
        { class: 'diary-field' },
        el('span', { class: 'diary-field-label', text: c.diary.fields.mood }),
        el('span', { class: 'teacher-blank teacher-blank-wide' }),
      ),
      el(
        'p',
        { class: 'diary-field' },
        el('span', { class: 'diary-field-label', text: c.diary.fields.axes }),
        el('span', { class: 'teacher-blank teacher-blank-full' }),
      ),
      el(
        'p',
        { class: 'diary-field' },
        el('span', { class: 'diary-field-label', text: c.diary.fields.weather }),
        el('span', { class: 'teacher-blank' }),
      ),
      el(
        'p',
        { class: 'diary-field' },
        el('span', { class: 'diary-field-label', text: c.diary.fields.note }),
        el('span', { class: 'teacher-blank teacher-blank-full' }),
      ),
    ),
  );
  const diarySheet = el(
    'article',
    { class: 'teacher-sheet sheet-diary', attrs: { 'aria-label': c.diary.title } },
    sheetHeader(c.diary.kicker, c.diary.title, c.diary.lead),
    el('div', { class: 'diary-grid' }, diaryDays),
    el('footer', { class: 'teacher-foot' }, el('p', { text: c.card.footer2 })),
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
      el('div', { class: 'head-actions' }, printCardBtn, printLessonBtn, printDiaryBtn, printAllBtn),
    ),
    el('p', { class: 'view-lead no-print', text: t('teacher.lead') }),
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
      el(
        'a',
        { class: 'subnav-link', attrs: { href: '#journey' } },
        iconSpan('sparkle', 16),
        el('span', { text: t('journey.title') }),
      ),
    ),
    el(
      'div',
      { class: 'teacher-stack' },
      cardSheet,
      lessonSheet,
      worksheetSheet,
      ...subjectSheets,
      diarySheet,
    ),
  );
  root.replaceChildren(view);

  return () => {
    document.body.classList.remove('printing-teacher', ...PRINT_SCOPE_CLASSES);
  };
}
