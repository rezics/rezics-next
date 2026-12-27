import settings from '../../../../project.inlang/settings.json' with { type: 'json' };

// Bare project and catalogue IDs require no pasted-link resolution.
export const citationId = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export function validOrigin(value: string) {
  return (
    typeof value === 'string' && /^https?:\/\//.test(value) && URL.canParse(value) && new URL(value).origin === value
  );
}

/** Edition exports always use the same locale, independent of the reader's interface. */
export function citationPath(id: string, locale: string = settings.baseLocale) {
  return `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(id)}`;
}
