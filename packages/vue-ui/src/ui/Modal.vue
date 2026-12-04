<script setup lang="ts">
  import { execAnimation } from "@krainovsd/js-helpers";
  import { VCloseOutlined } from "@krainovsd/vue-icons";
  import { computed, ref, useSlots, useTemplateRef, watch } from "vue";
  import { DEFAULT_CLOSE_BY_CLICK_OUTSIDE_EVENT, POPPER_SELECTOR } from "../constants/tech";
  import { useWatcher } from "../hooks/use-watcher";
  import { createInteractiveChildrenController } from "../lib";
  import type { CloseByClickOutsideEvent } from "../types";
  import Button from "./Button.vue";
  import VTeleport from "./Teleport.vue";

  export type ModalProps = {
    header: string;
    autofocus?: boolean;
    ignoreCloseByClick?: HTMLElement[];
    target?: HTMLElement;
    zIndex?: number;
    className?: string;
    okButton?: string;
    cancelButton?: string;
    closeByClickOutsideEvent?: CloseByClickOutsideEvent;
    classNameBody?: string;
    classNameFooter?: string;
    classNameHeader?: string;
  };
  type Emit = {
    close: [];
    cancel: [];
    confirm: [];
  };

  const props = withDefaults(defineProps<ModalProps>(), {
    cancelButton: "Отменить",
    okButton: "Применить",
    ignoreCloseByClick: undefined,
    className: undefined,
    target: undefined,
    zIndex: undefined,
    closeByClickOutsideEvent: DEFAULT_CLOSE_BY_CLICK_OUTSIDE_EVENT,
    classNameBody: undefined,
    classNameFooter: undefined,
    classNameHeader: undefined,
    autofocus: true,
  });
  const emit = defineEmits<Emit>();
  const open = defineModel<boolean>();
  const localOpen = ref(false);
  const maskStyles = computed(() => ({ zIndex: props.zIndex }));
  const modalRef = useTemplateRef("modal");
  const modalMaskRef = useTemplateRef("mask");
  const prevActiveElement = ref<HTMLElement | null>(null);
  const slots = useSlots();
  const { targetNode, updateTargetNode, watcherRef } = useWatcher();

  function onClose() {
    if (prevActiveElement.value) {
      prevActiveElement.value.focus();
    }

    void Promise.all([
      execAnimation(modalRef.value, "out"),
      execAnimation(modalMaskRef.value, "out"),
    ]).then(() => {
      if (!open.value) {
        localOpen.value = false;
      }
    });
  }
  function onConfirm() {
    emit("confirm");
    open.value = false;
  }
  function onCancel() {
    emit("cancel");
    open.value = false;
  }

  /** toggle local open state */
  watch(
    open,
    (value) => {
      if (!value) {
        onClose();
        emit("close");

        return;
      }

      document.addEventListener(
        "mouseover",
        (event) => {
          if (modalRef.value) {
            modalRef.value.style.transformOrigin = `${event.clientX - modalRef.value.offsetLeft}px ${event.clientY - modalRef.value.offsetTop}px`;
          }
        },
        { once: true },
      );
      localOpen.value = true;
    },
    { immediate: true, flush: "pre" },
  );

  /** register listeners after open */
  watch(
    modalRef,
    (modalRef, _, clean) => {
      if (!modalRef) return;

      const eventController = new AbortController();
      prevActiveElement.value = document.activeElement as HTMLElement | null;

      const interactiveChildrenController = createInteractiveChildrenController(modalRef, {
        autofocus: props.autofocus,
      });

      function actionClick(event: MouseEvent | TouchEvent) {
        const node = event.target as HTMLElement;
        if (node.closest(POPPER_SELECTOR)) {
          return;
        }

        if (
          targetNode.value?.contains?.(node) ||
          modalRef?.contains?.(node) ||
          props.ignoreCloseByClick?.some?.((element) => element?.contains?.(node))
        ) {
          return;
        }

        open.value = false;
      }

      function actionKeyBoard(event: KeyboardEvent) {
        if (event.key === "Escape") {
          event.stopPropagation();
          open.value = false;
        }
        if (event.key === "Tab") {
          event.preventDefault();
          if (event.shiftKey) {
            interactiveChildrenController.focusPrev();
          } else {
            interactiveChildrenController.focusNext();
          }
        }
      }

      document.addEventListener(props.closeByClickOutsideEvent, actionClick, {
        signal: eventController.signal,
      });
      document.addEventListener("keydown", actionKeyBoard, { signal: eventController.signal });

      clean(() => {
        eventController.abort();
      });
    },
    { immediate: true },
  );

  /** observe slot for click */
  watch(
    targetNode,
    (targetNode, _, clean) => {
      if (!targetNode || !slots.default) return;

      function toggleDrawer() {
        if (!open.value) {
          open.value = true;
        } else {
          open.value = false;
        }
      }

      targetNode.addEventListener("click", toggleDrawer);

      clean(() => {
        targetNode.removeEventListener("click", toggleDrawer);
      });
    },
    { immediate: true },
  );
  /** animation by open */
  watch(
    modalRef,
    (modal) => {
      if (modal) {
        void execAnimation(modal, "in");
      }
    },
    { immediate: true, flush: "pre" },
  );
  watch(
    modalMaskRef,
    (mask) => {
      if (mask) {
        void execAnimation(mask, "in");
      }
    },
    { immediate: true, flush: "pre" },
  );

  defineExpose({ element: modalRef, close: onClose, updateTargetNode });
  defineOptions({
    inheritAttrs: false,
  });
</script>

<template>
  <span
    :ref="watcherRef"
    class="ksd-modal__ghost"
    aria-hidden="true"
    tabindex="-1"
    ksd-watcher
  ></span>
  <slot></slot>
  <VTeleport v-if="localOpen" :to="$props.target">
    <div ref="mask" class="ksd-modal__mask" :class="$props.className" :style="maskStyles">
      <div
        ref="modal"
        v-bind="$attrs"
        role="dialog"
        aria-modal="true"
        class="ksd-modal"
        :class="[$attrs.class, $props.className]"
      >
        <div class="ksd-modal__header" :class="$props.classNameHeader">
          <slot v-if="$slots.header" name="header"></slot>
          <span v-else class="ksd-modal__title">{{ $props.header }}</span>
          <Button type="text" class="ksd-modal__close" @click="open = false">
            <template #icon>
              <VCloseOutlined />
            </template>
          </Button>
        </div>
        <div class="ksd-modal__body" :class="$props.classNameBody">
          <slot name="content"></slot>
        </div>
        <div class="ksd-modal__footer" :class="$props.classNameFooter">
          <slot v-if="$slots.footer" name="footer"></slot>
          <template v-else>
            <Button @click="onCancel">{{ $props.cancelButton }}</Button>
            <Button type="primary" @click="onConfirm">{{ $props.okButton }}</Button></template
          >
        </div>
      </div>
    </div>
  </VTeleport>
</template>

<style lang="scss">
  .ksd-modal {
    margin: 0 auto;
    color: var(--ksd-text-main-color);
    font-size: var(--ksd-font-size);
    line-height: var(--ksd-line-height);
    list-style: none;
    font-family: var(--ksd-font-family);
    position: relative;
    top: var(--ksd-modal-margin-block);
    max-width: calc(100vw - calc(var(--ksd-margin) * 2));
    margin-bottom: var(--ksd-margin-lg);
    width: fit-content;
    max-width: 70%;
    background-color: var(--ksd-modal-content-bg);
    background-clip: padding-box;
    border: 0;
    border-radius: var(--ksd-border-radius-lg);
    box-shadow: var(--ksd-shadow);
    padding: var(--ksd-modal-content-padding);
    max-height: calc(100% - var(--ksd-modal-margin-block) * 2);
    overflow: hidden;
    display: flex;
    flex-direction: column;

    &:where(.in) {
      animation: ksd-modal-in var(--ksd-transition-slow) cubic-bezier(0.22, 1, 0.28, 0.8);
    }
    &:where(.out) {
      animation: ksd-modal-out var(--ksd-transition-mid) cubic-bezier(0.22, 1, 0.28, 0.8);
    }

    &__ghost {
      width: 1px;
      height: 1px;
      clip-path: inset(50%);
      overflow: hidden;
      position: absolute;
      white-space: nowrap;
    }

    &__mask {
      z-index: var(--ksd-modal-z-index);
      position: fixed;
      inset: 0;
      height: 100%;
      background-color: var(--ksd-bg-mask-color);
      font-family: var(--ksd-font-family);
      font-size: var(--ksd-font-size);
      overflow: auto;

      &:where(.in) {
        animation: ksd-modal-mask-in var(--ksd-transition-mid) linear;
      }

      &:where(.out) {
        animation: ksd-modal-mask-out var(--ksd-transition-mid) linear;
      }
    }
    &__header {
      color: var(--ksd-text-main-color);
      background: var(--ksd-modal-header-bg);
      border-radius: var(--ksd-border-radius-lg) var(--ksd-border-radius-lg) 0 0;
      margin-bottom: var(--ksd-modal-header-margin-bottom);
      padding: var(--ksd-modal-header-padding);
      border-bottom: var(--ksd-modal-header-border-bottom);
      gap: var(--ksd-padding-sm);
      display: flex;
    }
    &__title {
      margin: 0;
      color: var(--ksd-modal-title-color);
      font-weight: var(--ksd-font-weight-strong);
      font-size: var(--ksd-modal-title-font-size);
      line-height: var(--ksd-modal-title-line-height);
      word-wrap: break-word;
      flex: 1;
    }
    &__close {
      margin-inline-start: auto;
      position: relative;
      top: calc(
        ((32px - (var(--ksd-modal-title-font-size) * var(--ksd-modal-title-line-height))) / 2) * -1
      );
    }
    &__body {
      font-size: var(--ksd-font-size);
      line-height: var(--ksd-line-height);
      word-wrap: break-word;
      padding: var(--ksd-modal-body-padding);
      overflow: auto;
      display: flex;
    }
    &__footer {
      text-align: end;
      background: var(--ksd-modal-footer-bg);
      margin-top: var(--ksd-modal-footer-margin-top);
      padding: var(--ksd-modal-footer-padding);
      border-top: var(--ksd-modal-footer-border-top);
      border-radius: var(--ksd-modal-footer-border-radius);
      display: flex;
      gap: var(--ksd-margin-xs);
      align-items: center;
      justify-content: flex-end;
    }
  }

  @keyframes ksd-modal-mask-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  @keyframes ksd-modal-mask-out {
    from {
      opacity: 1;
    }
    to {
      opacity: 0;
    }
  }

  @keyframes ksd-modal-in {
    from {
      transform: scale(0.2);
      opacity: 0;
    }
    to {
      transform: scale(1);
      opacity: 1;
    }
  }

  @keyframes ksd-modal-out {
    from {
      transform: scale(1);
      opacity: 1;
    }
    to {
      transform: scale(0.2);
      opacity: 0;
    }
  }
</style>
