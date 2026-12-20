/* ============================================================
   sheetpdf.js — a small, dependency-free PDF writer for text pages.
   Builds the computation sheet and the CA review pack as real PDF
   files on the device, so nothing is sent anywhere to print them.
   Courier keeps the columns of a computation lined up.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SheetPDF = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

/* The PDF base fonts carry no rupee sign and no Devanagari, so text is
   folded to plain ASCII. "Rs." is the form used on tax computations. */
function ascii(s){
  return String(s == null ? '' : s)
    .replace(/\u20b9/g, 'Rs.').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/\u00a0/g, ' ')
    .replace(/\u2192/g, '->').replace(/\u2022/g, '*').replace(/\u2713/g, 'ok')
    .replace(/[^\x20-\x7e]/g, '?');
}
function pdfStr(s){ return '(' + ascii(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)') + ')'; }

/* Wrap a line at `width` characters, keeping leading indentation. */
function wrap(line, width){
  line = ascii(line);
  if (line.length <= width) return [line];
  var indent = (line.match(/^\s*/) || [''])[0], out = [], rest = line;
  while (rest.length > width){
    var cut = rest.lastIndexOf(' ', width);
    if (cut <= indent.length) cut = width;
    out.push(rest.slice(0, cut));
    rest = indent + rest.slice(cut).replace(/^\s+/, '');
  }
  out.push(rest);
  return out;
}

/* lines: array of strings, or { text, bold } objects.
   opts: { title, fontSize (default 9), width (chars, default 92), footer } */
function build(lines, opts){
  opts = opts || {};
  var size = opts.fontSize || 9, lead = size * 1.35;
  var W = 595.28, H = 841.89, mx = 40, top = H - 48, bottom = 48;
  var width = opts.width || Math.floor((W - 2 * mx) / (size * 0.6));
  var perPage = Math.floor((top - bottom) / lead);

  var flat = [];
  (lines || []).forEach(function(l){
    var o = typeof l === 'string' ? { text: l } : (l || { text: '' });
    wrap(o.text, width).forEach(function(t){ flat.push({ text: t, bold: !!o.bold }); });
  });
  var pages = [];
  for (var i = 0; i < flat.length || i === 0; i += perPage) pages.push(flat.slice(i, i + perPage));

  var objs = [];               /* 1-based object bodies */
  function add(body){ objs.push(body); return objs.length; }
  var catalog = add(null), pagesId = add(null);
  var fontR = add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');
  var fontB = add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>');
  var kids = [];
  pages.forEach(function(pg, pi){
    var s = 'BT\n/F1 ' + size + ' Tf\n' + lead.toFixed(2) + ' TL\n' + mx + ' ' + top.toFixed(2) + ' Td\n';
    var bold = false;
    pg.forEach(function(ln){
      if (ln.bold !== bold){ s += (ln.bold ? '/F2 ' : '/F1 ') + size + ' Tf\n'; bold = ln.bold; }
      s += pdfStr(ln.text) + ' Tj T*\n';
    });
    s += 'ET\n';
    var foot = (opts.footer ? ascii(opts.footer) + '   ' : '') + 'Page ' + (pi + 1) + ' of ' + pages.length;
    s += 'BT\n/F1 7 Tf\n' + mx + ' 28 Td\n' + pdfStr(foot) + ' Tj\nET\n';
    var content = add('<< /Length ' + s.length + ' >>\nstream\n' + s + 'endstream');
    kids.push(add('<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 ' + W + ' ' + H + '] ' +
                  '/Resources << /Font << /F1 ' + fontR + ' 0 R /F2 ' + fontB + ' 0 R >> >> /Contents ' + content + ' 0 R >>'));
  });
  objs[catalog - 1] = '<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>';
  objs[pagesId - 1] = '<< /Type /Pages /Kids [' + kids.map(function(k){ return k + ' 0 R'; }).join(' ') + '] /Count ' + kids.length + ' >>';
  var info = add('<< /Title ' + pdfStr(opts.title || 'Computation') + ' /Producer (SimplyITR) >>');

  var out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', offsets = [];
  objs.forEach(function(body, i){
    offsets.push(out.length);
    out += (i + 1) + ' 0 obj\n' + body + '\nendobj\n';
  });
  var xref = out.length;
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
  offsets.forEach(function(o){ out += String(o).padStart(10, '0') + ' 00000 n \n'; });
  out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + catalog + ' 0 R /Info ' + info + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return out;
}

/* The writer only emits characters below 256, so each maps to one byte. */
function toBytes(pdf){
  var b = new Uint8Array(pdf.length);
  for (var i = 0; i < pdf.length; i++) b[i] = pdf.charCodeAt(i) & 0xff;
  return b;
}

return { build: build, toBytes: toBytes, ascii: ascii, wrap: wrap };
});
