<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';
import { useAppViewModel } from '@/viewmodels/useAppViewModel';
import { useInstrumentViewModel } from '@/viewmodels/useInstrumentViewModel';

const appVm = useAppViewModel();
const instVm = useInstrumentViewModel();

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && appVm.guideModalOpen.value) {
    appVm.closeGuideModal();
  }
}

onMounted(() => document.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown));
</script>

<template>
  <div
    v-if="appVm.guideModalOpen.value"
    id="guide-modal"
    class="modal-backdrop"
    role="dialog"
    aria-modal="true"
    aria-label="支持仪器清单与驱动指南"
    @click.self="appVm.closeGuideModal()"
  >
    <div class="modal-box">
      <div class="modal-header-row">
        <div>
          <h3>支持仪器清单与连接指南</h3>
          <p style="margin:2px 0 0;font-size:12px;color:var(--ink-muted);">
            支持 16 个驱动家族 · 30+ 款主流色度计与光谱仪（桌面版 Chrome / Edge HTTPS）
          </p>
        </div>
        <button id="btn-close-guide" class="btn btn-sm" @click="appVm.closeGuideModal()">关闭</button>
      </div>

      <div class="modal-tabs" role="tablist">
        <button
          id="modal-tab-catalog"
          class="modal-tab"
          :class="{ active: appVm.activeModalTab.value === 'catalog' }"
          role="tab"
          :aria-selected="appVm.activeModalTab.value === 'catalog'"
          @click="appVm.switchModalTab('catalog')"
        >
          支持仪器清单（30+ 型号）
        </button>
        <button
          id="modal-tab-guide"
          class="modal-tab"
          :class="{ active: appVm.activeModalTab.value === 'guide' }"
          role="tab"
          :aria-selected="appVm.activeModalTab.value === 'guide'"
          @click="appVm.switchModalTab('guide')"
        >
          驱动与连接指南
        </button>
      </div>

      <!-- Tab 1: Supported Instruments Catalog -->
      <div v-show="appVm.activeModalTab.value === 'catalog'" id="modal-pane-catalog" role="tabpanel">
        <div class="catalog-filters" role="search" aria-label="筛选支持仪器清单">
          <input
            id="catalog-search"
            v-model="instVm.catalogSearch.value"
            class="input catalog-search"
            type="search"
            placeholder="搜索型号、品牌、VID:PID 或说明（如 i1、Spyder、JETI、0765）..."
          />
          <select
            id="catalog-filter-proto"
            v-model="instVm.catalogProto.value"
            class="select catalog-select"
            aria-label="按浏览器接口筛选"
          >
            <option value="">全部接口</option>
            <option value="WebHID">WebHID（免换驱动）</option>
            <option value="WebUSB">WebUSB</option>
            <option value="Web Serial">Web Serial（串口）</option>
          </select>
          <select
            id="catalog-filter-kind"
            v-model="instVm.catalogKind.value"
            class="select catalog-select"
            aria-label="按仪器类型筛选"
          >
            <option value="">全部类型</option>
            <option value="色度计">色度计</option>
            <option value="光谱">光谱仪 / 光谱辐射计</option>
          </select>
          <select
            id="catalog-filter-brand"
            v-model="instVm.catalogBrand.value"
            class="select catalog-select"
            aria-label="按品牌筛选"
          >
            <option value="">全部品牌</option>
            <option v-for="b in instVm.catalogBrands.value" :key="b" :value="b">{{ b }}</option>
          </select>
          <button
            v-if="instVm.hasCatalogFilter.value"
            id="btn-catalog-reset"
            class="btn btn-sm"
            type="button"
            @click="instVm.resetCatalogFilters()"
          >
            重置筛选
          </button>
          <span id="catalog-match-count" class="mono" style="font-size:11.5px;color:var(--ink-muted);margin-left:auto;">
            {{ instVm.catalogCountLabel.value }}
          </span>
        </div>

        <div class="modal-table-scroll">
          <table class="report-table">
            <thead>
              <tr>
                <th>品牌</th>
                <th>支持型号</th>
                <th>类型</th>
                <th>浏览器接口</th>
                <th>VID:PID / 端口</th>
                <th>光谱</th>
                <th>使用说明</th>
              </tr>
            </thead>
            <tbody id="catalog-table-body">
              <tr v-if="instVm.filteredCatalog.value.length === 0">
                <td colspan="7" style="text-align:center;padding:28px 12px;color:var(--ink-muted);">
                  没有匹配当前筛选条件的仪器，请尝试调整关键词或点击「重置筛选」。
                </td>
              </tr>
              <tr v-for="item in instVm.filteredCatalog.value" :key="`${item.brand}-${item.vidPid}`">
                <td><strong>{{ item.brand }}</strong></td>
                <td>{{ item.models }}</td>
                <td>{{ item.kind }}</td>
                <td>
                  <span
                    class="proto-pill"
                    :class="item.proto === 'WebHID' ? 'proto-hid' : item.proto === 'WebUSB' ? 'proto-usb' : 'proto-ser'"
                  >
                    {{ item.proto }}
                  </span>
                </td>
                <td class="mono">{{ item.vidPid }}</td>
                <td style="white-space:nowrap;">{{ item.spectral ? '380–730nm' : 'XYZ' }}</td>
                <td style="color:var(--ink-secondary);">{{ item.note }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p style="margin:10px 0 0;font-size:12px;color:var(--ink-muted);">
          注：Datacolor Spyder 2/4/5 因需用户自行从官方软件提取专有固件或校准文件，暂未默认开启；纯反射/条带式纸张测色仪（DTP20/22/41/51、SpectroScan XY、SwatchMate Cube）不支持屏幕发射光测量。
        </p>
      </div>

      <!-- Tab 2: Driver & Connection Guide -->
      <div v-show="appVm.activeModalTab.value === 'guide'" id="modal-pane-guide" role="tabpanel">
        <p style="margin-top:0;">
          本工具在浏览器中直接与 USB / 串口测色仪器通信，无需安装桌面代理软件。请使用桌面版
          <strong>Chrome / Edge</strong> 并在 <strong>HTTPS</strong> 页面下访问。
        </p>

        <h4>1. WebHID 色度计（i1Display Pro / Plus / ColorChecker、Huey、ColorHug）</h4>
        <ul>
          <li>使用 <strong>WebHID API</strong>，<strong>Windows / macOS</strong> 插上即可直接点击连接，无需更换任何系统驱动。</li>
          <li><strong>Linux</strong>：如遇权限拒绝，请添加 udev 规则赋予对应 VID:PID 普通用户读写权限。</li>
        </ul>

        <h4>2. WebUSB 光谱仪与色度计（i1Pro 1/2/3、ColorMunki、SpyderX/X2/2024/3、DTP94、EX1 等）</h4>
        <ul>
          <li>使用 <strong>WebUSB API</strong> 原始端点通信。</li>
          <li>
            <strong>Windows（关键）</strong>：WebUSB 要求设备绑定系统自带的 <strong>WinUSB</strong> 驱动。推荐直接下载下方专用一键工具（自动识别测色仪白名单，单台一键绑定、多台默认全选且可按需取消，不误伤其他 USB 设备）：
            <div style="margin:10px 0 8px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <a
                id="btn-download-winusb-tool"
                class="btn btn-primary btn-sm"
                href="https://github.com/Travons/argyll-web-meter/releases/download/winusb-latest/WebColorMeter-WinUSB-Setup.exe"
                target="_blank"
                rel="noopener"
                style="text-decoration:none;"
              >
                ⬇ 下载 Windows 一键 WinUSB 配置工具 (.exe)
              </a>
              <span style="font-size:12px;color:var(--ink-muted);">
                或手动使用 <a href="https://zadig.akeo.ie/" target="_blank" rel="noopener">Zadig</a> 将设备替换为 <code>WinUSB</code>
              </span>
            </div>
          </li>
          <li><strong>macOS / Linux</strong>：免换驱动，只需确保未运行占用设备的官方后台程序；Linux 需配置 <code>udev</code> 规则。</li>
          <li><strong>暗校准</strong>：连接 i1Pro / ColorMunki / SpyderX 等仪器后，建议先放回底座或盖上保护盖点击「执行暗电流/零点校准」。</li>
        </ul>

        <h4>3. Web Serial 串口仪器（JETI specbos/spectraval、Klein K10-A、Spectrolino）</h4>
        <ul>
          <li>使用 <strong>Web Serial API</strong>，通过 FTDI 虚拟串口（VCP）或蓝牙串口直接通信，<strong>无需替换 WinUSB 驱动</strong>。</li>
          <li>连接时请先在下拉框中选择对应仪器型号，再在浏览器弹窗中选择对应 COM / tty 串口。</li>
        </ul>

        <h4>4. 开源许可说明</h4>
        <p style="margin-bottom:0;">
          本项目的底层仪器驱动编译自 <a href="http://www.argyllcms.com/" target="_blank" rel="noopener">ArgyllCMS v3.5.0</a>，遵循
          <strong>AGPL-3.0</strong> 开源协议。
        </p>
      </div>
    </div>
  </div>
</template>
