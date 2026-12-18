/*
 * WebHID / WebUSB / Web Serial + Emscripten Asyncify backend for ArgyllCMS icoms
 *
 * Bridges ArgyllCMS's synchronous icoms HID, USB, and Serial interfaces to Chrome's
 * asynchronous WebHID, WebUSB, and Web Serial APIs via Emscripten EM_ASYNC_JS.
 *
 * Licensed under AGPL-3.0 (matching ArgyllCMS v3.5.0).
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdarg.h>
#include <math.h>
#include <time.h>
#include <sys/time.h>

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#endif

#include "copyright.h"
#include "aconfig.h"
#include "numlib.h"
#include "cgats.h"
#include "icc.h"
#include "xspect.h"
#include "insttypes.h"
#include "conv.h"
#include "icoms.h"
#include "inst.h"

/* =========================================================================
 * Emscripten Asyncify JS Bridges (WebHID, WebUSB, Web Serial)
 * ========================================================================= */

#ifdef __EMSCRIPTEN__
EM_ASYNC_JS(void, web_sleep_ms, (int ms), {
    await new Promise((resolve) => setTimeout(resolve, ms));
});

EM_JS(double, web_now_ms, (void), {
    return performance.now();
});

EM_JS(void, web_log_msg, (int level, const char *msg), {
    const text = UTF8ToString(msg);
    if (typeof Module !== 'undefined' && typeof Module.onArgyllLog === 'function') {
        Module.onArgyllLog(level, text);
    } else if (level >= 2) {
        console.warn('[Argyll]', text);
    }
});

/* WebHID bridge */
EM_ASYNC_JS(int, web_hid_write, (int ptr, int len, double tout_sec, int report_id), {
    try {
        const bridge = Module.webTransport;
        if (!bridge || !bridge.hidWrite) return -1;
        const data = HEAPU8.slice(ptr, ptr + len);
        return await bridge.hidWrite(data, tout_sec, report_id);
    } catch (e) {
        console.error('[Argyll WebHID write error]', e);
        return -1;
    }
});

EM_ASYNC_JS(int, web_hid_read, (int ptr, int max_len, double tout_sec, int report_id), {
    try {
        const bridge = Module.webTransport;
        if (!bridge || !bridge.hidRead) return -1;
        const bytes = await bridge.hidRead(max_len, tout_sec, report_id);
        if (bytes === null) return -2; /* timeout */
        if (!(bytes instanceof Uint8Array)) return -1;
        const n = Math.min(bytes.length, max_len);
        HEAPU8.set(bytes.subarray(0, n), ptr);
        return n;
    } catch (e) {
        console.error('[Argyll WebHID read error]', e);
        return -1;
    }
});

/* WebUSB bridge */
EM_ASYNC_JS(int, web_usb_control, (int requesttype, int request, int value, int index, int ptr, int rwsize, double tout_sec), {
    try {
        const bridge = Module.webTransport;
        if (!bridge || !bridge.usbControlIn) return -1;
        const isIn = (requesttype & 0x80) !== 0;
        if (isIn) {
            const bytes = await bridge.usbControlIn(requesttype, request, value, index, rwsize, tout_sec);
            if (bytes === null) return -2;
            const n = Math.min(bytes.length, rwsize);
            if (n > 0 && ptr !== 0) {
                HEAPU8.set(bytes.subarray(0, n), ptr);
            }
            return n;
        } else {
            const data = (rwsize > 0 && ptr !== 0) ? HEAPU8.slice(ptr, ptr + rwsize) : new Uint8Array(0);
            return await bridge.usbControlOut(requesttype, request, value, index, data, tout_sec);
        }
    } catch (e) {
        console.error('[Argyll WebUSB control error]', e);
        return -1;
    }
});

EM_ASYNC_JS(int, web_usb_read, (int ep, int ptr, int bsize, double tout_sec), {
    try {
        const bridge = Module.webTransport;
        if (!bridge || !bridge.usbRead) return -1;
        const bytes = await bridge.usbRead(ep, bsize, tout_sec);
        if (bytes === null) return -2; /* timeout */
        if (!(bytes instanceof Uint8Array)) return -1;
        const n = Math.min(bytes.length, bsize);
        HEAPU8.set(bytes.subarray(0, n), ptr);
        return n;
    } catch (e) {
        console.error('[Argyll WebUSB read error]', e);
        return -1;
    }
});

EM_ASYNC_JS(int, web_usb_write, (int ep, int ptr, int wsize, double tout_sec), {
    try {
        const bridge = Module.webTransport;
        if (!bridge || !bridge.usbWrite) return -1;
        const data = HEAPU8.slice(ptr, ptr + wsize);
        return await bridge.usbWrite(ep, data, tout_sec);
    } catch (e) {
        console.error('[Argyll WebUSB write error]', e);
        return -1;
    }
});

EM_ASYNC_JS(int, web_usb_clearhalt, (int ep), {
    try {
        const bridge = Module.webTransport;
        if (!bridge || !bridge.usbClearHalt) return 0;
        return await bridge.usbClearHalt(ep);
    } catch (e) {
        return 0;
    }
});

/* Web Serial bridge */
EM_ASYNC_JS(int, web_ser_config, (int baud, int data_bits, int stop_bits, int parity, int flow_ctrl), {
    try {
        const bridge = Module.webTransport;
        if (!bridge || !bridge.serialConfigure) return -1;
        return await bridge.serialConfigure(baud, data_bits, stop_bits, parity, flow_ctrl);
    } catch (e) {
        console.error('[Argyll Web Serial config error]', e);
        return -1;
    }
});

EM_ASYNC_JS(int, web_ser_write, (int ptr, int len, double tout_sec), {
    try {
        const bridge = Module.webTransport;
        if (!bridge || !bridge.serialWrite) return -1;
        const data = HEAPU8.slice(ptr, ptr + len);
        return await bridge.serialWrite(data, tout_sec);
    } catch (e) {
        console.error('[Argyll Web Serial write error]', e);
        return -1;
    }
});

EM_ASYNC_JS(int, web_ser_read, (int ptr, int bsize, int tc_ptr, int ntc, double tout_sec), {
    try {
        const bridge = Module.webTransport;
        if (!bridge || !bridge.serialRead) return -1;
        const tc = tc_ptr ? UTF8ToString(tc_ptr) : null;
        const bytes = await bridge.serialRead(bsize, tc, ntc, tout_sec);
        if (bytes === null) return -2; /* timeout */
        if (!(bytes instanceof Uint8Array)) return -1;
        const n = Math.min(bytes.length, bsize);
        if (n > 0) HEAPU8.set(bytes.subarray(0, n), ptr);
        return n;
    } catch (e) {
        console.error('[Argyll Web Serial read error]', e);
        return -1;
    }
});

EM_ASYNC_JS(void, web_ser_flush, (void), {
    try {
        const bridge = Module.webTransport;
        if (bridge && bridge.serialFlush) await bridge.serialFlush();
    } catch (_) {}
});
#else
static void web_sleep_ms(int ms) { (void)ms; }
static double web_now_ms(void) { return 0.0; }
static int web_hid_write(int ptr, int len, double tout_sec, int report_id) { (void)ptr;(void)len;(void)tout_sec;(void)report_id; return -1; }
static int web_hid_read(int ptr, int max_len, double tout_sec, int report_id) { (void)ptr;(void)max_len;(void)tout_sec;(void)report_id; return -1; }
static int web_usb_control(int rt, int r, int v, int i, int ptr, int sz, double t) { (void)rt;(void)r;(void)v;(void)i;(void)ptr;(void)sz;(void)t; return -1; }
static int web_usb_read(int ep, int ptr, int sz, double t) { (void)ep;(void)ptr;(void)sz;(void)t; return -1; }
static int web_usb_write(int ep, int ptr, int sz, double t) { (void)ep;(void)ptr;(void)sz;(void)t; return -1; }
static int web_usb_clearhalt(int ep) { (void)ep; return 0; }
static int web_ser_config(int b, int d, int s, int p, int f) { (void)b;(void)d;(void)s;(void)p;(void)f; return -1; }
static int web_ser_write(int ptr, int len, double t) { (void)ptr;(void)len;(void)t; return -1; }
static int web_ser_read(int ptr, int sz, int tc, int ntc, double t) { (void)ptr;(void)sz;(void)tc;(void)ntc;(void)t; return -1; }
static void web_ser_flush(void) {}
#endif

/* =========================================================================
 * System utility & inst.c shared helper stubs
 * ========================================================================= */

int next_con_char(void) { return 0; }
int poll_con_char(void) { return 0; }
void empty_con_chars(void) {}
char *con_fgets(char *s, int size) { (void)s; (void)size; return NULL; }
void msec_beep(int delay, int freq, int msec) { (void)delay; (void)freq; (void)msec; }
void normal_beep(void) {}
void good_beep(void) {}
void bad_beep(void) {}
int create_parent_directories(char *path) { (void)path; return 0; }
void delete_file(char *fname) { (void)fname; }

int xdg_bds(xdg_error *er, char ***paths, xdg_storage_type st,
            xdg_op_type op, xdg_scope sc, xdg_options opt, char *spath) {
    (void)st; (void)op; (void)sc; (void)opt; (void)spath;
    if (er) *er = xdg_ok;
    if (paths) *paths = NULL;
    return 0;
}
void xdg_free(char **paths, int npaths) { (void)paths; (void)npaths; }

inst_code inst_get_set_opt_def(inst *p, inst_opt_type m, va_list args) {
    (void)p; (void)m; (void)args;
    return inst_unsupported;
}

void inst_del_disptype_list(inst_disptypesel *list, int no) {
    (void)no;
    if (list) free(list);
}

inst_code inst_creat_disptype_list(inst *p, int *pndtlist, inst_disptypesel **pdtlist,
                                   inst_disptypesel *sdtlist, int doccss, int doccmx) {
    (void)p; (void)doccss; (void)doccmx;
    if (!pndtlist || !pdtlist) return inst_internal_error;
    if (!sdtlist) {
        *pndtlist = 0;
        *pdtlist = NULL;
        return inst_ok;
    }
    int n = 0;
    while (sdtlist[n].flags != inst_dtflags_end) n++;
    inst_disptypesel *copy = (inst_disptypesel *)calloc((size_t)(n + 1), sizeof(inst_disptypesel));
    if (!copy) return inst_internal_error;
    memcpy(copy, sdtlist, (size_t)(n + 1) * sizeof(inst_disptypesel));
    *pndtlist = n;
    *pdtlist = copy;
    return inst_ok;
}

void issue_scan_ready(inst *p, int delay) { (void)p; (void)delay; }
void ipatch_convert_custom_filter(ipatch *vals, int nvals, xspect *filt, int clamp) {
    (void)vals; (void)nvals; (void)filt; (void)clamp;
}

/* Single-threaded Emscripten: stub out background threads cleanly */
static void dummy_thread_start(athread *p) { (void)p; }
static void dummy_thread_start_task(athread *p, int (*fn)(void *), void *ctx) { (void)p; (void)fn; (void)ctx; }
static int dummy_thread_wait_stop(athread *p) { (void)p; return 0; }
static int dummy_thread_wait(athread *p) { (void)p; return 0; }
static void dummy_thread_terminate(athread *p) { (void)p; }
static void dummy_thread_del(athread *p) { if (p) free(p); }

athread *new_athread_reusable(int (*function)(void *context), void *context, int reusable) {
    (void)reusable;
    athread *p = (athread *)calloc(1, sizeof(athread));
    if (!p) return NULL;
    p->function = function;
    p->context = context;
    p->start = dummy_thread_start;
    p->start_task = dummy_thread_start_task;
    p->wait_stop = dummy_thread_wait_stop;
    p->wait = dummy_thread_wait;
    p->terminate = dummy_thread_terminate;
    p->del = dummy_thread_del;
    return p;
}

int acond_timedwait_imp(pthread_cond_t *cond, pthread_mutex_t *lock, int msec) {
    (void)cond; (void)lock;
    if (msec > 0) msec_sleep((unsigned int)msec);
    return 1;
}

/* USB cancel token stubs */
void usb_init_cancel(usb_cancelt *p) { if (p) memset(p, 0, sizeof(*p)); }
void usb_uninit_cancel(usb_cancelt *p) { (void)p; }
void usb_reinit_cancel(usb_cancelt *p) { if (p) memset(p, 0, sizeof(*p)); }

static int baud_enum_to_int(baud_rate br) {
    switch (br) {
        case baud_110: return 110;
        case baud_300: return 300;
        case baud_600: return 600;
        case baud_1200: return 1200;
        case baud_2400: return 2400;
        case baud_4800: return 4800;
        case baud_9600: return 9600;
        case baud_14400: return 14400;
        case baud_19200: return 19200;
        case baud_38400: return 38400;
        case baud_57600: return 57600;
        case baud_115200: return 115200;
        case baud_230400: return 230400;
        case baud_921600: return 921600;
        default: return 9600;
    }
}

char *baud_rate_to_str(baud_rate br) {
    switch (br) {
        case baud_110: return "110";
        case baud_300: return "300";
        case baud_600: return "600";
        case baud_1200: return "1200";
        case baud_2400: return "2400";
        case baud_4800: return "4800";
        case baud_9600: return "9600";
        case baud_14400: return "14400";
        case baud_19200: return "19200";
        case baud_38400: return "38400";
        case baud_57600: return "57600";
        case baud_115200: return "115200";
        case baud_230400: return "230400";
        case baud_921600: return "921600";
        default: return "Unknown";
    }
}

char *icoms_fix(char *s) {
    static char buf[1024];
    int i = 0;
    if (!s) return "";
    while (*s && i < (int)sizeof(buf) - 4) {
        unsigned char c = (unsigned char)*s++;
        if (c < 0x20 || c >= 0x7f) {
            i += snprintf(buf + i, sizeof(buf) - i, "\\x%02x", c);
        } else {
            buf[i++] = (char)c;
        }
    }
    buf[i] = '\0';
    return buf;
}

char *icoms_tohex(unsigned char *s, int len) {
    static char buf[1024];
    int i, j = 0;
    if (!s || len <= 0) return "";
    for (i = 0; i < len && j < (int)sizeof(buf) - 4; i++) {
        j += snprintf(buf + j, sizeof(buf) - j, "%02x ", s[i]);
    }
    buf[j] = '\0';
    return buf;
}

/* =========================================================================
 * icoms Web implementation (HID + USB + Serial)
 * ========================================================================= */

static icom_type web_icoms_dev_cat(icoms *p) { return (p->dctype & icomt_cat_mask); }
static icom_type web_icoms_port_type(icoms *p) { return (p->dctype & icomt_port_mask); }
static icom_type web_icoms_port_attr(icoms *p) { return (p->dctype & icomt_attr_mask); }

static int web_set_ser_port_ex(icoms *p, flow_control fc, baud_rate baud,
                               parity py, stop_bits sb, word_length wl, int delayms) {
    p->fc = fc;
    p->br = baud;
    p->py = py;
    p->sb = sb;
    p->wl = wl;

    int baud_num = baud_enum_to_int(baud);
    int data_bits = (wl == length_7) ? 7 : 8;
    int stop_num = (sb == stop_2) ? 2 : 1;
    int par_num = (py == parity_even) ? 2 : (py == parity_odd) ? 1 : 0;
    int fc_num = (fc == fc_Hardware || fc == fc_HardwareDTR) ? 1 : 0;

    int r = web_ser_config(baud_num, data_bits, stop_num, par_num, fc_num);
    if (r < 0) return ICOM_SYS;
    if (delayms > 0) msec_sleep((unsigned int)delayms);
    p->is_open = 1;
    return ICOM_OK;
}

static int web_set_ser_port(icoms *p, flow_control fc, baud_rate baud,
                            parity py, stop_bits sb, word_length wl) {
    return web_set_ser_port_ex(p, fc, baud, py, sb, wl, 0);
}

static int web_set_usb_port(icoms *p, int config, int wr_ep, int rd_ep,
                            icomuflags usbflags, int retries, char **pnames) {
    (void)retries; (void)pnames;
    p->cconfig = config;
    p->wr_ep = wr_ep;
    p->rd_ep = rd_ep;
    p->uflags = usbflags;
    p->is_open = 1;
    return ICOM_OK;
}

static int web_set_hid_port(icoms *p, icomuflags usbflags, int retries, char **pnames) {
    (void)retries; (void)pnames;
    p->uflags = usbflags;
    p->is_open = 1;
    return ICOM_OK;
}

static void web_close_port(icoms *p) {
    p->is_open = 0;
}

static void web_ser_clearerr(icoms *p) {
    (void)p;
    web_ser_flush();
}

static int web_icoms_usb_control(icoms *p, int requesttype, int request,
                                 int value, int index, unsigned char *rwbuf,
                                 int rwsize, int *xferred, double tout) {
    (void)p;
    int r = web_usb_control(requesttype, request, value, index,
                            (int)(uintptr_t)rwbuf, rwsize, tout);
    if (r == -2) { if (xferred) *xferred = 0; return ICOM_TO; }
    if (r < 0) { if (xferred) *xferred = 0; return ICOM_USBR | ICOM_USBW; }
    if (xferred) *xferred = r;
    return ICOM_OK;
}

static int web_icoms_usb_read(icoms *p, usb_cancelt *cancelt, int ep,
                              unsigned char *buf, int bsize, int *bread, double tout) {
    (void)p; (void)cancelt;
    int r = web_usb_read(ep, (int)(uintptr_t)buf, bsize, tout);
    if (r == -2) { if (bread) *bread = 0; return ICOM_TO; }
    if (r < 0) { if (bread) *bread = 0; return ICOM_USBR; }
    if (bread) *bread = r;
    return ICOM_OK;
}

static int web_icoms_usb_write(icoms *p, usb_cancelt *cancelt, int ep,
                               unsigned char *wbuf, int wsize, int *bwritten, double tout) {
    (void)p; (void)cancelt;
    int r = web_usb_write(ep, (int)(uintptr_t)wbuf, wsize, tout);
    if (r == -2) { if (bwritten) *bwritten = 0; return ICOM_TO; }
    if (r < 0) { if (bwritten) *bwritten = 0; return ICOM_USBW; }
    if (bwritten) *bwritten = r;
    return ICOM_OK;
}

static int web_icoms_usb_wait_io(icoms *p, usb_cancelt *cancelt) { (void)p;(void)cancelt; return ICOM_OK; }
static int web_icoms_usb_cancel_io(icoms *p, usb_cancelt *cancelt) { (void)p;(void)cancelt; return ICOM_OK; }
static int web_icoms_usb_resetep(icoms *p, int ep) { (void)p; web_usb_clearhalt(ep); return ICOM_OK; }
static int web_icoms_usb_clearhalt(icoms *p, int ep) { (void)p; web_usb_clearhalt(ep); return ICOM_OK; }

static int web_icoms_hid_read(icoms *p, unsigned char *buf, int bsize,
                              int *bread, double tout, int id) {
    (void)p;
    int r = web_hid_read((int)(uintptr_t)buf, bsize, tout, id);
    if (r == -2) { if (bread) *bread = 0; return ICOM_TO; }
    if (r < 0) { if (bread) *bread = 0; return ICOM_USBR; }
    if (bread) *bread = r;
    return ICOM_OK;
}

static int web_icoms_hid_write(icoms *p, unsigned char *wbuf, int wsize,
                               int *bwritten, double tout, int id) {
    (void)p;
    int r = web_hid_write((int)(uintptr_t)wbuf, wsize, tout, id);
    if (r == -2) { if (bwritten) *bwritten = 0; return ICOM_TO; }
    if (r < 0) { if (bwritten) *bwritten = 0; return ICOM_USBW; }
    if (bwritten) *bwritten = r;
    return ICOM_OK;
}

/* Serial or USB-bulk-stream write */
static int web_icoms_write(icoms *p, char *buf, int nch, double tout) {
    int len = (nch > 0) ? nch : (int)strlen(buf);
    if ((p->dctype & icomt_usb) && p->wr_ep) {
        int bw = 0;
        return web_icoms_usb_write(p, NULL, p->wr_ep, (unsigned char *)buf, len, &bw, tout);
    }
    int r = web_ser_write((int)(uintptr_t)buf, len, tout);
    if (r == -2) return ICOM_TO;
    if (r < 0) return ICOM_SERW;
    return ICOM_OK;
}

/* Serial or USB-bulk-stream read */
static int web_icoms_read(icoms *p, char *buf, int bsize, int *bread,
                          char *tc, int ntc, double tout) {
    if (bsize <= 0) return ICOM_OK;
    if ((p->dctype & icomt_usb) && p->rd_ep) {
        int total = 0;
        int tc_hits = 0;
        int max_read = bsize - 1;
        double start = web_now_ms();
        while (total < max_read) {
            double rem = tout - (web_now_ms() - start) / 1000.0;
            if (rem <= 0.0) {
                buf[total] = '\0';
                if (bread) *bread = total;
                return ICOM_TO;
            }
            int chunk = 0;
            int rv = web_icoms_usb_read(p, NULL, p->rd_ep,
                                        (unsigned char *)(buf + total),
                                        max_read - total, &chunk, rem);
            if (chunk > 0) {
                if (tc != NULL) {
                    for (int i = 0; i < chunk; i++) {
                        if (strchr(tc, buf[total + i]) != NULL) tc_hits++;
                    }
                }
                total += chunk;
                if (tc != NULL && ntc > 0 && tc_hits >= ntc) break;
                if (tc == NULL && ntc > 0 && total >= ntc) break;
            }
            if (rv == ICOM_TO) {
                buf[total] = '\0';
                if (bread) *bread = total;
                return (total > 0 && tc == NULL && ntc == 0) ? ICOM_OK : ICOM_TO;
            }
            if (rv != ICOM_OK) {
                buf[total] = '\0';
                if (bread) *bread = total;
                return rv;
            }
        }
        buf[total] = '\0';
        if (bread) *bread = total;
        return ICOM_OK;
    }

    int r = web_ser_read((int)(uintptr_t)buf, bsize - 1, (int)(uintptr_t)tc, ntc, tout);
    if (r == -2) {
        buf[0] = '\0';
        if (bread) *bread = 0;
        return ICOM_TO;
    }
    if (r < 0) {
        buf[0] = '\0';
        if (bread) *bread = 0;
        return ICOM_SERR;
    }
    buf[r] = '\0';
    if (bread) *bread = r;
    return ICOM_OK;
}

static int web_icoms_write_read_ex(icoms *p, char *wbuf, int nwch, char *rbuf,
                                   int bsize, int *bread, char *tc, int ntc,
                                   double tout, int frbw) {
    if (frbw && !(p->dctype & icomt_usb)) {
        web_ser_flush();
    }
    int rv = web_icoms_write(p, wbuf, nwch, tout);
    if (rv != ICOM_OK) {
        if (bread) *bread = 0;
        if (rbuf && bsize > 0) rbuf[0] = '\0';
        return rv;
    }
    return web_icoms_read(p, rbuf, bsize, bread, tc, ntc, tout);
}

static int web_icoms_write_read(icoms *p, char *wbuf, int nwch, char *rbuf,
                                int bsize, int *bread, char *tc, int ntc, double tout) {
    return web_icoms_write_read_ex(p, wbuf, nwch, rbuf, bsize, bread, tc, ntc, tout, 0);
}

static int web_icoms_interrupt(icoms *p, int icom_int) { (void)p; (void)icom_int; return ICOM_OK; }

static void web_icoms_del(icoms *p) {
    if (!p) return;
    if (p->name) free(p->name);
    if (p->spath) free(p->spath);
    amutex_del(p->lock);
    free(p);
}

/*
 * port_kind:
 *   0 = WebUSB (icomt_usb)
 *   1 = WebHID (icomt_hid)
 *   2 = Web Serial (icomt_serial | icomt_fastserial)
 */
icoms *new_web_icoms(unsigned int vid, unsigned int pid, int nep, devType dtype, int port_kind, a1log *log) {
    icoms *p = (icoms *)calloc(1, sizeof(icoms));
    if (!p) return NULL;

    amutex_init(p->lock);
    p->log = log;
    p->vid = vid;
    p->pid = pid;
    p->dtype = dtype;
    if (port_kind == 1) {
        p->dctype = icomt_instrument | icomt_hid;
        p->name = strdup("WebHID Instrument");
    } else if (port_kind == 2) {
        p->dctype = icomt_instrument | icomt_serial | icomt_fastserial;
        p->name = strdup("Web Serial Instrument");
        p->spath = strdup("webserial://0");
    } else {
        p->dctype = icomt_instrument | icomt_usb;
        p->name = strdup("WebUSB Instrument");
    }

    p->nconfig = 1;
    p->config = 1;
    p->cconfig = 1;
    p->nifce = 1;
    p->nep = nep > 0 ? nep : 5;

    p->dev_cat = web_icoms_dev_cat;
    p->port_type = web_icoms_port_type;
    p->port_attr = web_icoms_port_attr;
    p->set_ser_port_ex = web_set_ser_port_ex;
    p->set_ser_port = web_set_ser_port;
    p->set_usb_port = web_set_usb_port;
    p->set_hid_port = web_set_hid_port;
    p->close_port = web_close_port;
    p->write = web_icoms_write;
    p->read = web_icoms_read;
    p->write_read = web_icoms_write_read;
    p->write_read_ex = web_icoms_write_read_ex;
    p->ser_clearerr = web_ser_clearerr;
    p->usb_control = web_icoms_usb_control;
    p->usb_read = web_icoms_usb_read;
    p->usb_write = web_icoms_usb_write;
    p->usb_wait_io = web_icoms_usb_wait_io;
    p->usb_cancel_io = web_icoms_usb_cancel_io;
    p->usb_resetep = web_icoms_usb_resetep;
    p->usb_clearhalt = web_icoms_usb_clearhalt;
    p->hid_read = web_icoms_hid_read;
    p->hid_write = web_icoms_hid_write;
    p->interrupt = web_icoms_interrupt;
    p->del = web_icoms_del;

    /* Populate standard USB endpoint metadata */
    if (port_kind == 0) {
        int eps[] = { 0x01, 0x02, 0x03, 0x04, 0x81, 0x82, 0x83, 0x84, 0x85 };
        for (size_t i = 0; i < sizeof(eps) / sizeof(eps[0]); i++) {
            int ep = eps[i];
            p->EPINFO(ep).valid = 1;
            p->EPINFO(ep).addr = ep;
            p->EPINFO(ep).packetsize = (ep == 0x83) ? 64 : 512;
        }
    }

    return p;
}
