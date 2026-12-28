import { describe, expect, it } from 'vitest';
import { parseRoute, routeHash } from '../../src/app/router';
import { buildShareUrl, decodeShare, encodeShare } from '../../src/domain/share';
import type { MoodRecipe } from '../../src/domain/types';

// 설계 문서 예시의 시드 문자열 '1a2b'를 36진수로 푼 값
const sample: MoodRecipe = {
  energy: 60,
  temperature: 40,
  brightness: 35,
  weight: 70,
  seed: parseInt('1a2b', 36),
};

describe('공유 코드 인코딩·디코딩', () => {
  it('설계 문서 형식과 예시를 그대로 만든다', () => {
    expect(encodeShare(sample)).toBe('#m=1.60.40.35.70.1a2b');
  });

  it('왕복하면 5 단위로 반올림된 같은 레시피가 된다', () => {
    const recipe: MoodRecipe = { energy: 63, temperature: 41, brightness: 38, weight: 69, seed: 4242 };
    const encoded = encodeShare(recipe);
    expect(encoded).toBe('#m=1.65.40.40.70.' + (4242).toString(36));
    expect(decodeShare(encoded)).toEqual({
      energy: 65,
      temperature: 40,
      brightness: 40,
      weight: 70,
      seed: 4242,
    });
    expect(decodeShare(encoded.replace('#', ''))).not.toBeNull();
  });

  it('시드 경계 0과 65535를 36진수로 다룬다', () => {
    expect(encodeShare({ ...sample, seed: 0 })).toMatch(/\.0$/);
    expect(encodeShare({ ...sample, seed: 65535 })).toMatch(/\.1ekf$/);
    expect(decodeShare(`#m=1.0.0.0.0.${(65535).toString(36)}`)?.seed).toBe(65535);
    expect(decodeShare('#m=1.100.100.100.100.100')?.seed).toBe(1296);
  });

  it('버전이 다르면 null', () => {
    expect(decodeShare('#m=2.60.40.35.70.1a2b')).toBeNull();
    expect(decodeShare('#m=0.60.40.35.70.1a2b')).toBeNull();
  });

  it('필드가 부족하거나 많으면 null', () => {
    expect(decodeShare('#m=1.60.40.35.70')).toBeNull();
    expect(decodeShare('#m=1.60.40.35.70.1a2b.extra')).toBeNull();
    expect(decodeShare('#m=1..40.35.70.1a2b')).toBeNull();
  });

  it('범위 밖·잘못된 숫자는 null', () => {
    for (const bad of [
      '#m=1.101.40.35.70.1',
      '#m=1.-5.40.35.70.1',
      '#m=1.60.40.35.70.zzzz',
      '#m=1.60.40.35.70.-1',
      '#m=1.60.40.35.70.abcde',
      '#m=1.60.40.35.70.1a2b!',
      '#m=1.60.40.35.70.',
      '#m=1.60.40.35.70.1%20',
      '#m=1.60.40.35.70.1a2b.',
    ]) {
      expect(decodeShare(bad)).toBeNull();
    }
  });

  it('빈 문자열·라우트 해시·이모지는 null', () => {
    for (const bad of ['', '#', '#list', 'hello', '#m=', '1.60.40.35.70.1a2b', '#m=1.😀.40.35.70.1']) {
      expect(decodeShare(bad)).toBeNull();
    }
  });

  it('인코딩 결과에 이름·메모·시각이 들어가지 않는다', () => {
    const sneaky = {
      ...sample,
      note: '비밀 메모',
      name: '비밀 이름',
      createdAt: 123456,
    } as unknown as MoodRecipe;
    const encoded = encodeShare(sneaky);
    expect(encoded).toBe('#m=1.60.40.35.70.1a2b');
    expect(encoded).not.toContain('비밀');
    expect(encoded).not.toContain('123456');
  });

  it('buildShareUrl은 origin+pathname+search 뒤에 해시를 붙인다', () => {
    const url = buildShareUrl('https://wbmaker2.github.io/mood-synth/?from=test#list', sample);
    expect(url).toBe('https://wbmaker2.github.io/mood-synth/?from=test#m=1.60.40.35.70.1a2b');
    expect(decodeShare(new URL(url).hash)).toEqual(sample);
  });
});

describe('해시 라우터', () => {
  it('공유 해시를 해석한다', () => {
    const route = parseRoute('#m=1.60.40.35.70.1a2b');
    expect(route.view).toBe('share');
    if (route.view === 'share') {
      expect(route.code).toBe('#m=1.60.40.35.70.1a2b');
      expect(route.recipe).toEqual(sample);
    }
  });

  it('잘못된 공유 해시는 기본 화면 + invalidShare', () => {
    expect(parseRoute('#m=9.bad')).toEqual({ view: 'studio', invalidShare: true });
    expect(parseRoute('#m=1.999.0.0.0.1')).toEqual({ view: 'studio', invalidShare: true });
  });

  it('이름 있는 화면과 기본값을 해석한다', () => {
    expect(parseRoute('')).toEqual({ view: 'studio' });
    expect(parseRoute('#')).toEqual({ view: 'studio' });
    expect(parseRoute('#studio')).toEqual({ view: 'studio' });
    expect(parseRoute('#list')).toEqual({ view: 'list' });
    expect(parseRoute('#calendar')).toEqual({ view: 'calendar' });
    expect(parseRoute('#received')).toEqual({ view: 'received' });
    expect(parseRoute('#teacher')).toEqual({ view: 'teacher' });
    expect(parseRoute('#settings')).toEqual({ view: 'settings' });
    expect(parseRoute('#unknown')).toEqual({ view: 'studio' });
    expect(routeHash('list')).toBe('#list');
  });
});
