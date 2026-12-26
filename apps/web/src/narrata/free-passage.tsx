import type { DocumentExtensionOccurrence } from '@rezics/editor/reader';
import { readVariant, type Variant } from '@rezics/narrata';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { Locale } from '../paraglide/runtime';

const labels = {
  en: 'Read alternate passages',
  'zh-Hans': '阅读其他版本的段落',
  'zh-Hant': '閱讀其他版本的段落',
  ja: '別の展開を読む',
  ko: '다른 갈래의 본문 읽기',
  de: 'Andere Textfassungen lesen',
  fr: 'Lire les autres versions de ce passage',
  es: 'Leer las otras versiones del pasaje',
} satisfies Record<Locale, string>;

function Variations({ text, variant, locale }: { text: string; variant: Variant; locale: Locale }) {
  const [open, setOpen] = useState(false);
  // One authored block has several independently quotable passages. Leave a
  // separator between them. Reader controls and locale do not occupy offsets.
  let next = text.length + 1;
  return (
    <>
      <p className="whitespace-pre-wrap" data-quotation-start={0}>
        {text}
      </p>
      <details className="group my-1" onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className="ui-control inline-flex max-w-full cursor-pointer list-none items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          <ChevronDown className="size-4 shrink-0 group-open:rotate-180" aria-hidden />
          {labels[locale]} ({variant.alternatives.length})
        </summary>
        {open && (
          <ol className="mt-1 grid list-decimal gap-3 border-s ps-7">
            {variant.alternatives.map((row) => {
              const start = next;
              next += row.text.length + 1;
              return (
                <li key={row.id}>
                  <p className="m-0 whitespace-pre-wrap" data-quotation-start={start}>
                    {row.text}
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </details>
    </>
  );
}

/** The ordinary chapter always has its own default. Expanding it cannot read or change a save. */
export function freePassage(occurrence: DocumentExtensionOccurrence, locale: Locale) {
  if (occurrence.inline) return null;
  const variant = readVariant({ type: 'extensionBlock', attrs: occurrence });
  return variant ? (
    <Variations key={variant.variantId} locale={locale} text={occurrence.fallback} variant={variant} />
  ) : null;
}
