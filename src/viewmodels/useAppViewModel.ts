/**
 * [ViewModel Layer] Application Navigation, Modal & Non-blocking Toast ViewModel
 */

import { ref } from 'vue';
import type { AppViewTab, ModalTab, ToastKind, ToastMessage } from '@/models/types';

const activeView = ref<AppViewTab>('connect');
const guideModalOpen = ref(false);
const activeModalTab = ref<ModalTab>('catalog');
const toasts = ref<ToastMessage[]>([]);
let toastSeq = 1;

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function showToast(text: string, kind: ToastKind = 'info', durationMs = 3600): void {
  const id = toastSeq++;
  toasts.value.push({ id, text, kind });
  if (toasts.value.length > 4) {
    toasts.value.shift();
  }
  if (durationMs > 0) {
    setTimeout(() => dismissToast(id), durationMs);
  }
}

export function dismissToast(id: number): void {
  const idx = toasts.value.findIndex((t) => t.id === id);
  if (idx >= 0) toasts.value.splice(idx, 1);
}

export function useAppViewModel() {
  function switchView(tab: AppViewTab): void {
    activeView.value = tab;
  }

  function openGuideModal(defaultTab: ModalTab = 'catalog'): void {
    activeModalTab.value = defaultTab;
    guideModalOpen.value = true;
  }

  function closeGuideModal(): void {
    guideModalOpen.value = false;
  }

  function switchModalTab(tab: ModalTab): void {
    activeModalTab.value = tab;
  }

  return {
    activeView,
    guideModalOpen,
    activeModalTab,
    toasts,
    switchView,
    openGuideModal,
    closeGuideModal,
    switchModalTab,
    showToast,
    dismissToast,
  };
}
