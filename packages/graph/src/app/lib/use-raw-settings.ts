import { shallowRef, toRaw, watch } from "vue";
import type { Ref } from "vue";

export function useRawSettings<T extends object>(source: () => T): Ref<T> {
  const snapshot: Ref<T> = shallowRef({ ...toRaw(source()) });
  watch(source, (value) => {
    snapshot.value = { ...toRaw(value) };
  });
  return snapshot;
}
