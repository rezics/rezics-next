import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import type { Entry } from './edition-chapters';

export function Caption({ entry, locale }: { entry: Entry; locale: Locale }) {
  const { row, kind, ordinal } = entry;
  const o = { locale };
  return (
    <span className="min-w-0 wrap-anywhere">
      <bdi className="me-2 text-muted-foreground tabular-nums">
        {row.position || m.literary_edition_chapters_unknown({}, o)}
      </bdi>{' '}
      <bdi lang={row.lang}>{row.label || m.subject_value_unlabelled({}, o)}</bdi>
      {kind && (
        <bdi lang={kind.language} className="ms-2 text-xs text-muted-foreground">
          {' '}
          {kind.value}
        </bdi>
      )}
      {ordinal && <span className="ms-2 text-xs">{m.literary_edition_chapters_entry({ number: ordinal }, o)}</span>}
    </span>
  );
}
