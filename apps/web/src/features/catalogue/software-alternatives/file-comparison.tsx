import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../../paraglide/messages.js';
import {
  Facts,
  FileIdentity,
  useFileFacts,
  useFileWindow,
  type FileDecision,
  type FileScope,
} from '../software-releases/files';
import type { ReleaseDestination } from '../software-releases/model';
import { resume, type Build, type Picked } from './shortlist';

type Props = {
  scope: FileScope;
  prior: Picked;
  file: Build;
  proposed: ReleaseDestination;
  page: ReleaseDestination[];
  sameRelease: boolean;
  terms: string[];
  locale: string;
  viewer: string | undefined;
  returnTo: string;
  decide: FileDecision;
  restore: () => void;
};

function proof(target: ReleaseDestination, pick: Picked) {
  return target.id === pick.id && target.evidence.some((row) => row.id === pick.statement);
}

function Column({
  title,
  target,
  peers,
  reading,
  terms,
  locale,
  returnTo,
  changed,
}: Pick<Props, 'terms' | 'locale' | 'returnTo'> & {
  title: string;
  target: ReleaseDestination;
  peers: string[];
  reading: ReturnType<typeof useFileFacts>;
  changed?: boolean | undefined;
}) {
  const o = { locale: locale as never };
  const { details, busy, retry, query } = reading;
  const line = [target.label, target.description?.text].join(' ').toLowerCase();
  return (
    <section className="min-w-0">
      <h5 className="font-semibold">{title}</h5>
      {busy ? (
        <p role="status">{m.candidate_loading({}, o)}</p>
      ) : !details ? (
        <>
          <p role="status">{m.software_file_unavailable({}, o)}</p>
          {retry && (
            <Button type="button" variant="outline" className="ui-control-sm" onClick={() => void query.refetch()}>
              {m.subject_section_retry({}, o)}
            </Button>
          )}
        </>
      ) : (
        <>
          <FileIdentity target={target} peers={peers} compared locale={locale} returnTo={returnTo} />
          {changed && (
            <p role="status" className="font-medium">
              {m.software_choice_updated({}, o)}
            </p>
          )}
          {terms.map((term, i) => (
            <p key={i}>
              <bdi>{term}</bdi> ·{' '}
              {line.includes(term.toLowerCase()) ? m.software_choice_mention({}, o) : m.software_alt_absent({}, o)}
            </p>
          ))}
          <Facts details={details} locale={locale} compact />
          {!details.hasSize && <p className="mt-2 text-muted-foreground">{m.software_choice_no_size({}, o)}</p>}
          {!details.hasDigest && <p className="mt-2 text-muted-foreground">{m.software_choice_no_digest({}, o)}</p>}
        </>
      )}
    </section>
  );
}

function Readings({ previous, ...props }: Props & { previous: ReleaseDestination }) {
  const { scope, prior, proposed, locale, terms, returnTo, decide } = props;
  const o = { locale: locale as never };
  const left = useFileFacts(scope, previous, { locale });
  const right = useFileFacts(scope, proposed, { locale });
  const peers = [prior.id, proposed.id];
  const shared = { locale, terms, returnTo, peers };
  const changed =
    prior.revisions && (prior.revisions.release !== scope.revision || prior.revisions.file !== left.details?.revision);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Column {...shared} title={m.software_choice_saved({}, o)} target={previous} reading={left} changed={changed} />
        <Column {...shared} title={m.software_choice_proposed({}, o)} target={proposed} reading={right} />
      </div>
      {left.details && right.details && decide(proposed, right.details, peers)}
    </>
  );
}

function Matches({ targets, ...props }: Props & { targets: ReleaseDestination[] }) {
  const saved = targets.find((target) => proof(target, props.prior));
  return saved && props.sameRelease ? (
    <Readings {...props} previous={saved} />
  ) : (
    <p role="status">{m.software_choice_changed({}, { locale: props.locale as never })}</p>
  );
}

// A saved page is a cursor and an association to look up, never a cache of the file's claims.
function PriorPage(props: Props) {
  const { locale, viewer, scope, prior } = props;
  const { loaded, busy, initial } = useFileWindow({ scope, viewer, locale }, { resume: resume(prior).resume });
  if (busy || initial) return <p role="status">{m.candidate_loading({}, { locale: locale as never })}</p>;
  if (!loaded) return <p role="status">{m.subject_relation_unavailable({}, { locale: locale as never })}</p>;
  return <Matches {...props} targets={loaded.targets} />;
}

export function FileComparison(props: Props) {
  const { locale, prior, file, page, restore } = props;
  const o = { locale: locale as never };
  const samePage = prior.cursor === file.resume.history[file.resume.index]?.cursor;
  return (
    <>
      <h4 className="mb-3 font-semibold" tabIndex={-1}>
        {m.software_files_compare({}, o)}
      </h4>
      {samePage ? <Matches {...props} targets={page} /> : <PriorPage {...props} />}
      <Button type="button" variant="outline" className="ui-control-sm me-2 my-1" onClick={restore}>
        {m.software_choice_review({}, o)}{' '}
        <bdi className="font-mono text-xs">{shortenIdentifier(prior.id, [file.id])}</bdi>
      </Button>
    </>
  );
}
