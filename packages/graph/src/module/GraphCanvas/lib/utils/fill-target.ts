export function fillTargetFromObject(target: object, source: object) {
  const targetRecord = target as Record<string, unknown>;
  const sourceRecord = source as Record<string, unknown>;
  for (const key in sourceRecord) {
    if (!Object.hasOwn(sourceRecord, key)) {
      continue;
    }
    const value = sourceRecord[key];
    if (value !== undefined) {
      targetRecord[key] = value;
    }
  }
}
