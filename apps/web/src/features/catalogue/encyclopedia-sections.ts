/** These links identify reading sections. The active Type still decides which fields an editor may propose. */
export const encyclopediaSections = {
  'rezics:background': '#detail-creation',
  'rezics:history': '#detail-history',
  'rezics:culturalImpact': '#detail-impact',
} as const;

export function encyclopediaProperty(id: string): id is keyof typeof encyclopediaSections {
  return Object.hasOwn(encyclopediaSections, id);
}

export function encyclopediaFieldForFragment(fragment: string): keyof typeof encyclopediaSections | undefined {
  return Object.keys(encyclopediaSections).find(
    (id): id is keyof typeof encyclopediaSections => encyclopediaProperty(id) && encyclopediaSections[id] === fragment,
  );
}
