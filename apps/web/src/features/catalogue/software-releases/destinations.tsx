import { Button } from '@rezics/ui/shadcn/button';
import { useId, useRef, useState, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { FilePages, useFileViewer, useFileWindow } from './files';
import type { ReleaseBrowser } from './file-model';
import type { ReleaseLinks } from './model';

type Props = {
  links: ReleaseLinks;
  browser: ReleaseBrowser | undefined;
  locale: string;
  realm?: string | undefined;
  children: (targets: ReleaseLinks['targets']) => ReactNode;
};

function Targets({ links, children, locale }: Pick<Props, 'links' | 'children' | 'locale'>) {
  const o = { locale: locale as never };
  return (
    <>
      {children(links.targets)}
      {links.partial && <p className="text-muted-foreground">{m.release_fidelity_related_unreadable({}, o)}</p>}
    </>
  );
}

/** Notes, listings and the platform picker use the same authorized release window as file comparison. */
export function ReleaseDestinations(props: Props) {
  const { links, browser } = props;
  return links.browse && browser ? <ScopedDestinations {...props} browser={browser} /> : <Targets {...props} />;
}

function ScopedDestinations(props: Props & { browser: ReleaseBrowser }) {
  const { scope } = props.browser;
  const admitted = useFileViewer(scope);
  if (!admitted) return <Targets {...props} />;
  const { viewer, session } = admitted;
  return (
    <DestinationWindow
      key={JSON.stringify([
        scope,
        props.realm,
        props.locale,
        props.links.property,
        viewer,
        session.state,
        session.csrfToken,
      ])}
      {...props}
      viewer={viewer}
    />
  );
}

function DestinationWindow({
  links,
  browser,
  locale,
  realm,
  children,
  viewer,
}: Props & { browser: ReleaseBrowser; viewer: string | undefined }) {
  const { scope, definitions } = browser;
  const { visit, busy, page, failure, initial, loaded } = useFileWindow({ scope, viewer, locale, realm }, undefined, {
    property: links.property,
    definitions,
    locale,
  });
  const o = { locale: locale as never };
  const list = useId();
  const action = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const retry = !busy && !loaded && failure !== 409 && !!page?.failed;
  return (
    <div className="grid min-w-0 justify-items-start gap-1.5">
      <div id={list} className="min-w-0 max-w-full" aria-busy={busy}>
        {!expanded || initial ? (
          <Targets links={links} locale={locale}>
            {children}
          </Targets>
        ) : busy ? (
          <p role="status">{m.candidate_loading({}, o)}</p>
        ) : !loaded ? (
          <p role="status">
            {failure === 409 ? m.subject_relation_changed({}, o) : m.subject_relation_unavailable({}, o)}
          </p>
        ) : (
          <>
            <Targets links={{ ...links, ...loaded }} locale={locale}>
              {children}
            </Targets>
            {!loaded.targets.length && !loaded.partial && <p role="status">{m.subject_relation_empty_page({}, o)}</p>}
            <FilePages
              page={page}
              next={loaded.next}
              locale={locale}
              move={(direction) => {
                action.current?.focus();
                void visit[direction]('relations');
              }}
            />
          </>
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        className="ui-control-sm h-auto max-w-full whitespace-normal"
        ref={action}
        aria-controls={list}
        aria-disabled={busy}
        aria-expanded={expanded}
        onClick={() => {
          if (busy) return;
          if (expanded && loaded) {
            setExpanded(false);
            return;
          }
          setExpanded(true);
          if (retry) void visit.retry('relations');
          else void visit.load('relations', { stream: 'out:' + links.property });
        }}
      >
        {!expanded
          ? m.subject_relation_see_all({ label: links.label.text }, o)
          : loaded || busy
            ? m.subject_summary_collapse({}, o)
            : retry
              ? m.release_fidelity_reload({}, o)
              : m.release_fidelity_restart({}, o)}
      </Button>
    </div>
  );
}
