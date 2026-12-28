import { MAX_SAVED, addSavedMood, recipeEquals } from '../domain/recipe';
import type { SavedMood } from '../domain/types';
import { readSaved, writeSaved } from '../storage/local';
import { confirmDialog } from './modal';

export type SaveResult = 'saved' | 'evicted' | 'cancelled' | 'duplicate';

/** 레시피·이름·메모가 모두 같은 저장 항목을 찾는다(중복 저장 방지). */
export function findSavedDuplicate(list: readonly SavedMood[], mood: SavedMood): SavedMood | undefined {
  return list.find(
    (item) => recipeEquals(item.recipe, mood.recipe) && item.name === mood.name && item.note === mood.note,
  );
}

/**
 * 저장 목록에 기분을 더한다.
 * - 똑같은 기분(레시피·이름·메모)이 이미 있으면 'duplicate'.
 * - 이미 30개면 가장 오래된 기분을 지울지 먼저 묻는다.
 */
export async function saveMoodWithLimit(mood: SavedMood): Promise<SaveResult> {
  const existing = readSaved();
  if (findSavedDuplicate(existing, mood)) return 'duplicate';

  if (existing.length >= MAX_SAVED) {
    const ok = await confirmDialog({
      title: '저장한 기분이 30개예요',
      message: '가장 오래된 기분을 삭제하고 지금 기분을 저장할까요?',
      confirmLabel: '가장 오래된 기분 삭제 후 저장',
      cancelLabel: '취소',
      danger: true,
    });
    if (!ok) return 'cancelled';
    const { list } = addSavedMood(existing, mood);
    writeSaved(list);
    return 'evicted';
  }
  const { list } = addSavedMood(existing, mood);
  writeSaved(list);
  return 'saved';
}
