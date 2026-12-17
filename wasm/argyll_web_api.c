/*
 * Exported WASM API for driving X-Rite i1Display Pro (i1d3) and
 * X-Rite i1Pro 3 / i1Pro 3 Plus (i1pro3) from Chrome via WebHID / WebUSB.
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
#include "i1d3.h"
#include "i1pro3.h"

/* Declared in icoms_web.c */
extern icoms *new_web_icoms(unsigned int vid, unsigned int pid, devType dtype, int is_hid, a1log *log);

/* Global active instrument state */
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
        if (g_inst->del) g_inst->del(g_inst);
        g_inst = NULL;
    }
    if (g_icom) {
        if (g_icom->del) g_icom->del(g_icom);
        g_icom = NULL;
    }
}

EXPORT const char *argyll_get_last_error(void) {
    return g_last_error;
}

/*
 * Open & initialize X-Rite i1Display Pro / DisplayPro Plus / ColorMunki Display (i1d3)
 * via WebHID.
 * Returns 0 on success, non-zero on error.
 */
EXPORT int argyll_open_i1d3(unsigned int vid, unsigned int pid) {
    inst_code ev;
    argyll_close();
    ensure_log();
    set_error("");

    g_icom = new_web_icoms(vid ? vid : 0x0765, pid ? pid : 0x5020, instI1Disp3, 1, g_web_log);
    if (!g_icom) {
        set_error("Failed to allocate WebHID icoms");
        return -1;
    }

    g_inst = (inst *)new_i1d3(g_icom, instI1Disp3);
    if (!g_inst) {
        set_error("Failed to create i1d3 driver instance");
        argyll_close();
        return -2;
    }

    ev = g_inst->init_coms(g_inst, baud_nc, fc_nc, 15.0);
    if (ev != inst_ok) {
        snprintf(g_last_error, sizeof(g_last_error), "i1d3 init_coms failed: %s (%s)",
                 g_inst->inst_interp_error(g_inst, ev),
                 g_inst->interp_error(g_inst, ev));
        argyll_close();
        return (int)ev;
    }

    ev = g_inst->init_inst(g_inst);
    if (ev != inst_ok) {
        snprintf(g_last_error, sizeof(g_last_error), "i1d3 init_inst failed: %s (%s)",
                 g_inst->inst_interp_error(g_inst, ev),
                 g_inst->interp_error(g_inst, ev));
        argyll_close();
        return (int)ev;
    }

    /* Set emissive display spot measurement mode */
    ev = g_inst->set_mode(g_inst, inst_mode_emis_spot);
    if (ev != inst_ok) {
        snprintf(g_last_error, sizeof(g_last_error), "i1d3 set_mode failed: %s",
                 g_inst->interp_error(g_inst, ev));
        argyll_close();
        return (int)ev;
    }

    /* Set software trigger mode */
    g_inst->get_set_opt(g_inst, inst_opt_trig_prog);

    return 0;
}

/*
 * Open & initialize X-Rite i1Pro 3 / i1Pro 3 Plus (i1pro3) via WebUSB.
 * Returns 0 on success, non-zero on error.
 */
EXPORT int argyll_open_i1pro3(unsigned int vid, unsigned int pid, int high_res) {
    inst_code ev;
    argyll_close();
    ensure_log();
    set_error("");

    g_icom = new_web_icoms(vid ? vid : 0x0765, pid ? pid : 0x6009, instI1Pro3, 0, g_web_log);
    if (!g_icom) {
        set_error("Failed to allocate WebUSB icoms");
        return -1;
    }

    g_inst = (inst *)new_i1pro3(g_icom, instI1Pro3);
    if (!g_inst) {
        set_error("Failed to create i1pro3 driver instance");
        argyll_close();
        return -2;
    }

    ev = g_inst->init_coms(g_inst, baud_nc, fc_nc, 15.0);
    if (ev != inst_ok) {
        snprintf(g_last_error, sizeof(g_last_error), "i1pro3 init_coms failed: %s (%s)",
                 g_inst->inst_interp_error(g_inst, ev),
                 g_inst->interp_error(g_inst, ev));
        argyll_close();
        return (int)ev;
    }

    ev = g_inst->init_inst(g_inst);
    if (ev != inst_ok) {
        snprintf(g_last_error, sizeof(g_last_error), "i1pro3 init_inst failed: %s (%s)",
                 g_inst->inst_interp_error(g_inst, ev),
                 g_inst->interp_error(g_inst, ev));
        argyll_close();
        return (int)ev;
    }

    inst_mode mode = inst_mode_emis_spot | inst_mode_spectral;
    if (high_res) {
        mode |= inst_mode_highres;
    }
    ev = g_inst->set_mode(g_inst, mode);
    if (ev != inst_ok) {
        snprintf(g_last_error, sizeof(g_last_error), "i1pro3 set_mode failed: %s",
                 g_inst->interp_error(g_inst, ev));
        argyll_close();
        return (int)ev;
    }

    g_inst->get_set_opt(g_inst, inst_opt_trig_prog);

    return 0;
}

/* Return JSON string describing the connected instrument */
EXPORT const char *argyll_get_info(void) {
    if (!g_inst) {
        snprintf(g_result_json, sizeof(g_result_json), "{\"connected\":false}");
        return g_result_json;
    }
    const char *ser = g_inst->get_serial_no ? g_inst->get_serial_no(g_inst) : "";
    const char *name = inst_name(g_inst->dtype);
    int has_spec = (g_inst->dtype == instI1Pro3) ? 1 : 0;
    int needs_cal = (g_inst->needs_calibration && (g_inst->needs_calibration(g_inst) != inst_calt_none)) ? 1 : 0;

    snprintf(g_result_json, sizeof(g_result_json),
             "{\"connected\":true,\"type\":\"%s\",\"serial\":\"%s\",\"hasSpectral\":%s,\"needsCalibration\":%s}",
             name ? name : "Unknown",
             ser ? ser : "",
             has_spec ? "true" : "false",
             needs_cal ? "true" : "false");
    return g_result_json;
}

/* Perform emissive dark calibration (required by i1Pro 3 on dark tile / cap) */
EXPORT int argyll_calibrate_dark(void) {
    if (!g_inst) {
        set_error("No instrument connected");
        return -1;
    }
    inst_cal_type calt = inst_calt_em_dark;
    inst_cal_cond calc = inst_calc_none;
    inst_calc_id_type idtype = inst_calc_id_none;
    char calid[CALIDLEN] = {0};

    inst_code ev = g_inst->calibrate(g_inst, &calt, &calc, &idtype, calid);
    if (ev != inst_ok) {
        snprintf(g_last_error, sizeof(g_last_error), "Calibration failed: %s (%s)",
                 g_inst->inst_interp_error(g_inst, ev),
                 g_inst->interp_error(g_inst, ev));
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
                 g_inst->inst_interp_error(g_inst, ev),
                 g_inst->interp_error(g_inst, ev),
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
