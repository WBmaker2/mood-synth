import { sortedUpdates } from '../content/updates';
import { el } from './dom';
import { openModal } from './modal';

function helpSection(title: string, ...children: Array<Node | string>): HTMLElement {
  return el('section', { class: 'help-section' }, el('h3', { text: title }), ...children);
}

/** 도움말 모달: 사용법·소리·공유·개인정보·키보드. */
export function openHelpModal(): void {
  const body = el(
    'div',
    { class: 'help-body' },
    helpSection(
      '네 개의 슬라이더',
      el('p', {
        text: '에너지(차분함↔활발함)는 빠르기와 멜로디 밀도를, 온도(차가움↔따뜻함)는 조성과 하늘 색을, 밝기(어두움↔환함)는 음의 밝기와 해·별을, 무게(가벼움↔묵직함)는 저음·잔향·비와 눈·물결을 바꿔요. 프리셋을 누르면 네 값이 부드럽게 이동해요.',
      }),
    ),
    helpSection(
      '소리와 화면',
      el('p', {
        text: '소리는 ‘기분 듣기’를 눌러야 시작돼요. 자동으로 재생되지 않아요. 슬라이더를 움직이면 이름과 장면은 바로 바뀌고, 소리는 다음 마디부터 자연스럽게 따라와요. 소리를 끄고도 색·날씨·이름·카드로 기분을 표현할 수 있어요.',
      }),
    ),
    helpSection(
      '남기고 나누기',
      el('p', {
        text: '‘기분 저장’은 이 기기에 최대 30개까지 보관해요. ‘카드 PNG 저장’은 지금 장면을 1080×1350 카드로, ‘15초 영상 저장’은 화면과 소리를 WebM 영상으로 만들어요. ‘공유 코드 복사’로 만든 링크에는 슬라이더 값과 시드만 들어가고 메모·고정한 이름은 들어가지 않아요. 링크를 아는 사람은 누구나 그 기분을 볼 수 있어요.',
      }),
    ),
    helpSection(
      '개인정보와 안내',
      el('p', {
        text: '계정·이름·위치를 받지 않고 서버도 없어요. 모든 저장은 이 브라우저에만 남아요. 무드 신스는 재미와 표현을 위한 기분 놀이이며, 의학적 진단이나 치료가 아니에요. 호흡 가이드는 편안한 호흡을 돕는 놀이이며 어지럽거나 불편하면 멈춰 주세요.',
      }),
    ),
    helpSection(
      '키보드로 쓰기',
      el('p', {
        text: 'Tab으로 이동하고 Enter·Space로 버튼을 눌러요. 슬라이더는 화살표(1), PageUp/PageDown, Home/End로 조절해요. 모달은 Esc로 닫고 Tab은 모달 안에서만 돌아요.',
      }),
    ),
  );
  openModal({ title: '도움말', body, className: 'modal-wide' });
}

/** 업데이트 내역 모달: 처음 제작한 날부터 날짜순으로 보여 준다. */
export function openUpdatesModal(): void {
  const entries = sortedUpdates();
  const body = el(
    'div',
    { class: 'updates-body' },
    entries.map((entry) =>
      el(
        'section',
        { class: 'update-entry' },
        el('h3', { class: 'update-date', text: entry.date }),
        el('ul', { class: 'update-list' }, entry.items.map((item) => el('li', { text: item }))),
      ),
    ),
  );
  openModal({ title: '업데이트 내역', body, className: 'modal-wide' });
}
