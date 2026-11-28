/* Gear Builder v2 — visual logo designer (position / colors / size / font).
 *
 * For people who don't know CSS: the controls below WRITE plain CSS declarations into the
 * "Logo style" field (#pedal-logo), exactly as if the user had typed them. Nothing new is saved:
 * buildJSON() in js/create.js keeps reading #pedal-logo only, and the server filters stay authoritative.
 *
 * The sync is two-way: when #pedal-logo changes (Advanced typing, template, clone, load gear)
 * the controls follow it. Declarations the designer does not manage are always preserved.
 *
 * Only properties already allowed by backend/CREATE_GEAR.php / js/helpers.js safeLogoStyle() are written.
 */
(function () {
    "use strict";

    var POS_PROPS = ["top", "bottom", "left", "right", "transform", "text-align", "white-space"];
    var MANAGED = POS_PROPS.concat(["color", "background-color", "padding", "font-size", "font-family"]);
    var EDGE = "5px";            // same distance from the edge as the default logo (.pedal-name: bottom: 5px)
    var BG_PAD = "2px 6px";      // breathing room added with a background color
    var POS_CODES = ["t-l", "t-c", "t-r", "m-l", "m-c", "m-r", "b-l", "b-c", "b-r"];
    var SIZE_MIN = 6, SIZE_MAX = 120;

    // ---------- tiny CSS helpers ----------
    function norm(s) { return String(s == null ? "" : s).toLowerCase().replace(/\s+/g, ""); }

    function parse(str) {
        var list = [];
        String(str || "").split(";").forEach(function (part) {
            var i = part.indexOf(":");
            if (i < 0) return;
            var p = part.slice(0, i).trim().toLowerCase(), v = part.slice(i + 1).trim();
            if (p) list.push({ p: p, v: v });
        });
        return list;
    }
    function serialize(list) {
        return list.map(function (d) { return d.p + ": " + d.v; }).join("; ") + (list.length ? ";" : "");
    }
    function get(list, prop) {
        for (var i = list.length - 1; i >= 0; i--) if (list[i].p === prop) return list[i].v;
        return null;
    }
    function set(list, prop, val) {
        var first = -1;
        for (var i = list.length - 1; i >= 0; i--) {
            if (list[i].p !== prop) continue;
            if (val == null || first !== -1) list.splice(i, 1); else first = i;
        }
        if (val == null) return;
        if (first !== -1) list[first].v = val; else list.push({ p: prop, v: val });
    }
    function hex(v) {
        if (v == null) return null;
        var m = /^#([0-9a-f]{3})$/i.exec(v.trim());
        if (m) return ("#" + m[1].split("").map(function (c) { return c + c; }).join("")).toLowerCase();
        return /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : null;
    }

    // ---------- position presets ----------
    function posDecls(code) {
        var v = code.charAt(0), h = code.charAt(2), d = {};
        d.top = v === "t" ? EDGE : v === "m" ? "50%" : "auto";
        d.bottom = v === "b" ? EDGE : "auto";
        d.left = h === "l" ? EDGE : h === "c" ? "50%" : "auto";
        d.right = h === "r" ? EDGE : "auto";
        var tx = h === "c" ? "-50%" : "0", ty = v === "m" ? "-50%" : "0";
        d.transform = (tx === "0" && ty === "0") ? "none" : "translate(" + tx + "," + ty + ")";
        d["text-align"] = h === "l" ? "left" : h === "r" ? "right" : "center";
        d["white-space"] = "nowrap";
        return d;
    }

    // ---------- field → designer model ----------
    // Returns the model plus `ok`: false when the field uses something the designer cannot show.
    function fromField(list) {
        var f = { pos: null, color: null, bg: null, size: null, font: null, ok: true };
        list.forEach(function (d) { if (MANAGED.indexOf(d.p) === -1) f.ok = false; });

        if (POS_PROPS.some(function (p) { return get(list, p) != null; })) {
            POS_CODES.some(function (code) {
                var d = posDecls(code);
                if (POS_PROPS.every(function (p) { return norm(get(list, p)) === norm(d[p]); })) { f.pos = code; return true; }
                return false;
            });
            if (!f.pos) f.ok = false;
        }

        var c = get(list, "color");
        if (c != null) { f.color = hex(c); if (!f.color) f.ok = false; }
        var b = get(list, "background-color");
        if (b != null) { f.bg = hex(b); if (!f.bg) f.ok = false; }
        var pad = get(list, "padding");
        if (pad != null && !(f.bg && norm(pad) === norm(BG_PAD))) f.ok = false;

        var s = get(list, "font-size");
        if (s != null) {
            var m = /^(\d+(?:\.\d+)?)px$/i.exec(s.trim());
            if (m) f.size = String(parseFloat(m[1])); else f.ok = false;
        }
        var ff = get(list, "font-family");
        if (ff != null) f.font = ff.split(",")[0].trim().replace(/^["']|["']$/g, "") || null;
        return f;
    }

    function sig(m) {
        return JSON.stringify([m.pos, m.color, m.bg, m.size, m.font && m.font.toLowerCase()]);
    }

    $(function () {
        var $logo = $("#pedal-logo");
        var colorOn = document.getElementById("ld-color-on"), colorEl = document.getElementById("ld-color");
        var bgOn = document.getElementById("ld-bg-on"), bgEl = document.getElementById("ld-bg");
        var sizeOn = document.getElementById("ld-size-on"), sizeEl = document.getElementById("ld-size");
        var fontEl = document.getElementById("ld-font");
        var $pos = $("#ld-pos");
        if (!$logo.length || !colorOn || !fontEl || !$pos.length) return;

        // ---------- controls → model ----------
        function state() {
            var pressed = $pos.find("[aria-pressed=true]").attr("data-pos") || null;
            var size = null;
            if (sizeOn.checked && sizeEl.value !== "" && isFinite(Number(sizeEl.value))) size = String(Number(sizeEl.value));
            return {
                pos: pressed,
                color: colorOn.checked ? colorEl.value.toLowerCase() : null,
                bg: bgOn.checked ? bgEl.value.toLowerCase() : null,
                size: size,
                font: fontEl.value || null
            };
        }

        function ensureFontOption(name) {
            $(fontEl).find("option[data-custom]").remove();
            if (!name) { fontEl.value = ""; return; }
            var low = name.toLowerCase(), found = null;
            Array.prototype.forEach.call(fontEl.options, function (o) { if (o.value.toLowerCase() === low) found = o; });
            if (!found) {
                found = document.createElement("option");
                found.value = name;
                found.textContent = name + " (custom)";
                found.setAttribute("data-custom", "1");
                fontEl.appendChild(found);
            }
            fontEl.value = found.value;
        }

        function apply(f) {
            $pos.find("button").each(function () {
                this.setAttribute("aria-pressed", String(this.getAttribute("data-pos") === f.pos));
            });
            colorOn.checked = f.color != null; colorEl.disabled = !colorOn.checked;
            if (f.color) colorEl.value = f.color;
            bgOn.checked = f.bg != null; bgEl.disabled = !bgOn.checked;
            if (f.bg) bgEl.value = f.bg;
            sizeOn.checked = f.size != null; sizeEl.disabled = !sizeOn.checked;
            if (f.size) sizeEl.value = f.size;
            ensureFontOption(f.font);
        }

        // field → controls (only when they really differ, so typing in a control is never overwritten)
        function readField() {
            if (document.activeElement === sizeEl) return;
            var f = fromField(parse($logo.val()));
            if (sig(f) !== sig(state())) apply(f);
        }

        // controls → field
        function write(mutate) {
            var list = parse($logo.val());
            mutate(list);
            $logo.val(serialize(list)).trigger("input"); // same event a typed change fires: preview + checker update
        }

        // ---------- wiring ----------
        $pos.on("click", "button", function () {
            var code = this.getAttribute("data-pos"), off = this.getAttribute("aria-pressed") === "true";
            write(function (list) {
                var d = posDecls(code);
                POS_PROPS.forEach(function (p) { set(list, p, off ? null : d[p]); });
            });
        });

        $(colorOn).on("change", function () {
            colorEl.disabled = !colorOn.checked;
            write(function (list) { set(list, "color", colorOn.checked ? colorEl.value : null); });
        });
        $(colorEl).on("input", function () {
            if (colorOn.checked) write(function (list) { set(list, "color", colorEl.value); });
        });

        $(bgOn).on("change", function () {
            bgEl.disabled = !bgOn.checked;
            write(function (list) {
                set(list, "background-color", bgOn.checked ? bgEl.value : null);
                var pad = get(list, "padding");
                if (bgOn.checked && pad == null) set(list, "padding", BG_PAD);
                if (!bgOn.checked && pad != null && norm(pad) === norm(BG_PAD)) set(list, "padding", null);
            });
        });
        $(bgEl).on("input", function () {
            if (bgOn.checked) write(function (list) { set(list, "background-color", bgEl.value); });
        });

        $(sizeOn).on("change", function () {
            sizeEl.disabled = !sizeOn.checked;
            write(function (list) { set(list, "font-size", sizeOn.checked ? clampSize() + "px" : null); });
        });
        function clampSize() {
            var n = parseFloat(sizeEl.value);
            if (!isFinite(n)) n = 18;
            return Math.min(SIZE_MAX, Math.max(SIZE_MIN, n));
        }
        $(sizeEl).on("input", function () { // live preview, only for sensible values (typing "1" on the way to "18" is ignored)
            var n = parseFloat(sizeEl.value);
            if (sizeOn.checked && n >= SIZE_MIN && n <= SIZE_MAX) write(function (list) { set(list, "font-size", n + "px"); });
        });
        $(sizeEl).on("change", function () { // leaving the box: fix out-of-range / empty values
            if (!sizeOn.checked) return;
            var n = clampSize();
            sizeEl.value = n;
            write(function (list) { set(list, "font-size", n + "px"); });
        });

        $(fontEl).on("change", function () {
            write(function (list) { set(list, "font-family", fontEl.value || null); });
        });

        $("#ld-reset").on("click", function () {
            write(function (list) {
                POS_PROPS.concat(["color", "font-size", "font-family"]).forEach(function (p) { set(list, p, null); });
                var pad = get(list, "padding");
                if (get(list, "background-color") != null && pad != null && norm(pad) === norm(BG_PAD)) set(list, "padding", null);
                set(list, "background-color", null);
            });
        });

        // field changed from outside (Advanced typing, template, clone, load): follow it
        $logo.on("input change", readField);
        // syncUIFromJSON fills #pedal-logo without events, then re-renders the preview
        new MutationObserver(readField).observe(document.getElementById("pedal-box"), { childList: true });

        // fonts: same list as the "Fonts you can use" panel
        if (typeof window.__gearFonts === "function") {
            window.__gearFonts().then(function (fonts) {
                fonts.slice().sort(function (a, b) { return a.label.toLowerCase().localeCompare(b.label.toLowerCase()); })
                    .forEach(function (f) {
                        var o = document.createElement("option");
                        o.value = f.names[0];
                        o.textContent = f.label;
                        fontEl.appendChild(o);
                    });
                apply(fromField(parse($logo.val())));
            });
        }

        readField();
    });

    // used by create-v2-ui.js: a gear whose logo the designer can fully show does not need Advanced mode
    window.__logoDesigner = {
        covers: function (logo) { return fromField(parse(logo)).ok; }
    };
})();
