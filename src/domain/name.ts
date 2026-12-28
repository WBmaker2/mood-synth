import { AXES, MAX_NAME, MAX_NOTE, axisBand, clampAxis } from './recipe';
import type { Locale, MoodRecipe } from './types';

type AxisValues = Pick<MoodRecipe, 'energy' | 'temperature' | 'brightness' | 'weight'>;
type NameInput = Partial<MoodRecipe>;

/** 행: 온도 구간(0~24, 25~49, 50~74, 75~100), 열: 무게 구간 */
const ADJECTIVES_KO: readonly (readonly string[])[] = [
  ['싸늘한', '싸늘한', '축축한', '축축한'],
  ['은은한', '은은한', '축축한', '묵직한'],
  ['메마른', '나른한', '포근한', '포근한'],
  ['반짝이는', '나른한', '포근한', '묵직한'],
];

/** 행: 밝기 구간, 열: 에너지 구간 */
const NOUNS_KO: readonly (readonly string[])[] = [
  ['별밤', '별밤', '유리창', '유리창'],
  ['새벽', '새벽', '골목', '골목'],
  ['호숫가', '오후', '오후', '오후'],
  ['정원', '정원', '오후', '물결'],
];

const ADJECTIVES_EN: readonly (readonly string[])[] = [
  ['chilly', 'chilly', 'damp', 'damp'],
  ['subtle', 'subtle', 'damp', 'heavy'],
  ['parched', 'lazy', 'cozy', 'cozy'],
  ['sparkling', 'lazy', 'cozy', 'heavy'],
];

const NOUNS_EN: readonly (readonly string[])[] = [
  ['night sky', 'night sky', 'window', 'window'],
  ['dawn', 'dawn', 'alley', 'alley'],
  ['lakeside', 'afternoon', 'afternoon', 'afternoon'],
  ['garden', 'garden', 'afternoon', 'tide'],
];

const ADJECTIVES_JA: readonly (readonly string[])[] = [
  ['ひんやりした', 'ひんやりした', 'しっとりした', 'しっとりした'],
  ['ほんのりした', 'ほんのりした', 'しっとりした', 'ずっしりした'],
  ['かわいた', 'うとうとした', 'ぬくぬくした', 'ぬくぬくした'],
  ['きらきらした', 'うとうとした', 'ぬくぬくした', 'ずっしりした'],
];

const NOUNS_JA: readonly (readonly string[])[] = [
  ['星夜', '星夜', '窓辺', '窓辺'],
  ['夜明け', '夜明け', '路地', '路地'],
  ['湖畔', '午後', '午後', '午後'],
  ['庭', '庭', '午後', '波'],
];

const NAME_TABLES: Record<
  Locale,
  { adjectives: readonly (readonly string[])[]; nouns: readonly (readonly string[])[] }
> = {
  ko: { adjectives: ADJECTIVES_KO, nouns: NOUNS_KO },
  en: { adjectives: ADJECTIVES_EN, nouns: NOUNS_EN },
  ja: { adjectives: ADJECTIVES_JA, nouns: NOUNS_JA },
};

function readAxes(recipe: NameInput): AxisValues {
  return {
    energy: clampAxis(recipe.energy, 30),
    temperature: clampAxis(recipe.temperature, 30),
    brightness: clampAxis(recipe.brightness, 40),
    weight: clampAxis(recipe.weight, 50),
  };
}

/** 4축 값만으로 결정되는 기분 이름(시드 무관). 항상 "형용사 명사" 형태. */
export function moodName(recipe: NameInput, locale: Locale = 'ko'): string {
  const axes = readAxes(recipe);
  const table = NAME_TABLES[locale] ?? NAME_TABLES.ko;
  const adjective = table.adjectives[axisBand(axes.temperature)]![axisBand(axes.weight)]!;
  const noun = table.nouns[axisBand(axes.brightness)]![axisBand(axes.energy)]!;
  return `${adjective} ${noun}`;
}

/** 기분 카드에 함께 쓰는 짧은 관찰 문장. 의학적·치료적 표현은 쓰지 않는다. */
export function moodLine(recipe: NameInput, locale: Locale = 'ko'): string {
  const axes = readAxes(recipe);
  if (locale === 'en') {
    let weatherClause: string;
    if (axes.weight >= 50)
      weatherClause = axes.temperature < 15 ? 'Snow falls quietly and' : 'Rain taps softly outside and';
    else if (axes.brightness < 35) weatherClause = 'Clouds settle over the sky and';
    else weatherClause = 'The sky opens wide and';
    let feelClause: string;
    if (axes.energy < 25) feelClause = 'the mind drifts slowly.';
    else if (axes.energy < 50) feelClause = 'thoughts move gently along.';
    else if (axes.energy < 75) feelClause = 'a light rhythm rises up.';
    else feelClause = 'the mood blooms wide open.';
    return `${weatherClause} ${feelClause}`;
  }
  if (locale === 'ja') {
    let weatherClause: string;
    if (axes.weight >= 50)
      weatherClause = axes.temperature < 15 ? '雪が静かに降りそそぎ、' : '雨音が静かに響いて、';
    else if (axes.brightness < 35) weatherClause = '雲が空をおおって、';
    else weatherClause = '空がすっきり晴れて、';
    let feelClause: string;
    if (axes.energy < 25) feelClause = '心がゆっくり落ち着きます。';
    else if (axes.energy < 50) feelClause = '思いが静かに流れていきます。';
    else if (axes.energy < 75) feelClause = '軽やかなリズムがわいてきます。';
    else feelClause = '気分がぱっと花ひらきます。';
    return `${weatherClause}${feelClause}`;
  }
  let weatherClause: string;
  if (axes.weight >= 50) {
    weatherClause = axes.temperature < 15 ? '눈송이가 조용히 내리고' : '빗소리가 낮게 깔리고';
  } else if (axes.brightness < 35) {
    weatherClause = '구름이 하늘을 덮고';
  } else {
    weatherClause = '하늘이 맑게 트이고';
  }
  let feelClause: string;
  if (axes.energy < 25) feelClause = '마음이 천천히 가라앉아요';
  else if (axes.energy < 50) feelClause = '생각이 잔잔히 흘러가요';
  else if (axes.energy < 75) feelClause = '리듬이 가볍게 올라와요';
  else feelClause = '기분이 활짝 피어올라요';
  return `${weatherClause} ${feelClause}.`;
}

/** 이름 고정 입력 정리: 공백 정리, 앞뒤 공백 제거, 최대 20자. */
export function sanitizeMoodName(input: unknown): string {
  if (typeof input !== 'string') return '';
  const collapsed = input.replace(/\s+/g, ' ').trim();
  return Array.from(collapsed).slice(0, MAX_NAME).join('').trim();
}

/** 메모 정리: 한 줄로 합치고 최대 200자. */
export function sanitizeNote(input: unknown): string {
  if (typeof input !== 'string') return '';
  const collapsed = input.replace(/\s+/g, ' ').trim();
  return Array.from(collapsed).slice(0, MAX_NOTE).join('').trim();
}

/** 화면·접근성 설명용 축 요약: "에너지 30 · 온도 20 · 밝기 35 · 무게 70" */
export function axisSummary(recipe: NameInput, locale: Locale = 'ko'): string {
  const axes = readAxes(recipe);
  const labels: Record<Locale, Record<string, string>> = {
    ko: { energy: '에너지', temperature: '온도', brightness: '밝기', weight: '무게' },
    en: { energy: 'Energy', temperature: 'Warmth', brightness: 'Brightness', weight: 'Weight' },
    ja: { energy: 'エネルギー', temperature: '温度', brightness: '明るさ', weight: '重さ' },
  };
  const table = labels[locale] ?? labels.ko;
  return AXES.map((axis) => `${table[axis.key]} ${axes[axis.key]}`).join(' · ');
}
