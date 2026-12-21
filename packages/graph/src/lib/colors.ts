const colors = [
  "#1f77b4",
  "#ff7f0e",
  "#2ca02c",
  "#d62728",
  "#9467bd",
  "#8c564b",
  "#e377c2",
  "#7f7f7f",
  "#bcbd22",
  "#17becf",
];

export function colorGetter() {
  const chosenColors: Record<string, string> = {};
  let cursor = 0;
  return function color(key: string) {
    if (chosenColors[key]) return chosenColors[key];
    chosenColors[key] = colors[cursor];
    cursor++;
    if (cursor >= colors.length) cursor = 0;
    return chosenColors[key];
  };
}

export function fadeRgbToBytes(color: Uint8Array, fade: number, target: Uint8Array, offset = 0) {
  const gray = (color[0] + color[1] + color[2]) / 3;
  target[offset] = color[0] * fade + gray * (1 - fade);
  target[offset + 1] = color[1] * fade + gray * (1 - fade);
  target[offset + 2] = color[2] * fade + gray * (1 - fade);
}

export function rgbAnimationByProgressBytes(
  start: Uint8Array,
  end: Uint8Array,
  progress: number,
  target: Uint8Array,
  offset = 0,
): void {
  target[offset] = start[0] + (end[0] - start[0]) * progress;
  target[offset + 1] = start[1] + (end[1] - start[1]) * progress;
  target[offset + 2] = start[2] + (end[2] - start[2]) * progress;
}

export function parseColorToBytes(color: string, target: Uint8Array, offset = 0): boolean {
  if (color.length === 0) return false;

  const first = color.charCodeAt(0);
  if (first === HASH_CODE) {
    const start = 1;
    const length = color.length - start;
    if (length !== 3 && length !== 4 && length !== 6 && length !== 8) return false;
    let r = 0;
    let g = 0;
    let b = 0;
    let a = BYTE_MAX;
    if (length <= 4) {
      r = hexDigit(color.charCodeAt(start)) * 17;
      g = hexDigit(color.charCodeAt(start + 1)) * 17;
      b = hexDigit(color.charCodeAt(start + 2)) * 17;
      if (length === 4) a = hexDigit(color.charCodeAt(start + 3)) * 17;
    } else {
      r = hexDigit(color.charCodeAt(start)) * 16 + hexDigit(color.charCodeAt(start + 1));
      g = hexDigit(color.charCodeAt(start + 2)) * 16 + hexDigit(color.charCodeAt(start + 3));
      b = hexDigit(color.charCodeAt(start + 4)) * 16 + hexDigit(color.charCodeAt(start + 5));
      if (length === 8) {
        a = hexDigit(color.charCodeAt(start + 6)) * 16 + hexDigit(color.charCodeAt(start + 7));
      }
    }
    target[offset] = r;
    target[offset + 1] = g;
    target[offset + 2] = b;
    target[offset + 3] = a;
    return true;
  }

  const isRgb =
    first === R_CODE && color.charCodeAt(1) === G_CODE && color.charCodeAt(2) === B_CODE;
  if (!isRgb) {
    return false;
  }

  return parseRgbDigits(color, 3, target, offset);
}

const BYTE_MAX = 255;
const DIGIT_OFFSET = 48;
const DIGIT_MAX = 57;
const LOWER_A_CODE = 97;
const LOWER_F_CODE = 102;
const HEX_LETTER_OFFSET = 87;
const HASH_CODE = 35;
const DOT_CODE = 46;
const R_CODE = 114;
const G_CODE = 103;
const B_CODE = 98;

function hexDigit(code: number): number {
  if (code >= DIGIT_OFFSET && code <= DIGIT_MAX) return code - DIGIT_OFFSET;
  const lower = code | 32;
  return lower >= LOWER_A_CODE && lower <= LOWER_F_CODE ? lower - HEX_LETTER_OFFSET : 0;
}

function parseRgbDigits(color: string, start: number, target: Uint8Array, offset: number): boolean {
  let r = 0;
  let g = 0;
  let b = 0;
  let a = BYTE_MAX;
  let slot = 0;
  let value = 0;
  let fracDigits = 0;
  let hasValue = false;
  for (let i = start; i < color.length; i++) {
    const code = color.charCodeAt(i);
    if (code >= DIGIT_OFFSET && code <= DIGIT_MAX) {
      value = value * 10 + (code - DIGIT_OFFSET);
      if (fracDigits > 0) {
        fracDigits++;
      }
      hasValue = true;
      continue;
    }
    if (code === DOT_CODE) {
      fracDigits = 1;
      continue;
    }
    if (!hasValue) {
      continue;
    }
    const scaled = fracDigits > 0 ? value / 10 ** (fracDigits - 1) : value;
    if (slot === 0) {
      r = scaled;
    } else if (slot === 1) {
      g = scaled;
    } else if (slot === 2) {
      b = scaled;
    } else if (slot === 3) {
      a = Math.round(scaled * BYTE_MAX);
    }
    slot++;
    value = 0;
    fracDigits = 0;
    hasValue = false;
  }
  if (!hasValue && slot < 3) {
    return false;
  }
  target[offset] = r;
  target[offset + 1] = g;
  target[offset + 2] = b;
  target[offset + 3] = a;
  return true;
}
