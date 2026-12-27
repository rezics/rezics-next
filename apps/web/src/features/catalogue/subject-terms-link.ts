export function termsLanguageFromHash(hash: string) {
  return /^#?language-([a-zA-Z0-9-]{1,64})$/.exec(hash)?.[1];
}

export function termsLanguageFragment(language: string | null | undefined) {
  if (!language) return '';
  const fragment = `#language-${language}`;
  return termsLanguageFromHash(fragment) ? fragment : '';
}

/** A presentation hint only. The editor reads the exact Subject and its current terms again. */
export type FileDescriptionEntry = 'file' | 'same-name';

export function fileDescriptionEntry(search: string): FileDescriptionEntry | undefined {
  if (search === '?fileDescription=file') return 'file';
  if (search === '?fileDescription=same-name') return 'same-name';
}

export function fileDescriptionHref(href: string, entry: FileDescriptionEntry, language: string | null | undefined) {
  return `${href}?fileDescription=${entry}${termsLanguageFragment(language)}`;
}
