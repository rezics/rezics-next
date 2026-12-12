import { t } from 'elysia';
import { favoriteExtensionPattern, launcherShortcuts, maxFavoriteExtensions } from './launcher-preferences.ts';

const closed = { additionalProperties: false } as const;
const shortcut = t.Unsafe<(typeof launcherShortcuts)[number]>(t.Union(launcherShortcuts.map((id) => t.Literal(id))));

/** Share the closed projection between the stored value and full replacement in account preferences. */
export const launcherPreferencesSchema = t.Object(
  {
    overlay: t.Optional(t.Object({ enabled: t.Boolean(), shortcut }, closed)),
    favoriteExtensions: t.Optional(
      t.Array(t.String({ pattern: favoriteExtensionPattern, maxLength: 97 }), {
        maxItems: maxFavoriteExtensions,
        uniqueItems: true,
      }),
    ),
  },
  closed,
);
