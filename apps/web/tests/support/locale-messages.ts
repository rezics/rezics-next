export type Messages = Readonly<Record<string, string>>;

// Browser assertions need the catalogue independently of the rendered page's locale selection.
const catalogues = new Map<string, Promise<Messages>>();

export function readMessages(locale: string): Promise<Messages> {
  const cached = catalogues.get(locale);
  if (cached) return cached;
  const loading: Promise<Messages> = Bun.file(new URL(`../../messages/${locale}.json`, import.meta.url)).json();
  catalogues.set(locale, loading);
  return loading;
}
