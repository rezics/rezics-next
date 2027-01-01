export const providerLabels = { steam: 'Steam', xbox: 'Xbox', playstation: 'PlayStation', epic: 'Epic Games' };
export const subjectRoles = ['targetId', 'deviceId', 'softwareId', 'platformId'] as const;
export type SubjectRole = (typeof subjectRoles)[number];
export type FootprintScope = Partial<Record<SubjectRole, string>>;
export type FootprintAddress = Partial<Record<SubjectRole, string | undefined>> & {
  progressSessionId?: string | undefined;
  cursor?: string | undefined;
  providerCursor?: string | undefined;
  fromDay?: string | undefined;
  beforeDay?: string | undefined;
  add?: true | undefined;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

export function footprintAddress(value: Record<string, unknown>): FootprintAddress {
  const validId = (value: unknown) => (typeof value === 'string' && uuid.test(value) ? value : undefined);
  const validCursor = (value: unknown) =>
    typeof value === 'string' && value.length > 0 && value.length <= 2048 ? value : undefined;
  const validDay = (value: unknown) => (typeof value === 'string' && dayPattern.test(value) ? value : undefined);
  return {
    targetId: validId(value.targetId),
    deviceId: validId(value.deviceId),
    softwareId: validId(value.softwareId),
    platformId: validId(value.platformId),
    progressSessionId: validId(value.progressSessionId),
    cursor: validCursor(value.cursor),
    providerCursor: validCursor(value.providerCursor),
    fromDay: validDay(value.fromDay),
    beforeDay: validDay(value.beforeDay),
    add: value.add === true || value.add === 'true' ? true : undefined,
  };
}

export function footprintScope(address: FootprintAddress): FootprintScope {
  return Object.fromEntries(subjectRoles.flatMap((role) => (address[role] ? [[role, address[role]]] : [])));
}

/** Keep native occurrence order and the same UTC bucket as the duration read. */
export function footprintDays<Entry extends { startedAt?: string | undefined; day?: string | undefined }>(
  entries: readonly Entry[],
) {
  const days: { day: string | undefined; entries: Entry[] }[] = [];
  for (const entry of entries) {
    const day = entry.startedAt?.slice(0, 10) ?? entry.day;
    const last = days.at(-1);
    if (last && last.day === day) last.entries.push(entry);
    else days.push({ day, entries: [entry] });
  }
  return days;
}

export function afterFootprintWrite(address: FootprintAddress, provider: boolean): FootprintAddress {
  return { ...address, add: undefined, ...(provider ? { providerCursor: undefined } : { cursor: undefined }) };
}

/** A provider continuation belongs to the activity subject alone. */
export function updatedFilters(address: FootprintAddress, change: FootprintAddress): FootprintAddress {
  const next = { ...address, ...change, cursor: undefined, add: undefined };
  if (next.targetId !== address.targetId) next.providerCursor = undefined;
  return next;
}
