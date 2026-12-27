import type { ReactNode } from 'react';
import type { DocumentExtensionOccurrence } from '@rezics/editor/reader';
import { readChoice } from '@rezics/narrata';
import { previewBookAtlas } from '../books/reader/atlas';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';

const choiceWording = {
  en: 'Choice wording',
  'zh-Hans': '选项文案',
  'zh-Hant': '選項文字',
  ja: '選択肢の文面',
  ko: '선택지 문구',
  de: 'Wortlaut der Optionen',
  fr: 'Texte des choix',
  es: 'Texto de las opciones',
} satisfies Record<Locale, string>;

/** A wording preview shows every authored option, including ones hidden on a particular route. */
export function previewStudioExtension(occurrence: DocumentExtensionOccurrence) {
  if (occurrence.inline) return null;
  const choice = readChoice({ type: 'extensionBlock', attrs: occurrence });
  if (!choice) return previewBookAtlas(occurrence);
  const locale = getLocale();
  return (
    <figure className="my-3 min-w-0">
      <figcaption lang={locale} className="text-sm font-medium text-muted-foreground">
        {choiceWording[locale]}
      </figcaption>
      <ol className="mt-1! list-decimal ps-6 marker:text-muted-foreground">
        {choice.options.map((option) => (
          <li key={option.id} className="whitespace-pre-wrap wrap-anywhere">
            <bdi>{option.label}</bdi>
          </li>
        ))}
      </ol>
    </figure>
  );
}

/** The preview frame is shared before and after the first save. Each caller owns the admitted reader. */
export function StudioDraftPreview({
  heading: Heading,
  editingTitle = false,
  title,
  unsaved,
  locale,
  children,
}: {
  heading: 'h2' | 'h3';
  editingTitle?: boolean;
  title: string;
  unsaved: boolean;
  locale: Locale;
  children: ReactNode;
}) {
  const options = { locale };
  return (
    <section className="studio-preview studio-stack" aria-label={m.studio_workspace_preview_region({}, options)}>
      <Heading className={editingTitle ? 'sr-only' : undefined}>{title}</Heading>
      <p className="studio-preview-notice">
        {unsaved ? m.studio_workspace_preview_unsaved({}, options) : m.studio_workspace_preview_saved({}, options)}
      </p>
      {children}
    </section>
  );
}
