import { type ComputedRef, type Ref, computed, inject } from "vue";
import { TELEPORT_TARGET_INJECT_TOKEN } from "../constants/tech";

export function useRootContainer(): ComputedRef<HTMLElement> {
  const rootContainer = inject<Ref<string | HTMLElement>>(TELEPORT_TARGET_INJECT_TOKEN);

  return computed(() =>
    rootContainer?.value instanceof HTMLElement ? rootContainer.value : document.body,
  );
}
