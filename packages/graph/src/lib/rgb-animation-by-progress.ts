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
