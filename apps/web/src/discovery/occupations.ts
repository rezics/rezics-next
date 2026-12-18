const roles = ['writers', 'video', 'artists', 'developers'] as const;
export type Role = (typeof roles)[number];
export type Occupations = Partial<Record<Role, string>>;

/** The public index can bind each shortcut to an exact occupation Concept in this deployment. */
export function occupationIds(value: unknown): Occupations {
  if (typeof value !== 'string' || value.length > 1024) return {};
  const params = new URLSearchParams(value);
  const ids: Occupations = {};
  for (const role of roles) {
    const id = params.get(role);
    if (id && /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))
      ids[role] = id.toLowerCase();
  }
  return ids;
}
