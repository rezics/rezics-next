import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';

/** Retained scope describes the original action, independently of current visibility. */
export function RevisionScope({
  decision,
}: {
  decision: { revisionId?: string; postRestriction?: 'public' | 'hard' };
}) {
  if (!decision.revisionId) return null;
  return (
    <div className="min-w-0 text-sm leading-6">
      {decision.postRestriction ? (
        <p className="font-medium">
          {decision.postRestriction === 'hard' ? m.modversion_hard_record() : m.modversion_public_record()}
        </p>
      ) : null}
      <p className="text-muted-foreground">
        {m.exact_revision_id()} <ResourceIdentifier label={m.exact_revision_id()} value={decision.revisionId} />
      </p>
    </div>
  );
}
