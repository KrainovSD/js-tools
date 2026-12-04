<script setup lang="ts" generic="T extends string">
  import { IS_BROWSER } from "@krainovsd/js-helpers";
  import { computed, provide, watch } from "vue";
  import { TELEPORT_TARGET_INJECT_TOKEN } from "../constants/tech";
  import { injectThemeStyle } from "../lib";
  import type { ThemeVariableConfig } from "../types";

  type Props = {
    theme?: T;
    fontSize?: number;
    themeConfig?: Record<T, ThemeVariableConfig>;
    rootContainer?: HTMLElement;
  };
  const props = defineProps<Props>();
  const rootContainer = computed(() => props.rootContainer ?? document.body);
  provide(TELEPORT_TARGET_INJECT_TOKEN, rootContainer);
  watch(
    () => [props.theme, props.fontSize, rootContainer.value, props.themeConfig] as const,
    ([theme, fontSize, target, themeConfig]) => {
      if (!IS_BROWSER) return;
      injectThemeStyle({
        fontSize,
        theme,
        themeConfig,
        target,
      });
    },
    { immediate: true },
  );
</script>

<template>
  <slot></slot>
</template>

<style lang="scss">
  .ksd-icon {
    width: 1em;
    height: 1em;
    min-width: 1em;
    min-height: 1em;
    max-width: 1em;
    max-height: 1em;
  }

  .ksd-icon {
    &.spin {
      animation: spin 1s linear infinite;
    }
  }

  @keyframes spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }
</style>
