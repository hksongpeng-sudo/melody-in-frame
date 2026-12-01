# Melody in Frame — SYMPHONY "Your Melody" image generator

[![make.fun](https://make.fun/badge/u-akun-cuan-melody-in-frame-show-your-symphony-de85daa2.svg)](https://make.fun/bounty/u-akun-cuan-melody-in-frame-show-your-symphony-de85daa2)
[![rank](https://make.fun/badge/u-akun-cuan-melody-in-frame-show-your-symphony-de85daa2/hksongpeng-sudo/melody-in-frame/rank.svg)](https://make.fun/bounty/u-akun-cuan-melody-in-frame-show-your-symphony-de85daa2)
[![reward](https://make.fun/badge/u-akun-cuan-melody-in-frame-show-your-symphony-de85daa2/hksongpeng-sudo/melody-in-frame/reward.svg)](https://make.fun/bounty/u-akun-cuan-melody-in-frame-show-your-symphony-de85daa2)

Entry for the make.fun bounty [**"Melody in Frame: Show Your SYMPHONY Prelude Notes"**](https://make.fun/bounty/u-akun-cuan-melody-in-frame-show-your-symphony-de85daa2)
($10, 8 places). `main.ts` draws the user's SYMPHONY "Your Melody" section
as a 1024×1024 RGB PNG: 8 notes on a treble staff in a single measure, plus
the Melody No. — entirely by code (no screenshots, photos or downloaded
images).

## What the image shows

- Warm off-white paper, thin ink frame, print-like layout.
- Header: `SYMPHONY` eyebrow, `YOUR MELODY` title, `MELODY NO. N` in a
  restrained deep-teal accent, then the melody written out as note names
  (`C5 · D5 · E5 · …`), matching how the SYMPHONY profile lists a melody.
- One 5-line treble staff, one measure: treble clef (single continuous
  calligraphic stroke: tail → top loop → spiral around the G line),
  light-heavy barline at the end.
- Each note shows pitch + octave (staff position), duration (quarter note =
  1 beat, eighth note with flag/beam = 1/2 beat), plus a printed label under
  the staff with its name (`C5`) and duration (`1` / `1/2`). Ledger lines
  below (C4) and above (A5) as needed. Consecutive eighth notes are beamed;
  isolated ones get flags.

## How to run

```sh
node main.ts            # writes entry.png to /output (default)
OUTPUT_DIR=./out node main.ts   # local override for testing
```

Node 22, standard library only. No network, no wall-clock, no randomness —
two runs produce byte-identical output.

## How to swap in the real melody (one-spot edit)

Edit the `PLACEHOLDER_MELODY` constant at the top of `main.ts` — nothing
else needs to change:

```js
const PLACEHOLDER_MELODY = {
  melodyNo: 370,                 // <- the Prelude Pass / Sheet number
  notes: [
    { pitch: "C", octave: 5, durationBeats: 1 },    // 1 = quarter note
    { pitch: "D", octave: 5, durationBeats: 0.5 },  // 0.5 = eighth note
    // ... exactly 8 notes, pitches from C4 D4 E4 G4 A4 C5 D5 E5 G5 A5
  ],
};
```

The renderer derives everything from this constant: staff positions
(treble clef, E4 bottom line … F5 top line, ledger lines for C4/D4 and
G5/A5), stem direction (below the middle line = up, at/above = down),
flags vs. beams, the note-name line, and the `MELODY NO.` heading.

## How it is drawn (all from scratch)

- **PNG encoder**: raw RGB scanlines + `zlib.deflateSync` + hand-rolled
  CRC32; only `IHDR`/`IDAT`/`IEND` chunks — no alpha channel, no EXIF.
- **Text**: a single-line stroke font (capitals + digits + `.` `·` `/` `-`)
  drawn with a round pen — no font files, no canvas libraries.
- **Treble clef**: one continuous stroke path (Chaikin-smoothed polyline)
  with a pen that tapers at both ends — no text glyphs, no images.
- **Notes**: rotated-ellipse heads, stems, bezier flags, beamed groups.
