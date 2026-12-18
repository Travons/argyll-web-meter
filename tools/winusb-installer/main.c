/*
 * Web Color Meter — One-Click WinUSB Driver Setup Tool (libwdi + Native Win32 GUI)
 *
 * Implements Solution 3 UX:
 *  - Scans only whitelisted WebUSB colorimeters & spectrophotometers (never touches
 *    WebHID instruments like i1Display Pro, mice, keyboards, or storage devices).
 *  - 1 unbound device detected  -> One-click bind WinUSB.
 *  - >=2 unbound devices        -> Lists all matched instruments checked by default;
 *                                  user can bind all in one click or uncheck specific ones.
 *
 * Licensed under AGPL-3.0 / LGPL-3.0 (libwdi).
 */

#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#define WIN32_LEAN_AND_MEAN

#include <windows.h>
#include <commctrl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "libwdi.h"

#define IDC_HEADER_TITLE   101
#define IDC_SUMMARY_TEXT   102
#define IDC_DEVICE_LIST    103
#define IDC_BTN_INSTALL    104
#define IDC_BTN_REFRESH    105
#define IDC_LOG_EDIT       106

#define WM_APP_LOG         (WM_APP + 1)
#define WM_APP_DONE        (WM_APP + 2)

#define MAX_MATCHED_DEVICES 32

typedef struct {
    unsigned short vid;
    unsigned short pid;
    const wchar_t *name;
} TargetInstrument;

/* Exact WebUSB instrument whitelist matching src/models/catalog.ts */
static const TargetInstrument WEBUSB_WHITELIST[] = {
    { 0x0765, 0x6009, L"X-Rite i1Pro 3 / i1Pro 3 Plus" },
    { 0x0971, 0x2000, L"X-Rite i1Pro / i1Pro 2 (EFI ES-1000/2000)" },
    { 0x0971, 0x2001, L"GretagMacbeth Eye-One Monitor" },
    { 0x0971, 0x2007, L"X-Rite ColorMunki Design / Photo" },
    { 0x0765, 0x6008, L"X-Rite i1Studio / ColorChecker Studio" },
    { 0x085C, 0x0A00, L"Datacolor SpyderX" },
    { 0x085C, 0x0A0A, L"Datacolor SpyderX2" },
    { 0x085C, 0x0A0B, L"Datacolor Spyder / SpyderPRO (2024)" },
    { 0x085C, 0x0300, L"Datacolor Spyder 3" },
    { 0x0971, 0x2003, L"X-Rite Eye-One Display 2 / LT" },
    { 0x0670, 0x0001, L"Eye-One Display 1 / MonacoOPTIX" },
    { 0x0765, 0x6003, L"X-Rite ColorMunki Smile" },
    { 0x0765, 0xD094, L"X-Rite DTP94 (Optix XR / XR2 / Pro)" },
    { 0x0765, 0xD092, L"X-Rite DTP92Q" },
    { 0x2457, 0x4000, L"Image Engineering EX1" },
    { 0x04DB, 0x005B, L"Colorimetre HCFR" },
};

typedef struct {
    struct wdi_device_info *dev;
    const wchar_t *friendlyName;
    BOOL alreadyWinUsb;
} MatchedDevice;

static HWND g_hWnd = NULL;
static HWND g_hSummary = NULL;
static HWND g_hList = NULL;
static HWND g_hBtnInstall = NULL;
static HWND g_hBtnRefresh = NULL;
static HWND g_hLog = NULL;
static HFONT g_hFont = NULL;
static HFONT g_hFontBold = NULL;

static struct wdi_device_info *g_wdiList = NULL;
static MatchedDevice g_matched[MAX_MATCHED_DEVICES];
static int g_matchedCount = 0;
static BOOL g_installing = FALSE;

typedef struct {
    BOOL selected[MAX_MATCHED_DEVICES];
} InstallJob;

static void PostLogLine(const wchar_t *text) {
    if (!g_hWnd || !text) return;
    size_t len = wcslen(text) + 1;
    wchar_t *copy = (wchar_t *)malloc(len * sizeof(wchar_t));
    if (copy) {
        memcpy(copy, text, len * sizeof(wchar_t));
        PostMessageW(g_hWnd, WM_APP_LOG, 0, (LPARAM)copy);
    }
}

static void AppendLogText(const wchar_t *line) {
    if (!g_hLog || !line) return;
    int len = GetWindowTextLengthW(g_hLog);
    SendMessageW(g_hLog, EM_SETSEL, (WPARAM)len, (LPARAM)len);
    SendMessageW(g_hLog, EM_REPLACESEL, FALSE, (LPARAM)line);
    SendMessageW(g_hLog, EM_REPLACESEL, FALSE, (LPARAM)L"\r\n");
}

static void Utf8ToWide(const char *src, wchar_t *dst, int dstChars) {
    if (!src || !*src) {
        dst[0] = L'\0';
        return;
    }
    MultiByteToWideChar(CP_UTF8, 0, src, -1, dst, dstChars);
}

static const wchar_t *MatchWhitelist(unsigned short vid, unsigned short pid) {
    for (size_t i = 0; i < sizeof(WEBUSB_WHITELIST) / sizeof(WEBUSB_WHITELIST[0]); i++) {
        if (WEBUSB_WHITELIST[i].vid == vid && WEBUSB_WHITELIST[i].pid == pid) {
            return WEBUSB_WHITELIST[i].name;
        }
    }
    return NULL;
}

static void UpdateInstallButtonLabel(void) {
    if (g_installing) {
        SetWindowTextW(g_hBtnInstall, L"正在绑定 WinUSB，请稍候...");
        EnableWindow(g_hBtnInstall, FALSE);
        EnableWindow(g_hBtnRefresh, FALSE);
        return;
    }

    int checkedCount = 0;
    for (int i = 0; i < g_matchedCount; i++) {
        if (ListView_GetCheckState(g_hList, i)) checkedCount++;
    }

    if (checkedCount == 0) {
        SetWindowTextW(g_hBtnInstall, L"一键绑定 WinUSB");
        EnableWindow(g_hBtnInstall, FALSE);
    } else if (checkedCount == 1) {
        SetWindowTextW(g_hBtnInstall, L"一键绑定 WinUSB");
        EnableWindow(g_hBtnInstall, TRUE);
    } else {
        wchar_t buf[64];
        swprintf(buf, 64, L"一键绑定所选设备 (%d 台)", checkedCount);
        SetWindowTextW(g_hBtnInstall, buf);
        EnableWindow(g_hBtnInstall, TRUE);
    }
    EnableWindow(g_hBtnRefresh, TRUE);
}

static void ScanDevices(void) {
    if (g_wdiList) {
        wdi_destroy_list(g_wdiList);
        g_wdiList = NULL;
    }
    g_matchedCount = 0;
    ListView_DeleteAllItems(g_hList);

    struct wdi_options_create_list opt;
    memset(&opt, 0, sizeof(opt));
    opt.list_all = TRUE;
    opt.list_hubs = FALSE;
    opt.trim_whitespaces = TRUE;

    int rc = wdi_create_list(&g_wdiList, &opt);
    if (rc != WDI_SUCCESS) {
        wchar_t errW[256], msg[320];
        Utf8ToWide(wdi_strerror(rc), errW, 256);
        swprintf(msg, 320, L"[错误] 扫描 USB 设备失败：%s", errW);
        AppendLogText(msg);
        SetWindowTextW(g_hSummary, L"扫描 USB 设备失败，请确认已以管理员身份运行本程序。");
        UpdateInstallButtonLabel();
        return;
    }

    int pendingCount = 0;
    int boundCount = 0;

    for (struct wdi_device_info *dev = g_wdiList; dev != NULL && g_matchedCount < MAX_MATCHED_DEVICES; dev = dev->next) {
        const wchar_t *name = MatchWhitelist(dev->vid, dev->pid);
        if (!name) continue;

        BOOL isWinUsb = (dev->driver != NULL && _stricmp(dev->driver, "WinUSB") == 0);
        g_matched[g_matchedCount].dev = dev;
        g_matched[g_matchedCount].friendlyName = name;
        g_matched[g_matchedCount].alreadyWinUsb = isWinUsb;

        LVITEMW item;
        memset(&item, 0, sizeof(item));
        item.mask = LVIF_TEXT;
        item.iItem = g_matchedCount;
        item.pszText = (LPWSTR)name;
        ListView_InsertItem(g_hList, &item);

        wchar_t vidpid[32];
        swprintf(vidpid, 32, L"%04X:%04X", dev->vid, dev->pid);
        ListView_SetItemText(g_hList, g_matchedCount, 1, vidpid);

        wchar_t drvW[128];
        if (dev->driver && dev->driver[0]) {
            Utf8ToWide(dev->driver, drvW, 128);
        } else {
            wcscpy(drvW, L"未安装驱动");
        }
        ListView_SetItemText(g_hList, g_matchedCount, 2, drvW);

        if (isWinUsb) {
            ListView_SetItemText(g_hList, g_matchedCount, 3, L"已绑定 WinUSB");
            ListView_SetCheckState(g_hList, g_matchedCount, FALSE);
            boundCount++;
        } else {
            ListView_SetItemText(g_hList, g_matchedCount, 3, L"待绑定 WinUSB");
            /* Solution 3: check all unbound devices by default */
            ListView_SetCheckState(g_hList, g_matchedCount, TRUE);
            pendingCount++;
        }
        g_matchedCount++;
    }

    if (g_matchedCount == 0) {
        SetWindowTextW(
            g_hSummary,
            L"未检测到需要绑定 WinUSB 的测色仪。请插上设备后点击「重新扫描」（i1Display Pro 等 WebHID 仪器免换驱动，无需本工具）。"
        );
        AppendLogText(L"扫描完成：未发现白名单内的 WebUSB 测色仪。");
    } else if (pendingCount == 0) {
        wchar_t buf[256];
        swprintf(buf, 256, L"已检测到 %d 台测色仪，均已绑定 WinUSB！现在可直接返回 Chrome 网页点击「连接 WebUSB 仪器」。", boundCount);
        SetWindowTextW(g_hSummary, buf);
        AppendLogText(L"扫描完成：所有已连接的 WebUSB 测色仪均已就绪。");
    } else if (pendingCount == 1) {
        SetWindowTextW(g_hSummary, L"已检测到 1 台待配置测色仪，点击下方「一键绑定 WinUSB」即可完成配置。");
        AppendLogText(L"扫描完成：发现 1 台待绑定 WinUSB 的测色仪。");
    } else {
        wchar_t buf[256];
        swprintf(buf, 256, L"已检测到 %d 台待配置测色仪（已默认全选），可直接一键全部绑定，或取消勾选暂不切换驱动的设备。", pendingCount);
        SetWindowTextW(g_hSummary, buf);
        AppendLogText(buf);
    }

    UpdateInstallButtonLabel();
}

static void StopConflictingServices(void) {
    /* Stop X-Rite Device Services if running so it releases USB interfaces cleanly */
    SC_HANDLE hScm = OpenSCManagerW(NULL, NULL, SC_MANAGER_CONNECT);
    if (!hScm) return;
    const wchar_t *services[] = { L"XRDManager", L"X-Rite Device Services Manager" };
    for (size_t i = 0; i < sizeof(services) / sizeof(services[0]); i++) {
        SC_HANDLE hSvc = OpenServiceW(hScm, services[i], SERVICE_STOP | SERVICE_QUERY_STATUS);
        if (hSvc) {
            SERVICE_STATUS st;
            if (ControlService(hSvc, SERVICE_CONTROL_STOP, &st)) {
                PostLogLine(L"已请求停止后台 X-Rite 服务以释放 USB 接口...");
                Sleep(800);
            }
            CloseServiceHandle(hSvc);
        }
    }
    CloseServiceHandle(hScm);
}

static DWORD WINAPI InstallWorkerThread(LPVOID param) {
    InstallJob *job = (InstallJob *)param;
    StopConflictingServices();

    char tempPath[MAX_PATH];
    GetTempPathA(MAX_PATH, tempPath);
    char workDir[MAX_PATH];
    snprintf(workDir, sizeof(workDir), "%sWebColorMeter_WinUSB", tempPath);

    struct wdi_options_prepare_driver pd_opt;
    memset(&pd_opt, 0, sizeof(pd_opt));
    pd_opt.driver_type = WDI_WINUSB;

    struct wdi_options_install_driver id_opt;
    memset(&id_opt, 0, sizeof(id_opt));
    id_opt.hWnd = g_hWnd;

    int okCount = 0;
    int failCount = 0;

    for (int i = 0; i < g_matchedCount; i++) {
        if (!job->selected[i]) continue;
        MatchedDevice *m = &g_matched[i];
        wchar_t msg[384];
        swprintf(msg, 384, L"正在为 [%s] (%04X:%04X) 生成并安装 WinUSB 驱动...",
                 m->friendlyName, m->dev->vid, m->dev->pid);
        PostLogLine(msg);

        char infName[64];
        snprintf(infName, sizeof(infName), "wcm_%04X_%04X.inf", m->dev->vid, m->dev->pid);

        int rc = wdi_prepare_driver(m->dev, workDir, infName, &pd_opt);
        if (rc != WDI_SUCCESS) {
            wchar_t errW[256];
            Utf8ToWide(wdi_strerror(rc), errW, 256);
            swprintf(msg, 384, L"[失败] 准备驱动失败 (%s): %s", m->friendlyName, errW);
            PostLogLine(msg);
            failCount++;
            continue;
        }

        rc = wdi_install_driver(m->dev, workDir, infName, &id_opt);
        if (rc == WDI_SUCCESS) {
            swprintf(msg, 384, L"[成功] %s 已绑定 WinUSB！", m->friendlyName);
            PostLogLine(msg);
            okCount++;
        } else {
            wchar_t errW[256];
            Utf8ToWide(wdi_strerror(rc), errW, 256);
            swprintf(msg, 384, L"[失败] 安装驱动失败 (%s): %s", m->friendlyName, errW);
            PostLogLine(msg);
            failCount++;
        }
    }

    free(job);
    PostMessageW(g_hWnd, WM_APP_DONE, (WPARAM)okCount, (LPARAM)failCount);
    return 0;
}

static void StartInstall(void) {
    if (g_installing) return;
    InstallJob *job = (InstallJob *)calloc(1, sizeof(InstallJob));
    if (!job) return;

    int count = 0;
    for (int i = 0; i < g_matchedCount; i++) {
        if (ListView_GetCheckState(g_hList, i)) {
            job->selected[i] = TRUE;
            count++;
        }
    }
    if (count == 0) {
        free(job);
        return;
    }

    g_installing = TRUE;
    UpdateInstallButtonLabel();
    HANDLE hThread = CreateThread(NULL, 0, InstallWorkerThread, job, 0, NULL);
    if (hThread) {
        CloseHandle(hThread);
    } else {
        free(job);
        g_installing = FALSE;
        UpdateInstallButtonLabel();
    }
}

static LRESULT CALLBACK WndProc(HWND hWnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    switch (msg) {
        case WM_CREATE: {
            g_hFont = CreateFontW(-14, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE,
                                  DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS,
                                  CLEARTYPE_QUALITY, DEFAULT_PITCH | FF_SWISS, L"Microsoft YaHei UI");
            g_hFontBold = CreateFontW(-17, 0, 0, 0, FW_SEMIBOLD, FALSE, FALSE, FALSE,
                                      DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS,
                                      CLEARTYPE_QUALITY, DEFAULT_PITCH | FF_SWISS, L"Microsoft YaHei UI");

            HWND hTitle = CreateWindowW(L"STATIC", L"Web Color Meter — Windows 一键 WinUSB 驱动配置工具",
                                        WS_CHILD | WS_VISIBLE, 20, 16, 620, 26, hWnd,
                                        (HMENU)IDC_HEADER_TITLE, NULL, NULL);
            SendMessageW(hTitle, WM_SETFONT, (WPARAM)g_hFontBold, TRUE);

            g_hSummary = CreateWindowW(L"STATIC", L"正在扫描已连接的 WebUSB 测色仪...",
                                       WS_CHILD | WS_VISIBLE, 20, 46, 620, 38, hWnd,
                                       (HMENU)IDC_SUMMARY_TEXT, NULL, NULL);
            SendMessageW(g_hSummary, WM_SETFONT, (WPARAM)g_hFont, TRUE);

            g_hList = CreateWindowExW(WS_EX_CLIENTEDGE, WC_LISTVIEWW, L"",
                                      WS_CHILD | WS_VISIBLE | LVS_REPORT | LVS_SHOWSELALWAYS,
                                      20, 92, 620, 180, hWnd, (HMENU)IDC_DEVICE_LIST, NULL, NULL);
            SendMessageW(g_hList, WM_SETFONT, (WPARAM)g_hFont, TRUE);
            ListView_SetExtendedListViewStyle(g_hList, LVS_EX_CHECKBOXES | LVS_EX_FULLROWSELECT | LVS_EX_GRIDLINES);

            LVCOLUMNW col;
            memset(&col, 0, sizeof(col));
            col.mask = LVCF_TEXT | LVCF_WIDTH;

            col.pszText = L"测色仪型号"; col.cx = 285; ListView_InsertColumn(g_hList, 0, &col);
            col.pszText = L"VID:PID";   col.cx = 90;  ListView_InsertColumn(g_hList, 1, &col);
            col.pszText = L"当前驱动";  col.cx = 115; ListView_InsertColumn(g_hList, 2, &col);
            col.pszText = L"状态";      col.cx = 115; ListView_InsertColumn(g_hList, 3, &col);

            g_hBtnInstall = CreateWindowW(L"BUTTON", L"一键绑定 WinUSB",
                                          WS_CHILD | WS_VISIBLE | BS_DEFPUSHBUTTON,
                                          20, 286, 220, 36, hWnd, (HMENU)IDC_BTN_INSTALL, NULL, NULL);
            SendMessageW(g_hBtnInstall, WM_SETFONT, (WPARAM)g_hFont, TRUE);

            g_hBtnRefresh = CreateWindowW(L"BUTTON", L"重新扫描设备",
                                          WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON,
                                          254, 286, 130, 36, hWnd, (HMENU)IDC_BTN_REFRESH, NULL, NULL);
            SendMessageW(g_hBtnRefresh, WM_SETFONT, (WPARAM)g_hFont, TRUE);

            HWND hRestoreHint = CreateWindowW(
                L"STATIC",
                L"说明：本工具仅在您手动点击后才执行绑定；如需恢复原官方驱动，在设备管理器卸载设备后重新插拔即可。",
                WS_CHILD | WS_VISIBLE,
                20, 330, 620, 20, hWnd, NULL, NULL, NULL
            );
            SendMessageW(hRestoreHint, WM_SETFONT, (WPARAM)g_hFont, TRUE);

            g_hLog = CreateWindowExW(WS_EX_CLIENTEDGE, L"EDIT", L"",
                                     WS_CHILD | WS_VISIBLE | ES_MULTILINE | ES_AUTOVSCROLL | ES_READONLY | WS_VSCROLL,
                                     20, 356, 620, 114, hWnd, (HMENU)IDC_LOG_EDIT, NULL, NULL);
            SendMessageW(g_hLog, WM_SETFONT, (WPARAM)g_hFont, TRUE);

            g_hWnd = hWnd;
            ScanDevices();
            return 0;
        }

        case WM_NOTIFY: {
            LPNMHDR nm = (LPNMHDR)lParam;
            if (nm->idFrom == IDC_DEVICE_LIST && nm->code == LVN_ITEMCHANGED) {
                LPNMLISTVIEW lv = (LPNMLISTVIEW)lParam;
                if ((lv->uChanged & LVIF_STATE) && ((lv->uNewState ^ lv->uOldState) & LVIS_STATEIMAGEMASK)) {
                    UpdateInstallButtonLabel();
                }
            }
            return 0;
        }

        case WM_COMMAND: {
            int id = LOWORD(wParam);
            if (id == IDC_BTN_REFRESH && !g_installing) {
                ScanDevices();
            } else if (id == IDC_BTN_INSTALL && !g_installing) {
                StartInstall();
            }
            return 0;
        }

        case WM_APP_LOG: {
            wchar_t *text = (wchar_t *)lParam;
            AppendLogText(text);
            free(text);
            return 0;
        }

        case WM_APP_DONE: {
            int okCount = (int)wParam;
            int failCount = (int)lParam;
            g_installing = FALSE;
            ScanDevices();
            if (failCount == 0 && okCount > 0) {
                MessageBoxW(
                    hWnd,
                    L"WinUSB 驱动绑定成功！\n\n现在可以关闭本工具，回到 Chrome 浏览器点击「连接 WebUSB 仪器」。\n（如需恢复原官方驱动，可在设备管理器卸载该设备后重新插拔）",
                    L"绑定完成",
                    MB_OK | MB_ICONINFORMATION
                );
            } else if (failCount > 0) {
                MessageBoxW(
                    hWnd,
                    L"部分设备绑定未成功，请查看下方日志并确认设备已插紧、官方后台软件已关闭后重试。",
                    L"操作提示",
                    MB_OK | MB_ICONWARNING
                );
            }
            return 0;
        }

        case WM_DESTROY:
            if (g_wdiList) {
                wdi_destroy_list(g_wdiList);
                g_wdiList = NULL;
            }
            if (g_hFont) DeleteObject(g_hFont);
            if (g_hFontBold) DeleteObject(g_hFontBold);
            PostQuitMessage(0);
            return 0;
    }
    return DefWindowProcW(hWnd, msg, wParam, lParam);
}

int WINAPI wWinMain(HINSTANCE hInstance, HINSTANCE hPrevInstance, LPWSTR lpCmdLine, int nCmdShow) {
    (void)hPrevInstance;
    (void)lpCmdLine;

    INITCOMMONCONTROLSEX icex;
    icex.dwSize = sizeof(icex);
    icex.dwICC = ICC_LISTVIEW_CLASSES | ICC_STANDARD_CLASSES;
    InitCommonControlsEx(&icex);

    WNDCLASSEXW wc;
    memset(&wc, 0, sizeof(wc));
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = WndProc;
    wc.hInstance = hInstance;
    wc.hIcon = LoadIconW(hInstance, MAKEINTRESOURCEW(1));
    wc.hIconSm = (HICON)LoadImageW(hInstance, MAKEINTRESOURCEW(1), IMAGE_ICON, 16, 16, LR_DEFAULTCOLOR);
    wc.hCursor = LoadCursor(NULL, IDC_ARROW);
    wc.hbrBackground = (HBRUSH)(COLOR_WINDOW + 1);
    wc.lpszClassName = L"WebColorMeterWinUsbSetup";
    RegisterClassExW(&wc);

    RECT rc = { 0, 0, 660, 488 };
    DWORD style = WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX;
    AdjustWindowRect(&rc, style, FALSE);

    HWND hWnd = CreateWindowW(
        wc.lpszClassName,
        L"Web Color Meter — WinUSB 一键驱动工具",
        style,
        CW_USEDEFAULT, CW_USEDEFAULT,
        rc.right - rc.left, rc.bottom - rc.top,
        NULL, NULL, hInstance, NULL
    );

    ShowWindow(hWnd, nCmdShow);
    UpdateWindow(hWnd);

    MSG msg;
    while (GetMessageW(&msg, NULL, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    return 0;
}
