import { useState } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowUpRight } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { pandocCitation } from './biblatex';
import type { formatBibliography } from './format';
import { CitationPreview } from './preview';

export function PandocCitation({
  checked,
  locale,
}: {
  checked: NonNullable<ReturnType<typeof formatBibliography>>;
  locale: Locale;
}) {
  const o = { locale };
  const [position, setPosition] = useState('0');
  const { markers } = checked.inline;
  const { source, location } = markers[Number(position)]!;
  return (
    <div className="grid min-w-0 gap-2 border-b pb-3">
      <PassageChoice
        checked={checked}
        locale={locale}
        label={m.cite_bib_passage({}, o)}
        position={position}
        setPosition={setPosition}
      />
      <CitationPreview
        group="inline"
        locale={locale}
        text={pandocCitation(source.id, location)}
        shortened={false}
        actions={<SourceLink locale={locale} href={source.sourcesHref} />}
      />
    </div>
  );
}

export function PassageChoice({
  checked,
  locale,
  label,
  position,
  setPosition,
}: {
  checked: NonNullable<ReturnType<typeof formatBibliography>>;
  locale: Locale;
  label: string;
  position: string;
  setPosition: (value: string) => void;
}) {
  const o = { locale };
  const { markers } = checked.inline;
  const ids = checked.sources.map((entry) => entry.source.id);
  return (
    <ChoiceField
      wrap
      value={position}
      onValueChange={setPosition}
      label={label}
      items={markers.map((marker, index) => ({
        value: String(index),
        label: (
          <span className="wrap-anywhere">
            #{index + 1} · <bdi>{marker.location || m.cite_inline_whole({}, o)}</bdi> · <bdi>{marker.source.title}</bdi>
            {checked.sources.some(
              ({ source: other }) => other.id !== marker.source.id && other.title === marker.source.title,
            ) && ' · ' + shortenIdentifier(marker.source.id, ids)}
          </span>
        ),
      }))}
    />
  );
}

export function SourceLink({ locale, href }: { locale: Locale; href: string }) {
  const o = { locale };
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="ui-touch-target inline-flex items-center gap-1 underline underline-offset-4"
    >
      {m.subject_sources({}, o)}
      <ArrowUpRight aria-hidden className="size-4" />
      <span className="sr-only">{m.catalogue_context_new_tab({}, o)}</span>
    </a>
  );
}
