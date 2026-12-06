// Generates Nikbot's starter soundboard into sounds/ by synthesizing each
// effect with ffmpeg (bundled via ffmpeg-static) — nothing is downloaded.
// They're intentionally simple/cheesy. Drop real .mp3/.wav files into
// sounds/ to add or replace effects; the file name becomes the effect name.
//
// Usage: node scripts/generateSounds.js            (skips files that exist)
//        node scripts/generateSounds.js --force    (regenerates all)

const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const ffmpegPath = require("ffmpeg-static");

const OUT_DIR = path.join(__dirname, "..", "sounds");
const force = process.argv.includes("--force");

// Each effect is an ffmpeg aevalsrc expression of t (seconds) → sample in -1..1.
const PI = "PI";
const sine = (f, t = "t") => `sin(2*${PI}*${f}*${t})`;
const square = (f, t = "t") => `(2*gt(sin(2*${PI}*${f}*${t})\\,0)-1)`;
const noise = "(2*random(0)-1)";
const window = (a, b) => `between(t\\,${a}\\,${b})`;
const decay = (start, rate) => `exp(-${rate}*(t-${start}))`;

const EFFECTS = {
  rimshot: {
    // ba-dum-tss
    d: 1.4,
    expr: [
      `${window(0, 0.25)}*${sine(190)}*${decay(0, 22)}*0.9`,
      `${window(0.2, 0.5)}*${sine(130, "(t-0.2)")}*${decay(0.2, 18)}*0.9`,
      `${window(0.45, 1.4)}*${noise}*${decay(0.45, 5)}*0.35`,
    ].join("+"),
  },
  sad_trombone: {
    // wah wah wah waaaah
    d: 2.6,
    expr: [
      [0.0, 0.42, 233], [0.45, 0.87, 220], [0.9, 1.32, 208],
    ].map(([a, b, f]) => `${window(a, b)}*(${sine(f)}+0.5*${sine(f * 2)}+0.3*${sine(f * 3)})*0.35`)
      .concat(`${window(1.35, 2.6)}*(sin(2*${PI}*196*t+4*sin(2*${PI}*6*t))+0.5*sin(2*${PI}*392*t+8*sin(2*${PI}*6*t)))*0.35*${decay(1.35, 0.8)}`)
      .join("+"),
  },
  airhorn: {
    // three blasts
    d: 1.6,
    expr: `(${window(0, 0.3)}+${window(0.38, 0.68)}+${window(0.76, 1.6)})*(${square(466)}+${square(554)}+0.6*${square(698)})*0.18`,
  },
  crickets: {
    d: 2.4,
    expr: `gt(sin(2*${PI}*3*t)\\,0.3)*gt(sin(2*${PI}*45*t)\\,0)*${sine(4600)}*0.25`,
  },
  ding: {
    d: 1.5,
    expr: `(${sine(1320)}+0.4*${sine(2640)})*${decay(0, 3)}*0.5`,
  },
  drumroll: {
    // roll, then a crash
    d: 2.6,
    expr: [
      `${window(0, 1.9)}*${noise}*(0.5+0.5*sin(2*${PI}*18*t))*(0.15+0.12*t)`,
      `${window(1.9, 2.6)}*(${noise}*0.5+${sine(90, "(t-1.9)")}*0.6)*${decay(1.9, 4)}`,
    ].join("+"),
  },
  boing: {
    d: 1.2,
    expr: `sin(2*${PI}*(220*t+60*sin(2*${PI}*9*t)/(2*${PI}*9)*${decay(0, 2)}))*${decay(0, 3)}*0.6`,
  },
  wrong_buzzer: {
    d: 0.9,
    expr: `${square(110)}*0.25*${window(0, 0.85)}`,
  },
  victory: {
    // da-da-da-DAAA
    d: 1.8,
    expr: [
      [0.0, 0.14, 523], [0.16, 0.3, 523], [0.32, 0.46, 523], [0.5, 1.8, 698],
    ].map(([a, b, f]) => `${window(a, b)}*(${square(f)}*0.15+${sine(f)}*0.25)`).join("+"),
  },
};

fs.mkdirSync(OUT_DIR, { recursive: true });

for (const [name, { d, expr }] of Object.entries(EFFECTS)) {
  const out = path.join(OUT_DIR, `${name}.mp3`);
  if (fs.existsSync(out) && !force) {
    console.log(`skip  ${name} (exists)`);
    continue;
  }
  execFileSync(ffmpegPath, [
    "-y", "-loglevel", "error",
    "-f", "lavfi", "-i", `aevalsrc=exprs=${expr}:s=44100:d=${d}`,
    "-af", "volume=0.9,alimiter=limit=0.9",
    "-ac", "1", "-b:a", "128k", out,
  ]);
  console.log(`made  ${name}.mp3`);
}
