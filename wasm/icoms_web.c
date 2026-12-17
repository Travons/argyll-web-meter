/*
 * WebHID / WebUSB + Emscripten Asyncify backend for ArgyllCMS icoms
 *
 * Bridges ArgyllCMS's synchronous icoms USB/HID interface to Chrome's
 * asynchronous WebHID (for i1Display Pro / i1d3) and WebUSB (for i1Pro 3 / Plus)
 * APIs via Emscripten EM_ASYNC_JS.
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
 * System utility implementations (conv.h)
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
        if (!bridge || !bridge.usbControl) return -1;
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
#else
static void web_sleep_ms(int ms) { (void)ms; }
static double web_now_ms(void) { return 0.0; }
static int web_hid_write(int ptr, int len, double tout_sec, int report_id) { (void)ptr;(void)len;(void)tout_sec;(void)report_id; return -1; }
static int web_hid_read(int ptr, int max_len, double tout_sec, int report_id) { (void)ptr;(void)max_len;(void)tout_sec;(void)report_id; return -1; }
static int web_usb_control(int rt, int r, int v, int i, int ptr, int sz, double t) { (void)rt;(void)r;(void)v;(void)i;(void)ptr;(void)sz;(void)t; return -1; }
static int web_usb_read(int ep, int ptr, int sz, double t) { (void)ep;(void)ptr;(void)sz;(void)t; return -1; }
static int web_usb_write(int ep, int ptr, int sz, double t) { (void)ep;(void)ptr;(void)sz;(void)t; return -1; }
static int web_usb_clearhalt(int ep) { (void)ep; return 0; }
#endif

/* msec_sleep, msec_time, usec_time are provided by numlib/numsup.c */

/* Console / beep / filesystem stubs */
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

/* XDG cache/config stubs (no local disk cache in browser WASM) */
int xdg_bds(xdg_error *er, char ***paths, xdg_storage_type st,
            xdg_op_type op, xdg_scope sc, xdg_options opt, char *spath) {
    (void)st; (void)op; (void)sc; (void)opt; (void)spath;
    if (er) *er = xdg_ok;
    if (paths) *paths = NULL;
    return 0;
}
void xdg_free(char **paths, int npaths) { (void)paths; (void)npaths; }

/* Shared inst.c helpers needed by i1d3.c and i1pro3_imp.c */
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
void usb_init_cancel(usb_cancelt *p) {
    if (p) memset(p, 0, sizeof(*p));
}
void usb_uninit_cancel(usb_cancelt *p) {
    (void)p;
}
void usb_reinit_cancel(usb_cancelt *p) {
    if (p) memset(p, 0, sizeof(*p));
}

/* icoms string helpers */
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
 * icoms Web implementation
 * ========================================================================= */

static icom_type web_icoms_dev_cat(icoms *p) {
    return (p->dctype & icomt_cat_mask);
}

static icom_type web_icoms_port_type(icoms *p) {
    return (p->dctype & icomt_port_mask);
}

static icom_type web_icoms_port_attr(icoms *p) {
    return (p->dctype & icomt_attr_mask);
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

static int web_icoms_usb_control(icoms *p, int requesttype, int request,
                                 int value, int index, unsigned char *rwbuf,
                                 int rwsize, int *xferred, double tout) {
    (void)p;
    int r = web_usb_control(requesttype, request, value, index,
                            (int)(uintptr_t)rwbuf, rwsize, tout);
    if (r == -2) {
        if (xferred) *xferred = 0;
        return ICOM_TO;
    }
    if (r < 0) {
        if (xferred) *xferred = 0;
        return ICOM_USBR | ICOM_USBW;
    }
    if (xferred) *xferred = r;
    return ICOM_OK;
}

static int web_icoms_usb_read(icoms *p, usb_cancelt *cancelt, int ep,
                              unsigned char *buf, int bsize, int *bread, double tout) {
    (void)p; (void)cancelt;
    int r = web_usb_read(ep, (int)(uintptr_t)buf, bsize, tout);
    if (r == -2) {
        if (bread) *bread = 0;
        return ICOM_TO;
    }
    if (r < 0) {
        if (bread) *bread = 0;
        return ICOM_USBR;
    }
    if (bread) *bread = r;
    return ICOM_OK;
}

static int web_icoms_usb_write(icoms *p, usb_cancelt *cancelt, int ep,
                               unsigned char *wbuf, int wsize, int *bwritten, double tout) {
    (void)p; (void)cancelt;
    int r = web_usb_write(ep, (int)(uintptr_t)wbuf, wsize, tout);
    if (r == -2) {
        if (bwritten) *bwritten = 0;
        return ICOM_TO;
    }
    if (r < 0) {
        if (bwritten) *bwritten = 0;
        return ICOM_USBW;
    }
    if (bwritten) *bwritten = r;
    return ICOM_OK;
}

static int web_icoms_usb_wait_io(icoms *p, usb_cancelt *cancelt) {
    (void)p; (void)cancelt;
    return ICOM_OK;
}

static int web_icoms_usb_cancel_io(icoms *p, usb_cancelt *cancelt) {
    (void)p; (void)cancelt;
    return ICOM_OK;
}

static int web_icoms_usb_resetep(icoms *p, int ep) {
    (void)p;
    web_usb_clearhalt(ep);
    return ICOM_OK;
}

static int web_icoms_usb_clearhalt(icoms *p, int ep) {
    (void)p;
    web_usb_clearhalt(ep);
    return ICOM_OK;
}

static int web_icoms_hid_read(icoms *p, unsigned char *buf, int bsize,
                              int *bread, double tout, int id) {
    (void)p;
    int r = web_hid_read((int)(uintptr_t)buf, bsize, tout, id);
    if (r == -2) {
        if (bread) *bread = 0;
        return ICOM_TO;
    }
    if (r < 0) {
        if (bread) *bread = 0;
        return ICOM_USBR;
    }
    if (bread) *bread = r;
    return ICOM_OK;
}

static int web_icoms_hid_write(icoms *p, unsigned char *wbuf, int wsize,
                               int *bwritten, double tout, int id) {
    (void)p;
    int r = web_hid_write((int)(uintptr_t)wbuf, wsize, tout, id);
    if (r == -2) {
        if (bwritten) *bwritten = 0;
        return ICOM_TO;
    }
    if (r < 0) {
        if (bwritten) *bwritten = 0;
        return ICOM_USBW;
    }
    if (bwritten) *bwritten = r;
    return ICOM_OK;
}

static int web_icoms_interrupt(icoms *p, int icom_int) {
    (void)p; (void)icom_int;
    return ICOM_OK;
}

static void web_icoms_del(icoms *p) {
    if (!p) return;
    if (p->name) free(p->name);
    amutex_del(p->lock);
    free(p);
}

/* Create a Web-backed icoms object for either WebHID (i1d3) or WebUSB (i1pro3) */
icoms *new_web_icoms(unsigned int vid, unsigned int pid, devType dtype, int is_hid, a1log *log) {
    icoms *p = (icoms *)calloc(1, sizeof(icoms));
    if (!p) return NULL;

    amutex_init(p->lock);
    p->log = log;
    p->vid = vid;
    p->pid = pid;
    p->dtype = dtype;
    p->dctype = icomt_instrument | (is_hid ? icomt_hid : icomt_usb);
    p->name = strdup(is_hid ? "WebHID Instrument" : "WebUSB Instrument");
    p->nconfig = 1;
    p->config = 1;
    p->cconfig = 1;
    p->nifce = 1;

    p->dev_cat = web_icoms_dev_cat;
    p->port_type = web_icoms_port_type;
    p->port_attr = web_icoms_port_attr;
    p->set_usb_port = web_set_usb_port;
    p->set_hid_port = web_set_hid_port;
    p->close_port = web_close_port;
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

    /* Populate endpoint metadata for i1Pro 3 (WebUSB) */
    if (!is_hid) {
        p->nep = 5;
        p->EPINFO(0x81).valid = 1; p->EPINFO(0x81).addr = 0x81; p->EPINFO(0x81).packetsize = 512;
        p->EPINFO(0x02).valid = 1; p->EPINFO(0x02).addr = 0x02; p->EPINFO(0x02).packetsize = 512;
        p->EPINFO(0x83).valid = 1; p->EPINFO(0x83).addr = 0x83; p->EPINFO(0x83).packetsize = 64;
        p->EPINFO(0x84).valid = 1; p->EPINFO(0x84).addr = 0x84; p->EPINFO(0x84).packetsize = 512;
    }

    return p;
}
