/**
 * [ViewModel Layer] Application Navigation & Modal State ViewModel
 */

import { ref } from 'vue';
import type { AppViewTab, ModalTab } from '@/models/types';

const activeView = ref<AppViewTab>('connect');
const guideModalOpen = ref(false);
const activeModalTab = ref<ModalTab>('catalog');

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
    switchView,
    openGuideModal,
    closeGuideModal,
    switchModalTab,
  };
}
