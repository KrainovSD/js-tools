export function fadeRgbToBytes(color: Uint8Array, fade: number, target: Uint8Array, offset = 0) {
  const gray = (color[0] + color[1] + color[2]) / 3;

  target[offset] = color[0] * fade + gray * (1 - fade);
  target[offset + 1] = color[1] * fade + gray * (1 - fade);
  target[offset + 2] = color[2] * fade + gray * (1 - fade);
}
