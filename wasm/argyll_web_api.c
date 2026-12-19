/*
 * Unified Exported WASM API for all browser-capable ArgyllCMS v3.5.0
 * display colorimeters and spectrophotometers via WebHID, WebUSB, and Web Serial.
 *
 * Licensed under AGPL-3.0 (matching ArgyllCMS v3.5.0).
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#define EXPORT EMSCRIPTEN_KEEPALIVE
#else
#define EXPORT
#endif

#include "copyright.h"
#include "aconfig.h"
#include "numlib.h"
#include "cgats.h"
#include "xspect.h"
#include "insttypes.h"
#include "conv.h"
#include "icoms.h"
#include "inst.h"
#include "ccss.h"

/* All display-capable ArgyllCMS instrument driver headers */
#include "i1d3.h"
#include "i1disp.h"
#include "i1pro.h"
#include "i1pro3.h"
#include "munki.h"
#include "huey.h"
#include "colorhug.h"
#include "spyd2.h"
#include "spydX.h"
#include "spydX2.h"
#include "dtp92.h"
#include "rspec.h"
#include "ex1.h"
#include "hcfr.h"
#include "specbos.h"
#include "kleink10.h"
#include "ss.h"

/* Declared in icoms_web.c */
extern icoms *new_web_icoms(unsigned int vid, unsigned int pid, int nep, devType dtype, int port_kind, a1log *log);

static inst *g_inst = NULL;
static icoms *g_icom = NULL;
static a1log *g_web_log = NULL;
static char g_result_json[32768];
static char g_last_error[1024];

static void set_error(const char *msg) {
    snprintf(g_last_error, sizeof(g_last_error), "%s", msg ? msg : "Unknown error");
}

static void ensure_log(void) {
    if (!g_web_log) {
        g_web_log = new_a1log(NULL, 1, 0, NULL, NULL, NULL, NULL);
    }
}

EXPORT void argyll_close(void) {
    if (g_inst) {
        inst *inst_to_del = g_inst;
        /* Every ArgyllCMS instrument driver's del() owns and deletes its p->icom.
         * Clear both globals first so a re-entrant/subsequent close can never
         * double-free or dereference a freed icoms pointer. */
        g_inst = NULL;
        g_icom = NULL;
        if (inst_to_del->del) inst_to_del->del(inst_to_del);
        return;
    }
    if (g_icom) {
        icoms *icom_to_del = g_icom;
        g_icom = NULL;
        if (icom_to_del->del) icom_to_del->del(icom_to_del);
    }
}

EXPORT const char *argyll_get_last_error(void) {
    return g_last_error;
}

static inst *create_driver_instance(const char *driver_id, icoms *icom, instType *out_itype) {
    instType itype = instUnknown;

    if (strcmp(driver_id, "i1d3") == 0) {
        itype = instI1Disp3;
        *out_itype = itype;
        return (inst *)new_i1d3(icom, itype);
    }
    if (strcmp(driver_id, "huey") == 0) {
        itype = instHuey;
        *out_itype = itype;
        return (inst *)new_huey(icom, itype);
    }
    if (strcmp(driver_id, "colorhug") == 0) {
        itype = instColorHug;
        *out_itype = itype;
        return (inst *)new_colorhug(icom, itype);
    }
    if (strcmp(driver_id, "colorhug2") == 0) {
        itype = instColorHug2;
        *out_itype = itype;
        return (inst *)new_colorhug(icom, itype);
    }
    if (strcmp(driver_id, "i1pro3") == 0) {
        itype = instI1Pro3;
        *out_itype = itype;
        return (inst *)new_i1pro3(icom, itype);
    }
    if (strcmp(driver_id, "i1pro2") == 0) {
        itype = instI1Pro2;
        *out_itype = itype;
        return (inst *)new_i1pro(icom, itype);
    }
    if (strcmp(driver_id, "i1pro") == 0) {
        itype = instI1Pro;
        *out_itype = itype;
        return (inst *)new_i1pro(icom, itype);
    }
    if (strcmp(driver_id, "i1monitor") == 0) {
        itype = instI1Monitor;
        *out_itype = itype;
        return (inst *)new_i1pro(icom, itype);
    }
    if (strcmp(driver_id, "munki") == 0) {
        itype = instColorMunki;
        *out_itype = itype;
        return (inst *)new_munki(icom, itype);
    }
    if (strcmp(driver_id, "spydx") == 0) {
        itype = instSpyderX;
        *out_itype = itype;
        return (inst *)new_spydX(icom, itype);
    }
    if (strcmp(driver_id, "spydx2") == 0) {
        itype = instSpyderX2;
        *out_itype = itype;
        return (inst *)new_spydX2(icom, itype);
    }
    if (strcmp(driver_id, "spyd2024") == 0) {
        itype = instSpyder2024;
        *out_itype = itype;
        return (inst *)new_spydX2(icom, itype);
    }
    if (strcmp(driver_id, "spyd3") == 0) {
        itype = instSpyder3;
        *out_itype = itype;
        return (inst *)new_spyd2(icom, itype);
    }
    if (strcmp(driver_id, "i1disp2") == 0) {
        itype = instI1Disp2;
        *out_itype = itype;
        return (inst *)new_i1disp(icom, itype);
    }
    if (strcmp(driver_id, "i1disp1") == 0) {
        itype = instI1Disp1;
        *out_itype = itype;
        return (inst *)new_i1disp(icom, itype);
    }
    if (strcmp(driver_id, "smile") == 0) {
        itype = instSmile;
        *out_itype = itype;
        return (inst *)new_i1disp(icom, itype);
    }
    if (strcmp(driver_id, "dtp94") == 0) {
        itype = instDTP94;
        *out_itype = itype;
        return (inst *)new_dtp92(icom, itype);
    }
    if (strcmp(driver_id, "dtp92") == 0) {
        itype = instDTP92;
        *out_itype = itype;
        return (inst *)new_dtp92(icom, itype);
    }
    if (strcmp(driver_id, "ex1") == 0) {
        itype = instEX1;
        *out_itype = itype;
        return (inst *)new_ex1(icom, itype);
    }
    if (strcmp(driver_id, "hcfr") == 0) {
        itype = instHCFR;
        *out_itype = itype;
        return (inst *)new_hcfr(icom, itype);
    }
    if (strcmp(driver_id, "specbos") == 0) {
        itype = instSpecbos;
        *out_itype = itype;
        return (inst *)new_specbos(icom, itype);
    }
    if (strcmp(driver_id, "specbos1201") == 0) {
        itype = instSpecbos1201;
        *out_itype = itype;
        return (inst *)new_specbos(icom, itype);
    }
    if (strcmp(driver_id, "specbos2501") == 0) {
        itype = instSpecbos2501;
        *out_itype = itype;
        return (inst *)new_specbos(icom, itype);
    }
    if (strcmp(driver_id, "spectraval") == 0) {
        itype = instSpectraval;
        *out_itype = itype;
        return (inst *)new_specbos(icom, itype);
    }
    if (strcmp(driver_id, "kleink10") == 0) {
        itype = instKleinK10;
        *out_itype = itype;
        return (inst *)new_kleink10(icom, itype);
    }
    if (strcmp(driver_id, "spectrolino") == 0) {
        itype = instSpectrolino;
        *out_itype = itype;
        return (inst *)new_ss(icom, itype);
    }

    *out_itype = instUnknown;
    return NULL;
}

/*
 * Unified instrument open & initialize function.
 * port_kind: 0 = WebUSB, 1 = WebHID, 2 = Web Serial
 */
EXPORT int argyll_open_instrument(const char *driver_id, unsigned int vid, unsigned int pid,
                                  int nep, int port_kind, int high_res) {
    inst_code ev;
    argyll_close();
    ensure_log();
    set_error("");

    if (!driver_id || !*driver_id) {
        set_error("Missing driver_id");
        return -1;
    }

    g_icom = new_web_icoms(vid, pid, nep, instUnknown, port_kind, g_web_log);
    if (!g_icom) {
        set_error("Failed to allocate Web icoms");
        return -1;
    }

    instType itype = instUnknown;
    g_inst = create_driver_instance(driver_id, g_icom, &itype);
    if (!g_inst) {
        snprintf(g_last_error, sizeof(g_last_error), "Unsupported driver_id: %s", driver_id);
        argyll_close();
        return -2;
    }
    g_icom->dtype = itype;

    ev = g_inst->init_coms(g_inst, baud_nc, fc_nc, 15.0);
    if (ev != inst_ok) {
        snprintf(g_last_error, sizeof(g_last_error), "%s init_coms failed: %s (%s)",
                 driver_id,
                 g_inst->inst_interp_error ? g_inst->inst_interp_error(g_inst, ev) : "",
                 g_inst->interp_error ? g_inst->interp_error(g_inst, ev) : "");
        argyll_close();
        return (int)ev;
    }

    ev = g_inst->init_inst(g_inst);
    if (ev != inst_ok) {
        snprintf(g_last_error, sizeof(g_last_error), "%s init_inst failed: %s (%s)",
                 driver_id,
                 g_inst->inst_interp_error ? g_inst->inst_interp_error(g_inst, ev) : "",
                 g_inst->interp_error ? g_inst->interp_error(g_inst, ev) : "");
        argyll_close();
        return (int)ev;
    }

    /* Query capabilities to select best emissive spot mode (spectral if supported) */
    inst_mode cap = inst_mode_none;
    inst2_capability cap2 = inst2_none;
    inst3_capability cap3 = inst3_none;
    if (g_inst->capabilities) {
        g_inst->capabilities(g_inst, &cap, &cap2, &cap3);
    }

    inst_mode mode = inst_mode_emis_spot;
    if (cap & inst_mode_spectral) {
        mode |= inst_mode_spectral;
        if (high_res && (cap & inst_mode_highres)) {
            mode |= inst_mode_highres;
        }
    }

    ev = g_inst->set_mode(g_inst, mode);
    if (ev != inst_ok && (mode & inst_mode_spectral)) {
        /* Fallback to plain emissive spot if spectral combo not accepted */
        ev = g_inst->set_mode(g_inst, inst_mode_emis_spot);
    }
    if (ev != inst_ok) {
        snprintf(g_last_error, sizeof(g_last_error), "%s set_mode failed: %s",
                 driver_id,
                 g_inst->interp_error ? g_inst->interp_error(g_inst, ev) : "");
        argyll_close();
        return (int)ev;
    }

    if (g_inst->get_set_opt) {
        g_inst->get_set_opt(g_inst, inst_opt_trig_prog);
    }

    return 0;
}

/* Backward-compatible helpers */
EXPORT int argyll_open_i1d3(unsigned int vid, unsigned int pid) {
    return argyll_open_instrument("i1d3", vid ? vid : 0x0765, pid ? pid : 0x5020, 2, 1, 0);
}

EXPORT int argyll_open_i1pro3(unsigned int vid, unsigned int pid, int high_res) {
    return argyll_open_instrument("i1pro3", vid ? vid : 0x0765, pid ? pid : 0x6009, 5, 0, high_res);
}

/* Return JSON string describing the connected instrument */
EXPORT const char *argyll_get_info(void) {
    if (!g_inst) {
        snprintf(g_result_json, sizeof(g_result_json), "{\"connected\":false}");
        return g_result_json;
    }
    const char *ser = g_inst->get_serial_no ? g_inst->get_serial_no(g_inst) : "";
    const char *name = inst_name(g_inst->dtype);
    inst_mode cap = inst_mode_none;
    inst2_capability cap2 = inst2_none;
    inst3_capability cap3 = inst3_none;
    if (g_inst->capabilities) {
        g_inst->capabilities(g_inst, &cap, &cap2, &cap3);
    }
    int has_spec = (cap & inst_mode_spectral) ? 1 : 0;
    int needs_cal = (g_inst->needs_calibration && (g_inst->needs_calibration(g_inst) != inst_calt_none)) ? 1 : 0;

    snprintf(g_result_json, sizeof(g_result_json),
             "{\"connected\":true,\"type\":\"%s\",\"serial\":\"%s\",\"hasSpectral\":%s,\"needsCalibration\":%s}",
             name ? name : "Unknown",
             ser ? ser : "",
             has_spec ? "true" : "false",
             needs_cal ? "true" : "false");
    return g_result_json;
}

/* Perform emissive dark / required calibration */
EXPORT int argyll_calibrate_dark(void) {
    if (!g_inst) {
        set_error("No instrument connected");
        return -1;
    }
    if (!g_inst->calibrate) return 0;

    inst_cal_type calt = inst_calt_em_dark;
    if (g_inst->needs_calibration) {
        inst_cal_type needed = g_inst->needs_calibration(g_inst);
        if (needed != inst_calt_none) {
            calt = needed;
        }
    }
    inst_cal_cond calc = inst_calc_none;
    inst_calc_id_type idtype = inst_calc_id_none;
    char calid[CALIDLEN] = {0};

    inst_code ev = g_inst->calibrate(g_inst, &calt, &calc, &idtype, calid);
    if (ev != inst_ok && ev != inst_unsupported) {
        snprintf(g_last_error, sizeof(g_last_error), "Calibration failed: %s (%s)",
                 g_inst->inst_interp_error ? g_inst->inst_interp_error(g_inst, ev) : "",
                 g_inst->interp_error ? g_inst->interp_error(g_inst, ev) : "");
        return (int)ev;
    }
    return 0;
}

/* Take a single emissive spot measurement and return JSON with XYZ and optional spectrum */
EXPORT const char *argyll_measure_spot(void) {
    if (!g_inst) {
        snprintf(g_result_json, sizeof(g_result_json), "{\"ok\":false,\"error\":\"No instrument connected\"}");
        return g_result_json;
    }

    ipatch val;
    memset(&val, 0, sizeof(val));

    inst_code ev = g_inst->read_sample(g_inst, "PATCH", &val, instClamp);
    if (ev != inst_ok) {
        snprintf(g_result_json, sizeof(g_result_json),
                 "{\"ok\":false,\"error\":\"%s (%s)\",\"code\":%d}",
                 g_inst->inst_interp_error ? g_inst->inst_interp_error(g_inst, ev) : "",
                 g_inst->interp_error ? g_inst->interp_error(g_inst, ev) : "",
                 (int)ev);
        return g_result_json;
    }

    int pos = snprintf(g_result_json, sizeof(g_result_json),
                       "{\"ok\":true,\"X\":%.6f,\"Y\":%.6f,\"Z\":%.6f",
                       val.XYZ[0], val.XYZ[1], val.XYZ[2]);

    if (val.sp.spec_n > 0) {
        pos += snprintf(g_result_json + pos, sizeof(g_result_json) - pos,
                        ",\"spectrum\":{\"wlShort\":%.2f,\"wlLong\":%.2f,\"count\":%d,\"norm\":%.6f,\"values\":[",
                        val.sp.spec_wl_short, val.sp.spec_wl_long, val.sp.spec_n, val.sp.norm);
        for (int i = 0; i < val.sp.spec_n && pos < (int)sizeof(g_result_json) - 32; i++) {
            pos += snprintf(g_result_json + pos, sizeof(g_result_json) - pos,
                            "%s%.6f", (i > 0 ? "," : ""), val.sp.spec[i]);
        }
        pos += snprintf(g_result_json + pos, sizeof(g_result_json) - pos, "]}");
    }

    snprintf(g_result_json + pos, sizeof(g_result_json) - pos, "}");
    return g_result_json;
}

/* Return JSON array of supported display/backlight types for the connected instrument */
EXPORT const char *argyll_get_display_types(void) {
    if (!g_inst || !g_inst->get_disptypesel) {
        return "[]";
    }
    int no = 0;
    inst_disptypesel *sels = NULL;
    inst_code ev = g_inst->get_disptypesel(g_inst, &no, &sels, 0, 0);
    if (ev != inst_ok || !sels || no <= 0) {
        return "[]";
    }

    int pos = snprintf(g_result_json, sizeof(g_result_json), "[");
    for (int i = 0; i < no && pos < (int)sizeof(g_result_json) - 256; i++) {
        char escaped[160];
        int ei = 0;
        const char *d = sels[i].desc;
        while (*d && ei < (int)sizeof(escaped) - 2) {
            if (*d == '"' || *d == '\\') escaped[ei++] = '\\';
            escaped[ei++] = *d++;
        }
        escaped[ei] = '\0';

        int is_def = (sels[i].flags & inst_dtflags_default) ? 1 : 0;
        int is_ref = (sels[i].refr) ? 1 : 0;
        pos += snprintf(g_result_json + pos, sizeof(g_result_json) - pos,
                        "%s{\"ix\":%d,\"desc\":\"%s\",\"isDefault\":%s,\"isRefresh\":%s}",
                        (i > 0 ? "," : ""),
                        sels[i].ix,
                        escaped,
                        is_def ? "true" : "false",
                        is_ref ? "true" : "false");
    }
    snprintf(g_result_json + pos, sizeof(g_result_json) - pos, "]");
    return g_result_json;
}

/* Set display/backlight calibration type by index */
EXPORT int argyll_set_display_type(int ix) {
    if (!g_inst || !g_inst->set_disptype) {
        set_error("Current instrument does not support display type selection");
        return -1;
    }
    inst_code ev = g_inst->set_disptype(g_inst, ix);
    if (ev != inst_ok) {
        snprintf(g_last_error, sizeof(g_last_error), "set_disptype failed: %s (%s)",
                 g_inst->inst_interp_error ? g_inst->inst_interp_error(g_inst, ev) : "",
                 g_inst->interp_error ? g_inst->interp_error(g_inst, ev) : "");
        return (int)ev;
    }
    return 0;
}

/* Load a CGATS .ccss spectral sample calibration file into a colorimeter (e.g., i1Display Pro) */
EXPORT int argyll_load_ccss(const char *ccss_text) {
    if (!g_inst || !g_inst->col_cal_spec_set) {
        set_error("Current instrument does not support CCSS spectral correction");
        return -1;
    }
    if (!ccss_text || !*ccss_text) {
        set_error("Empty CCSS content");
        return -2;
    }

    ccss *cc = new_ccss();
    if (!cc) {
        set_error("Failed to allocate ccss parser");
        return -3;
    }

    if (cc->buf_read_ccss(cc, (unsigned char *)ccss_text, strlen(ccss_text)) != 0) {
        snprintf(g_last_error, sizeof(g_last_error), "Invalid CCSS file format");
        cc->del(cc);
        return -4;
    }

    inst_code ev = g_inst->col_cal_spec_set(g_inst, cc->dtech, cc->samples, cc->no_samp);
    cc->del(cc);
    if (ev != inst_ok) {
        snprintf(g_last_error, sizeof(g_last_error), "Failed to apply CCSS: %s (%s)",
                 g_inst->inst_interp_error ? g_inst->inst_interp_error(g_inst, ev) : "",
                 g_inst->interp_error ? g_inst->interp_error(g_inst, ev) : "");
        return (int)ev;
    }
    return 0;
}

