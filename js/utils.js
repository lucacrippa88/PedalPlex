const editMode = window.isEditMode

// Utility function to determine if we're in mobile layout (for responsive adjustments)
function isMobileLayout() {
  return window.innerWidth <= 768;
}


// ============================================================================
//  KNOB SVG BUILDER
//  Builds a realistic SVG knob element in place of the plain CSS div.
//
//  Supported styles (11 total, matching knob-showcase.html presets):
//    "plain"        — original flat div (no SVG overlay)
//    "classic"      — ribbed ext, 24 teeth fine  (Classic ribbed)
//    "amp-style"    — ribbed ext, 17 teeth deep  (Marshall amp-style)
//    "ecb-071"      — inward ring, 7 teeth thick (MXR ECB-071)
//    "dm-1250"      — inward ring, 7 teeth medium (DM-1250)
//    "dm-1510"      — translucent full-width bar  (Davies 1510)
//    "dm-1400"      — external triangle pointer   (Klon / DM-1400)
//    "dm-2300"      — chicken head: beak+tail     (DM-2300)
//    "dm-1100"      — inward ring + inner circle  (Boss DM-1100)
//    "dm-1360"      — inward ring + inner circle  (Boss DM-1360)
//    "skirt-chrome" — inward ring + inner circle, fine teeth (Skirt Chrome)
//    "dm-1140"      — inward ring, 18 teeth medium (DM-1140)
//
//  Returns: { $knob, $wrap }
//    $knob  — the inner div that receives CSS rotation + drag events
//    $wrap  — the outer wrapper to insert in the layout DOM
//             (= $knob for self-contained styles; larger div for ext-SVG styles)
// ============================================================================
function buildKnobSVG(style, color, borderColor, indicatorColor, sizeClass, rotDeg, innerColor) {
  const NS = 'http://www.w3.org/2000/svg';
  const SIZES = { smallknob: 26, knob: 40, largeknob: 52, largerknob: 63, xlargeknob: 75 };
  const px   = SIZES[sizeClass] ?? 40;
  const f    = px / 40;   // scale factor  (base = 40px regular knob)
  const bw   = 2;         // border width px

  function svgEl(tag, attrs) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  }

  // ── PLAIN ──────────────────────────────────────────────────────────────────
  if (!style || style === 'plain') {
    const $knob = $('<div>').addClass(sizeClass).css({
      background: color, border: `${bw}px solid ${borderColor}`,
      '--indicator-color': indicatorColor
    });
    return { $knob, $wrap: $knob };
  }

  const cx = px / 2;

  // ── HELPERS ────────────────────────────────────────────────────────────────

  // External ring SVG: SVG larger than the div, centred inside the div.
  // No rotation on the SVG — the div itself rotates via CSS transform (drag handler).
  function makeExtWrap($knob, svgSz, buildSvgContent) {
    const svg = svgEl('svg', { width: svgSz, height: svgSz, viewBox: `0 0 ${svgSz} ${svgSz}` });
    svg.style.cssText = `position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); pointer-events:none; overflow:visible;`;
    buildSvgContent(svg, svgSz / 2);
    const $wrap = $('<div>').css({ position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' });
    $wrap.append($knob);
    $knob[0].appendChild(svg);
    return { $knob, $wrap };
  }

  // External ring SVG where elements are in a plain group (no rotation).
  // Rotation is handled entirely by the div's CSS transform.
  function makeExtGroupWrap($knob, svgSz, buildGroup) {
    const svgCx = svgSz / 2;
    const svg = svgEl('svg', { width: svgSz, height: svgSz, viewBox: `0 0 ${svgSz} ${svgSz}` });
    svg.style.cssText = `position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); pointer-events:none; overflow:visible;`;
    const g = svgEl('g', {});  // no rotation — div handles it
    buildGroup(g, svgCx);
    svg.appendChild(g);
    const $wrap = $('<div>').css({ position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' });
    $wrap.append($knob);
    $knob[0].appendChild(svg);
    return { $knob, $wrap };
  }

  // Build an ext-teeth path (Classic / Amp-style)
  function buildExtPath(svgCx, rOuter, rInner, teeth) {
    const total = teeth * 2;
    let d = '';
    for (let i = 0; i < total; i++) {
      const angle = (Math.PI * 2 * i / total) - Math.PI / 2;
      const r = (i % 2 === 0) ? rOuter : rInner;
      d += (i === 0 ? 'M' : 'L') +
        (svgCx + r * Math.cos(angle)).toFixed(2) + ',' +
        (svgCx + r * Math.sin(angle)).toFixed(2) + ' ';
    }
    return d + 'Z';
  }

  // Build inward-ring evenodd path (MXR family + boss)
  function buildIntPath(borderW, teeth, depth) {
    const bwS    = Math.round(borderW * f);
    const rOut   = cx;
    const rValley = rOut - bwS;
    const rPeak   = rValley + Math.max(1, Math.round(depth * f));
    const total   = teeth * 2;
    const rotRad  = rotDeg * Math.PI / 180;

    const outer = `M ${(cx + rOut).toFixed(2)},${cx.toFixed(2)} A ${rOut},${rOut} 0 1 1 ${(cx - rOut).toFixed(2)},${cx.toFixed(2)} A ${rOut},${rOut} 0 1 1 ${(cx + rOut).toFixed(2)},${cx.toFixed(2)} Z`;
    const pts = [];
    for (let i = 0; i < total; i++) {
      const angle = (Math.PI * 2 * i / total) - Math.PI / 2 + rotRad;
      const r = (i % 2 === 0) ? rValley : rPeak;
      pts.push([(cx + r * Math.cos(angle)).toFixed(2), (cx + r * Math.sin(angle)).toFixed(2)]);
    }
    const rev = [...pts].reverse();
    let inner = `M ${rev[0][0]},${rev[0][1]} `;
    for (let j = 1; j < rev.length; j++) inner += `L ${rev[j][0]},${rev[j][1]} `;
    return outer + ' ' + inner + 'Z';
  }

  // ── CLASSIC (ribbed-ext, 24 teeth fine) ────────────────────────────────────
  if (style === 'classic') {
    const teeth  = 24;
    const depth  = 1;
    const pad    = Math.round(px * 0.30);
    const svgSz  = px + pad * 2;
    const svgCx  = svgSz / 2;
    const rOuter = px / 2 + pad * 0.55;
    const rInner = rOuter - depth;
    const strokeW = Math.max(1.2, px * 0.04);
    const $knob = $('<div>').addClass(sizeClass).css({
      background: color, border: `${bw}px solid ${borderColor}`,
      '--indicator-color': indicatorColor, position: 'relative', zIndex: 1
    });
    return makeExtWrap($knob, svgSz, (svg) => {
      // 1. Outer fill circle = copre fino alla punta dei denti (rOuter)
      svg.appendChild(svgEl('circle', { cx: svgCx, cy: svgCx, r: rOuter.toFixed(2), fill: color }));
      // 2. Inner fill circle = innerColor se specificato (area dentro il bordo)
      if (innerColor) {
        svg.appendChild(svgEl('circle', { cx: svgCx, cy: svgCx, r: (px / 2 - bw).toFixed(2), fill: innerColor }));
      }
      // 3. Corona dentata
      svg.appendChild(svgEl('path', {
        d: buildExtPath(svgCx, rOuter, rInner, teeth),
        fill: 'none', stroke: borderColor,
        'stroke-width': strokeW, 'stroke-linejoin': 'round'
      }));
      // 4. Cerchio di bordo interno (ripristina il border del div, coperto dall'SVG)
      svg.appendChild(svgEl('circle', {
        cx: svgCx, cy: svgCx, r: (px / 2 - bw / 2).toFixed(2),
        fill: 'none', stroke: borderColor, 'stroke-width': bw
      }));
    });
  }

  // ── AMP-STYLE (ribbed-ext, 17 teeth deep) ──────────────────────────────────
  if (style === 'amp-style') {
    const teeth  = 17;
    const depth  = 2;
    const pad    = Math.round(px * 0.30);
    const svgSz  = px + pad * 2;
    const svgCx  = svgSz / 2;
    const rOuter = px / 2 + pad * 0.55;
    const rInner = rOuter - depth;
    const strokeW = Math.max(1.2, px * 0.04);
    const $knob = $('<div>').addClass(sizeClass).css({
      background: color, border: `${bw}px solid ${borderColor}`,
      '--indicator-color': indicatorColor, position: 'relative', zIndex: 1
    });
    return makeExtWrap($knob, svgSz, (svg) => {
      // 1. Outer fill circle = copre fino alla punta dei denti (rOuter)
      svg.appendChild(svgEl('circle', { cx: svgCx, cy: svgCx, r: rOuter.toFixed(2), fill: color }));
      // 2. Inner fill circle = innerColor se specificato
      if (innerColor) {
        svg.appendChild(svgEl('circle', { cx: svgCx, cy: svgCx, r: (px / 2 - bw).toFixed(2), fill: innerColor }));
      }
      // 3. Corona dentata
      svg.appendChild(svgEl('path', {
        d: buildExtPath(svgCx, rOuter, rInner, teeth),
        fill: 'none', stroke: borderColor,
        'stroke-width': strokeW, 'stroke-linejoin': 'round'
      }));
      // 4. Cerchio di bordo interno (ripristina il border del div, coperto dall'SVG)
      svg.appendChild(svgEl('circle', {
        cx: svgCx, cy: svgCx, r: (px / 2 - bw / 2).toFixed(2),
        fill: 'none', stroke: borderColor, 'stroke-width': bw
      }));
    });
  }

  // ── ECB-071 (inward, 7 teeth thick bw=7) ───────────────────────────────────
  if (style === 'ecb-071') {
    const $knob = $('<div>').addClass(sizeClass).css({
      background: color, border: 'none',
      '--indicator-color': indicatorColor, position: 'relative', zIndex: 1
    });
    const svg = svgEl('svg', { width: px, height: px, viewBox: `0 0 ${px} ${px}` });
    svg.style.cssText = 'position:absolute; top:0; left:0; pointer-events:none; overflow:visible;';
    svg.appendChild(svgEl('path', { d: buildIntPath(7, 7, 3), fill: borderColor, 'fill-rule': 'evenodd' }));
    $knob[0].appendChild(svg);
    return { $knob, $wrap: $knob };
  }

  // ── DM-1250 (inward, 7 teeth bw=4) ────────────────────────────────────────
  if (style === 'dm-1250') {
    const $knob = $('<div>').addClass(sizeClass).css({
      background: color, border: 'none',
      '--indicator-color': indicatorColor, position: 'relative', zIndex: 1
    });
    const svg = svgEl('svg', { width: px, height: px, viewBox: `0 0 ${px} ${px}` });
    svg.style.cssText = 'position:absolute; top:0; left:0; pointer-events:none; overflow:visible;';
    svg.appendChild(svgEl('path', { d: buildIntPath(4, 7, 3), fill: borderColor, 'fill-rule': 'evenodd' }));
    $knob[0].appendChild(svg);
    return { $knob, $wrap: $knob };
  }

  // ── DM-1140 (inward, 18 teeth bw=5) ───────────────────────────────────────
  if (style === 'dm-1140') {
    const $knob = $('<div>').addClass(sizeClass).css({
      background: color, border: 'none',
      '--indicator-color': indicatorColor, position: 'relative', zIndex: 1
    });
    const svg = svgEl('svg', { width: px, height: px, viewBox: `0 0 ${px} ${px}` });
    svg.style.cssText = 'position:absolute; top:0; left:0; pointer-events:none; overflow:visible;';
    svg.appendChild(svgEl('path', { d: buildIntPath(5, 18, 2), fill: borderColor, 'fill-rule': 'evenodd' }));
    $knob[0].appendChild(svg);
    return { $knob, $wrap: $knob };
  }

  // ── DM-1510 (Davies: full-width translucent bar) ───────────────────────────
  // SVG has border-radius:50% + overflow:hidden to clip the bar to the circle.
  // Bar dimensions exactly match the showcase: by = cx - rInner, height = rInner*2.
  if (style === 'dm-1510') {
    const bwS    = Math.round(15 * f);   // bar width scaled
    const rInner = cx - bw;
    const bx     = cx - bwS / 2;
    const by     = cx - rInner;
    const bh     = rInner * 2;
    const barRx  = Math.round(3 * f);    // subtle rounded corners
    const $knob = $('<div>').addClass(sizeClass).css({
      background: color, border: `${bw}px solid ${borderColor}`,
      '--indicator-color': indicatorColor,
      position: 'relative', overflow: 'hidden', zIndex: 1
    });
    const svg = svgEl('svg', { width: px, height: px, viewBox: `0 0 ${px} ${px}` });
    svg.style.cssText = 'position:absolute; top:0; left:0; pointer-events:none; border-radius:50%; overflow:hidden;';
    svg.appendChild(svgEl('rect', {
      x: bx.toFixed(2), y: by.toFixed(2),
      width: bwS, height: bh.toFixed(2), rx: barRx,
      fill: indicatorColor, opacity: 0.15
    }));
    $knob[0].appendChild(svg);
    return { $knob, $wrap: $knob };
  }

  // ── DM-1400 (Klon: external triangle, group rotates inside static SVG) ─────
  if (style === 'dm-1400') {
    const tW    = Math.round(14 * f);
    const tH    = Math.round(8  * f);
    const pad   = tH + 2;
    const svgSz = px + pad * 2;
    const svgCx = svgSz / 2;
    const r     = px / 2;
    const baseY = svgCx - r + bw * 0.5;
    const tipY  = svgCx - r - tH;
    const hw    = tW / 2;
    const $knob = $('<div>').addClass(sizeClass).css({
      background: color, border: `${bw}px solid ${borderColor}`,
      '--indicator-color': color,   // hide ::after by matching body colour
      position: 'relative', zIndex: 1
    });
    return makeExtGroupWrap($knob, svgSz, (g, svgCx) => {
      g.appendChild(svgEl('polygon', {
        points:
          `${(svgCx - hw).toFixed(2)},${baseY.toFixed(2)} ` +
          `${(svgCx + hw).toFixed(2)},${baseY.toFixed(2)} ` +
          `${svgCx.toFixed(2)},${tipY.toFixed(2)}`,
        fill: borderColor
      }));
    });
  }

  // ── DM-2300 (Chicken Head: beak + tail + indicator, group rotates) ─────────
  if (style === 'dm-2300') {
    const tW     = Math.round(14 * f);
    const tH     = Math.round(12 * f);
    const tlW    = Math.round(12 * f);
    const tlH    = Math.round(16 * f);
    const iW     = Math.max(2, Math.round(3 * f));
    const maxOut = Math.max(tH, tlH) + 4;
    const svgSz  = px + maxOut * 2;
    const svgCx  = svgSz / 2;
    const r      = px / 2;
    const hw     = tW / 2;
    const triBaseY  = svgCx - r + bw * 0.5;
    const triTipY   = svgCx - r - tH;
    const tailTopY  = svgCx + r - bw * 0.5;
    const autoDepth = tH + bw + (r - bw) / 2;
    const $knob = $('<div>').addClass(sizeClass + ' no-indicator').css({
      background: color, border: `${bw}px solid ${borderColor}`,
      '--indicator-color': indicatorColor,
      position: 'relative', zIndex: 1
    });
    return makeExtGroupWrap($knob, svgSz, (g, svgCx) => {
      g.appendChild(svgEl('polygon', {
        points:
          `${(svgCx - hw).toFixed(2)},${triBaseY.toFixed(2)} ` +
          `${(svgCx + hw).toFixed(2)},${triBaseY.toFixed(2)} ` +
          `${svgCx.toFixed(2)},${triTipY.toFixed(2)}`,
        fill: borderColor
      }));
      g.appendChild(svgEl('rect', {
        x: (svgCx - tlW / 2).toFixed(2), y: tailTopY.toFixed(2),
        width: tlW, height: tlH, rx: 1, fill: borderColor
      }));
      g.appendChild(svgEl('rect', {
        x: (svgCx - iW / 2).toFixed(2), y: triTipY.toFixed(2),
        width: iW, height: autoDepth.toFixed(2),
        rx: Math.min(iW / 2, 1.5), fill: indicatorColor
      }));
    });
  }

  // ── BOSS FAMILY (inward ring + inner coloured circle + SVG indicator) ──────
  // circleFill: colore del cerchio interno (default = color del corpo)
  function buildBossStyle(teeth, borderW, depth, irPct, circleFill) {
    const bwS     = Math.round(borderW * f);
    const rOut    = cx;
    const rValley = rOut - bwS;
    const rPeak   = rValley + Math.max(1, Math.round(depth * f));
    const total   = teeth * 2;
    const rotRad  = rotDeg * Math.PI / 180;

    const outer = `M ${(cx + rOut).toFixed(2)},${cx.toFixed(2)} A ${rOut},${rOut} 0 1 1 ${(cx - rOut).toFixed(2)},${cx.toFixed(2)} A ${rOut},${rOut} 0 1 1 ${(cx + rOut).toFixed(2)},${cx.toFixed(2)} Z`;
    const pts = [];
    for (let i = 0; i < total; i++) {
      const angle = (Math.PI * 2 * i / total) - Math.PI / 2 + rotRad;
      const r = (i % 2 === 0) ? rValley : rPeak;
      pts.push([(cx + r * Math.cos(angle)).toFixed(2), (cx + r * Math.sin(angle)).toFixed(2)]);
    }
    const rev = [...pts].reverse();
    let inner = `M ${rev[0][0]},${rev[0][1]} `;
    for (let j = 1; j < rev.length; j++) inner += `L ${rev[j][0]},${rev[j][1]} `;
    inner += 'Z';

    const rInside  = cx - bwS - Math.max(1, Math.round(depth * f));
    const rCircle  = Math.max(1, rInside * (irPct / 100));
    const indW     = Math.max(2, Math.round(px * 0.10));
    const circFill = circleFill || innerColor || color;

    const $knob = $('<div>').addClass(sizeClass + ' no-indicator').css({
      background: color, border: 'none',
      '--indicator-color': indicatorColor, position: 'relative', zIndex: 1
    });
    const svg = svgEl('svg', { width: px, height: px, viewBox: `0 0 ${px} ${px}` });
    svg.style.cssText = 'position:absolute; top:0; left:0; pointer-events:none; overflow:visible;';
    svg.appendChild(svgEl('path', { d: outer + ' ' + inner, fill: borderColor, 'fill-rule': 'evenodd' }));
    svg.appendChild(svgEl('circle', { cx, cy: cx, r: rCircle.toFixed(2), fill: circFill }));
    svg.appendChild(svgEl('rect', {
      x: (cx - indW / 2).toFixed(2), y: '0',
      width: indW, height: (cx * 0.55).toFixed(2),
      rx: Math.min(indW / 2, 2), fill: indicatorColor
    }));
    $knob[0].appendChild(svg);
    return { $knob, $wrap: $knob };
  }

  // dm-1100: inward puro (no cerchio interno), 10 denti, depth 2, bw 7
  if (style === 'dm-1100') {
    const $knob = $('<div>').addClass(sizeClass).css({
      background: color, border: 'none',
      '--indicator-color': indicatorColor, position: 'relative', zIndex: 1
    });
    const svg = svgEl('svg', { width: px, height: px, viewBox: `0 0 ${px} ${px}` });
    svg.style.cssText = 'position:absolute; top:0; left:0; pointer-events:none; overflow:visible;';
    svg.appendChild(svgEl('path', { d: buildIntPath(7, 10, 2), fill: borderColor, 'fill-rule': 'evenodd' }));
    $knob[0].appendChild(svg);
    return { $knob, $wrap: $knob };
  }
  // dm-1360: inward + cerchio interno, 10 denti, depth 2, bw 4, irPct 85%
  if (style === 'dm-1360')      return buildBossStyle(10, 4, 2, 85, innerColor || borderColor);
  // skirt-chrome: cerchio interno = innerColor se definito, altrimenti borderColor
  if (style === 'skirt-chrome') return buildBossStyle(24, 8, 1, 75, innerColor || borderColor);

  // ── FALLBACK ───────────────────────────────────────────────────────────────
  const $knob = $('<div>').addClass(sizeClass).css({
    background: color, border: `${bw}px solid ${borderColor}`,
    '--indicator-color': indicatorColor
  });
  return { $knob, $wrap: $knob };
}
// ============================================================================


// Rotates a knob and keeps its drop shadow fixed (shadow offset is counter-rotated via CSS vars)
function setKnobRotation($knob, deg) {
  const rad = deg * Math.PI / 180;
  $knob.css({
    transform: `rotate(${deg}deg)`,
    "--knob-rs": Math.sin(rad).toFixed(4),
    "--knob-rc": Math.cos(rad).toFixed(4)
  });
}

// Control labels are matched case-insensitively ("Tone" == "TONE" == "tone").
function sameControlLabel(a, b) {
  return String(a).toLowerCase() === String(b).toLowerCase();
}

// Finds the key of `controlsMap` matching `label` (exact match wins, then case-insensitive).
// Returns undefined when there is none.
function findControlKey(controlsMap, label) {
  if (!controlsMap || label === undefined || label === null) return undefined;
  if (Object.prototype.hasOwnProperty.call(controlsMap, label)) return label;
  return Object.keys(controlsMap).find(k => sameControlLabel(k, label));
}

// Finds the option of `values` matching `value` (exact match wins, then case-insensitive).
// Returns the option as written in `values`, or undefined when there is none.
function matchControlValue(values, value) {
  if (!Array.isArray(values) || value === undefined || value === null) return undefined;
  if (values.includes(value)) return value;
  const v = String(value).toLowerCase();
  return values.find(o => String(o).toLowerCase() === v);
}

// Default value of a knob: the one in the catalog entry (if valid for this control), else the current one
function getKnobDefaultValue(catalogPedal, control) {
  for (const row of (catalogPedal && catalogPedal.controls) || []) {
    for (const c of (row && row.row) || []) {
      if (!sameControlLabel(c.label, control.label) || c.value === undefined) continue;
      if (Array.isArray(control.values)) {
        const match = matchControlValue(control.values, c.value);
        if (match === undefined) continue;
        return match;
      }
      return c.value;
    }
  }
  return control.value;
}

// ============================================================================
//  KNOB INTERACTION  (drag + physics)
//   - drag vertically to change the value; the further the pointer is moved away
//     horizontally from the knob, the finer the adjustment
//   - discrete knobs (control.values) snap to detents with a springy easing
//   - double click / double tap resets the knob to its default value
//  hooks: { onValueChange(), showTip(boolean) }
// ============================================================================
function attachKnobInteraction($knob, control, defaultValue, hooks) {
  const discrete = Array.isArray(control.values);
  const min = discrete ? 0 : (control.min ?? 0);
  const max = discrete ? control.values.length - 1 : (control.max ?? 100);
  const range = max - min;
  const scale = range || 1;   // for thresholds (avoids a zero threshold on single-value knobs)

  const UNITS_PER_PX   = discrete ? 1 / 5 : 1 / 10;  // same sensitivity as before
  const FINE_DEADZONE  = 24;    // px of horizontal travel (beyond the knob radius) before fine mode kicks in
  const FINE_FALLOFF   = 60;    // px of extra horizontal travel that halve the speed
  const FINE_MIN       = 0.08;  // slowest drag speed factor
  const SPRING_K       = 200;   // reset spring
  const SPRING_C       = 2 * Math.sqrt(SPRING_K) * 0.9;
  const DETENT_K       = 420;   // detent snap spring (underdamped => small overshoot)
  const DETENT_C       = 2 * Math.sqrt(DETENT_K) * 0.55;
  const DOUBLE_TAP_MS  = 320;
  const TAP_SLOP_PX    = 4;
  const reduceMotion   = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const clamp = p => Math.min(Math.max(p, min), max);
  const valueToPos = v => discrete ? Math.max(control.values.indexOf(v), 0) : (parseFloat(v) || 0);
  const posToValue = p => discrete ? control.values[Math.round(clamp(p))] : parseFloat(clamp(p).toFixed(1));

  // Linear angle mapping, computed from the position (not from the value: with a full-turn knob the
  // last value can equal the first one, and indexOf() would give both the same angle)
  const posControl = { span: control.span, min, max };
  const rotMin = getRotationFromValue(posControl, min);
  const rotMax = getRotationFromValue(posControl, max);
  const degPerUnit = range ? (rotMax - rotMin) / range : 0;
  const rotationAt = p => rotMin + (p - min) * degPerUnit;

  let raw = clamp(valueToPos(control.value)); // continuous position, in value units
  let committedRaw = raw;                     // last position written to control.value
  let vel = 0;                                // units/s (only used by the reset spring)
  let ang = rotationAt(raw), angVel = 0;      // displayed angle (discrete knobs spring towards the detent)
  let dragging = false, springTarget = null, rafId = null, lastFrame = 0;
  let lastTapTime = 0, lastTapX = 0, lastTapY = 0;

  function commit() {
    if (raw === committedRaw) return;   // nothing moved (e.g. a plain tap)
    committedRaw = raw;
    const v = posToValue(raw);
    if (v === control.value) return;
    control.value = v;
    $knob.data("control-value", v);
    $knob.data("rotation", rotationAt(discrete ? Math.round(clamp(raw)) : valueToPos(v)));
    hooks.onValueChange();
  }

  function stepPhysics(dt) {
    if (springTarget === null) return;
    vel += (-SPRING_K * (raw - springTarget) - SPRING_C * vel) * dt;
    raw += vel * dt;
    if (Math.abs(raw - springTarget) < scale * 0.0005 && Math.abs(vel) < scale * 0.005) {
      raw = springTarget; vel = 0; springTarget = null;
    }
  }

  function stepAngle(dt) {
    const target = rotationAt(discrete ? Math.round(clamp(raw)) : clamp(raw));
    if (!discrete || reduceMotion) { ang = target; angVel = 0; return true; }
    angVel += (-DETENT_K * (ang - target) - DETENT_C * angVel) * dt;
    ang += angVel * dt;
    if (Math.abs(ang - target) < 0.05 && Math.abs(angVel) < 0.5) { ang = target; angVel = 0; return true; }
    return false;
  }

  function frame(t) {
    rafId = null;
    const total = Math.min((t - lastFrame) / 1000, 1 / 30);
    lastFrame = t;
    const n = Math.max(1, Math.ceil(total / (1 / 120)));
    let angleSettled = true;
    for (let i = 0; i < n; i++) {
      if (!dragging) stepPhysics(total / n);
      angleSettled = stepAngle(total / n);
    }
    commit();
    setKnobRotation($knob, ang);
    const idle = !dragging && springTarget === null && vel === 0 && angleSettled;
    if (idle) hooks.showTip(false);
    else start();
  }

  function start() {
    if (rafId === null) {
      if (!dragging && springTarget === null && vel === 0) lastFrame = performance.now();
      rafId = requestAnimationFrame(frame);
    }
  }

  function startDrag(e) {
    e.preventDefault();
    const isTouch = e.type.startsWith("touch");
    const point = ev => (isTouch ? ev.touches[0] : ev);
    const p0 = point(e);
    const rect = $knob[0].getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const deadzone = rect.width / 2 + FINE_DEADZONE;
    const downX = p0.clientX, downY = p0.clientY;
    let prevY = p0.clientY, moved = false;

    dragging = true; springTarget = null; vel = 0;
    $knob.addClass("knob-active");
    lastFrame = performance.now();
    start();

    function onMove(e2) {
      const p = point(e2);
      if (!moved && Math.hypot(p.clientX - downX, p.clientY - downY) < TAP_SLOP_PX) return;
      moved = true;
      hooks.showTip(true);

      const away = Math.max(0, Math.abs(p.clientX - centerX) - deadzone);
      const factor = Math.max(FINE_MIN, 1 / (1 + away / FINE_FALLOFF));
      raw = clamp(raw + (prevY - p.clientY) * UNITS_PER_PX * factor);
      prevY = p.clientY;
    }

    function endDrag(e2) {
      $(document).off("mousemove.knob touchmove.knob", onMove);
      $(document).off("mouseup.knob touchend.knob touchcancel.knob", endDrag);
      dragging = false;
      $knob.removeClass("knob-active");

      const now = performance.now();
      if (!moved) {
        // tap: second tap on the same spot within the interval => reset to default
        if (e2.type !== "touchcancel" && now - lastTapTime < DOUBLE_TAP_MS &&
            Math.hypot(downX - lastTapX, downY - lastTapY) < 24) {
          lastTapTime = 0;
          springTarget = clamp(valueToPos(defaultValue));
          hooks.showTip(true);
        } else {
          lastTapTime = now; lastTapX = downX; lastTapY = downY;
        }
      } else if (discrete) {
        raw = Math.round(raw);   // snap to the detent (the angle eases into it)
      }
      start();
    }

    $(document).on("mousemove.knob touchmove.knob", onMove);
    $(document).on("mouseup.knob touchend.knob touchcancel.knob", endDrag);
  }

  $knob.on("mousedown touchstart", startDrag);
}

// Utility function to slugify pedal names for URL generation
function slugify(text) {

  // Normalizzazione unicode (é -> e)
  text = text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");

  // lowercase
  text = text.toLowerCase();

  // converte + in -plus prima di rimuovere i caratteri speciali
  text = text.replace(/\+/g, "-plus");

  // rimuove caratteri non alfanumerici (tranne spazio e -)
  text = text.replace(/[^a-z0-9\s-]/g, "");

  // spazi multipli -> singolo
  text = text.replace(/\s+/g, " ").trim();

  // spazi -> -
  text = text.replace(/ /g, "-");

  // collassa trattini multipli
  text = text.replace(/-+/g, "-");

  // rimuove trattini iniziali/finali
  text = text.replace(/^-+|-+$/g, "");

  return text;
}


// Function to render pedal controls dynamically --------------------------------------
function renderPedalControls(pedal, $pedalDiv) {

  $pedalDiv.removeData("subplexInvalidated"); // flag reset for SubPlex invalidation

  if (!pedal.controls || !Array.isArray(pedal.controls)) return; // metadata only protection

  // Pristine catalog entry of this gear: source of the knobs' default values (double-tap reset)
  const pedalCatalogId = pedal._id || pedal.id;
  const catalogList = Array.isArray(window.catalog) ? window.catalog : (typeof catalogData !== 'undefined' && Array.isArray(catalogData) ? catalogData : []);
  const catalogPedal = (window.catalogMap && pedalCatalogId && window.catalogMap[pedalCatalogId])
    || catalogList.find(p => p && (p._id === pedalCatalogId || p.id === pedalCatalogId))
    || pedal;

  const editMode = window.isEditMode;

  pedal.controls.forEach(controlRow => {
    const $row = $("<div>").addClass("row");

    if (pedal.type === "head") { $row.addClass("lowest-row"); }
    if (pedal.type === "pedal-inverted") { $row.addClass("lower-row"); }

    controlRow.row.forEach(control => {
      // Discrete knobs / dropdowns: option values are case-insensitive ("Hi" == "HI"),
      // so snap a differently-cased value to the option as defined on the gear.
      if (Array.isArray(control.values)) {
        const match = matchControlValue(control.values, control.value);
        if (match !== undefined) control.value = match;
      }

      // Knobs ======================================================================
      if (["knob", "smallknob", "largeknob", "largerknob", "xlargeknob"].includes(control.type)) {
        const isSmall  = control.type === "smallknob";
        const isLarge  = control.type === "largeknob";
        const isLarger = control.type === "largerknob";
        const isXLarge = control.type === "xlargeknob";
        const knobColor = control["knob-color"] ?? pedal["knobs-color"];
        const knobBorder = control["knob-border"] ?? pedal["knobs-border"];
        const knobIndicator = control["knob-indicator"] ?? pedal["knobs-indicator"];
        const knobInner = control["knob-inner-color"] ?? pedal["knobs-inner-color"] ?? null;
        const knobStyle = control["knob-style"] ?? pedal["knobs-style"] ?? "plain";
        const labelColor = control["knob-label-color"] ?? pedal["font-color"];
        const labelBackground = control["knob-label-background"] ?? null;
        const isThick = control.border === "thick";

        // Initial rotation is needed by some SVG styles (boss, mxr) for teeth alignment
        const initialRotation = getRotationFromValue(control, control.value);

        // Build the knob element via SVG builder (falls back to plain CSS div when style="plain")
        const { $knob: knob, $wrap: knobWrap } = buildKnobSVG(
          knobStyle, knobColor, knobBorder, knobIndicator, control.type, initialRotation, knobInner
        );

        // Apply thick border override for plain style (SVG styles manage their own border)
        if (knobStyle === "plain" && isThick) {
          knob.toggleClass("thick", true).css("border-width", "10px");
        }

        knob.attr("data-control-label", control.label);

        let $tooltip = null;
        let $tooltipText = null;

        // if (!editMode) { // Only create tooltip if not in edit mode
          $tooltip = $("<div>")
            .addClass("bx--tooltip bx--tooltip--top")
            .attr("data-tooltip", "")
            .css({
              display: "none",
              position: "absolute",
              top: "38px",
              left: "50%",
              transform: "translateX(-50%)"
            });
          const $caret = $("<span>").addClass("bx--tooltip__caret");
          $tooltipText = $("<span>").addClass("bx--tooltip__label").text(control.value);
          $tooltip.append($caret, $tooltipText);
        // }

        const rotation = initialRotation;
        knob.data("rotation", rotation);
        knob.data("control-value", control.value);
        setKnobRotation(knob, rotation);

        let $valueLabel = null;

        if (control.values && Array.isArray(control.values)) {
          if (control.labelPos === "inverted") {
            if (control.border === "thick") {
              $valueLabel = $("<div>")
                .addClass("knob-value-label")
                .text(control.value)
                .css({
                  textAlign: "center",
                  marginTop: isSmall ? "-76px" : isLarge ? "-108px" : isLarger ? "-120px" : isXLarge ? "-132px" : "-89px",
                });
            } else if (control.border !== "thick") {
              $valueLabel = $("<div>")
                .addClass("knob-value-label")
                .text(control.value)
                .css({
                  textAlign: "center",
                  marginTop: isSmall ? "-67px" : isLarge ? "-93px" : isLarger ? "-105px" : isXLarge ? "-116px" : "-76px",
                });
            }
          } else {
            if (control.border === "thick") {
              $valueLabel = $("<div>")
                .addClass("knob-value-label")
                .text(control.value)
                .css({
                  textAlign: "center",
                  marginTop: isSmall ? "-12px" : isLarge ? "13px" : isLarger ? "25px" : isXLarge ? "37px" : "2px",
                });
            } else {
              $valueLabel = $("<div>")
                .addClass("knob-value-label")
                .text(control.value)
                .css({
                  textAlign: "center",
                  marginTop: isSmall ? "-28px" : isLarge ? "0px" : isLarger ? "11px" : isXLarge ? "22px" : "-13px",
                });
            }
          }
        }

        // Drag / physics / double-tap reset (see attachKnobInteraction)
        attachKnobInteraction(knob, control, getKnobDefaultValue(catalogPedal, control), {
          onValueChange() {
            if (!$pedalDiv.data("subplexInvalidated")) {
              $pedalDiv.data("subplexInvalidated", true);
              invalidateSubplex($pedalDiv); // mark SubPlex as changed
            }
            if ($valueLabel) $valueLabel.text(control.value);
            if ($tooltipText) $tooltipText.text(control.value);
          },
          showTip(show) {
            if ($tooltip) show ? $tooltip.show() : $tooltip.hide();
          }
        });

        let $label;

        if (control.position === "under-top" && control.type === "smallknob") {
          $label = $("<div>").css({
            position: "absolute",
            "margin-left": "4px",
            "margin-top": "45px",
            transform: "translateY(-50%)",
            "white-space": "nowrap",
            "font-size": "10px"
          }).text(control.label);
        } else {
          $label = $("<div>").addClass("label-top").text(control.label);
        }

        if (labelColor) { $label.css("color", labelColor); }
        if (labelBackground) {
          $label.css("padding", "0px 4px");
          $label.css("border-radius", "3px");
          $label.css("background-color", labelBackground);
        }

        // Knob label positioning
        const $container = $("<div>")
          .addClass("knob-container")
          .css({
            position: "relative"
          })
          .append(knobWrap);

        // if (!editMode && $tooltip) { $container.append($tooltip); }
        if ($tooltip) { $container.append($tooltip); }

        let $knobWrapper = $("<div>")
          .addClass("knob-wrapper") // add clas to handle css
          .css({
            display: "flex",
            flexDirection: "column",
            alignItems: "center"
          });

        let labelMarginTop

        // Manage label positioning ---------------
        if (control.labelPos === "inverted") {
          // Set different margin for different knob sizes and presence of thick border
          if (control.border === "thick") {
            labelMarginTop = isSmall ? "1px" : isLarge ? "28px" : isLarger ? "40px" : isXLarge ? "52px" : "15px";
          } else {
            labelMarginTop = isSmall ? "-13px" : isLarge ? "12px" : isLarger ? "24px" : isXLarge ? "36px" : "0px";
          }
          $label.css("margin-top", labelMarginTop)
          $knobWrapper.addClass("label-under"); 
          $knobWrapper.append($container, $label); 
        } else {
          $knobWrapper.addClass("label-over"); 
          $knobWrapper.append($label, $container); 
        }

        if ($valueLabel) $knobWrapper.append($valueLabel);
        // -----------------------------------------

        if (typeof control.position === "string") {
          const pos = control.position;

          // Centerd standard wrapper
          function makeWrapper(marginTop) {
            return $("<div>").css({
              "margin-top": marginTop,
              "display": "flex",
              "flex-direction": "column",
              "align-items": "center"
            });
          }

          // Special wrapper for under-knob
          function makeWrapperUnderTop(marginTop) {
            return $("<div>").css({
              "margin-top": marginTop,
              "display": "flex",
              "flex-direction": "column"
            });
          }


          // Under-top logic
          if (pos.includes("under-top") && $row.children().length > 0) {
            const $prev = $row.children().last();
            $prev.append(makeWrapperUnderTop("-53px").append($label, $container));
            return;
          }

          // Align-top logic ----------------
          if (pos.includes("align-top-clearest") && $row.children().length > 0) {
            const $prev = $row.children().last();
            $prev.append(makeWrapper("15px").append($label, $container));
            return;
          }

          if (pos.includes("align-top-clearer") && $row.children().length > 0) {
            const $prev = $row.children().last();
            $prev.append(makeWrapper("0px").append($label, $container));
            return;
          }

          if (pos.includes("align-top-clear") && $row.children().length > 0) {
            const $prev = $row.children().last();
            $prev.append(makeWrapper("-14px").append($label, $container));
            return;
          }

          if (pos.includes("align-top") && $row.children().length > 0) {
            const $prev = $row.children().last();
            $prev.append(makeWrapper("-23px").append($label, $container));
            return;
          }
          // ---------------------------------

          // Vertical adjustments
          if (pos.includes("highest")) {        $knobWrapper.css("margin-top", "-25px");
          } else if (pos.includes("higher")) {  $knobWrapper.css("margin-top", "-10px");
          } else if (pos.includes("high")) {    $knobWrapper.css("margin-top", "-3px");
          } else if (pos.includes("lowest")) {  $knobWrapper.css("margin-top", "45px");
          } else if (pos.includes("lower")) {   $knobWrapper.css("margin-top", "25px");
          } else if (pos.includes("low")) {     $knobWrapper.css("margin-top", "9px");
          }

          // Margin-right
          const rightMatch = pos.match(/margin-right:\s*(\d+)px/);
          if (rightMatch) { $knobWrapper.css("margin-right", rightMatch[1] + "px"); }

          // Margin-left
          const leftMatch = pos.match(/margin-left:\s*(\d+)px/);
          if (leftMatch) { $knobWrapper.css("margin-left", leftMatch[1] + "px"); }

          $row.append($knobWrapper);

        } else {
          $row.append($knobWrapper);
        }

      }
      // ============================================================================

      // LEDs =======================================================================
      if (control.type === "led") {
        const colors = Array.isArray(control.colors) ? control.colors : ["#000000"];
        const numColors = colors.length;
        let currentIndex = typeof control.value === "number" ? control.value : 0;

        const $label = $("<div>").addClass("label-top");

        if (control.showlabel === "yes") { $label.text(control.label) }

        const led = $("<div>")
          .addClass("led")
          .attr("data-control-label", control.label)
          .css("cursor", "pointer");

        const setColor = (index) => {
          const color = colors[index] || "#000000";
          led.css("background-color", color);
          led.css("box-shadow", color === "#000000" ?
            "0 0 0 1px rgba(255, 255, 255, 0.55), 0 0 0 2px rgba(0, 0, 0, 0.7), inset -2px -2px 3px rgba(255, 255, 255, 0.5), inset 1px 1px 2px rgba(0, 0, 0, 0.6)" :
            `0 0 0 1px rgba(255, 255, 255, 0.6), 0 0 12px 4px ${color}, 0 0 20px 6px ${color}`);
          control.value = index; // update value in control object
          led.data("colorIndex", index);
          if (!$pedalDiv.data("subplexInvalidated")) {
            $pedalDiv.data("subplexInvalidated", true);
            invalidateSubplex($pedalDiv); // mark SubPlex as changed
          }
        };

        setColor(currentIndex);

        led.on("click", function () {
          let index = (led.data("colorIndex") + 1) % numColors;
          setColor(index);
        });

        const $ledContainer = $("<div>").append($label, led);

        if (control.position === "under-top" && $row.children().length > 0) {
          const $prev = $row.children().last();
          $prev.append($("<div>").css("margin-top", "0px").append($label, led));
        } else if (control.position === "align-top" && $row.children().length > 0) {
          const $prev = $row.children().last();
          $prev.append($("<div>").css("margin-top", "8px").append($label, led));
        } else if (control.position === "xlow") {
          $ledContainer.css("margin-top", "50px");
          $row.append($ledContainer);
        } else if (control.position === "lowest") {
          $ledContainer.css("margin-top", "40px");
          $row.append($ledContainer);
        } else if (control.position === "lower") {
          $ledContainer.css("margin-top", "25px");
          $row.append($ledContainer);
        } else if (control.position === "low") {
          $ledContainer.css("margin-top", "10px");
          $row.append($ledContainer);
        } else if (control.position === "high") {
          $ledContainer.css("margin-top", "-15px");
          $row.append($ledContainer);
        } else if (control.position === "higher") {
          $ledContainer.css("margin-top", "-25px");
          $row.append($ledContainer);
        } else if (control.position === "highest") {
          $ledContainer.css("margin-top", "-30px");
          $row.append($ledContainer);
        } else if (control.position === "right") {
          $ledContainer.css({
            "right": "12px",
            position: "absolute"
          });
          $row.append($ledContainer);
        } else if (typeof control.position === "string" && control.position.startsWith("margin-right:")) {
          // Extract the pixel value
          const match = control.position.match(/margin-right:\s*(-?\d+)px/);
          if (match) {
            const px = match[1] + "px";
            $ledContainer.css("margin-right", px);
          }
          $row.append($ledContainer);
        } else if (typeof control.position === "string" && control.position.startsWith("margin-left:")) {
          // Extract the pixel value
          const match = control.position.match(/margin-left:\s*(-?\d+)px/);
          if (match) {
            const px = match[1] + "px";
            $ledContainer.css("margin-left", px);
          }
          $row.append($ledContainer);

        } else {
          $row.append($ledContainer);
        }
      }

      // ============================================================================

      // Sliders ====================================================================
      if (control.type === "slider") {
        const $label = $("<div>").text(control.label).addClass("slider-label");

        const $slider = $("<input type='range'>")
          .attr({
            min: control.min,
            max: control.max,
            value: control.value,
            step: (control.step ?? 1) / 2, // 2x denser
            "data-control-label": control.label
          })
          .on("input", function () {
            control.value = parseFloat($(this).val());
            if (!$pedalDiv.data("subplexInvalidated")) {
              $pedalDiv.data("subplexInvalidated", true);
              invalidateSubplex($pedalDiv); // mark SubPlex as changed
            }
            // if (!editMode && $tooltipText) {
            if ($tooltipText) {
              $tooltipText.text(control.value);
              $tooltip.show();
            }
          });

        let $tooltip = null;
        let $tooltipText = null;

        // Only show tooltip if not in edit mode
        // if (!editMode) {
          $tooltip = $("<div>")
            .addClass("bx--tooltip bx--tooltip--bottom") // caret on bottom
            .css({
              display: "none",
              position: "absolute",
              bottom: "-45px", // below slider
              left: "50%",
              transform: "translateX(-50%)"
            });

          const $caret = $("<span>").addClass("bx--tooltip__caret");
          $tooltipText = $("<span>").addClass("bx--tooltip__label").text(control.value);
          $tooltip.append($caret, $tooltipText);
        // }

        let $sliderWrapper;
        if (control.orientation === "vertical") {
          $slider.addClass("vertical");
          $sliderWrapper = $("<div>")
            .addClass("slider-wrapper-vertical")
            .css({
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              margin: "0 -12px",
              position: "relative"
            })
            .append($label, $slider);
        } else if (control.orientation === "vertical small") {
          $slider.addClass("verticalsmall");
          $sliderWrapper = $("<div>")
            .addClass("slider-wrapper-vertical")
            .css({
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              margin: "0 -12px",
              position: "relative"
            })
            .append($label, $slider);
        } else {
          $slider.addClass("horizontal");
          $sliderWrapper = $("<div>")
            .addClass("slider-wrapper-horizontal")
            .css({
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              marginBottom: "10px",
              width: "100%",
              position: "relative"
            })
            .append($label, $slider);
        }

        // Attach tooltip if not in edit mode
        // if (!editMode && $tooltip) {
        if ($tooltip) {
          $sliderWrapper.append($tooltip);
          $slider.on("mousedown touchstart", () => $tooltip.show());
          $(document).on("mouseup touchend", () => $tooltip.hide());
        }

        $row.append($sliderWrapper);
      }

      // ============================================================================

      // LCDs =======================================================================
      if (control.type === "lcd") {
        const $label = $("<div>").addClass("label-top");

        const textColor = control["text-color"] || "#fc0000";
        const screenColor = control["screen-color"] || "#111";

        const $lcd = $("<input type='text'>")
          .val(control.value)
          .attr("data-control-label", control.label)
          .css({
            width: `${control.width * 6}px`,
            height: `${control.height * 6}px`,
            fontFamily: "monospace",
            fontSize: "17px",
            textAlign: "center",
            backgroundColor: screenColor,
            color: textColor,
            border: "2px solid #333",
            borderRadius: "4px",
            padding: "2px",
            position: "relative",
            top: "15px"
          });

        if (control.shape === "round") {
          $lcd.css("border-radius", "50%");
          $lcd.css("font-size", "12px");
          $lcd.css("width", `${control.width * 6}px`);
          $lcd.css("height", `${control.width * 6}px`);
        }

        $lcd.on("input", function () {
          control.value = $(this).val();
          if (!$pedalDiv.data("subplexInvalidated")) {
            $pedalDiv.data("subplexInvalidated", true);
            invalidateSubplex($pedalDiv); // mark SubPlex as changed
          }
        });

        const $wrapper = $("<div>").addClass("lcd-wrapper").append($label, $lcd);

        if (control.position === "higher") {
          $lcd.css("margin-top", "-30px");
          $row.append($wrapper);
        } else if (control.position === "high") {
          $lcd.css("margin-top", "-15px");
          $row.append($wrapper);
        } else if (control.position === "lower") {
          $lcd.css("margin-top", "10px");
          $row.append($wrapper);
        } else {
          $row.append($wrapper);
        }


      }

      // ============================================================================

      // Multi Selects ==============================================================
      if (control.type === "multi") {
        const $label = $("<div>").addClass("label-top");
        if (control.showlabel !== "no") {
          $label.text(control.label)
        }
        const $select = $("<select>").attr("data-control-label", control.label);
        control.values.forEach(val => {
          const $option = $("<option>").val(val).text(val);
          if (val === control.value) $option.attr("selected", true);
          $select.append($option);
        });

        const $wrapper = $("<div>").append($label, $select);

        if (control.position === "left") {
          $wrapper.addClass("align-left");
        } else if (control.position === "right") {
          $wrapper.addClass("align-right");
        } else if (control.position === "lower") {
          $wrapper.addClass("align-bottom");
        } else if (control.position === "higher") {
          $wrapper.addClass("align-top");
        } else if (control.position === "higher+") {
          $wrapper.addClass("align-top-er");
        } else if (control.position === "highest") {
          $wrapper.addClass("align-top-est");
        } else if (typeof control.position === "string" && control.position.startsWith("margin-right:")) {
            const match = control.position.match(/margin-right:\s*(\d+)px/);
            if (match) {
                const px = match[1] + "px";
                $wrapper.css("margin-right", px);
            }
        } else if (typeof control.position === "string" && control.position.startsWith("margin-left:")) {
            const match = control.position.match(/margin-left:\s*(\d+)px/);
            if (match) {
                const px = match[1] + "px";
                $wrapper.css("margin-left", px);
            }
        }
        else if (control.position === "align-top" && $row.children().length > 0) {
          const $prev = $row.children().last();
          $prev.append($("<div>").css("margin-top", "8px").append($label, $select));
        }

        $row.append($wrapper);

        $select.on("change", function () {
          control.value = $(this).val();
          if (!$pedalDiv.data("subplexInvalidated")) {
            $pedalDiv.data("subplexInvalidated", true);
            invalidateSubplex($pedalDiv); // mark SubPlex as changed
          }
        });

      }

    });

    $pedalDiv.append($row);

    // Adjust gap if only 3 smallknobs and no other controls
    const $allSmallKnobs = $row.find(".smallknob");
    const $allControls = $row.find("> div"); // direct children of the row

    if ($allSmallKnobs.length === 3 && $allControls.length === 3) {
      $row.css("gap", "0px");
    }

  });
}
// -------------------------------------------------------------------



// The _id ("Brand-Name") is internal and must never be shown: UI text uses gearName / brand.
// gearShortName: the model name only (brand is shown separately). gearLabel: "Brand Name" for lists/dialogs.
// Both fall back to the raw id for gears that have no gearName yet (e.g. templates).
function gearShortName(pedal) {
  if (!pedal) return '';
  return (pedal.gearName && String(pedal.gearName).trim()) || pedal._id || pedal.id || '';
}
function gearLabel(pedal) {
  if (!pedal) return '';
  const n = pedal.gearName && String(pedal.gearName).trim();
  if (!n) return pedal._id || pedal.id || '';
  const b = pedal.brand && String(pedal.brand).trim();
  return b ? b + ' ' + n : n;
}

// Render a gear in catalog and editor -------------------------------
function renderPedal(pedal, userRole, pedalboardPage = false) {

  const pedalId = pedal._id || pedal.id;
  const encodedPedalId = encodeURIComponent(pedalId);

  const pedalName = pedal.name || pedal.id;
  const insideColorRaw = pedal["inside-color"] || "";
  let inside = "";
  let colorOnly = insideColorRaw;

  // Detect if inside-color is an image
  const isImage = /^https?:\/\/|^data:image\/|^images\/|\.png$|\.jpg$|\.jpeg$|\.gif$/i.test(insideColorRaw);
  if (isImage) {
    inside = "full";
  } else {
    const match = insideColorRaw.match(/(#(?:[0-9a-fA-F]{3,6}))(?:\s+(.+))?/);
    if (match) {
      colorOnly = match[1];
      inside = match[2] || "";
    }
  }

  // Base CSS
  const baseCss = {
    border: `5px solid ${pedal["color"]}`,
    borderRadius: '10px',
    color: pedal["font-color"],
    width: getPedalWidth(pedal.width),
    height: getPedalHeight(pedal.height),
    marginBottom: '10px',
    display: 'inline-block',
    ...(pedal["inside-border"] && {
      boxShadow: `inset 0 0 0 3px ${pedal["inside-border"]}`
    }),
    ...(isImage ? {
      // backgroundImage: `url("/${insideColorRaw}")`,
      backgroundImage: `url("${resolveImageUrl(insideColorRaw)}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center'
    } : {
      background: colorOnly
    })
  };

  let $pedalDiv;

  // Different rendering per pedal type
  switch (pedal.type) {
    case "pedal":
    case "expression":
    case "combo":
    case "head":
    case "pedal-inverted":
    case "round":
      $pedalDiv = $("<div>")
        .addClass("pedal-catalog")
        .css(getPedalTypeCss(pedal, baseCss, inside))
        .attr("data-pedal-name", pedalName)
        .attr("data-pedal-id", pedalId)
        .attr("data-published", (pedal.published || "draft").toLowerCase())
        .attr("data-author", pedal.author || "");
      break;
  }

  // const cleanName = sanitizeHtml(pedal.name);
  const cleanName = sanitizePedalHTML(pedal.name);

  // Head and inverted pedals → add name/logo
  if ((pedal.type === "head") || (pedal.type === "pedal-inverted")) {
    const $nameDiv = $("<div>").addClass("head-name").html(cleanName).attr("style", safeLogoStyle(pedal.logo) || "");
    $pedalDiv.append($nameDiv);
  }

  // Render pedal controls
  renderPedalControls(pedal, $pedalDiv);

  // Link SubPlex controls to invalidation function
  $pedalDiv.find('.knob, select, .led, input[type="range"], input[type="text"]')
    .on('change input click', function () {
      onPedalControlChange($pedalDiv);
    });

  // Add name/logo for others
  if (["pedal", "combo", "round", "expression"].includes(pedal.type)) {
    const $nameDiv = $("<div>").addClass("pedal-name").html(cleanName).attr("style", safeLogoStyle(pedal.logo) || "");
    $pedalDiv.append($nameDiv);
  }

  // Author and verified badge in catalog page ==========
  if (pedalboardPage === false && pedal.author && pedal.authorId) {

    const ADMIN_AUTHOR_ID = 'user_admin';
    const isAdminUser = userRole === 'admin';
    const authorIsAdmin = pedal.authorId === ADMIN_AUTHOR_ID;

    // Verified badge
    let $verifiedBadge = null;
    if (pedal.verified == "true") {
      $verifiedBadge = $(`
        <span class="verified-badge">
          <svg viewBox="0 0 24 24" class="verified-icon">
            <path d="M12 1.5 L3 6 V12 C3 17 7 21 12 22.5 C17 21 21 17 21 12 V6 L12 1.5 Z"></path>
            <text x="12" y="15" text-anchor="middle" font-size="10" fill="white" font-weight="bold">V</text>
          </svg>
        </span>
      `);
    }

    // Unverified flag: community gear not yet checked by the admin
    const isUnverifiedGear = (pedal.published || '').toLowerCase() === 'unverified';
    const $unverifiedBadge = isUnverifiedGear ? unverifiedBadge('verified-badge unverified-badge') : null;

    let showAuthor = false;

    if (isAdminUser) { showAuthor = true;
    } else if (!authorIsAdmin) { showAuthor = true;
    }

    // Create container
    if ($verifiedBadge || $unverifiedBadge || showAuthor) {

      const $authorDiv = $("<div>").addClass("pedal-author");

      // Badge positioning before text
      if ($verifiedBadge) {
        $authorDiv.append($verifiedBadge);
      }
      if ($unverifiedBadge) {
        $authorDiv.append($unverifiedBadge);
      }

      // Show author conditionally
      if (showAuthor) {
        let authorText = `By: ${pedal.author}`;
        const published = (pedal.published || '').toLowerCase();
        const showPublishedStatuses = ['draft', 'private', 'reviewing', 'template', 'unverified'];

        if (showPublishedStatuses.indexOf(published) !== -1) { authorText += `, ${published}`; }

        const $authorText = $("<span>").text(authorText);
        $authorDiv.append($authorText);
      }


      $pedalDiv.prepend($authorDiv);
    }
  }

  // Add edit button if admin OR current user is the author OR is a template
  if (window.currentUser) {
    const isAdmin = userRole === 'admin';
    const isAuthor = window.currentUser.username === pedal.author;
    const isTemplate = (pedal.published || '').toLowerCase() === 'template';

    // Show these only if not in pedalboard page
    if (pedalboardPage == false) {
      if (isAdmin || isAuthor || isTemplate) {
        const $editBtn = $("<button>")
          .addClass("edit-btn showBoth")
          .attr("title", "Edit pedal JSON")
          .data("pedal", pedal)
          .html(`
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="16" height="16">
              <path d="M28.7 19.4l-2.1-.5a11.3 11.3 0 000-5.8l2.1-.5a1 1 0 00.7-1.2 13.4 13.4 0 00-1.7-4.2 1 1 0 00-1.4-.4l-2 1.2a11.3 11.3 0 00-5-2.9V2.3A1 1 0 0018 2h-4a1 1 0 00-1 1v2.2a11.3 11.3 0 00-5 2.9l-2-1.2a1 1 0 00-1.4.4 13.4 13.4 0 00-1.7 4.2 1 1 0 00.7 1.2l2.1.5a11.3 11.3 0 000 5.8l-2.1.5a1 1 0 00-.7 1.2 13.4 13.4 0 001.7 4.2 1 1 0 001.4.4l2-1.2a11.3 11.3 0 005 2.9v2.2a1 1 0 001 1h4a1 1 0 001-1v-2.2a11.3 11.3 0 005-2.9l2 1.2a1 1 0 001.4-.4 13.4 13.4 0 001.7-4.2 1 1 0 00-.7-1.2zM16 21a5 5 0 110-10 5 5 0 010 10z"/>
            </svg>
          `);
        $pedalDiv.append($editBtn);
      }
    }
  }

  // Share icon ===========
  if ((window.location.pathname.endsWith('/gears')) || (window.location.pathname.endsWith('/gears_lazy'))) {

    const slug = slugify(pedalId);
    const url = `/gear/${slug}`;

    const $shareIcon = $(`
    <a class="pedal-share-icon" href="${url}" title="Open Gear" aria-label="Open gear page">
      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 32 32" fill="currentColor">
      <path d="M26,28H6a2.0027,2.0027,0,0,1-2-2V6A2.0027,2.0027,0,0,1,6,4H16V6H6V26H26V16h2V26A2.0027,2.0027,0,0,1,26,28Z"></path><path d="M20 2 20 4 26.586 4 18 12.586 19.414 14 28 5.414 28 12 30 2 20 2z"></path>
      </svg>
    </a>
  `);

    $pedalDiv.append($shareIcon);

    $pedalDiv.css('position', 'relative');
    $shareIcon.css({
      position: 'absolute',
      bottom: '-22px',
      right: '0',
      cursor: 'pointer',
      opacity: 0,
      transition: 'opacity 0.2s ease'
    });

    $pedalDiv.hover(
      function () { $shareIcon.css('opacity', 1); },
      function () { $shareIcon.css('opacity', 0); }
    );

    $shareIcon.on('click', (e) => {
      e.stopPropagation();
    });
  }
  // ===========

  return $pedalDiv;
}
// ------------------------------------------------

// ==================== Static gear pages ====================
// json/mapping.json lists the gears that have a page in gear/ (pedalplex_id + pedalplex_url).
// The "Details" link is shown only when the gear has a pedalplex_url. If the file can't be
// loaded the link is shown anyway.
var _gearPagesPromise = null;
function getGearsWithPage() {
  if (!_gearPagesPromise) {
    _gearPagesPromise = fetch('/json/mapping.json')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (list) {
        if (!Array.isArray(list)) return null;
        const ids = new Set();
        list.forEach(function (p) { if (p.pedalplex_url) ids.add(p.pedalplex_id); });
        return ids;
      })
      .catch(function () { return null; });
  }
  return _gearPagesPromise;
}
// Hides $el now, then shows it only if the gear has a page.
function showIfGearPageExists($el, pedalId) {
  $el.css('display', 'none');
  getGearsWithPage().then(function (ids) {
    if (!ids || ids.has(pedalId)) $el.css('display', '');
  });
}

// ==================== Gear Catalog Card Wrapper ====================
// Wraps a renderPedal() result into the new .gear-card layout (thumb + meta).
// Used by gears.js / renderCatalogIncremental when on the gears page.
function wrapGearCard(pedal, $pedalDiv, userRole, options = {}) {

  const pedalId   = pedal._id || pedal.id;
  const slug      = (typeof slugify === 'function') ? slugify(pedalId) : encodeURIComponent(pedalId);
  const detailUrl = '/gear/' + slug;

  const hideDetails = !!options.hideDetails;
  const hideEdit    = !!options.hideEdit;

  const $card = $('<div>').addClass('gear-card');

  // ---- thumb: natural size, no zoom, no crop ----
  const $thumb       = $('<div>').addClass('gear-thumb');
  const $thumbHolder = $('<div>').addClass('gear-thumb-holder');
  $thumbHolder.append($pedalDiv);
  $thumb.append($thumbHolder);

  const published    = (pedal.published || 'draft').toLowerCase();
  const isAdminUser  = userRole === 'admin';
  const isGuest      = !window.currentUser || userRole === 'guest';
  const isAuthorUser = window.currentUser && window.currentUser.username === pedal.author;

  // ---- meta ----
  const $meta = $('<div>').addClass('gear-meta');

  // Brand sopra il nome, stampatello (come l'header delle pagine specifiche)
  const brand = pedal.brand || '';
  if (brand) {
    $meta.append($('<div>').addClass('gear-meta-brand').text(brand));
  }

  // Name (the internal id is never shown)
  $meta.append($('<div>').addClass('gear-meta-id').text(gearShortName(pedal)));

  // Category tags inline (below ID, instead of type text)
  const categories = (pedal.category || '').split('/').map(c => c.trim()).filter(Boolean);
  if (categories.length) {
    const $catRow = $('<div>').addClass('gear-meta-row gear-meta-cats');
    categories.forEach(function (c) {
      $catRow.append($('<span>').addClass('bx--tag bx--tag--teal bx--tag--sm').text(c));
    });
    $meta.append($catRow);
  }

  // ---- footer: status tag (left) + creator, details and actions (right) ----
  const $footer  = $('<div>').addClass('gear-footer');
  const $tagBar  = $('<div>').addClass('gear-tag-bar');
  const $actions = $('<div>').addClass('gear-actions');

  // Verified badge + author (right side, just before Details)
  const ADMIN_AUTHOR_ID = 'user_admin';
  const authorIsAdmin   = pedal.authorId === ADMIN_AUTHOR_ID;
  const showAuthor      = isAdminUser || !authorIsAdmin;

  const isUnverified = published === 'unverified';

  if (pedal.verified == 'true' || isUnverified || (showAuthor && pedal.author)) {
    const $row = $('<div>').addClass('gear-author-row');
    if (isUnverified) {
      $row.append(unverifiedBadge('gear-verified-badge gear-unverified-badge'));
    }
    if (pedal.verified == 'true') {
      const $vb = $('<span>').addClass('gear-verified-badge').html(
        '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
        '<path d="M12 1.5L3 6V12C3 17 7 21 12 22.5C17 21 21 17 21 12V6L12 1.5Z" fill="#24a148"/>' +
        '<path d="M8 12l3 3 5-5" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
        '</svg>'
      );
      $row.append($vb);
    }
    if (showAuthor && pedal.author) {
      $row.append(document.createTextNode('by ' + pedal.author));
    }
    $actions.append($row);
  }

  // Status tag — shown only to admin (all), or non-admin logged-in for own draft/reviewing
  const showStatus = (function () {
    if (isGuest) return false;
    if (isAdminUser) return true;
    if (isAuthorUser && (published === 'draft' || published === 'private' || published === 'reviewing')) return true;
    return false;
  })();

  if (showStatus) {
    const statusMap = {
      'public':    { color: 'bx--tag--green',  letter: 'P' },
      'draft':     { color: 'bx--tag--yellow', letter: 'D' },
      'private':   { color: 'bx--tag--purple', letter: 'Pv' },
      'unverified': { color: 'bx--tag--magenta', letter: 'U' },
      'reviewing': { color: 'bx--tag--red',    letter: 'R' },
      'template':  { color: 'bx--tag--blue',   letter: 'T' },
    };
    const s = statusMap[published] || { color: 'bx--tag--gray', letter: published[0].toUpperCase() };
    $tagBar.append($('<span>').addClass('bx--tag bx--tag--sm ' + s.color).text(s.letter));
    $footer.append($tagBar);
  }

  // Details link
  if (!hideDetails) {
    const $details = $('<a>').addClass('gear-details-link').attr({ href: detailUrl })
      .html('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 32 32" fill="currentColor"><path d="M26,28H6a2,2,0,0,1-2-2V6A2,2,0,0,1,6,4H16V6H6V26H26V16h2V26A2,2,0,0,1,26,28Z"/><path d="M20 2 20 4 26.586 4 18 12.586 19.414 14 28 5.414 28 12 30 2 20 2z"/></svg>Details');
    showIfGearPageExists($details, pedalId);
    $actions.append($details);
  }

  // Edit button (admin, or the author of the gear)
  if (!hideEdit && window.currentUser) {
    const canFullEdit = isAdminUser || isAuthorUser;

    if (canFullEdit) {
      const $editBtn = $('<button>')
        .addClass('bx--btn bx--btn--tertiary bx--btn--icon-only edit-btn showBoth')
        .attr('title', 'Edit gear')
        .attr('aria-label', 'Edit gear')
        .data('pedal', pedal)
        .html('<svg focusable="false" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" fill="currentColor" width="16" height="16" viewBox="0 0 32 32" aria-hidden="true" class="bx--btn__icon"><path d="M28.7 19.4l-2.1-.5a11.3 11.3 0 000-5.8l2.1-.5a1 1 0 00.7-1.2 13.4 13.4 0 00-1.7-4.2 1 1 0 00-1.4-.4l-2 1.2a11.3 11.3 0 00-5-2.9V2.3A1 1 0 0018 2h-4a1 1 0 00-1 1v2.2a11.3 11.3 0 00-5 2.9l-2-1.2a1 1 0 00-1.4.4 13.4 13.4 0 00-1.7 4.2 1 1 0 00.7 1.2l2.1.5a11.3 11.3 0 000 5.8l-2.1.5a1 1 0 00-.7 1.2 13.4 13.4 0 001.7 4.2 1 1 0 001.4.4l2-1.2a11.3 11.3 0 005 2.9v2.2a1 1 0 001 1h4a1 1 0 001-1v-2.2a11.3 11.3 0 005-2.9l2 1.2a1 1 0 001.4-.4 13.4 13.4 0 001.7-4.2 1 1 0 00-.7-1.2zM16 21a5 5 0 110-10 5 5 0 010 10z"/></svg>');
      $actions.append($editBtn);
    }
  }

  // Clone button: available to everyone (guests included) on every gear of the catalog
  if (!hideEdit) {
    const $cloneBtn = $('<button>')
      .addClass('bx--btn bx--btn--tertiary bx--btn--icon-only clone-btn showBoth')
      .attr({ type: 'button', title: 'Clone this gear', 'aria-label': 'Clone this gear' })
      .data('pedal', pedal)
      .html('<svg focusable="false" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" fill="currentColor" width="16" height="16" viewBox="0 0 32 32" aria-hidden="true" class="bx--btn__icon"><path d="M28,8h2V4a2,2,0,0,0-2-2H24V4h4Z"/><path d="M17 2H21V4H17z"/><path d="M28 11H30V15H28z"/><path d="M28,18v4H24V10a2,2,0,0,0-2-2H10V4h4V2H10A2,2,0,0,0,8,4V8H4a2,2,0,0,0-2,2V28a2,2,0,0,0,2,2H22a2,2,0,0,0,2-2V24h4a2,2,0,0,0,2-2V18ZM22,28H4V10H22Z"/></svg>');
    $actions.append($cloneBtn);
  }

  if ($actions.children().length > 0) $footer.append($actions);
  if ($footer.children().length > 0) $meta.append($footer);

  $card.append($thumb).append($meta);

  // Propagate the key data-attrs the rest of the JS relies on
  $card.attr('data-pedal-id',  pedalId);
  $card.attr('data-author',    pedal.author  || '');
  $card.attr('data-published', published);

  return $card;
}

window.wrapGearCard = wrapGearCard;

// Flag shown on "unverified" gears (created by guests / users, not yet checked by the admin).
// Same shield as the green "verified" one (checked by the brand), amber with a question mark.
function unverifiedBadge(wrapperClass) {
  return $('<span>')
    .addClass(wrapperClass)
    .attr({ title: 'Unverified gear: created by the community, not checked yet', 'aria-label': 'Unverified gear' })
    .html(
      '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<path d="M12 1.5L3 6V12C3 17 7 21 12 22.5C17 21 21 17 21 12V6L12 1.5Z" fill="#f1c21b"/>' +
      '<path d="M9.7 9.2C9.7 6.6 14.3 6.6 14.3 9.2C14.3 11.1 12 11.1 12 13.3" stroke="#161616" stroke-width="1.7" stroke-linecap="round"/>' +
      '<circle cx="12" cy="16.4" r="1.1" fill="#161616"/>' +
      '</svg>'
    );
}
window.unverifiedBadge = unverifiedBadge;


// Get all active gears controls to save the preset
function collectPedalControlValues(presetName = "Untitled Preset") {
  const pedals = [];

  $('[data-pedal-name]').each(function () {
    const pedalName = $(this).data('pedal-name');
    const pedalId = $(this).data('pedal-id');

    const $pedal = $(this);
    const controlsArray = [];
    let hasColoredLed = false;

    // --- Knobs ---
    $pedal.find('.knob, .smallknob, .largeknob, .largerknob, .xlargeknob').each(function () {
      const label = $(this).data('control-label');
      if (!label) return; // skip non-knob elements that happen to have these classes
      const $valueLabel = $(this).closest('.knob-wrapper').children('.knob-value-label');

      let value;
      if ($valueLabel.length && $valueLabel.text().trim() !== '') {
        value = $valueLabel.text().trim();
      } else {
        // Prefer the stored control value (set at render and updated on drag)
        const storedValue = $(this).data('control-value');
        if (storedValue !== undefined && storedValue !== null) {
          value = storedValue;
        } else {
          // Fallback: derive value from CSS transform matrix
          const transform = $(this).css('transform');
          let angle = 0;
          if (transform && transform !== 'none') {
            const match = transform.match(/matrix\((.+)\)/);
            if (match) {
              const parts = match[1].split(', ');
              const a = parseFloat(parts[0]);
              const b = parseFloat(parts[1]);
              angle = Math.atan2(b, a) * (180 / Math.PI);
            }
          } else {
            const style = $(this).attr('style');
            const rotMatch = style && style.match(/rotate\((-?[\d.]+)deg\)/);
            angle = rotMatch ? parseFloat(rotMatch[1]) : 0;
          }
          value = getValueFromRotation(angle);
        }
      }
      controlsArray.push({
        [label]: isNaN(value) ? value : parseFloat(value)
      });

    });

    // Dropdowns
    $pedal.find('select[data-control-label]').each(function () {
      const label = $(this).data('control-label');
      controlsArray.push({
        [label]: $(this).val()
      });
    });

    // Sliders
    $pedal.find('input[type="range"][data-control-label]').each(function () {
      const label = $(this).data('control-label');
      controlsArray.push({
        [label]: parseFloat($(this).val())
      });
    });

    // LCDs
    $pedal.find('input[type="text"][data-control-label]').each(function () {
      const label = $(this).data('control-label');
      controlsArray.push({
        [label]: $(this).val().trim()
      });
    });

    // LEDs
    $pedal.find('.led[data-control-label]').each(function () {
      const label = $(this).data('control-label');
      const bgColor = ($(this).css('background-color') || '').trim();
      const hexColor = normalizeHex(bgColor); // DOM color converted in HEX

      let matchedIndex = 0;
      let catalogColorUsed = '#000000';
      let foundControl = null;

      if (Array.isArray(window.catalog)) {

        const pedalData =
          window.catalog.find(p => p._id === pedalId) ||
          window.catalog.find(p => p.id === pedalId) ||
          window.catalog.find(p => p.name === pedalName);

        if (pedalData && Array.isArray(pedalData.controls)) {
          outerLoop: for (const rowWrapper of pedalData.controls) {
            if (!Array.isArray(rowWrapper.row)) continue;

            for (const control of rowWrapper.row) {
              // String() on both sides: jQuery .data() turns a label like "1" into the number 1
              if (sameControlLabel(control.label, label) && Array.isArray(control.colors)) {
                foundControl = control;
                const catalogColors = control.colors.map(c => normalizeHex(c));

                let foundIndex = catalogColors.indexOf(hexColor);

                if (foundIndex === -1) {
                  const targetRgb = hexToRgb(hexColor);
                  if (targetRgb) {
                    let bestIdx = -1;
                    let bestDist = Infinity;
                    for (let i = 0; i < catalogColors.length; i++) {
                      const cRgb = hexToRgb(catalogColors[i]);
                      if (!cRgb) continue;
                      const d = colorDistanceSq(targetRgb, cRgb);
                      if (d < bestDist) {
                        bestDist = d;
                        bestIdx = i;
                      }
                    }
                    if (bestDist < 2500) foundIndex = bestIdx;
                  }
                }

                if (foundIndex !== -1) {
                  matchedIndex = foundIndex;
                  catalogColorUsed = catalogColors[foundIndex];
                  break outerLoop;
                }
              }
            }
          }
        }
      }

      if (hexColor !== '#000000') hasColoredLed = true;
      controlsArray.push({
        [label]: matchedIndex
      });
    });

    const pedalObj = {
      id: pedalId,
      name: pedalName,
      controls: controlsArray
    };

    // SubPlex
    const appliedSubplexData = $pedal.data('applied-subplex');
    if (appliedSubplexData) {

      pedalObj.subplex = {
        subplexId: appliedSubplexData.id || appliedSubplexData._id || appliedSubplexData.subplexId,
        presetName: appliedSubplexData.presetName || appliedSubplexData.name,
        published: appliedSubplexData.published,
        source: appliedSubplexData.source,
        description: appliedSubplexData.description,
        style: appliedSubplexData.style || [],
        authorId: appliedSubplexData.authorId || appliedSubplexData.user_id,
        version: appliedSubplexData.version || 1
      };
    }

    pedals.push(pedalObj);

  });

  return {
    [presetName]: pedals
  };
}
// ------------------------


// Function to filter pedals with colored LEDs in preset ----------------
function filterPedalsWithColoredLeds(pedalsObj) {
  const filteredPedals = {};

  if (!pedalsObj || typeof pedalsObj !== 'object') {
    console.warn('filterPedalsWithColoredLeds: invalid pedalsObj:', pedalsObj);
    return filteredPedals;
  }

  for (const [pedalName, pedalData] of Object.entries(pedalsObj)) {
    if (!pedalData || typeof pedalData !== 'object') {
      console.warn(`Skipping pedal ${pedalName} because pedalData is invalid`, pedalData);
      continue;
    }

    const controls = pedalData.controls;

    if (!controls || (typeof controls !== 'object' && !Array.isArray(controls))) {
      console.warn(`Skipping pedal ${pedalName} because controls is invalid`, controls);
      continue;
    }

    let controlsArray;
    if (Array.isArray(controls)) {
      controlsArray = controls;
    } else {
      controlsArray = Object.entries(controls).map(([key, value]) => ({
        [key]: value
      }));
    }

    const hasColoredLed = controlsArray.some(ctrlObj => {
      const ledValue = Object.values(ctrlObj)[0];
      return typeof ledValue === 'number' && ledValue > 0;
    });

    if (hasColoredLed) {
      filteredPedals[pedalName] = pedalData;
    }
  }

  return filteredPedals;
}



// Render full pedalboard in preset page --------------------------
function positionSubplexContainer($wrapper, $pedalDiv) {
  const wrapperEl = $wrapper?.[0];
  const pedalEl = $pedalDiv?.[0];
  if (!wrapperEl || !pedalEl) return;

  const $presetContainer = $wrapper.find(".preset-container");
  if (!$presetContainer.length) return;

  const place = () => {
    const wrapperRect = wrapperEl.getBoundingClientRect();
    const pedalRect = pedalEl.getBoundingClientRect();
    const toolbarOffset = 34;

    if (!wrapperRect.width || !wrapperRect.height || !pedalRect.width || !pedalRect.height) return;

    $presetContainer.css({
      top: `${pedalRect.top - wrapperRect.top - toolbarOffset}px`,
      right: `${wrapperRect.right - pedalRect.right}px`
    });
  };

  place();
  requestAnimationFrame(place);
}

let activeRenderTaskId = 0;

async function renderFullPedalboard(pedalboardOverride = null) {

  // Single pedal mode
  if (window.__SINGLE_PEDAL_MODE__ && !pedalboardOverride) {
    return Promise.resolve();
  }

  // Override pedalboard (single pedal mode)
  if (pedalboardOverride && pedalboardOverride.pedals) {
    window.pedalboard = pedalboardOverride;
  }

  activeRenderTaskId++;
  const currentTaskId = activeRenderTaskId;

  // return new Promise((resolve) => { // per abilitare funzioni await
  return new Promise(async (resolve) => {

    try {
      if (!resultsDiv) {
        // console.error("resultsDiv not initialized yet");
        return resolve();
      }

      const container = document.getElementById('preset');
      if (!container) {
        // console.warn('No #pedalboard container found');
        return resolve();
      }
      container.innerHTML = '';

      // Guest mode
      if (!window.pedalboard || !window.pedalboard.pedals || window.pedalboard.pedals.length === 0) {
        const storedPedalboard = localStorage.getItem('lastPedalboard');
        if (storedPedalboard) {
          try {
            window.pedalboard = JSON.parse(storedPedalboard);
            // console.log('Loaded Rig from localStorage for guest');
          } catch (e) {
            console.error('Failed to parse localStorage Rig', e);
            container.innerHTML = `<p style="text-align:center;margin-top:40px;">No Rids found.</p>`;
            return resolve();
          }
        } else {
          container.innerHTML = `
            <div class="rig-empty-state">
              <p style="font-size: 1.1em; margin-bottom: 20px;">Oh no! Your Rig is empty!</p>
              <button id="createBtn" class="bx--btn bx--btn--secondary" type="button" style="display:inline-flex;align-items:center;gap:0.4rem;">
                <svg focusable="false" xmlns="http://www.w3.org/2000/svg" fill="currentColor" width="16" height="16" viewBox="0 0 32 32" aria-hidden="true" class="bx--btn__icon"><path d="M17 15V8h-2v7H8v2h7v7h2v-7h7v-2z"/></svg>
                Add your Gears
              </button>
            </div>
          `;
          document.getElementById('createBtn').addEventListener('click', () => {
            window.location.href = 'rigs';
          });
          return resolve();
        }
      }

      // Show controls
      $("#preset-controls").css("display", "flex");

      // Organize pedals by row
      const rowsMap = {};
      window.pedalboard.pedals.forEach(pbPedal => {
        const rowNum = pbPedal.row || 1;
        if (!rowsMap[rowNum]) rowsMap[rowNum] = [];
        rowsMap[rowNum].push(pbPedal);
      });

      // row 2 è sempre l'amp — va resa per ultima, indipendentemente dal numero
      const sortedRows = Object.keys(rowsMap)
        .map(r => parseInt(r, 10))
        .sort((a, b) => {
          if (a === 2) return 1;
          if (b === 2) return -1;
          return a - b;
        });

      for (const rowNum of sortedRows) {
        const rowDiv = document.createElement('div');
        rowDiv.style.display = 'flex';
        rowDiv.style.flexWrap = 'wrap';
        rowDiv.style.marginTop = '-12px';
        rowDiv.style.gap = '10px';
        container.appendChild(rowDiv);

        for (const pbPedal of rowsMap[rowNum]) {
          try {
            const id = String(pbPedal.pedal_id || "").trim();
            // const pedalData = window.catalogMap[id] || window.catalogMap[id.normalize()];

            // if (!pedalData) {
            //   console.warn(`Pedal not found in catalog: ${pbPedal.pedal_id}`);
            //   continue;
            // }

            let pedalData = window.catalogMap[id] || window.catalogMap[id.normalize?.()];

            if (!pedalData) {
              try {
                const authToken = localStorage.getItem('authToken');

                const res = await fetch("https://api.pedalplex.com/GET_PEDALS_BY_IDS.php", {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    "Authorization": "Bearer " + authToken
                  },
                  body: JSON.stringify({ ids: [id] })
                });

                if (currentTaskId !== activeRenderTaskId) {
                  return resolve();
                }

                const data = await res.json();

                if (currentTaskId !== activeRenderTaskId) {
                  return resolve();
                }

                if (data?.docs?.length > 0) {
                  pedalData = data.docs[0];

                  // 🔥 fondamentale: cache locale
                  window.catalogMap[id] = pedalData;
                } else {
                  console.warn(`Pedal not returned by API: ${id}`);
                  continue;
                }

              } catch (err) {
                console.error("Fetch error for pedal:", id, err);
                continue;
              }
            }

            const pedal = pedalData;
            const angle = pbPedal.rotation || 0;

            const insideColorRaw = pedal["inside-color"] || "";
            let inside = "";
            let colorOnly = insideColorRaw;

            // Check if inside-color is an image URL (http, https, data URI, or local images/)
            const isImage = /^https?:\/\/|^data:image\/|^images\/|\.png$|\.jpg$|\.jpeg$|\.gif$/i.test(insideColorRaw);

            if (isImage) {
              inside = "full"; // Force full mode for images
            } else {
              // Existing logic for color + optional text
              const match = insideColorRaw.match(/(#(?:[0-9a-fA-F]{3,6}))(?:\s+(.+))?/);
              if (match) {
                colorOnly = match[1];
                inside = match[2] || "";
              }
            } 

            const widthValue = parseFloat(getPedalWidth(pedal.width));

            const baseCss = {
              border: `5px solid ${pedal["color"]}`, // Outer border
              borderRadius: '10px',
              color: pedal["font-color"],
              width: getPedalWidth(pedal.width),
              height: getPedalHeight(pedal.height),
              transform: `rotate(${angle}deg)`,
              marginBottom: '10px',
              display: 'inline-block',
              ...(pedal["inside-border"] && {
                boxShadow: `inset 0 0 0 3px ${pedal["inside-border"]}` // Only if inside-border exists
              }),
              ...(isImage ? {
                // backgroundImage: `url("/${insideColorRaw}")`,
                backgroundImage: `url("${resolveImageUrl(insideColorRaw)}")`,
                backgroundSize: 'cover',
                backgroundPosition: 'center'
              } : {
                background: colorOnly
              })
            };

            let $pedalDiv;

            if (pedal.type === "pedal") {
              const boxShadow = getBoxShadow(pedal, inside, `inset 0 -36px 0 0 ${pedal["color"]}`);

              $pedalDiv = $("<div>")
                .addClass("pedal-catalog")
                .css({
                  ...baseCss,
                  boxShadow
                })
                .attr("data-pedal-name", pedal.name)
                .attr("data-pedal-id", pedal._id);

            } else if (pedal.type === "expression") {
              const boxShadow = getBoxShadow(pedal, inside, `inset 0 -36px 0 0 ${pedal["color"]}`);

              $pedalDiv = $("<div>")
                .addClass("pedal-catalog")
                .css({
                  ...baseCss,
                  borderRadius: '25px',
                  boxShadow
                })
                .attr("data-pedal-name", pedal.name)
                .attr("data-pedal-id", pedal._id);

            } else if (pedal.type === "combo") {
              const boxShadow = getBoxShadow(pedal, inside, `inset 0 -80px 0 0 ${pedal["color"]}`);

              $pedalDiv = $("<div>")
                .addClass("pedal-catalog")
                .css({
                  ...baseCss,
                  boxShadow
                })
                .attr("data-pedal-name", pedal.name)
                .attr("data-pedal-id", pedal._id);

            } else if (pedal.type === "head" || pedal.type === "pedal-inverted") {
              const boxShadow = getBoxShadow(pedal, inside, `inset 0 80px 0 0 ${pedal["color"]}`);

              $pedalDiv = $("<div>")
                .addClass("pedal-catalog")
                .css({
                  ...baseCss,
                  boxShadow
                })
                .attr("data-pedal-name", pedal.name)
                .attr("data-pedal-id", pedal._id);

            } else if (pedal.type === "round") {
              const boxShadow = getBoxShadow(pedal, inside, `inset 0 0 0 3px ${pedal["inside-border"] || pedal["color"]}`);

              $pedalDiv = $("<div>").addClass("pedal-catalog").css({
                ...baseCss,
                borderRadius: "50%", // make it circular
                width: getPedalWidth(pedal.width), // Same width and height
                height: getPedalWidth(pedal.width), // Same width and height
                boxShadow
              }).attr("data-pedal-name", pedal.name).attr("data-pedal-id", pedal._id);
            }

            // Bootstrap DB: disable invalidations =======
            $pedalDiv.data('subplex-hydrating', true);
            const cleanName = sanitizePedalHTML(pedal.name);

            // Head or inverted logo
            if ((pedal.type === "head") || (pedal.type === "pedal-inverted")) {
              const $nameDiv = $("<div>").addClass("head-name").html(cleanName).attr("style", safeLogoStyle(pedal.logo) || "");
              $pedalDiv.append($nameDiv);
            }

            // Render controls
            renderPedalControls(pedal, $pedalDiv);

            $pedalDiv.data('subplex-hydrating', false);
            $pedalDiv.data('applied-subplex-state', 'original');
            // End bootstrap: clean state =========

            if (pbPedal.subplex) {
              const appliedSubplex = pbPedal.subplex;

              // Get original name to add *
              appliedSubplex._originalName = appliedSubplex.presetName;

              // Populate .data()
              $pedalDiv.data('applied-subplex', appliedSubplex);
              $pedalDiv.data('applied-subplex-state', 'original');
              $pedalDiv.data('subplex-dirty-enabled', false);

              // Show SubPlex info
              renderAppliedPresetInfo($pedalDiv, appliedSubplex);
              setupSubplexInvalidationOnDBLoad($pedalDiv);
              updateSubplexButtonsUI($pedalDiv);

            }

            // Pedal logo
            if ((pedal.type === "pedal") || (pedal.type === "combo") || (pedal.type === "round") || (pedal.type === "expression")) {
              const $nameDiv = $("<div>").addClass("pedal-name").html(cleanName).attr("style", safeLogoStyle(pedal.logo) || "");
              $pedalDiv.append($nameDiv);
            }

            const widthPx = parseFloat(getPedalWidth(pedal.width));
            const heightPx = parseFloat(getPedalHeight(pedal.height));
            const hasRotation = angle % 180 !== 0;

            let wrapperStyles = {
              display: 'flex',
              justifyContent: 'center',
              alignItems: hasRotation ? 'flex-start' : 'center',
              position: 'relative',
              boxSizing: 'content-box',
              marginBottom: '20px'
            };

            if (hasRotation) {
              const radians = angle * Math.PI / 180;
              const sin = Math.abs(Math.sin(radians));
              const cos = Math.abs(Math.cos(radians));

              const rotatedWidth = widthPx * cos + heightPx * sin;
              const rotatedHeight = widthPx * sin + heightPx * cos;

              Object.assign(wrapperStyles, {
                width: `${rotatedWidth}px`,
                height: `${rotatedHeight}px`,
                marginLeft: `${rotatedWidth * 0.2}px`,
                marginRight: `${rotatedWidth * 0.2}px`,
                ...(widthPx > heightPx ? {
                  marginTop: '30px'
                } : {})
              });
            }

            // Se vert/horiz esistono, applicali a .pedal-catalog

            // const mobile = isMobileLayout();

            // const $wrapper = $("<div>")
            //   .addClass("pedal-wrapper")
            //   .css({
            //     ...wrapperStyles,
            //     position: "relative",

            //     // mobile: ignora completamente offset DB
            //     top: mobile ? "0px" : `${pbPedal.vert || 0}px`,
            //     left: mobile ? "50%" : `${pbPedal.horiz || 0}px`,

            //     // mobile: centra orizzontalmente
            //     transform: mobile ? "translateX(-50%)" : "",

            //     // evita margini auto che interferiscono
            //     // margin: mobile ? "0 auto 20px auto" : "auto" // bug in gear page mobile
            //     margin: mobile ? "unset" : "auto"
            //   })
            //   .append($pedalDiv);

            // $wrapper.css("position", "relative");



const topVal = parseInt(pbPedal.vert || 0, 10);
const leftVal = isMobileLayout() ? 0 : parseInt(pbPedal.horiz || 0, 10);

const $wrapper = $("<div>")
  .addClass("pedal-wrapper")
  .css({
    ...wrapperStyles,
    position: "relative",
    top: `${topVal}px`,
    left: `${leftVal}px`
  })
  .append($pedalDiv);



            // SubPlex Dropdown ======================================
            const $presetContainer = $(`
              <div class="preset-container">

                <!-- SUBPLEX INFO -->
                <div class="applied-preset-info" style="display:none">
                  <div class="applied-preset-title-row">
                    <span class="applied-preset-name"></span>
                    <span class="applied-preset-info-icon"></span>
                  </div>
                  <div class="applied-preset-tags"></div>
                </div>

                <button style="display:none" class="reset-subplex-btn bx--btn bx--btn--tertiary bx--btn--sm bx--btn--icon-only">
                  <svg focusable="false" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" fill="currentColor" width="16" height="16" viewBox="0 0 32 32" aria-hidden="true" class="bx--btn__icon">
                    <path d="M18,28A12,12,0,1,0,6,16v6.2L2.4,18.6,1,20l6,6,6-6-1.4-1.4L8,22.2V16H8A10,10,0,1,1,18,26Z"></path>
                  </svg>
                </button>

                <button style="display:none" class="new-subplex-btn bx--btn bx--btn--tertiary bx--btn--sm bx--btn--icon-only">
                  <svg focusable="false" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" fill="currentColor" width="16" height="16" viewBox="0 0 32 32" aria-hidden="true" class="bx--btn__icon">
                    <path d="M17 15L17 8 15 8 15 15 8 15 8 17 15 17 15 24 17 24 17 17 24 17 24 15z"></path>
                  </svg>
                </button>

                <svg class="preset-icon"
                  focusable="false"
                  preserveAspectRatio="xMidYMid meet"
                  fill="currentColor"
                  width="32"
                  height="32"
                  viewBox="0 0 32 32"
                  xmlns="http://www.w3.org/2000/svg">
                  <path d="M4 6H22V8H4zM4 12H22V14H4zM4 18H16V20H4zM21 18L28 23 21 28 21 18z"></path>
                </svg>

                <div class="preset-dropdown-wrapper">
                  <ul class="preset-dropdown"></ul>
                </div>
              </div>
            `);

              $wrapper.append($presetContainer);

              //SubPlex empty state (New SubPlex button) ===
              updateSubplexButtonsUI($pedalDiv);

              const $newBtn = $presetContainer.find(".new-subplex-btn");
              const $resetBtn = $presetContainer.find(".reset-subplex-btn");
              $resetBtn.show();

              // New SubPlex
              $newBtn.on("click", function (e) {
                e.stopPropagation();
                createCustomSubplex($pedalDiv);
              });

              // Reset SubPlex
              $resetBtn.on("click", function (e) {
                e.stopPropagation();

                // Reset confirmation
                Swal.fire({
                  title: `Remove ${L.SubPlex}?`,
                  text: `This will remove the applied ${L.SubPlex} and restore default controls.`,
                  icon: 'warning',
                  showCancelButton: true,
                  confirmButtonText: "<svg focusable='false' preserveAspectRatio='xMidYMid meet' xmlns='http://www.w3.org/2000/svg' fill='currentColor' width='16' height='16' viewBox='0 0 32 32' aria-hidden='true' class='bx--btn__icon'><path d='M16,4c6.6,0,12,5.4,12,12s-5.4,12-12,12S4,22.6,4,16S9.4,4,16,4 M16,2C8.3,2,2,8.3,2,16s6.3,14,14,14s14-6.3,14-14 S23.7,2,16,2z'></path><path d='M8 15H24V17H8z'></path></svg>Yes, Remove",
                  cancelButtonText: "<svg focusable='false' preserveAspectRatio='xMidYMid meet' xmlns='http://www.w3.org/2000/svg' fill='currentColor' width='16' height='16' viewBox='0 0 32 32' aria-hidden='true' class='bx--btn__icon'><path d='M20,10H7.8149l3.5874-3.5859L10,5,4,11,10,17l1.4023-1.4146L7.8179,12H20a6,6,0,0,1,0,12H12v2h8a8,8,0,0,0,0-16Z'></path></svg>No, Cancel",
                  customClass: {
                    confirmButton: 'bx--btn bx--btn--danger',
                    cancelButton: 'bx--btn bx--btn--secondary'
                  }
                }).then((result) => {
                  if (!result.isConfirmed) return;
                  resetSubplexOnSinglePedal($pedalDiv);
                });
              });

              const $dropdownWrapper = $presetContainer.find(".preset-dropdown-wrapper");
              const $ul = $presetContainer.find(".preset-dropdown");

              // Glow effect
              const glowEl = $dropdownWrapper[0];
              let stopGlow = null;
              if (glowEl) stopGlow = startGlow(glowEl);

              // Toggle dropdown
              $presetContainer.find(".preset-icon").on("click", function (e) {
                e.stopPropagation();

                const isOpen = $dropdownWrapper.hasClass("is-open");

                $(".preset-dropdown-wrapper").removeClass("is-open");

                if (!isOpen) {
                  $dropdownWrapper.addClass("is-open");

                  // Fetch + render
                  buildPresetDropdown($ul, pedal._id);
                }
              });

            // ================================================

            rowDiv.appendChild($wrapper[0]);
            positionSubplexContainer($wrapper, $pedalDiv);

          } catch (err) {
            console.error('Error fetching pedal info:', err);
          }
        }
      }

      // Save current pedals on board
      const pedalsOnBoard = [];
      $(".pedal").each(function () {
        pedalsOnBoard.push($(this).data("pedal-name"));
      });
      window.currentPedalsOnBoard = pedalsOnBoard;

      setTimeout(() => {
        resolve();
      }, 100);

    } catch (err) {
      resolve();
    }
  });
}
// ----------------------------------


// Render SubPlex list in dropdown
function renderPresetList($ul, pedalId, presets) {
  $ul.empty();

  if (!presets.length) {
    $ul.append(`<li class='empty'>No ${L.SubPlexes} found</li>`);
    return;
  }

  const currentUsername = window.currentUser && window.currentUser.username ? window.currentUser.username : null;

  presets.forEach(preset => {
    const $li = $("<li>").addClass("preset-item");

    const isPrivateOwner = !!(preset.private === true && currentUsername && preset.private_owner === currentUsername);
    if (isPrivateOwner) {
      $li.addClass("preset-item--private");
    }

    const description = preset.description || "No description available";
    const $titleRow = $("<div>").addClass("preset-title-row");
    const $name = $("<span>").addClass("preset-name");

    // Lock icon for private subplexes
    if (isPrivateOwner) {
      $name.append(`<svg style="vertical-align:middle;margin-right:3px" focusable="false" fill="currentColor" width="11" height="11" viewBox="0 0 32 32" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M24 14h-2v-4a6 6 0 00-12 0v4H8a2 2 0 00-2 2v12a2 2 0 002 2h16a2 2 0 002-2V16a2 2 0 00-2-2zm-8 10a2 2 0 110-4 2 2 0 010 4zm4-10H12v-4a4 4 0 018 0z"></path></svg>`);
    }

    $name.append( document.createTextNode(" " + (preset.presetName || preset._id)) );

    // ℹ icon with tooltip event
    const $info = $("<span>").addClass("preset-info").html(' <svg focusable="false" preserveAspectRatio="xMidYMid meet" fill="currentColor" width="12" height="12" viewBox="0 0 32 32" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M17 22L17 14 13 14 13 16 15 16 15 22 12 22 12 24 20 24 20 22 17 22zM16 8a1.5 1.5 0 101.5 1.5A1.5 1.5 0 0016 8z"></path><path d="M16,30A14,14,0,1,1,30,16,14,14,0,0,1,16,30ZM16,4A12,12,0,1,0,28,16,12,12,0,0,0,16,4Z"></path><title>Information</title></svg>');
    $info.on("mouseenter", (e) => {
      const $tooltip = $(`<div class="preset-tooltip-popup">${description}</div>`);
      $("body").append($tooltip);

      const offset = $info.offset();
      // Se sopra non c'è spazio (prima riga), si apre sotto l'icona
      const aboveTop = offset.top - $tooltip.outerHeight() - 5;
      const tipTop = aboveTop < $(window).scrollTop() + 8 ? offset.top + $info.outerHeight() + 5 : aboveTop;
      const tipLeft = Math.max(8, Math.min(offset.left, $(window).width() - 330 - 8));
      $tooltip.css({
        position: "absolute",
        top: tipTop,
        left: tipLeft,
        zIndex: 5000,
        maxWidth: "min(330px, calc(100vw - 16px))",
        width: "330px",
        backgroundColor: "rgba(0,0,0,0.85)",
        color: "#fff",
        padding: "6px 8px",
        borderRadius: "4px",
        fontSize: "0.85rem",
        pointerEvents: "none"
      });

      $info.data("tooltipEl", $tooltip);
    });

    $info.on("mouseleave", () => {
      const $tooltip = $info.data("tooltipEl");
      if ($tooltip) $tooltip.remove();
    });

    $titleRow.append($name, $info);

    // Edit / Delete buttons for private subplexes owned by caller
    if (isPrivateOwner) {
      const $editBtn = $(`<button class="bx--btn bx--btn--ghost bx--btn--sm bx--btn--icon-only preset-item-edit" title="Edit ${L.SubPlex}" style="padding:2px 4px; min-height:unset; margin-left:4px;">
        <svg focusable="false" fill="currentColor" width="14" height="14" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><path d="M2 26h28v2H2zM25.4 9c.8-.8.8-2 0-2.8l-3.6-3.6c-.8-.8-2-.8-2.8 0l-15 15V24h6.4l15-15zm-5-5L24 7.6l-3 3L17.4 7l3-3zM6 22v-3.6l10-10 3.6 3.6-10 10H6z"></path></svg>
      </button>`);
      const $deleteBtn = $(`<button class="bx--btn bx--btn--ghost bx--btn--sm bx--btn--icon-only preset-item-delete" title="Delete ${L.SubPlex}" style="padding:2px 4px; min-height:unset; margin-left:2px; color:#da1e28;">
        <svg focusable="false" fill="currentColor" width="14" height="14" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><path d="M12 12H14V24H12z"></path><path d="M18 12H20V24H18z"></path><path d="M4,6V8H6V28a2,2,0,0,0,2,2H24a2,2,0,0,0,2-2V8h2V6ZM8,28V8H24V28Z"></path><path d="M12 2H20V4H12z"></path></svg>
      </button>`);

      $editBtn.on("click", function (e) {
        e.stopPropagation();
        $(".preset-dropdown-wrapper").removeClass("is-open");
        openEditPrivateSubplexModal(preset, pedalId, $ul);
      });

      $deleteBtn.on("click", function (e) {
        e.stopPropagation();
        $(".preset-dropdown-wrapper").removeClass("is-open");
        deletePrivateSubplex(preset, pedalId, $ul);
      });

      $titleRow.append($editBtn, $deleteBtn);
    }

    $li.append($titleRow);

    // Style tags
    if (Array.isArray(preset.style)) {
      preset.style.forEach(style => {
        const color = STYLE_TAG_MAP[style] || "gray";
        $li.append(`
          <button class="bx--tag bx--tag--${color}">
            <span class="bx--tag__label">${style}</span>
          </button>
        `);
      });
    }

    // Click handler (only on non-action areas)
    $li.on("click", function (e) {
      if ($(e.target).closest(".preset-item-edit, .preset-item-delete").length) return;
      e.stopPropagation();
      applyCatalogPresetToSinglePedal(pedalId, preset);
      $(".preset-dropdown-wrapper").removeClass("is-open");
    });

    $ul.append($li);
  });
}


// Edit a private subplex from the dropdown
async function openEditPrivateSubplexModal(preset, pedalId, $ul) {
  const currentStyles = preset.style || [];

  const tagChips = Object.keys(STYLE_TAG_MAP).map(tag => {
    const color    = STYLE_TAG_MAP[tag] || "";
    const active   = currentStyles.includes(tag) ? ' explore-chip--active' : '';
    const colorCls = color ? ` explore-chip--${color}` : '';
    return `<button type="button" class="explore-chip explore-chip--style${colorCls}${active}" data-value="${tag}">${tag}</button>`;
  }).join('');

  const result = await Swal.fire({
    title: `Edit ${L.SubPlex}`,
    html: `
      <div class="explore-modal">
        <div class="explore-section">
          <div class="explore-section-header">Name</div>
          <input id="swal-edit-sp-name" class="explore-text-input"
                 value="${preset.presetName || ''}" maxlength="20">
        </div>
        <div class="explore-section">
          <div class="explore-section-header">Style <span class="explore-hint">pick one or more</span></div>
          <div class="explore-chips" id="swal-edit-sp-chips">${tagChips}</div>
        </div>
        <div class="explore-section">
          <div class="explore-section-header">Description <span class="explore-hint">max 100 chars</span></div>
          <textarea id="swal-edit-sp-desc" class="explore-text-input"
                    maxlength="100" style="height:52px; resize:vertical;">${preset.description || ''}</textarea>
        </div>
      </div>
    `,
    showCancelButton: false,
    showCloseButton: true,
    focusConfirm: false,
    confirmButtonText: "<svg focusable='false' fill='currentColor' width='16' height='16' viewBox='0 0 32 32'><path d='M13 24 4 15 5.414 13.586 13 21.171 26.586 7.586 28 9 13 24z'></path></svg>Save",
    customClass: {
      confirmButton: 'bx--btn bx--btn--primary',
    },
    didOpen: () => {
      document.querySelectorAll('#swal-edit-sp-chips .explore-chip').forEach(chip => {
        chip.addEventListener('click', () => chip.classList.toggle('explore-chip--active'));
      });
    },
    preConfirm: () => {
      const name = document.getElementById('swal-edit-sp-name').value.trim();
      const desc = document.getElementById('swal-edit-sp-desc').value.trim();
      const tags = [...document.querySelectorAll('#swal-edit-sp-chips .explore-chip--active')].map(c => c.dataset.value);
      if (!name) { Swal.showValidationMessage('Name cannot be empty'); return false; }
      if (name.length > 20) { Swal.showValidationMessage('Name must be max 20 characters'); return false; }
      return { name, desc, tags };
    }
  });

  if (!result.isConfirmed || !result.value) return;

  const token = localStorage.getItem('authToken');
  try {
    Swal.fire({ title: 'Saving...', didOpen: () => Swal.showLoading(), allowOutsideClick: false });
    const res = await fetch('https://api.pedalplex.com/UPDATE_SUBPLEX.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: JSON.stringify({
        subplex_id: preset._id,
        presetName: result.value.name,
        description: result.value.desc,
        style: result.value.tags
      })
    });
    const data = await res.json();
    Swal.close();
    if (data.ok) {
      // Update in-memory cache and re-render
      preset.presetName  = result.value.name;
      preset.description = result.value.desc;
      preset.style       = result.value.tags;
      if (window.presetCatalogCache) delete window.presetCatalogCache[pedalId];
      renderPresetList($ul, pedalId, window.presetCatalogCache[pedalId] || []);
      // Force fresh fetch
      buildPresetDropdown($ul, pedalId);
      Swal.fire({ icon: 'success', title: `${L.SubPlex} updated`, timer: 1000, showConfirmButton: false });
    } else {
      Swal.fire('Error', data.error || 'Failed to update', 'error');
    }
  } catch (err) {
    Swal.close();
    Swal.fire('Error', 'Network error', 'error');
  }
}


// Delete a private subplex from the dropdown
async function deletePrivateSubplex(preset, pedalId, $ul) {
  const confirm = await Swal.fire({
    title: `Delete "${preset.presetName}"?`,
    text: `This will permanently remove your private ${L.subplex}.`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: "<svg focusable='false' fill='currentColor' width='16' height='16' viewBox='0 0 32 32'><path d='M12 12H14V24H12z'></path><path d='M18 12H20V24H18z'></path><path d='M4,6V8H6V28a2,2,0,0,0,2,2H24a2,2,0,0,0,2-2V8h2V6ZM8,28V8H24V28Z'></path><path d='M12 2H20V4H12z'></path></svg> Yes, Delete",
    cancelButtonText: "Cancel",
    customClass: { confirmButton: 'bx--btn bx--btn--danger', cancelButton: 'bx--btn bx--btn--secondary' }
  });

  if (!confirm.isConfirmed) return;

  const token = localStorage.getItem('authToken');
  try {
    Swal.fire({ title: 'Deleting...', didOpen: () => Swal.showLoading(), allowOutsideClick: false });
    const res = await fetch('https://api.pedalplex.com/DELETE_SUBPLEX.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: JSON.stringify({ subplex_id: preset._id, subplex_rev: preset._rev })
    });
    const data = await res.json();
    Swal.close();
    if (data.ok) {
      if (window.presetCatalogCache) delete window.presetCatalogCache[pedalId];
      buildPresetDropdown($ul, pedalId);
      Swal.fire({ icon: 'success', title: `${L.SubPlex} deleted`, timer: 1000, showConfirmButton: false });
    } else {
      Swal.fire('Error', data.error || 'Failed to delete', 'error');
    }
  } catch (err) {
    Swal.close();
    Swal.fire('Error', 'Network error', 'error');
  }
}

window.presetCatalogCache = window.presetCatalogCache || {};



// HELPER
$(document).on("click", function () {
  $(".preset-dropdown-wrapper").removeClass("is-open");
});



// HELPER Build Preset from AI Catalog
async function buildPresetDropdown($ul, pedalId) {

  if (window.presetCatalogCache[pedalId]) {
    renderPresetList($ul, pedalId, window.presetCatalogCache[pedalId]);
    return;
  }

  $ul
    .empty()
    .append(`<li class='loading'>Loading ${L.SubPlexes}</li>`);

  const token = localStorage.getItem("authToken");

  try {
    const res = await fetch(
      "https://api.pedalplex.com/GET_PLEX_BY_GEAR.php", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "Authorization": "Bearer " + token } : {})
        },
        body: JSON.stringify({
          pedalId
        })
      }
    );

    if (!res.ok) {
      throw new Error("HTTP " + res.status);
    }

    const data = await res.json();
    const presets = Array.isArray(data.presets) ? data.presets : [];

    window.presetCatalogCache[pedalId] = presets;

    renderPresetList($ul, pedalId, presets);

  } catch (err) {
    console.error("Preset dropdown error:", err);
    $ul.html(`<li class='error'>Error loading ${L.SubPlexes}</li>`);
  }
}


function resolveImageUrl(path) {
  if (!path) return "";

  const trimmed = path.trim();

  // URL esterna → NON toccare
  if (/^https?:\/\//i.test(trimmed)) return trimmed;

  // Data URI → NON toccare
  if (/^data:image\//i.test(trimmed)) return trimmed;

  // Già assoluta (parte con /) → ok così
  if (trimmed.startsWith("/")) return trimmed;

  // Locale → forzo root (QUESTO è il punto chiave)
  return `/${trimmed}`;
}

// ─── Guest Statistics & Identity Helpers ─────────────────────────────────────
function generateGuestUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

function getGuestId() {
  let gid = localStorage.getItem('guest_id') || localStorage.getItem('guest_anonymous_id');
  if (!gid) {
    gid = 'guest_' + generateGuestUUID();
    localStorage.setItem('guest_id', gid);
  }
  return gid;
}

function getGuestRigId() {
  let rid = localStorage.getItem('guest_rig_id');
  if (!rid) {
    rid = 'rig_' + generateGuestUUID();
    localStorage.setItem('guest_rig_id', rid);
  }
  return rid;
}

function addGuestMeritPoint() {
  if (localStorage.getItem('authToken')) return;
  try {
    const MERIT_KEY = 'guestPlexMerit';
    const current = parseInt(localStorage.getItem(MERIT_KEY) || '0', 10) || 0;
    localStorage.setItem(MERIT_KEY, (current + 1).toString());
  } catch (e) {}
}

function trackGuestVisit() {
  if (localStorage.getItem('authToken')) return;
  const guestId = getGuestId();
  const sessionKey = 'pp_guest_visit_' + guestId;
  if (sessionStorage.getItem(sessionKey)) return;

  fetch('https://api.pedalplex.com/GUEST_TRACK.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'guest',
      guest_id: guestId
    }),
    keepalive: true
  }).then(() => {
    sessionStorage.setItem(sessionKey, '1');
  }).catch(() => {});
}

function trackGuestRig(rigId, pedalsCount) {
  if (localStorage.getItem('authToken')) return;
  const guestId = getGuestId();
  const rId = rigId || getGuestRigId();
  fetch('https://api.pedalplex.com/GUEST_TRACK.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'rig',
      guest_id: guestId,
      rig_id: rId,
      pedals_count: typeof pedalsCount === 'number' ? pedalsCount : 0
    }),
    keepalive: true
  }).catch(() => {});
}

function trackGuestPreset(presetId, rigId, pedalsCount, status = 'active') {
  if (localStorage.getItem('authToken')) return;
  if (!presetId) return;
  const guestId = getGuestId();
  const rId = rigId || getGuestRigId();
  fetch('https://api.pedalplex.com/GUEST_TRACK.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'preset',
      guest_id: guestId,
      rig_id: rId,
      preset_id: presetId,
      pedals_count: typeof pedalsCount === 'number' ? pedalsCount : 0,
      status: (status === 'delete' || status === 'deleted') ? 'deleted' : 'active'
    }),
    keepalive: true
  }).catch(() => {});
}

function trackFunnelEvent(stepName, metadata) {
  try {
    const isGuest = !localStorage.getItem('authToken');
    const guestId = getGuestId();
    metadata = metadata || {};

    const sessionKey = 'pp_funnel_' + stepName + '_' + guestId;
    const isUniqueSession = !sessionStorage.getItem(sessionKey);
    if (isUniqueSession) {
      sessionStorage.setItem(sessionKey, '1');
    }

    if (typeof window.gtag === 'function') {
      window.gtag('event', stepName, Object.assign({
        event_category: 'activation_funnel',
        user_type: isGuest ? 'guest' : 'registered',
        guest_id: guestId,
        is_unique_session: isUniqueSession
      }, metadata));
    }
  } catch (err) {}
}
window.trackFunnelEvent = trackFunnelEvent;

// Eventi di ricerca gear: GA4 (come trackFunnelEvent) + salvataggio su GEAR_EVENT_TRACK.php
// per la dashboard admin. Il backend accetta solo i tre eventi della whitelist.
function trackGearEvent(eventName, metadata) {
  try {
    trackFunnelEvent(eventName, metadata);
    const isGuest = !localStorage.getItem('authToken');
    fetch('https://api.pedalplex.com/GEAR_EVENT_TRACK.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({
        event: eventName,
        user_type: isGuest ? 'guest' : 'registered',
        guest_id: getGuestId()
      }, metadata || {})),
      keepalive: true
    }).catch(() => {});
  } catch (err) {}
}
window.trackGearEvent = trackGearEvent;

// Track guest visitor on non-logged-in session
setTimeout(trackGuestVisit, 2000);

// Ensure guest users have default Rig and Plex in localStorage only when entering Rigs or Presets page.
(function ensureGuestDefaults() {
  if (localStorage.getItem('authToken')) return; // logged-in user — skip
  const path = window.location.pathname;
  const isRigOrPlex = path.includes('/rigs') || path.includes('/plexes') || path.includes('/presets');
  if (!isRigOrPlex) return;

  // --- Rig ---
  let boards = [];
  try { boards = JSON.parse(localStorage.getItem('guestPedalboard') || '[]'); } catch (e) { boards = []; }
  const rigId = getGuestRigId();
  if (!Array.isArray(boards) || boards.length === 0) {
    boards = [{ _id: rigId, board_name: 'My Rig', pedals: [] }];
    localStorage.setItem('guestPedalboard', JSON.stringify(boards));
    trackGuestRig(rigId, 0);
  } else if (!boards[0]._id) {
    boards[0]._id = rigId;
    localStorage.setItem('guestPedalboard', JSON.stringify(boards));
    trackGuestRig(rigId, Array.isArray(boards[0].pedals) ? boards[0].pedals.length : 0);
  }

  // --- Plex ---
  const GUEST_PLEXES_KEY = 'guestPlexes';
  let plexes = [];
  try { plexes = JSON.parse(localStorage.getItem(GUEST_PLEXES_KEY) || '[]'); } catch (e) { plexes = []; }
  if (!Array.isArray(plexes) || !plexes.some(p => p.board_id === 'guest_board' || p.board_id === rigId)) {
    const defaultPlexId = 'preset_' + generateGuestUUID();
    const defaultPlex = {
      _id:         defaultPlexId,
      preset_name: 'My Tone',
      board_id:    'guest_board',
      pedals:      {}
    };
    plexes.push(defaultPlex);
    localStorage.setItem(GUEST_PLEXES_KEY, JSON.stringify(plexes));
    trackGuestPreset(defaultPlexId, rigId, 0, 'active');
  }
})();
