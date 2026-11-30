// main.ts — "Melody in Frame" image generator (make.fun bounty)
// Renders the SYMPHONY "Your Melody" section as a 1024x1024 RGB PNG:
// 8 notes on a treble staff in one measure, plus the Melody No.
// Pure JavaScript (erasable TypeScript: no annotations), Node.js stdlib only.
// No network, no wall-clock, no randomness — two runs are byte-identical.
// Usage: node main.ts   (writes <OUTPUT_DIR>/entry.png, OUTPUT_DIR default /output)

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

// ============================================================================
// ★ MELODY — EDIT THIS ONE CONSTANT to swap in the real melody ★
//   notes: exactly 8 entries, each { pitch, octave, durationBeats }.
//     pitch: one of "C" "D" "E" "F" "G" "A" "B"  (scale used by SYMPHONY:
//     C4 D4 E4 G4 A4 C5 D5 E5 G5 A5)
//     octave: 4 or 5
//     durationBeats: 1 (quarter note) or 0.5 (eighth note)
//   melodyNo: the Prelude Pass / Sheet number, shown as "MELODY NO. N".
// The placeholder below is ONLY for testing the renderer.
// ============================================================================
// Real melody for 0x04f63dd25956bb61d1ff64f511d9c581a8f9b569, verified two ways:
// SYMPHONY /verify page text AND an independent keccak-256 recomputation
// (test vector passed). Registered for Prelude 2026-11-30: Prelude Pass #773
// (tx 0xc7147a7edbdc0942ba40df701447c4e7dcb32cee16a0d9781ee25097bc644d80),
// verified on the /verify page — Melody No. is 773.
// ============================================================================
const PLACEHOLDER_MELODY = {
  melodyNo: 773,
  notes: [
    { pitch: "D", octave: 4, durationBeats: 1 },
    { pitch: "C", octave: 5, durationBeats: 0.5 },
    { pitch: "C", octave: 4, durationBeats: 0.5 },
    { pitch: "A", octave: 5, durationBeats: 1 },
    { pitch: "E", octave: 4, durationBeats: 0.5 },
    { pitch: "E", octave: 4, durationBeats: 1 },
    { pitch: "E", octave: 4, durationBeats: 1 },
    { pitch: "G", octave: 5, durationBeats: 1 },
  ],
};

// ============================================================================
// Layout & palette
// ============================================================================
const W = 1024;
const H = 1024;
const PAPER = [247, 242, 230]; // warm off-white paper
const INK = [30, 27, 22]; // warm near-black ink
const STAFF_C = [46, 40, 31]; // staff lines / barlines
const MUTED = [110, 100, 86]; // secondary text
const ACCENT = [15, 94, 88]; // deep teal — used only for the Melody No. + ornaments

const S = 30; // staff line spacing (px)
const STAFF_TOP = 440; // y of the top staff line (F5)
const STAFF_BOTTOM = STAFF_TOP + 4 * S; // y of the bottom staff line (E4) = 560
const STAFF_X0 = 110;
const STAFF_X1 = 866;
const G_LINE_Y = STAFF_TOP + 3 * S; // G4 line — the treble clef wraps this line = 530
const STEP_E4 = 30; // diatonic step of E4 (bottom line)
const MIDDLE_STEP = 34; // diatonic step of B4 (middle line)

// ============================================================================
// Canvas: an RGB pixel buffer with tiny drawing primitives
// ============================================================================
class Canvas {
  constructor(w, h, bg) {
    this.w = w;
    this.h = h;
    this.buf = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) {
      this.buf[i * 3] = bg[0];
      this.buf[i * 3 + 1] = bg[1];
      this.buf[i * 3 + 2] = bg[2];
    }
  }
  setPx(x, y, c) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.buf[i] = c[0];
    this.buf[i + 1] = c[1];
    this.buf[i + 2] = c[2];
  }
  fillRect(x, y, w, h, c) {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.w, Math.round(x + w));
    const y1 = Math.min(this.h, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) {
        const i = (yy * this.w + xx) * 3;
        this.buf[i] = c[0];
        this.buf[i + 1] = c[1];
        this.buf[i + 2] = c[2];
      }
    }
  }
  // Filled circle.
  disc(cx, cy, r, c) {
    const r2 = r * r;
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) this.setPx(x, y, c);
      }
    }
  }
  // Filled ellipse, rotated by rot radians (negative = tilted up to the right,
  // the classic notehead slant).
  ellipse(cx, cy, rx, ry, rot, c) {
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const R = Math.max(rx, ry);
    const x0 = Math.max(0, Math.floor(cx - R));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + R));
    const y0 = Math.max(0, Math.floor(cy - R));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + R));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const u = (dx * cos + dy * sin) / rx;
        const v = (-dx * sin + dy * cos) / ry;
        if (u * u + v * v <= 1) this.setPx(x, y, c);
      }
    }
  }
  // Stroke a polyline with a round pen of width w (disc stamping).
  strokePolyline(pts, w, c) {
    const r = w / 2;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const n = Math.max(2, Math.ceil(dist * 2));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        this.disc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, c);
      }
    }
    // Round caps at the ends.
    this.disc(pts[0][0], pts[0][1], r, c);
    this.disc(pts[pts.length - 1][0], pts[pts.length - 1][1], r, c);
  }
  // Stroke a cubic bezier; widthFn(t) gives the pen width along the curve.
  strokeBezier(p0, p1, p2, p3, widthFn, c) {
    const n = 72;
    let prev = null;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const mt = 1 - t;
      const x =
        mt * mt * mt * p0[0] +
        3 * mt * mt * t * p1[0] +
        3 * mt * t * t * p2[0] +
        t * t * t * p3[0];
      const y =
        mt * mt * mt * p0[1] +
        3 * mt * mt * t * p1[1] +
        3 * mt * t * t * p2[1] +
        t * t * t * p3[1];
      const r = widthFn(t) / 2;
      this.disc(x, y, r, c);
      prev = [x, y];
    }
    void prev;
  }
  // Stroke an Archimedean spiral: center (cx,cy), start angle a0 (deg),
  // sweep (deg), radius growing from r0 to r1, width tapering w0 -> w1.
  strokeSpiral(cx, cy, a0, sweep, r0, r1, w0, w1, c) {
    const steps = Math.max(24, Math.ceil(Math.abs(sweep) / 4));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const a = ((a0 + sweep * t) * Math.PI) / 180;
      const r = r0 + (r1 - r0) * t;
      const x = cx + r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      const w = w0 + (w1 - w0) * t;
      this.disc(x, y, w / 2, c);
    }
  }
  // Stroke a polyline as one continuous calligraphic stroke: Chaikin
  // corner-cutting smooths it, and widthFn(t) varies the pen along it.
  strokePath(pts, widthFn, c) {
    let p = pts;
    for (let it = 0; it < 2; it++) {
      const out = [p[0]];
      for (let i = 0; i < p.length - 1; i++) {
        const [x0, y0] = p[i];
        const [x1, y1] = p[i + 1];
        out.push([x0 + (x1 - x0) * 0.25, y0 + (y1 - y0) * 0.25]);
        out.push([x0 + (x1 - x0) * 0.75, y0 + (y1 - y0) * 0.75]);
      }
      out.push(p[p.length - 1]);
      p = out;
    }
    const n = p.length;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      this.disc(p[i][0], p[i][1], widthFn(t) / 2, c);
    }
    for (let i = 0; i < n - 1; i++) {
      const [x0, y0] = p[i];
      const [x1, y1] = p[i + 1];
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.ceil(dist / 2);
      const r = widthFn((i + 0.5) / (n - 1)) / 2;
      for (let k = 1; k < steps; k++) {
        this.disc(x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps, r, c);
      }
    }
  }
}

// ============================================================================
// PNG encoder (truecolor RGB, no alpha, no EXIF — only IHDR/IDAT/IEND)
// ============================================================================
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0; // filter: none
    Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(
      raw,
      y * (w * 3 + 1) + 1
    );
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type 2 = truecolor RGB, no alpha
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ============================================================================
// Stroke font — single-line capitals + digits on a 5x7 grid (y down).
// Each glyph is a list of polylines; rendered with the round pen, which gives
// an engraved, print-like lettering. Only uppercase + digits + . / · - needed.
// ============================================================================
const GLYPHS = {
  A: [[[0, 7], [2.5, 0], [5, 7]], [[1.3, 4.6], [3.7, 4.6]]],
  B: [
    [[0, 0], [0, 7]],
    [[0, 0], [3, 0], [4.5, 1], [4.5, 2.2], [3.2, 3.5], [0, 3.5]],
    [[0, 3.5], [3, 3.5], [4.5, 4.5], [4.5, 6], [3, 7], [0, 7]],
  ],
  C: [[[5, 1.5], [4, 0.5], [2.5, 0], [1, 0.5], [0, 1.5], [0, 5.5], [1, 6.5], [2.5, 7], [4, 6.5], [5, 5.5]]],
  D: [[[0, 0], [0, 7]], [[0, 0], [3, 0], [5, 2], [5, 5], [3, 7], [0, 7]]],
  E: [[[5, 0], [0, 0], [0, 7], [5, 7]], [[0, 3.5], [3.5, 3.5]]],
  F: [[[5, 0], [0, 0], [0, 7]], [[0, 3.5], [3.5, 3.5]]],
  G: [[[5, 1.5], [4, 0.5], [2.5, 0], [1, 0.5], [0, 1.5], [0, 5.5], [1, 6.5], [2.5, 7], [4, 6.5], [5, 5.5], [5, 3.5], [3, 3.5]]],
  H: [[[0, 0], [0, 7]], [[5, 0], [5, 7]], [[0, 3.5], [5, 3.5]]],
  I: [[[0, 0], [5, 0]], [[2.5, 0], [2.5, 7]], [[0, 7], [5, 7]]],
  J: [[[5, 0], [5, 5.5], [4, 6.5], [2.5, 7], [1, 6.5], [0, 5.5]]],
  K: [[[0, 0], [0, 7]], [[5, 0], [0, 3.5], [5, 7]]],
  L: [[[0, 0], [0, 7], [5, 7]]],
  M: [[[0, 7], [0, 0], [2.5, 3.5], [5, 0], [5, 7]]],
  N: [[[0, 7], [0, 0], [5, 7], [5, 0]]],
  O: [[[2.5, 0], [4, 0.5], [5, 2], [5, 5], [4, 6.5], [2.5, 7], [1, 6.5], [0, 5], [0, 2], [1, 0.5], [2.5, 0]]],
  P: [[[0, 7], [0, 0], [3.5, 0], [5, 1.5], [5, 3], [3.5, 3.5], [0, 3.5]]],
  Q: [
    [[2.5, 0], [4, 0.5], [5, 2], [5, 5], [4, 6.5], [2.5, 7], [1, 6.5], [0, 5], [0, 2], [1, 0.5], [2.5, 0]],
    [[3.2, 5], [5, 7]],
  ],
  R: [
    [[0, 7], [0, 0], [3.5, 0], [5, 1.5], [5, 3], [3.5, 3.5], [0, 3.5]],
    [[3, 3.5], [5, 7]],
  ],
  S: [[[5, 1], [4, 0.3], [2.5, 0], [1, 0.3], [0.3, 1.5], [1, 3], [2.5, 3.5], [4, 4], [4.7, 5.5], [3.5, 7], [2, 7], [0.5, 6.5]]],
  T: [[[0, 0], [5, 0]], [[2.5, 0], [2.5, 7]]],
  U: [[[0, 0], [0, 5.5], [1, 6.5], [2.5, 7], [4, 6.5], [5, 5.5], [5, 0]]],
  V: [[[0, 0], [2.5, 7], [5, 0]]],
  W: [[[0, 0], [1.2, 7], [2.5, 4], [3.8, 7], [5, 0]]],
  X: [[[0, 0], [5, 7]], [[5, 0], [0, 7]]],
  Y: [[[0, 0], [2.5, 3.5], [5, 0]], [[2.5, 3.5], [2.5, 7]]],
  Z: [[[0, 0], [5, 0], [0, 7], [5, 7]]],
  "0": [[[2.5, 0], [4, 0.5], [5, 2], [5, 5], [4, 6.5], [2.5, 7], [1, 6.5], [0, 5], [0, 2], [1, 0.5], [2.5, 0]]],
  "1": [[[1, 1.5], [2.5, 0], [2.5, 7]], [[0.5, 7], [4.5, 7]]],
  "2": [[[0.5, 1.5], [1.5, 0], [3.5, 0], [4.5, 1.5], [4.5, 3], [0.5, 7], [4.5, 7]]],
  "3": [
    [[0.5, 0.5], [2, 0], [3.5, 0], [4.5, 1], [4, 2.5], [2.5, 3.5]],
    [[2.5, 3.5], [4, 4.5], [4.5, 6], [3.5, 7], [2, 7], [0.5, 6.5]],
  ],
  "4": [[[3.5, 0], [0, 5], [4.5, 5]], [[3.5, 0], [3.5, 7]]],
  "5": [[[4.5, 0], [0.5, 0], [0.5, 3], [3, 3], [4.5, 4.5], [4.5, 6], [3, 7], [1, 7], [0, 6]]],
  "6": [[[4.5, 1], [3, 0], [1, 0.5], [0, 2.5], [0, 5.5], [1.5, 7], [3.5, 7], [4.5, 5.5], [4.5, 3.5], [3, 2.5], [1, 2.5]]],
  "7": [[[0, 0], [5, 0], [2.5, 7]]],
  "8": [
    [[2.5, 0], [4, 0.5], [4.5, 1.5], [4, 3], [2.5, 3.5], [1, 3], [0.5, 1.5], [1, 0.5], [2.5, 0]],
    [[2.5, 3.5], [4, 4], [4.5, 5], [4, 6.5], [2.5, 7], [1, 6.5], [0.5, 5], [1, 4], [2.5, 3.5]],
  ],
  "9": [[[0.5, 6], [2, 7], [4, 6.5], [4.5, 4.5], [4.5, 1.5], [3, 0], [1, 0], [0, 1.5], [0, 3.5], [1.5, 4.5], [3.5, 4.5]]],
  ".": "dot-low",
  "·": "dot-mid",
  "/": [[[4, 0], [1, 7]]],
  "-": [[[0.5, 3.5], [4.5, 3.5]]],
  " ": [],
};

function textWidth(text, scale, tracking) {
  let w = 0;
  for (const ch of text) {
    if (ch === " ") w += 3 * scale + tracking;
    else if (ch === "." || ch === "·") w += 2.4 * scale + tracking;
    else w += 6 * scale + tracking;
  }
  return w - tracking;
}

// Draw text centered at cx, top edge at y. scale = px per grid unit.
function drawText(cv, text, cx, y, scale, color, tracking = 0) {
  const w = textWidth(text, scale, tracking);
  let x = cx - w / 2;
  const pen = Math.max(1.4, scale * 0.52);
  for (const ch of text) {
    if (ch === " ") {
      x += 3 * scale + tracking;
      continue;
    }
    if (ch === ".") {
      cv.disc(x + 1.2 * scale, y + 6.4 * scale, Math.max(1, scale * 0.42), color);
      x += 2.4 * scale + tracking;
      continue;
    }
    if (ch === "·") {
      cv.disc(x + 1.2 * scale, y + 3.4 * scale, Math.max(1, scale * 0.42), color);
      x += 2.4 * scale + tracking;
      continue;
    }
    const glyph = GLYPHS[ch];
    if (!glyph) {
      x += 6 * scale + tracking;
      continue;
    }
    for (const stroke of glyph) {
      const pts = stroke.map(([gx, gy]) => [x + gx * scale, y + gy * scale]);
      cv.strokePolyline(pts, pen, color);
    }
    x += 6 * scale + tracking;
  }
}

// ============================================================================
// Music layout
// ============================================================================
const DIATONIC = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };

function stepOf(note) {
  return note.octave * 7 + DIATONIC[note.pitch];
}
function yOfStep(step) {
  return STAFF_BOTTOM - (step - STEP_E4) * (S / 2);
}
function noteName(note) {
  return note.pitch + String(note.octave);
}

// x positions: spaced roughly by duration (unit px per beat).
function layoutNotes(melody) {
  const unit = 94;
  const xStart = 250;
  let cum = 0;
  return melody.notes.map((n) => {
    const cx = xStart + (cum + n.durationBeats / 2) * unit;
    cum += n.durationBeats;
    const step = stepOf(n);
    return { note: n, cx, cy: yOfStep(step), step, up: step < MIDDLE_STEP };
  });
}

function fillDiamond(cv, cx, cy, r, c) {
  for (let dy = -r; dy <= r; dy++) {
    const w = r - Math.abs(dy);
    cv.fillRect(cx - w, cy + dy, w * 2 + 1, 1, c);
  }
}

// --- Treble clef, drawn as ONE continuous calligraphic stroke -----------
// Tail -> sweep up -> top loop -> descend -> spiral around the G line.
// The pen tapers at both ends (tail tip and spiral centre).
function drawClef(cv) {
  const pts = [
    // Tail hook, sweeping up through the staff.
    [168, 655], [150, 660], [138, 640], [140, 605], [152, 570],
    [165, 540], [170, 505], [168, 470], [162, 435],
    // Top loop (teardrop above the staff).
    [150, 405], [138, 385], [142, 365], [158, 358], [172, 368],
    [176, 388], [168, 408], [152, 422],
    // Descend back toward the G line.
    [148, 450], [152, 490], [155, 525],
  ];
  // Spiral around the G line: 1.5 clockwise turns, radius 38 -> 8.
  for (let a = 270; a <= 810; a += 45) {
    const r = 38 - ((a - 270) / 540) * 30;
    const rad = (a * Math.PI) / 180;
    pts.push([160 + r * Math.cos(rad), G_LINE_Y + r * Math.sin(rad)]);
  }
  cv.strokePath(
    pts,
    (t) => 4.2 + 4.3 * Math.sin(Math.PI * Math.pow(Math.min(t, 1), 0.85)),
    INK
  );
}

// --- Notes ------------------------------------------------------------------
const HEAD_RX = 17;
const HEAD_RY = 11;
const HEAD_ROT = -0.35; // ~-20 degrees
const STEM_LEN = 3.5 * S; // 112
const STEM_W = 4;

function drawLedgerLines(cv, item) {
  const ledgers = [];
  if (item.step <= 28) {
    for (let ls = 28; ls >= item.step; ls -= 2) ledgers.push(ls);
  } else if (item.step >= 40) {
    for (let ls = 40; ls <= item.step; ls += 2) ledgers.push(ls);
  }
  for (const ls of ledgers) {
    cv.fillRect(item.cx - 24, yOfStep(ls) - 1, 48, 3, STAFF_C);
  }
}

function drawFlag(cv, item, stemX) {
  // Isolated eighth note: a curved hook at the free end of the stem.
  if (item.up) {
    const tipY = item.cy - STEM_LEN;
    cv.strokeBezier(
      [stemX + 2, tipY],
      [stemX + 26, tipY + 6],
      [stemX + 24, tipY + 38],
      [stemX + 4, tipY + 54],
      (t) => 6 - 3.5 * t,
      INK
    );
  } else {
    const tipY = item.cy + STEM_LEN;
    cv.strokeBezier(
      [stemX + 2, tipY],
      [stemX + 26, tipY - 6],
      [stemX + 24, tipY - 38],
      [stemX + 4, tipY - 54],
      (t) => 6 - 3.5 * t,
      INK
    );
  }
}

function drawNotes(cv, items) {
  // 1. Ledger lines (behind the noteheads).
  for (const it of items) drawLedgerLines(cv, it);
  // 2. Noteheads.
  for (const it of items) cv.ellipse(it.cx, it.cy, HEAD_RX, HEAD_RY, HEAD_ROT, INK);

  // 3. Stems, beaming consecutive eighths, flagging isolated ones.
  const stemX = (it) => (it.up ? it.cx + HEAD_RX - 3 : it.cx - HEAD_RX - 1);
  const stemTipY = (it) => (it.up ? it.cy - STEM_LEN : it.cy + STEM_LEN);

  // Find runs of consecutive eighth notes (length >= 2) to beam together.
  const beamed = new Set();
  let i = 0;
  while (i < items.length) {
    if (items[i].note.durationBeats === 0.5) {
      let j = i;
      while (j < items.length && items[j].note.durationBeats === 0.5) j++;
      if (j - i >= 2) {
        const run = items.slice(i, j);
        const ups = run.filter((r) => r.up).length;
        const up = ups * 2 >= run.length; // majority (ties: up)
        // In a beamed group every stem sits on the group's side.
        const bx = (r) => (up ? r.cx + HEAD_RX - 3 : r.cx - HEAD_RX - 1);
        let beamY;
        if (up) {
          beamY = Math.min(...run.map((r) => r.cy - STEM_LEN));
          for (const r of run) {
            cv.fillRect(bx(r), beamY, STEM_W, r.cy + 4 - beamY, INK);
          }
        } else {
          beamY = Math.max(...run.map((r) => r.cy + STEM_LEN));
          for (const r of run) {
            cv.fillRect(bx(r), r.cy - 4, STEM_W, beamY + 10 - (r.cy - 4), INK);
          }
        }
        const x0 = Math.min(...run.map(bx));
        const x1 = Math.max(...run.map(bx));
        cv.fillRect(x0, beamY, x1 - x0 + STEM_W, 10, INK);
        for (let k = i; k < j; k++) beamed.add(k);
      }
      i = j;
    } else {
      i++;
    }
  }

  // 4. Stems + flags for notes that were not beamed.
  items.forEach((it, idx) => {
    if (beamed.has(idx)) return;
    const x = stemX(it);
    if (it.up) cv.fillRect(x, it.cy - STEM_LEN, STEM_W, STEM_LEN + 4, INK);
    else cv.fillRect(x, it.cy - 4, STEM_W, STEM_LEN + 4, INK);
    if (it.note.durationBeats === 0.5) drawFlag(cv, it, x);
  });
}

// ============================================================================
// Full render
// ============================================================================
function render(cv, melody) {
  // Frame.
  cv.fillRect(30, 30, 964, 2, INK);
  cv.fillRect(30, 992, 964, 2, INK);
  cv.fillRect(30, 30, 2, 964, INK);
  cv.fillRect(992, 30, 2, 964, INK);

  // Title block (mirrors the SYMPHONY profile: section name + Melody No.).
  drawText(cv, "SYMPHONY", 512, 100, 3.5, MUTED, 6);
  drawText(cv, "YOUR MELODY", 512, 138, 7.5, INK, 3);
  drawText(cv, "MELODY NO. " + melody.melodyNo, 512, 212, 4.5, ACCENT, 2);
  cv.fillRect(372, 278, 140, 1.5, MUTED);
  cv.fillRect(512, 278, 140, 1.5, MUTED);
  fillDiamond(cv, 512, 278, 6, ACCENT);
  const melodyLine = melody.notes.map(noteName).join(" · ");
  drawText(cv, melodyLine, 512, 300, 2.8, MUTED, 1);

  // Staff: five lines, thin barline at the start, light-heavy at the end.
  for (let k = 0; k < 5; k++) {
    cv.fillRect(STAFF_X0, STAFF_TOP + k * S - 1, STAFF_X1 - STAFF_X0, 2, STAFF_C);
  }
  cv.fillRect(STAFF_X0, STAFF_TOP, 2, 4 * S, STAFF_C);
  cv.fillRect(852, STAFF_TOP, 2, 4 * S, STAFF_C);
  cv.fillRect(858, STAFF_TOP, 8, 4 * S, STAFF_C);

  // Clef + notes.
  drawClef(cv);
  const items = layoutNotes(melody);
  drawNotes(cv, items);

  // Labels under each note: pitch + octave, and duration in beats.
  for (const it of items) {
    drawText(cv, noteName(it.note), it.cx, 655, 3, INK, 1);
    drawText(
      cv,
      it.note.durationBeats === 1 ? "1" : "1/2",
      it.cx,
      692,
      2.2,
      MUTED,
      1
    );
  }

  // Footer ornament + line.
  fillDiamond(cv, 512, 822, 5, ACCENT);
  drawText(cv, "EIGHT NOTES · ONE MEASURE", 512, 845, 2.5, MUTED, 2);
}

// ============================================================================
// main
// ============================================================================
const outDir = process.env.OUTPUT_DIR || "/output";
const cv = new Canvas(W, H, PAPER);
render(cv, PLACEHOLDER_MELODY);
const png = encodePNG(W, H, cv.buf);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "entry.png"), png);
