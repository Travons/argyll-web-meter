<script setup lang="ts">
import { useAppViewModel } from '@/viewmodels/useAppViewModel';

const appVm = useAppViewModel();

const iconMap: Record<string, string> = {
  info: 'ℹ',
  success: '✓',
  warn: '!',
  error: '✕',
};
</script>

<template>
  <div class="toast-stack no-print" aria-live="polite" aria-atomic="false">
    <TransitionGroup name="toast">
      <div
        v-for="t in appVm.toasts.value"
        :key="t.id"
        class="toast-item"
        :class="`toast-${t.kind}`"
        role="status"
      >
        <span class="toast-icon">{{ iconMap[t.kind] || 'ℹ' }}</span>
        <span class="toast-text">{{ t.text }}</span>
        <button
          class="toast-close"
          type="button"
          aria-label="关闭通知"
          @click="appVm.dismissToast(t.id)"
        >
          ×
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>
