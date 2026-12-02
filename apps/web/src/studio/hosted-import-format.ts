import { canonicalLanguageKey } from '@rezics/definitions/language';
import { serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { safeDocumentUrl } from '@rezics/editor/reader';
import { HostedImportError, hostedImportLimits } from './hosted-import-archive';

export type HostedImportNotice = Readonly<{ kind: 'media' | 'language' | 'link' | 'markup'; value: string }>;
export type HostedImportChapter = Readonly<{
  source: string;
  title: string;
  language: string | null;
  document: DocumentSnapshot;
  notices: HostedImportNotice[];
}>;
export type HostedImportPreview = Readonly<{
  format: 'epub' | 'markdown';
  title: string | null;
  language: string | null;
  chapters: HostedImportChapter[];
  notices: HostedImportNotice[];
}>;

export function noticesForHostedImport() {
  const notices: HostedImportNotice[] = [];
  const add = (kind: HostedImportNotice['kind'], value: string) => {
    const bounded = value.trim().slice(0, 128);
    if (!bounded || notices.length >= 32 || notices.some((notice) => notice.kind === kind && notice.value === bounded))
      return;
    notices.push({ kind, value: bounded });
  };
  return { items: notices, add };
}

export function importTitle(value: string | null | undefined): string | null {
  const title = value?.trim().replace(/\s+/gu, ' ');
  return title ? [...title].slice(0, 256).join('') : null;
}

export function importLanguage(value: string | null | undefined, notices: ReturnType<typeof noticesForHostedImport>) {
  if (!value) return null;
  const language = canonicalLanguageKey(value.trim());
  if (!language) notices.add('language', value);
  return language;
}

/** Source links are inert during parsing. Only independently usable, credential-free links survive. */
export function importHref(value: unknown): string | undefined {
  const href = safeDocumentUrl(value);
  if (!href || /[\u0000-\u0020\u007f]/u.test(href)) return undefined;
  const url = new URL(href);
  if (url.username || url.password) return undefined;
  for (const name of url.searchParams.keys()) {
    if (/token|secret|credential|password|signature|authorization|csrf|session|api.?key/i.test(name)) return undefined;
  }
  return href;
}

export function hostedImportDocumentBudget() {
  let expanded = 0;
  const encoder = new TextEncoder();
  return (document: DocumentSnapshot) => {
    const size = encoder.encode(serializeDocument(document)).byteLength;
    expanded += size;
    if (size > hostedImportLimits.documentBytes || expanded > hostedImportLimits.expandedBytes)
      throw new HostedImportError('limit');
  };
}
