import { ExternalLink } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { PassagePreview } from '../passage-preview';
import { samePassage } from '../public-reference';
import { knowledgeActionLink, knowledgeControl } from '../workspace';
import { sourceHref, type VersionCheck, type Source } from './evidence';

export type VersionProps = {
  sources: Source[];
  number: number;
  revisionPeers: string[];
  version: VersionCheck | undefined;
  onJump: (number: number) => void;
  onAdd: ((link: string) => void) | undefined;
};

export function VersionTrail({ sources, number, revisionPeers, version, onJump, onAdd }: VersionProps) {
  const { request } = sources[number - 1]!;
  const peers = sources.flatMap(({ document }, i) =>
    document?.documentId === request.documentId && document.revisionId !== request.revisionId ? [i + 1] : [],
  );
  if (version === undefined && !peers.length) return null;
  const current = version?.state === 'different' ? version : null;
  const unmatched = request.citation?.blockId && current && !current.request.citation?.blockId;
  // After a missing passage the reader chooses their own location. Keep that choice
  // as the destination instead of offering the whole version again.
  const included =
    current &&
    sources.findIndex(({ request: candidate }) =>
      unmatched
        ? candidate.documentId === current.request.documentId && candidate.revisionId === current.request.revisionId
        : samePassage(candidate, current.request),
    );
  return (
    <div className="space-y-1 text-sm">
      {version?.state === 'unknown' && <p>{m.research_version_unknown()}</p>}
      {version?.state === 'current' && <p className="font-medium">{m.knowledge_live_kind()}</p>}
      {current && (
        <div className="space-y-1">
          <p className="font-medium">{m.research_version_changed()}</p>
          {unmatched && <p>{included === -1 ? m.research_version_missing() : m.knowledge_public_compare_no_text()}</p>}
          {included === -1 && (
            <>
              {current.text && <PassagePreview text={current.text} />}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <a
                  className={knowledgeActionLink + ' gap-1'}
                  href={sourceHref(current.request)}
                  rel="noreferrer"
                  target="_blank"
                >
                  {m.knowledge_live_kind()}
                  <bdi dir="ltr" className="font-mono text-xs">
                    {shortenIdentifier(current.request.revisionId!, revisionPeers)}
                  </bdi>
                  <ExternalLink aria-hidden className="size-4 shrink-0" />
                </a>
                {onAdd ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={knowledgeControl}
                    onClick={() => onAdd(sourceHref(current.request))}
                  >
                    {current.request.citation?.blockId
                      ? m.research_version_add_passage()
                      : m.research_version_add_whole()}
                  </Button>
                ) : (
                  <p>{m.research_version_full()}</p>
                )}
              </div>
            </>
          )}
        </div>
      )}
      {peers.length > 0 && (
        <div className="flex flex-wrap gap-x-3">
          {peers.map((peer) => (
            <button key={peer} type="button" className={knowledgeActionLink} onClick={() => onJump(peer)}>
              {included === peer - 1 ? m.knowledge_live_kind() : m.research_version_other()} [{peer}]
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
