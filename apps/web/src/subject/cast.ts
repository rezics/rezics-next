/** A cast credit points to a performer. The portrayed Character is part of its identity. */
export const VOICE_PROPERTY = 'wdt:P725';
export const ACTOR_PROPERTY = 'wdt:P161';
export const CHARACTER_QUALIFIER = 'wdt:P453';
export const CAST_PROPERTIES = [VOICE_PROPERTY, ACTOR_PROPERTY] as const;

export function isCastProperty(property: unknown): property is (typeof CAST_PROPERTIES)[number] {
  return property === VOICE_PROPERTY || property === ACTOR_PROPERTY;
}
