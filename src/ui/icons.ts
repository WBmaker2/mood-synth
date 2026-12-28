export type IconName =
  | 'play'
  | 'stop'
  | 'save'
  | 'shuffle'
  | 'image'
  | 'video'
  | 'wave'
  | 'copy'
  | 'share'
  | 'calendar'
  | 'list'
  | 'settings'
  | 'breath'
  | 'trash'
  | 'x'
  | 'arrow-left'
  | 'lock'
  | 'sparkle'
  | 'heart'
  | 'download'
  | 'print'
  | 'book'
  | 'refresh'
  | 'help'
  | 'check'
  | 'grid'
  | 'radio'
  | 'pause';

const ICONS: Record<IconName, string> = {
  play: '<path d="M7.5 4.8v14.4L19.5 12z" fill="currentColor" stroke="none"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor" stroke="none"/>',
  save: '<path d="M6 3.8h12v16.4l-6-4.1-6 4.1z"/>',
  shuffle:
    '<path d="M4 7h3.2l10 10H20"/><path d="M17 4l3 3-3 3"/><path d="M4 17h3.2l2.6-2.6"/><path d="M14 9.6L17 7"/><path d="M17 13l3 4-3 3" transform="translate(0 -4)"/>',
  image:
    '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M4 17l5-5 4 4 3-3 4 4"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="3"/><path d="M16 10.2l5-3v9.6l-5-3z"/>',
  wave: '<path d="M3 12h2l2-6 3 12 3-9 2 5 2-2h4"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/>',
  share:
    '<circle cx="6" cy="12" r="2.4"/><circle cx="17" cy="6" r="2.4"/><circle cx="17" cy="18" r="2.4"/><path d="M8.2 10.9l6.6-3.7M8.2 13.1l6.6 3.7"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1.1" fill="currentColor" stroke="none"/><circle cx="4" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="4" cy="18" r="1.1" fill="currentColor" stroke="none"/>',
  settings:
    '<path d="M4 7h9M19 7h1M4 17h2M12 17h8"/><circle cx="16" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  breath:
    '<path d="M3 9h10a2.8 2.8 0 1 0-2.8-2.8"/><path d="M3 13h15a2.8 2.8 0 1 1-2.8 2.8"/><path d="M3 17h8"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  'arrow-left': '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  sparkle:
    '<path d="M12 2.6l2.1 6.1 6.3 2.3-6.3 2.3L12 19.4l-2.1-6.1L3.6 11l6.3-2.3z" fill="currentColor" stroke="none"/>',
  heart: '<path d="M12 20s-7-4.3-7-9.5A4 4 0 0 1 12 8a4 4 0 0 1 7 2.5C19 15.7 12 20 12 20z"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  print:
    '<path d="M7 9V4h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v6H7z"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15.5H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H19"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.3 9.2A2.8 2.8 0 1 1 12 12.2v1.6"/><circle cx="12" cy="17.2" r="1.1" fill="currentColor" stroke="none"/>',
  check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><path d="M13.5 13.5h3v3h-3zM17 17h3v3h-3z"/>',
  radio:
    '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4"/>',
  pause:
    '<rect x="7" y="5" width="3.6" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.4" y="5" width="3.6" height="14" rx="1.2" fill="currentColor" stroke="none"/>',
};

/** 신뢰된 정적 SVG 아이콘을 만든다(사용자 입력은 넣지 않음). */
export function icon(name: IconName, size = 20): SVGSVGElement {
  const wrap = document.createElement('span');
  wrap.className = 'icon';
  wrap.setAttribute('aria-hidden', 'true');
  wrap.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false">${ICONS[name]}</svg>`;
  return wrap.firstElementChild as SVGSVGElement;
}
