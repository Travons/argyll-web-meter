<script setup lang="ts">
import { useAppViewModel } from '@/viewmodels/useAppViewModel';
import { useInstrumentViewModel } from '@/viewmodels/useInstrumentViewModel';

const appVm = useAppViewModel();
const instVm = useInstrumentViewModel();
</script>

<template>
  <header class="app-header">
    <div class="header-inner">
      <div class="brand">
        <div class="brand-mark" aria-hidden="true" />
        <div class="brand-text">
          <h1>Argyll Web Meter</h1>
          <span>ArgyllCMS v3.5.0 WASM · Vue 3 MVVM</span>
        </div>
      </div>

      <nav class="nav-tabs" aria-label="主工作流导航">
        <button
          id="tab-connect"
          class="nav-tab"
          :class="{ active: appVm.activeView.value === 'connect' }"
          @click="appVm.switchView('connect')"
        >
          <span class="nav-step-num">1</span> 设备连接
        </button>
        <button
          id="tab-sequence"
          class="nav-tab"
          :class="{ active: appVm.activeView.value === 'sequence' }"
          @click="appVm.switchView('sequence')"
        >
          <span class="nav-step-num">2</span> 颜色序列
        </button>
        <button
          id="tab-report"
          class="nav-tab"
          :class="{ active: appVm.activeView.value === 'report' }"
          @click="appVm.switchView('report')"
        >
          <span class="nav-step-num">3</span> 测量报告
        </button>
      </nav>

      <div class="header-status">
        <div id="header-device-chip" class="device-chip" :class="{ connected: Boolean(instVm.instrumentInfo.value) }">
          <span class="status-dot" />
          <span id="header-device-text">{{ instVm.instrumentInfo.value?.name || '未连接仪器' }}</span>
        </div>
        <button id="btn-open-guide" class="btn btn-sm" @click="appVm.openGuideModal('catalog')">
          支持清单与指南
        </button>
      </div>
    </div>
  </header>
</template>
