<script setup lang="ts">
  import { type Ref, computed, inject } from "vue";
  import { TELEPORT_TARGET_INJECT_TOKEN } from "../constants/tech";

  export type TeleportProps = {
    to?: string | HTMLElement | null;
    disabled?: boolean;
    defer?: boolean;
  };

  const props = withDefaults(defineProps<TeleportProps>(), {
    to: undefined,
    disabled: false,
    defer: false,
  });

  const rootContainer = inject<Ref<string | HTMLElement>>(TELEPORT_TARGET_INJECT_TOKEN);
  const target = computed(() => props.to ?? rootContainer?.value ?? "body");
</script>

<template>
  <Teleport :to="target" :disabled="$props.disabled" :defer="$props.defer">
    <slot></slot>
  </Teleport>
</template>
