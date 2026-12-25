import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { ReactNode } from 'react';
import { cn } from '@rezics/ui/utils';
import type { LiteraryWindow } from './model';
type ProfileRelationWindow = LiteraryWindow['native'];
import { pageText } from '../../pages/shared';
import { m } from '../../../paraglide/messages.js';
import type { LiteraryDefinitions, LiteraryState } from './model';
import { LiteraryStatus } from './sections';
import { literaryStyle as style } from './style';

/** Ordinary links expose native stream choice without an extra tab system or a select. */
export function LiteraryStreams({
  candidates,
  active,
  definitions,
  locale,
  heading,
  compact = false,
  directoryOwnsChoices = false,
  stateFor,
  hrefFor,
  children,
}: {
  candidates: readonly ProfileRelationWindow[];
  active: ProfileRelationWindow | undefined;
  definitions: LiteraryDefinitions;
  locale: string;
  heading: string;
  compact?: boolean;
  directoryOwnsChoices?: boolean;
  stateFor: (native: ProfileRelationWindow) => LiteraryState;
  hrefFor: (native: ProfileRelationWindow, current: boolean) => string;
  children: ReactNode;
}) {
  const o = { locale: locale as never };
  const navigation = (
    <nav aria-label={heading}>
      <ul className="min-w-0 divide-y divide-border">
        {candidates.map((native) => {
          const property = definitions.properties[native.property];
          const label = pageText(
            native.direction === 'inverse' ? property?.relation?.inverseLabels : property?.labels,
            locale,
          );
          const directionLabel =
            native.direction === 'inverse'
              ? m.literary_grain_direction_inverse({}, o)
              : m.literary_grain_direction_forward({}, o);
          const current =
            active?.node === native.node &&
            active.property === native.property &&
            active.direction === native.direction;
          const state = stateFor(native);
          return (
            <li
              key={`${native.node}:${native.property}:${native.direction}`}
              data-stream-node={native.node}
              data-stream-property={native.property}
              data-stream-direction={native.direction}
              className="min-w-0 py-2"
            >
              <a
                href={hrefFor(native, current)}
                aria-current={current ? 'page' : undefined}
                aria-label={`${m.literary_grain_stream_read({}, o)}: ${label.text}, ${directionLabel}`}
                className={cn(style.link, 'w-full flex-wrap gap-x-3 gap-y-1', current && 'bg-muted text-foreground')}
              >
                <span lang={label.lang}>{label.text || m.subject_relations({}, o)}</span>
                <span className="text-muted-foreground">{directionLabel}</span>
                {current && <span className="text-foreground">{m.literary_grain_stream_selected({}, o)}</span>}
              </a>
              {state !== 'ready' && (current || native.status !== 204) && (
                <div className="px-3 pt-1">
                  <LiteraryStatus state={state} locale={locale} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
  return (
    <section data-slot="literary-streams" className="min-w-0 space-y-5 sm:space-y-6" aria-label={heading}>
      {!directoryOwnsChoices &&
        candidates.length > 1 &&
        (compact ? (
          <details>
            <NativeDisclosureSummary className="w-fit cursor-pointer text-sm text-muted-foreground hover:text-foreground">
              {m.subject_more_views({}, o)}
            </NativeDisclosureSummary>
            <div className="pt-3">{navigation}</div>
          </details>
        ) : (
          navigation
        ))}
      {!candidates.length && (
        <p role="status" className={`${style.muted} py-2`}>
          {m.literary_reader_no_stream({}, o)}
        </p>
      )}
      {children}
    </section>
  );
}
