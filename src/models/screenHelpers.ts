/**
 * [Model Layer] Screen Wake Lock & Dual-Screen Popout Patch Window Utilities
 */

import { ref } from 'vue';
import type { PatchSizeMode } from './types';

let wakeLockSentinel: any = null;
let wakeLockCount = 0;

export async function acquireWakeLock(): Promise<boolean> {
  wakeLockCount++;
  try {
    const nav = navigator as any;
    if (!nav?.wakeLock?.request) return false;
    if (!wakeLockSentinel) {
      wakeLockSentinel = await nav.wakeLock.request('screen');
      wakeLockSentinel.addEventListener?.('release', () => {
        wakeLockSentinel = null;
      });
    }
    return true;
  } catch {
    return false;
  }
}

export async function releaseWakeLock(): Promise<void> {
  wakeLockCount = Math.max(0, wakeLockCount - 1);
  if (wakeLockCount > 0) return;
  try {
    if (wakeLockSentinel) {
      await wakeLockSentinel.release();
      wakeLockSentinel = null;
    }
  } catch {
    wakeLockSentinel = null;
  }
}

const popoutOpen = ref(false);
let popoutWin: Window | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;

function buildPopoutHtml(): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<title>Web Color Meter · 副屏色块窗口</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%; height: 100%; overflow: hidden;
    background: #101012; color: #e4e4e7;
    font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
    display: flex; flex-direction: column;
  }
  .bar {
    display: flex; align-items: center; justify-content: space-between;
    padding: 8px 14px; background: rgba(0,0,0,0.65);
    border-bottom: 1px solid rgba(255,255,255,0.08);
    font-size: 12px; gap: 10px;
  }
  .bar button {
    background: #27272a; color: #fff; border: 1px solid #52525b;
    border-radius: 5px; padding: 4px 10px; font-size: 12px; cursor: pointer;
  }
  .bar button:hover { background: #3f3f46; }
  .stage {
    flex: 1; display: flex; align-items: center; justify-content: center;
    padding: 16px;
  }
  #patch {
    width: 380px; height: 380px; border-radius: 6px;
    background: #808080;
    box-shadow: 0 0 0 1px rgba(255,255,255,0.12);
    display: flex; align-items: center; justify-content: center;
    transition: background-color 0.06s linear;
  }
  #patch.full { width: 100% !important; height: 100% !important; border-radius: 0; box-shadow: none; }
  #reticle {
    width: 160px; height: 160px; border-radius: 50%;
    border: 2px dashed rgba(255,255,255,0.75);
    background: rgba(0,0,0,0.38); color: #fff;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    text-align: center; font-size: 12px; line-height: 1.5; padding: 12px;
  }
  :fullscreen .bar { display: none; }
  :fullscreen .stage { padding: 0; }
</style>
</head>
<body>
  <div class="bar">
    <span id="status">将此窗口拖到副屏后点击「全屏显示」</span>
    <button id="btn-fs" type="button">全屏显示 (双击画面亦可)</button>
  </div>
  <div class="stage" id="stage">
    <div id="patch">
      <div id="reticle"><strong>仪器放置区</strong><span>请将测色仪紧贴中央</span></div>
    </div>
  </div>
  <script>
    function toggleFs() {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(function(){});
      } else {
        document.exitFullscreen && document.exitFullscreen().catch(function(){});
      }
    }
    document.getElementById('btn-fs').addEventListener('click', toggleFs);
    document.getElementById('stage').addEventListener('dblclick', toggleFs);
  <\/script>
</body>
</html>`;
}

function cleanupPopout(): void {
  popoutOpen.value = false;
  popoutWin = null;
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

export function usePopoutPatchWindow() {
  function openPopout(initialHex = '#808080', patchSize: PatchSizeMode = '380'): boolean {
    if (popoutWin && !popoutWin.closed) {
      popoutWin.focus();
      updatePopout(initialHex, '副屏色块窗口已就绪', true, patchSize);
      return true;
    }
    const win = window.open(
      '',
      'wcm_patch_window',
      'width=820,height=640,menubar=no,toolbar=no,location=no,status=no'
    );
    if (!win) {
      return false;
    }
    popoutWin = win;
    win.document.open();
    win.document.write(buildPopoutHtml());
    win.document.close();
    popoutOpen.value = true;
    win.addEventListener('beforeunload', cleanupPopout);
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (!popoutWin || popoutWin.closed) cleanupPopout();
    }, 800);
    updatePopout(initialHex, '将此窗口拖到副屏后点击「全屏显示」', true, patchSize);
    return true;
  }

  function updatePopout(
    hex: string,
    statusText?: string,
    showReticle = false,
    patchSize: PatchSizeMode = '380'
  ): void {
    if (!popoutWin || popoutWin.closed) {
      if (popoutOpen.value) cleanupPopout();
      return;
    }
    try {
      const doc = popoutWin.document;
      const patchEl = doc.getElementById('patch');
      const reticleEl = doc.getElementById('reticle');
      const statusEl = doc.getElementById('status');
      if (patchEl) {
        patchEl.style.backgroundColor = hex;
        if (patchSize === 'full') {
          patchEl.classList.add('full');
          patchEl.style.width = '';
          patchEl.style.height = '';
        } else {
          patchEl.classList.remove('full');
          patchEl.style.width = `${patchSize}px`;
          patchEl.style.height = `${patchSize}px`;
        }
      }
      if (reticleEl) {
        reticleEl.style.display = showReticle ? 'flex' : 'none';
      }
      if (statusEl && statusText) {
        statusEl.textContent = statusText;
      }
    } catch {
      // ignore cross-origin or closed window races
    }
  }

  function closePopout(): void {
    if (popoutWin && !popoutWin.closed) {
      popoutWin.close();
    }
    cleanupPopout();
  }

  return {
    popoutOpen,
    openPopout,
    updatePopout,
    closePopout,
  };
}
