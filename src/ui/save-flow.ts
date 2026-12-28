import { MAX_SAVED, addSavedMood } from '../domain/recipe';
import type { SavedMood } from '../domain/types';
import { readSaved, writeSaved } from '../storage/local';
import { confirmDialog } from './modal';

export type SaveResult = 'saved' | 'evicted' | 'cancelled';

/**
 * 저장 목록에 기분을 더한다. 이미 30개면 가장 오래된 기분을 지울지 먼저 묻는다.
 */
export async function saveMoodWithLimit(mood: SavedMood): Promise<SaveResult> {
  const existing = readSaved();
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
