/**
 * notes 模块 state —— 私有状态切片（只能读写 store.notes）。
 */
export const NOTES_SLICE = 'notes';

export function registerNotesState(store) {
  return store.registerSlice(NOTES_SLICE, {
    items: [],
    nextCursor: null,
    loading: false,
    error: null,
    tags: [],
  });
}
