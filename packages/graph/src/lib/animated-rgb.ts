import { fadeRgbToBytes, parseColorToBytes, rgbAnimationByProgressBytes } from "./colors";

export const RGB_ANIMATION_STEPS = 64;

export function quantizeProgress(progress: number, steps: number = RGB_ANIMATION_STEPS): number {
  const step = Math.round(progress * steps);
  const bounded = step < 0 ? 0 : step > steps ? steps : step;
  return bounded / steps;
}

const CACHE_MAX_ENTRIES = 512;

const animationScratch = new Uint8Array(3);
const fadeScratch = new Uint8Array(3);

export type RgbStringCache = {
  animated: (fromColor: string, toColor: string, progress: number) => string | undefined;
  faded: (fromColor: string, fade: number, progress: number) => string | undefined;
};

export function createRgbStringCache(): RgbStringCache {
  const parsedColors = new Map<string, Uint8Array>();
  const animatedStrings = new Map<string, Map<string, string[]>>();
  const fadedStrings = new Map<number, Map<string, string[]>>();

  function getParsedColor(color: string): Uint8Array | undefined {
    const cached = parsedColors.get(color);
    if (cached) {
      return cached;
    }
    const bytes = new Uint8Array(4);
    if (!parseColorToBytes(color, bytes, 0)) {
      return undefined;
    }
    if (parsedColors.size >= CACHE_MAX_ENTRIES) {
      parsedColors.clear();
    }
    parsedColors.set(color, bytes);
    return bytes;
  }

  function buildSteps(fromColor: string, toBytes: Uint8Array): string[] {
    const fromBytes = getParsedColor(fromColor);
    if (!fromBytes) {
      return [];
    }
    const strings = new Array<string>(RGB_ANIMATION_STEPS + 1);
    for (let step = 0; step <= RGB_ANIMATION_STEPS; step++) {
      rgbAnimationByProgressBytes(fromBytes, toBytes, step / RGB_ANIMATION_STEPS, animationScratch);
      strings[step] = `rgb(${animationScratch[0]}, ${animationScratch[1]}, ${animationScratch[2]})`;
    }
    return strings;
  }

  function animated(fromColor: string, toColor: string, progress: number): string | undefined {
    const toBytes = getParsedColor(toColor);
    if (!toBytes) return undefined;
    let byFrom = animatedStrings.get(toColor);
    if (!byFrom) {
      if (animatedStrings.size >= CACHE_MAX_ENTRIES) animatedStrings.clear();
      byFrom = new Map();
      animatedStrings.set(toColor, byFrom);
    }
    let strings = byFrom.get(fromColor);
    if (!strings) {
      strings = buildSteps(fromColor, toBytes);
      if (strings.length === 0) return undefined;
      if (byFrom.size >= CACHE_MAX_ENTRIES) byFrom.clear();
      byFrom.set(fromColor, strings);
    }
    return strings[Math.round(progress * RGB_ANIMATION_STEPS)];
  }

  function faded(fromColor: string, fade: number, progress: number): string | undefined {
    const fromBytes = getParsedColor(fromColor);
    if (!fromBytes) {
      return undefined;
    }
    let byFrom = fadedStrings.get(fade);
    if (!byFrom) {
      if (fadedStrings.size >= CACHE_MAX_ENTRIES) {
        fadedStrings.clear();
      }
      byFrom = new Map();
      fadedStrings.set(fade, byFrom);
    }
    let strings = byFrom.get(fromColor);
    if (!strings) {
      fadeRgbToBytes(fromBytes, fade, fadeScratch);
      strings = buildSteps(fromColor, fadeScratch);
      if (strings.length === 0) {
        return undefined;
      }
      if (byFrom.size >= CACHE_MAX_ENTRIES) {
        byFrom.clear();
      }
      byFrom.set(fromColor, strings);
    }
    return strings[Math.round(progress * RGB_ANIMATION_STEPS)];
  }

  return { animated, faded };
}
