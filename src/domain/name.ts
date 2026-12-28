import { AXES, MAX_NAME, MAX_NOTE, axisBand, clampAxis } from './recipe';
import type { MoodRecipe } from './types';

type AxisValues = Pick<MoodRecipe, 'energy' | 'temperature' | 'brightness' | 'weight'>;
type NameInput = Partial<MoodRecipe>;

/** 행: 온도 구간(0~24, 25~49, 50~74, 75~100), 열: 무게 구간 */
const ADJECTIVES: readonly (readonly string[])[] = [
  ['싸늘한', '싸늘한', '축축한', '축축한'],
  ['은은한', '은은한', '축축한', '묵직한'],
  ['메마른', '나른한', '포근한', '포근한'],
  ['반짝이는', '나른한', '포근한', '묵직한'],
];

/** 행: 밝기 구간, 열: 에너지 구간 */
const NOUNS: readonly (readonly string[])[] = [
  ['별밤', '별밤', '유리창', '유리창'],
  ['새벽', '새벽', '골목', '골목'],
  ['호숫가', '오후', '오후', '오후'],
  ['정원', '정원', '오후', '물결'],
];

function readAxes(recipe: NameInput): AxisValues {
  return {
    energy: clampAxis(recipe.energy, 30),
    temperature: clampAxis(recipe.temperature, 30),
    brightness: clampAxis(recipe.brightness, 40),
    weight: clampAxis(recipe.weight, 50),
  };
}

/** 4축 값만으로 결정되는 기분 이름(시드 무관). 항상 "형용사 명사" 형태. */
export function moodName(recipe: NameInput): string {
  const axes = readAxes(recipe);
  const adjective = ADJECTIVES[axisBand(axes.temperature)]![axisBand(axes.weight)]!;
  const noun = NOUNS[axisBand(axes.brightness)]![axisBand(axes.energy)]!;
  return `${adjective} ${noun}`;
}

/** 기분 카드에 함께 쓰는 짧은 관찰 문장. 의학적·치료적 표현은 쓰지 않는다. */
export function moodLine(recipe: NameInput): string {
  const axes = readAxes(recipe);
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

/** 메모 정리: 한 줄로 합치고 최대 40자. */
export function sanitizeNote(input: unknown): string {
  if (typeof input !== 'string') return '';
  const collapsed = input.replace(/\s+/g, ' ').trim();
  return Array.from(collapsed).slice(0, MAX_NOTE).join('').trim();
}

/** 화면·접근성 설명용 축 요약: "에너지 30 · 온도 20 · 밝기 35 · 무게 70" */
export function axisSummary(recipe: NameInput): string {
  const axes = readAxes(recipe);
  return AXES.map((axis) => `${axis.label} ${axes[axis.key]}`).join(' · ');
}
