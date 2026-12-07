// Converts the rendered page into an editable SVG: shapes for boxes, <text> for words.
(() => {
  const W = document.documentElement.clientWidth;
  const H = Math.max(document.scrollingElement.scrollHeight, window.innerHeight);
  const VH = window.innerHeight;
  const sy = window.scrollY;
  const out = [];
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const isClear = (c) => !c || c === "transparent" || /rgba\(.*,\s*0\)$/.test(c);
  const fam = (f) => (/Bricolage/i.test(f) ? "Bricolage Grotesque" : "Geist");
  const r2 = (n) => Math.round(n * 100) / 100;

  function fixedShift(el) {
    // Fixed bars (the phone tab bar) go to the bottom of the full page
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      if (getComputedStyle(e).position === "fixed") {
        const r = e.getBoundingClientRect();
        if (Math.abs(r.bottom - VH) < 2) return H - VH;
        return 0;
      }
    }
    return sy;
  }
  function visible(el) {
    // Content of a closed <details> menu isn't on screen
    const closed = el.closest("details:not([open])");
    if (closed && !el.closest("summary")) return false;
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) return false;
    }
    return true;
  }
  function roundedPath(x, y, w, h, tl, tr, br, bl) {
    const m = Math.min(w, h) / 2;
    [tl, tr, br, bl] = [tl, tr, br, bl].map((v) => Math.min(v, m));
    return `M${r2(x + tl)},${r2(y)} H${r2(x + w - tr)} Q${r2(x + w)},${r2(y)} ${r2(x + w)},${r2(y + tr)} V${r2(y + h - br)} Q${r2(x + w)},${r2(y + h)} ${r2(x + w - br)},${r2(y + h)} H${r2(x + bl)} Q${r2(x)},${r2(y + h)} ${r2(x)},${r2(y + h - bl)} V${r2(y + tl)} Q${r2(x)},${r2(y)} ${r2(x + tl)},${r2(y)} Z`;
  }
  function label(el) {
    const cls = (el.className && el.className.baseVal === undefined ? el.className : "") || "";
    if (/\bbubble-me\b/.test(cls)) return "Burbuja (tuya)";
    if (/\bbubble-them\b/.test(cls)) return "Burbuja (Sí Sé)";
    if (/\bbubble-option\b/.test(cls)) return "Respuesta";
    if (/\bmarker\b/.test(cls)) return "Marcador";
    if (/\bbtn\b/.test(cls)) return "Botón";
    if (/\bfield\b/.test(cls)) return "Campo";
    return el.tagName.toLowerCase();
  }

  for (const el of document.body.querySelectorAll("*")) {
    if (!visible(el) || el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const dy = fixedShift(el);
    const x = r.left, y = r.top + dy;

    // Inline icons/logos: copy the SVG as is
    if (el.tagName.toLowerCase() === "svg") {
      const clone = el.cloneNode(true);
      clone.setAttribute("x", r2(x)); clone.setAttribute("y", r2(y));
      clone.setAttribute("width", r2(r.width)); clone.setAttribute("height", r2(r.height));
      clone.querySelectorAll("text").forEach((t) => { t.setAttribute("font-family", "Bricolage Grotesque"); });
      let svg = clone.outerHTML.replace(/var\(--color-blue\)/g, "#2e4bdb").replace(/var\(--font-display\)/g, "Bricolage Grotesque");
      if (/currentColor/.test(svg)) svg = svg.replace(/currentColor/g, cs.color);
      out.push(`<g id="Icono">${svg}</g>`);
      continue;
    }

    const bg = cs.backgroundColor;
    const bw = parseFloat(cs.borderTopWidth) || 0;
    const shadow = cs.boxShadow && cs.boxShadow !== "none";
    const ringish = /inset/.test(cs.boxShadow || "");
    const rad = ["borderTopLeftRadius", "borderTopRightRadius", "borderBottomRightRadius", "borderBottomLeftRadius"].map((k) => parseFloat(cs[k]) || 0);
    const d = roundedPath(x, y, r.width, r.height, ...rad);

    if (/\bmarker\b/.test(el.className || "")) {
      // The highlighter: a yellow (or mint) swipe behind the words
      const color = /marker-right/.test(el.className) ? "#b8f0da" : "#ffd84d";
      for (const lr of el.getClientRects()) {
        const hh = lr.height * 0.78, yy = lr.top + dy + lr.height * 0.6 - hh * 0.6;
        out.push(`<rect id="Marcador" x="${r2(lr.left)}" y="${r2(yy)}" width="${r2(lr.width)}" height="${r2(hh)}" rx="${r2(lr.height * 0.25)}" fill="${color}"/>`);
      }
    } else if (!isClear(bg) || bw > 0 || shadow) {
      let attrs = `fill="${isClear(bg) ? "none" : bg}"`;
      if (bw > 0 && !isClear(cs.borderTopColor)) attrs += ` stroke="${cs.borderTopColor}" stroke-width="${bw}"`;
      else if (ringish) {
        const m = cs.boxShadow.match(/(rgba?\([^)]+\)).*?inset.*?(\d+(?:\.\d+)?)px/) || cs.boxShadow.match(/(rgba?\([^)]+\))/);
        if (m) attrs += ` stroke="${m[1]}" stroke-width="1.5"`;
      } else if (shadow && isClear(bg) === false && /0px 20px/.test(cs.boxShadow)) {
        attrs += ` filter="url(#sombra)"`;
      }
      if (!(isClear(bg) && !/stroke/.test(attrs))) out.push(`<path id="${label(el)}" d="${d}" ${attrs}/>`);
    }
    // Borders drawn as single lines (dividers)
    if (bw === 0) {
      for (const side of ["Top", "Bottom"]) {
        const w = parseFloat(cs[`border${side}Width`]) || 0;
        if (w > 0 && !isClear(cs[`border${side}Color`])) {
          const ly = side === "Top" ? y + w / 2 : y + r.height - w / 2;
          out.push(`<line id="Línea" x1="${r2(x)}" y1="${r2(ly)}" x2="${r2(x + r.width)}" y2="${r2(ly)}" stroke="${cs[`border${side}Color`]}" stroke-width="${w}"/>`);
        }
      }
    }

    // Text inside form fields (value or placeholder)
    if ((el.tagName === "INPUT" || el.tagName === "TEXTAREA") && el.type !== "hidden") {
      const txt = el.value || el.placeholder;
      if (txt) {
        const color = el.value ? cs.color : "#9a99b5";
        const fs = parseFloat(cs.fontSize);
        const px = parseFloat(cs.paddingLeft) || 0;
        out.push(`<text font-family="${fam(cs.fontFamily)}" font-size="${fs}" fill="${color}" x="${r2(x + px)}" y="${r2(y + r.height / 2 + fs * 0.35)}">${esc(txt)}</text>`);
      }
    }
    if (el.tagName === "SELECT") {
      const fs = parseFloat(cs.fontSize);
      out.push(`<text font-family="${fam(cs.fontFamily)}" font-size="${fs}" fill="${cs.color}" x="${r2(x + (parseFloat(cs.paddingLeft) || 0))}" y="${r2(y + r.height / 2 + fs * 0.35)}">${esc(el.options[el.selectedIndex]?.text || "")}</text>`);
    }
  }

  // Text: one <text> per rendered line, positioned where the browser put it
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!el || !node.textContent.trim() || !visible(el) || el.closest("svg") || ["SCRIPT", "STYLE", "OPTION", "TEXTAREA"].includes(el.tagName)) continue;
    const cs = getComputedStyle(el);
    const dy = fixedShift(el);
    const text = node.textContent;
    const range = document.createRange();
    let line = null;
    const lines = [];
    for (let i = 0; i < text.length; i++) {
      range.setStart(node, i); range.setEnd(node, i + 1);
      const rects = range.getClientRects();
      if (!rects.length) continue;
      const cr = rects[0];
      if (!line || Math.abs(cr.top - line.top) > cr.height / 2) {
        line = { top: cr.top, bottom: cr.bottom, left: cr.left, text: "" };
        lines.push(line);
      }
      line.text += text[i];
    }
    const fs = parseFloat(cs.fontSize);
    const weight = cs.fontWeight;
    const ls = cs.letterSpacing === "normal" ? 0 : parseFloat(cs.letterSpacing);
    const family = fam(cs.fontFamily);
    for (const l of lines) {
      const t = l.text.replace(/\s+$/, "");
      if (!t.trim()) continue;
      const lead = l.text.length - l.text.trimStart().length;
      const baseline = l.top + dy + (l.bottom - l.top) * (family === "Geist" ? 0.79 : 0.8);
      out.push(`<text font-family="${family}" font-size="${fs}" font-weight="${weight}" fill="${cs.color}"${ls ? ` letter-spacing="${r2(ls)}"` : ""} x="${r2(l.left)}" y="${r2(baseline)}" xml:space="preserve">${esc(t.trimStart())}</text>`);
      void lead;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><filter id="sombra" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="20" stdDeviation="20" flood-color="#2e4bdb" flood-opacity="0.18"/></filter></defs>
<rect id="Fondo" width="${W}" height="${H}" fill="#fbfbfe"/>
${out.join("\n")}
</svg>`;
})();
