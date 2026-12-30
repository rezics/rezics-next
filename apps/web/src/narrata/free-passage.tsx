import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { DocumentExtensionOccurrence } from '@rezics/editor/reader';
import { readVariant, type Variant } from '@rezics/narrata';
import { ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { registerQuotationDisclosure, type FollowQuotation } from '../books/reader/quotation-disclosure';
import { m } from '../paraglide/messages.js';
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

const followLabel = {
  en: 'Open alternate text at my quotation',
  'zh-Hans': '展开备选段落，查看我的摘录',
  'zh-Hant': '展開其他版本，查看我的摘錄',
  ja: '別の展開を開いて引用箇所に移動',
  ko: '다른 갈래를 열고 내 인용문 찾기',
  de: 'Andere Fassungen öffnen und mein Zitat finden',
  fr: 'Afficher les variantes et retrouver ma citation',
  es: 'Mostrar otras versiones y buscar mi cita',
} satisfies Record<Locale, string>;

function Variations({ text, variant, locale }: { text: string; variant: Variant; locale: Locale }) {
  const [open, setOpen] = useState(false);
  const [request, setRequest] = useState<{ control: HTMLElement; follow: FollowQuotation }>();
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!request || !open) return;
    const { control } = request;
    const viewport = control.ownerDocument.defaultView!;
    const frame = viewport.requestAnimationFrame(() => {
      setRequest(undefined);
      if (control.ownerDocument.activeElement !== control) return;
      void request.follow().then((state) => setMissing(state === 'unavailable'));
    });
    return () => viewport.cancelAnimationFrame(frame);
  }, [open, request]);
  // One authored block has several independently quotable passages. Leave a
  // separator between them. Reader controls and locale do not occupy offsets.
  let next = text.length + 1;
  const passages = variant.alternatives.map((row) => {
    const start = next;
    next += row.text.length + 1;
    return { ...row, start };
  });
  return (
    <>
      <p className="whitespace-pre-wrap" data-quotation-start={0}>
        {text}
      </p>
      <details
        className="group my-1"
        onToggle={(event) => {
          setOpen(event.currentTarget.open);
          setMissing(false);
        }}
      >
        <NativeDisclosureSummary
          ref={(control) => {
            if (!control) return;
            return registerQuotationDisclosure(control, ({ offset, length }, follow) => {
              if (
                open ||
                !passages.some(({ start, text }) => start <= offset && offset + length <= start + text.length)
              )
                return false;
              setRequest({ control, follow });
              return true;
            });
          }}
          onBlur={() => setRequest(undefined)}
          className="ui-control inline-flex max-w-full items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <ChevronDown className="size-4 shrink-0 group-open:rotate-180" aria-hidden />
          {request ? (
            <span className="font-medium text-destination underline underline-offset-4">{followLabel[locale]}</span>
          ) : (
            labels[locale] + ' (' + passages.length + ')'
          )}
        </NativeDisclosureSummary>
        {missing && (
          <p role="status" className="text-sm text-muted-foreground">
            {m.book_reader_bookmarks_position_unavailable({}, { locale })}
          </p>
        )}
        {open && (
          <ol className="mt-1 grid list-decimal gap-3 border-s ps-7">
            {passages.map(({ id, start, text }) => (
              <li key={id}>
                <p className="m-0 whitespace-pre-wrap" data-quotation-start={start}>
                  {text}
                </p>
              </li>
            ))}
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
