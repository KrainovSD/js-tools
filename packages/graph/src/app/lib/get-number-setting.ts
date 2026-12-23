export function getNumberSetting(value: unknown, fallback?: number) {
  return typeof value === "number" ? value : fallback;
}
