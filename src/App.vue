<script setup lang="ts">
import AppHeader from '@/components/AppHeader.vue';
import GuideCatalogModal from '@/components/GuideCatalogModal.vue';
import MeasureOverlay from '@/components/MeasureOverlay.vue';
import ToastContainer from '@/components/ToastContainer.vue';
import ConnectView from '@/views/ConnectView.vue';
import LiveMeterView from '@/views/LiveMeterView.vue';
import ReportView from '@/views/ReportView.vue';
import SequenceView from '@/views/SequenceView.vue';
import { useAppViewModel } from '@/viewmodels/useAppViewModel';

const appVm = useAppViewModel();
</script>

<template>
  <AppHeader />

  <main class="app-main">
    <ConnectView v-show="appVm.activeView.value === 'connect'" />
    <SequenceView v-show="appVm.activeView.value === 'sequence'" />
    <ReportView v-show="appVm.activeView.value === 'report'" />
    <LiveMeterView v-show="appVm.activeView.value === 'live'" />
  </main>

  <MeasureOverlay />
  <GuideCatalogModal />
  <ToastContainer />
</template>
