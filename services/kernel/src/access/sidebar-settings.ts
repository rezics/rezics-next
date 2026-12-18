import { Type, type Static } from 'typebox';
import { Value } from 'typebox/value';

const closed = { additionalProperties: false } as const;
const key = Type.String({ minLength: 1, maxLength: 512, pattern: '^[^\\s\\u0000-\\u001f\\u007f]+$' });
const keys = Type.Array(key, { maxItems: 256, uniqueItems: true });
const directory = Type.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });

export const sidebarSettingsSchema = Type.Object(
  {
    sections: Type.Array(
      Type.Object(
        {
          id: key,
          title: Type.Optional(Type.String({ minLength: 1, maxLength: 80, pattern: '^[^\\u0000-\\u001f\\u007f]+$' })),
          visible: Type.Boolean(),
          collapsed: Type.Boolean(),
          limit: Type.Integer({ minimum: 0, maximum: 256 }),
          items: keys,
        },
        closed,
      ),
      { maxItems: 32 },
    ),
    favorites: keys,
    hidden: keys,
    directories: Type.Object({ zone: Type.Optional(directory), realm: Type.Optional(directory) }, closed),
  },
  {
    ...closed,
    description: 'Private sidebar layout. Section IDs must be unique. At most 48 KiB of compact UTF-8 JSON.',
  },
);

export type SidebarSettings = Static<typeof sidebarSettingsSchema>;

export function isSidebarSettings(value: unknown): value is SidebarSettings {
  if (!Value.Check(sidebarSettingsSchema, value)) return false;
  const ids = new Set<string>();
  const validText = (text: string) => text.isWellFormed();
  for (const { id, title, items } of value.sections) {
    if (ids.has(id) || !validText(id) || !items.every(validText)) return false;
    if (title !== undefined && (!title.trim() || !validText(title))) return false;
    ids.add(id);
  }
  if (!value.favorites.every(validText) || !value.hidden.every(validText)) return false;
  return new TextEncoder().encode(JSON.stringify(value)).byteLength <= 48 * 1024;
}
