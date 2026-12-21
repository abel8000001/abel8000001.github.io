const MORSE_TABLE: Readonly<Record<string, string>> = {
  A: ".-",
  B: "-...",
  C: "-.-.",
  D: "-..",
  E: ".",
  F: "..-.",
  G: "--.",
  H: "....",
  I: "..",
  J: ".---",
  K: "-.-",
  L: ".-..",
  M: "--",
  N: "-.",
  O: "---",
  P: ".--.",
  Q: "--.-",
  R: ".-.",
  S: "...",
  T: "-",
  U: "..-",
  V: "...-",
  W: ".--",
  X: "-..-",
  Y: "-.--",
  Z: "--..",
  "0": "-----",
  "1": ".----",
  "2": "..---",
  "3": "...--",
  "4": "....-",
  "5": ".....",
  "6": "-....",
  "7": "--...",
  "8": "---..",
  "9": "----.",
};

export type MorseOptions = {
  unitSeconds?: number;
  wordGapUnits?: number;
  rampSeconds?: number;
};

export type MorseSampler = {
  sample: (timeSeconds: number) => number;
  cycleDuration: number;
};

type Interval = readonly [start: number, end: number];

/**
 * Creates a smooth repeating International Morse code envelope sampler (0..1).
 */
export function createMorseSampler(
  text: string,
  options: MorseOptions = {}
): MorseSampler {
  const unitSeconds = options.unitSeconds ?? 0.18;
  const wordGapUnits = options.wordGapUnits ?? 10;
  const rampSeconds = options.rampSeconds ?? 0.032;

  const intervals: Interval[] = [];
  let cursorUnits = 0;

  const words = text
    .toUpperCase()
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);

  for (let w = 0; w < words.length; w++) {
    const word = words[w];
    let emittedInWord = false;

    for (let c = 0; c < word.length; c++) {
      const code = MORSE_TABLE[word[c]];
      if (!code) {
        continue;
      }

      if (emittedInWord) {
        cursorUnits += 3;
      }
      emittedInWord = true;

      for (let s = 0; s < code.length; s++) {
        if (s > 0) {
          cursorUnits += 1;
        }
        const durationUnits = code[s] === "-" ? 3 : 1;
        intervals.push([
          cursorUnits * unitSeconds,
          (cursorUnits + durationUnits) * unitSeconds,
        ]);
        cursorUnits += durationUnits;
      }
    }

    if (w < words.length - 1 && emittedInWord) {
      cursorUnits += 7;
    }
  }

  if (intervals.length > 0) {
    cursorUnits += wordGapUnits;
  }

  const cycleDuration = Math.max(cursorUnits * unitSeconds, unitSeconds);

  const sample = (timeSeconds: number): number => {
    if (intervals.length === 0) {
      return 0;
    }

    const t = ((timeSeconds % cycleDuration) + cycleDuration) % cycleDuration;

    for (let i = 0; i < intervals.length; i++) {
      const [start, end] = intervals[i];
      if (t >= start && t <= end) {
        const r = Math.min(rampSeconds, (end - start) * 0.45);
        if (r <= 0) {
          return 1;
        }
        return smoothstep(start, start + r, t) * (1 - smoothstep(end - r, end, t));
      }
    }

    return 0;
  };

  return { sample, cycleDuration };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
