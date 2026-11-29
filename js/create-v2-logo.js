/* Gear Builder v2 — visual logo editor (lines + placement).
 *
 * For people who don't know HTML/CSS. The logo is a list of LINES; each line has its own text, font,
 * size, text color, background and left/center/right alignment. Arrows place the whole logo on the pedal.
 *
 *   lines     → written as limited HTML into "Logo text"  (#pedal-name)
 *   placement → written as plain CSS into   "Logo style" (#pedal-logo)
 *
 * Nothing new is saved: buildJSON() in js/create.js keeps reading those two fields, and the server
 * filters stay authoritative. Only tags/properties allowed by backend/CREATE_GEAR.php are written
 * (div, span; text-align, font-family, font-size, color, background-color, padding, top/bottom/left/right/transform).
 *
 * The sync is two-way: when the fields change from outside (Advanced typing, template, clone, load gear)
 * the editor follows. If "Logo text" holds formatting the editor can't represent, it says so and leaves it untouched.
 */
(function () {
    "use strict";

    var POS_PROPS = ["top", "bottom", "left", "right", "transform"];
    var EDGE = "5px";            // same distance from the edge as the default logo (.pedal-name: bottom: 5px)
    var BG_PAD = "0 4px";        // breathing room added with a line background
    var POS_CODES = ["t-l", "t-c", "t-r", "m-l", "m-c", "m-r", "b-l", "b-c", "b-r"];
    var ALIGNS = ["left", "center", "right"];
    var LINE_PROPS = ["font-family", "font-size", "color", "background-color", "padding"];
    var MAX_LINES = 6, SIZE_MIN = 6, SIZE_MAX = 120;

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

    // ---------- placement (Logo style) ----------
    function posDecls(code) {
        var v = code.charAt(0), h = code.charAt(2), d = {};
        d.top = v === "t" ? EDGE : v === "m" ? "50%" : "auto";
        d.bottom = v === "b" ? EDGE : "auto";
        d.left = h === "l" ? EDGE : h === "c" ? "50%" : "auto";
        d.right = h === "r" ? EDGE : "auto";
        var tx = h === "c" ? "-50%" : "0", ty = v === "m" ? "-50%" : "0";
        d.transform = (tx === "0" && ty === "0") ? "none" : "translate(" + tx + "," + ty + ")";
        return d;
    }
    function posFromLogo(list) {
        var found = null;
        POS_CODES.some(function (code) {
            var d = posDecls(code);
            if (POS_PROPS.every(function (p) { return norm(get(list, p)) === norm(d[p]); })) { found = code; return true; }
            return false;
        });
        return found;
    }
    // Simple mode can show the placement when Logo style has nothing but placement properties
    function logoOk(list) {
        return list.every(function (d) { return POS_PROPS.indexOf(d.p) !== -1; });
    }

    // ---------- lines (Logo text) ----------
    function blank() { return { text: "", font: "", size: "", color: "", bg: "", align: "center" }; }
    function isPlain(l) { return !l.font && !l.size && !l.color && !l.bg && l.align === "center"; }
    function esc(s) { return String(s).replace(/[<>$]/g, "").replace(/&/g, "&amp;"); }
    function fam(name) { return /^[A-Za-z0-9_-]+$/.test(name) ? name : "'" + name.replace(/['"]/g, "") + "'"; }

    function lineHtml(l) {
        var d = [];
        if (l.font) d.push("font-family: " + fam(l.font));
        if (l.size) d.push("font-size: " + l.size + "px");
        if (l.color) d.push("color: " + l.color);
        if (l.bg) { d.push("background-color: " + l.bg); d.push("padding: " + BG_PAD); }
        var inner = esc(l.text);
        if (d.length) inner = '<span style="' + d.join("; ") + ';">' + inner + "</span>";
        return '<div style="text-align: ' + l.align + ';">' + inner + "</div>";
    }
    function buildName(lines) {
        var full = lines.filter(function (l) { return l.text.trim() !== ""; });
        if (!full.length) return "";
        if (full.length === 1 && isPlain(full[0])) return esc(full[0].text.trim()); // simplest form: plain text
        return full.map(lineHtml).join("");
    }

    function parseSpan(span, line) {
        if (span.attributes.length > 1 || (span.attributes.length === 1 && span.attributes[0].name !== "style")) return false;
        if (span.childNodes.length > 1 || (span.firstChild && span.firstChild.nodeType !== 3)) return false;
        line.text = span.textContent.trim();
        var list = parse(span.getAttribute("style") || ""), bg = false, pad = false;
        for (var i = 0; i < list.length; i++) {
            var d = list[i];
            if (LINE_PROPS.indexOf(d.p) === -1) return false;
            if (d.p === "font-family") {
                if (d.v.indexOf(",") !== -1) return false;
                line.font = d.v.replace(/^["']|["']$/g, "").trim();
            } else if (d.p === "font-size") {
                var m = /^(\d+(?:\.\d+)?)px$/i.exec(d.v);
                if (!m) return false;
                line.size = String(parseFloat(m[1]));
            } else if (d.p === "color") {
                line.color = hex(d.v);
                if (!line.color) return false;
            } else if (d.p === "background-color") {
                line.bg = hex(d.v);
                if (!line.bg) return false;
                bg = true;
            } else if (d.p === "padding") {
                if (norm(d.v) !== norm(BG_PAD) && norm(d.v) !== "0px4px") return false;
                pad = true;
            }
        }
        return bg === pad;
    }
    function parseDiv(div) {
        if (div.tagName !== "DIV") return null;
        if (div.attributes.length > 1 || (div.attributes.length === 1 && div.attributes[0].name !== "style")) return null;
        var line = blank(), list = parse(div.getAttribute("style") || "");
        for (var i = 0; i < list.length; i++) {
            if (list[i].p !== "text-align" || ALIGNS.indexOf(list[i].v.toLowerCase()) === -1) return null;
            line.align = list[i].v.toLowerCase();
        }
        var kids = div.childNodes;
        if (kids.length === 0) return line;
        if (kids.length !== 1) return null;
        if (kids[0].nodeType === 3) { line.text = kids[0].nodeValue.trim(); return line; }
        if (kids[0].nodeType === 1 && kids[0].tagName === "SPAN") return parseSpan(kids[0], line) ? line : null;
        return null;
    }
    // → { ok, lines }. Parsed in an inert document (no scripts / images are ever loaded).
    function parseName(raw) {
        raw = String(raw == null ? "" : raw);
        if (!raw.trim()) return { ok: true, lines: [blank()] };
        var body = new DOMParser().parseFromString("<body>" + raw + "</body>", "text/html").body;
        var kids = Array.prototype.slice.call(body.childNodes);
        if (!kids.some(function (n) { return n.nodeType === 1; })) {
            var l = blank();
            l.text = body.textContent.trim();
            return { ok: true, lines: [l] };
        }
        var lines = [];
        for (var i = 0; i < kids.length; i++) {
            var n = kids[i];
            if (n.nodeType === 3 && /^\s*$/.test(n.nodeValue)) continue;
            var line = n.nodeType === 1 ? parseDiv(n) : null;
            if (!line) return { ok: false, lines: null };
            lines.push(line);
        }
        return lines.length && lines.length <= MAX_LINES ? { ok: true, lines: lines } : { ok: false, lines: null };
    }

    // ---------- UI ----------
    var ROW =
        '<div class="ld-line">' +
          '<input type="text" class="ld-text" maxlength="60" placeholder="Line text" aria-label="Line text" autocomplete="off">' +
          '<select class="ld-font" aria-label="Font"></select>' +
          '<input type="number" class="ld-size" min="' + SIZE_MIN + '" max="' + SIZE_MAX + '" step="1" placeholder="px" title="Size in px (empty = default)" aria-label="Size in px">' +
          '<label class="ld-cw" title="Text color"><input type="checkbox" class="ld-on ld-color-on" aria-label="Use text color"><span>A</span><input type="color" class="ld-color" value="#ffffff" aria-label="Text color"></label>' +
          '<label class="ld-cw" title="Background"><input type="checkbox" class="ld-on ld-bg-on" aria-label="Use background"><span>Bg</span><input type="color" class="ld-bg" value="#000000" aria-label="Background color"></label>' +
          '<span class="ld-al" role="group" aria-label="Alignment">' +
            '<button type="button" class="ld-ib" data-al="left" title="Align left" aria-label="Align left" aria-pressed="false">&#8592;</button>' +
            '<button type="button" class="ld-ib" data-al="center" title="Center" aria-label="Center" aria-pressed="false">&#8596;</button>' +
            '<button type="button" class="ld-ib" data-al="right" title="Align right" aria-label="Align right" aria-pressed="false">&#8594;</button>' +
          '</span>' +
          '<span class="ld-mv">' +
            '<button type="button" class="ld-ib ld-up" title="Move line up" aria-label="Move line up">&#8593;</button>' +
            '<button type="button" class="ld-ib ld-down" title="Move line down" aria-label="Move line down">&#8595;</button>' +
            '<button type="button" class="ld-ib ld-del" title="Remove line" aria-label="Remove line">&#10005;</button>' +
          '</span>' +
        '</div>';

    $(function () {
        var $designer = $("#logo-designer"), $lines = $("#ld-lines");
        var $name = $("#pedal-name"), $logo = $("#pedal-logo"), $pos = $("#ld-pos");
        if (!$designer.length || !$name.length || !$logo.length) return;

        var lines = [blank()], fonts = [], lastName = null, lastLogo = null;

        // ----- fonts (same list as the "Fonts you can use" panel) -----
        function fillFonts($sel, current) {
            $sel.empty().append($("<option>").val("").text("Font"));
            var found = !current;
            fonts.forEach(function (f) {
                $sel.append($("<option>").val(f.names[0]).text(f.label));
                if (f.names.some(function (n) { return n.toLowerCase() === current.toLowerCase(); })) { found = true; current = f.names[0]; }
            });
            if (!found) $sel.append($("<option>").val(current).text(current + " (custom)"));
            $sel.val(current || "");
        }

        // ----- rows -----
        function buildRow(l, i) {
            var $r = $(ROW);
            $r.find(".ld-text").val(l.text);
            fillFonts($r.find(".ld-font"), l.font);
            $r.find(".ld-size").val(l.size);
            $r.find(".ld-color-on").prop("checked", !!l.color);
            if (l.color) $r.find(".ld-color").val(l.color);
            $r.find(".ld-bg-on").prop("checked", !!l.bg);
            if (l.bg) $r.find(".ld-bg").val(l.bg);
            $r.find("[data-al]").each(function () { this.setAttribute("aria-pressed", String(this.getAttribute("data-al") === l.align)); });
            $r.find(".ld-up").prop("disabled", i === 0);
            $r.find(".ld-down").prop("disabled", i === lines.length - 1);
            return $r;
        }
        function render() {
            $lines.empty();
            lines.forEach(function (l, i) { $lines.append(buildRow(l, i)); });
            $("#ld-add").prop("disabled", lines.length >= MAX_LINES);
        }

        // ----- lines → Logo text -----
        function commit() {
            var v = buildName(lines);
            lastName = v;
            $name.val(v).trigger("input"); // same event a typed change fires: preview + checker update
        }

        // ----- Logo text / Logo style → editor -----
        function setPressed(code) {
            $pos.find("button").each(function () { this.setAttribute("aria-pressed", String(this.getAttribute("data-pos") === code)); });
        }
        function readField() {
            var n = $name.val() || "", l = $logo.val() || "";
            if (n === lastName && l === lastLogo) return;
            if (n !== lastName) {
                lastName = n;
                var p = parseName(n);
                $designer.toggleClass("is-custom", !p.ok);
                if (p.ok) { lines = p.lines; render(); }
            }
            if (l !== lastLogo) {
                lastLogo = l;
                setPressed(posFromLogo(parse(l)));
            }
        }
        function writeLogo(mutate) {
            var list = parse($logo.val());
            mutate(list);
            var v = serialize(list);
            lastLogo = v;
            $logo.val(v).trigger("input");
        }

        // ----- wiring: rows (delegated) -----
        function idx(el) { return $(el).closest(".ld-line").index(); }

        $lines.on("input", ".ld-text", function () {
            var clean = this.value.replace(/[<>$]/g, "");
            if (clean !== this.value) this.value = clean;
            lines[idx(this)].text = clean;
            commit();
        });
        $lines.on("change", ".ld-font", function () {
            lines[idx(this)].font = this.value;
            commit();
        });
        $lines.on("input", ".ld-size", function () { // live, only for sensible values ("1" on the way to "18" is ignored)
            var n = parseFloat(this.value);
            if (this.value === "") { lines[idx(this)].size = ""; commit(); }
            else if (n >= SIZE_MIN && n <= SIZE_MAX) { lines[idx(this)].size = String(n); commit(); }
        });
        $lines.on("change", ".ld-size", function () { // leaving the box: fix out-of-range values
            if (this.value === "") return;
            var n = Math.min(SIZE_MAX, Math.max(SIZE_MIN, parseFloat(this.value) || 18));
            this.value = n;
            lines[idx(this)].size = String(n);
            commit();
        });
        function colorField(onSel, colorSel, key) {
            $lines.on("change", onSel, function () {
                var $r = $(this).closest(".ld-line");
                lines[idx(this)][key] = this.checked ? $r.find(colorSel).val().toLowerCase() : "";
                commit();
            });
            $lines.on("input", colorSel, function () { // picking a color switches it on
                var $r = $(this).closest(".ld-line");
                $r.find(onSel).prop("checked", true);
                lines[idx(this)][key] = this.value.toLowerCase();
                commit();
            });
        }
        colorField(".ld-color-on", ".ld-color", "color");
        colorField(".ld-bg-on", ".ld-bg", "bg");

        $lines.on("click", "[data-al]", function () {
            lines[idx(this)].align = this.getAttribute("data-al");
            $(this).closest(".ld-al").find("[data-al]").attr("aria-pressed", "false");
            this.setAttribute("aria-pressed", "true");
            commit();
        });
        $lines.on("click", ".ld-up, .ld-down", function () {
            var i = idx(this), j = $(this).hasClass("ld-up") ? i - 1 : i + 1;
            if (j < 0 || j >= lines.length) return;
            var t = lines[i]; lines[i] = lines[j]; lines[j] = t;
            render();
            $lines.children().eq(j).find($(this).hasClass("ld-up") ? ".ld-up" : ".ld-down").filter(":not(:disabled)").focus();
            commit();
        });
        $lines.on("click", ".ld-del", function () {
            var i = idx(this);
            if (lines.length === 1) lines[0] = blank(); else lines.splice(i, 1);
            render();
            commit();
        });

        // ----- wiring: toolbar -----
        $("#ld-add").on("click", function () {
            if (lines.length >= MAX_LINES) return;
            lines.push(blank());
            render();
            $lines.find(".ld-text").last().focus();
        });
        $("#ld-reset").on("click", function () {
            lines = [blank()];
            render();
            commit();
            writeLogo(function (list) { POS_PROPS.forEach(function (p) { set(list, p, null); }); });
        });

        $pos.on("click", "button", function () {
            var code = this.getAttribute("data-pos"), off = this.getAttribute("aria-pressed") === "true";
            writeLogo(function (list) {
                var d = posDecls(code);
                POS_PROPS.forEach(function (p) { set(list, p, off ? null : d[p]); });
            });
        });

        // formatting the editor can't show
        $("#ld-to-adv").on("click", function () { $("#mode-advanced").trigger("click"); });
        $("#ld-restart").on("click", function () {
            lines = [blank()];
            lastLogo = "";
            $logo.val("");
            lastName = null;
            $name.val("").trigger("input");
            readField();
        });

        // field changed from outside (Advanced typing, template, clone, load): follow it
        $name.add($logo).on("input change", readField);
        // syncUIFromJSON fills the fields without events, then re-renders the preview
        new MutationObserver(readField).observe(document.getElementById("pedal-box"), { childList: true });

        if (typeof window.__gearFonts === "function") {
            window.__gearFonts().then(function (list) {
                fonts = list.slice().sort(function (a, b) { return a.label.toLowerCase().localeCompare(b.label.toLowerCase()); });
                // refill the menus in place (a full render() would drop the focus of someone already typing)
                $lines.find(".ld-font").each(function (i) { fillFonts($(this), lines[i] ? lines[i].font : ""); });
            });
        }

        readField();
        render();
    });

    // used by create-v2-ui.js: a gear the editor can fully show does not need Advanced mode
    window.__logoDesigner = {
        covers: function (logo, name) { return parseName(name).ok && logoOk(parse(logo)); }
    };
})();
