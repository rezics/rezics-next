import { ContentItemHeading } from '@rezics/ui/content-item';
import { NativeTextDisclosure } from '@rezics/ui/native-disclosure';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { exactRevisionHref } from '../threads/exact-revision-href';
import { moderationLink } from './presentation';
import type { ReportRule } from './report-rule';

export function ruleReferences(ref: ReportRule['ruleRef']) {
  return ref
    ? [
        { label: m.moderation_rule_post_id(), value: ref.postId },
        { label: m.moderation_rule_revision(), value: ref.revisionId },
        { label: m.moderation_rule_block_id(), value: ref.blockId },
      ]
    : [];
}

/** The submitted clause and the reported revision have independent identities and disclosure. */
export function CitedRule({ report }: { report: ReportRule & { reason: string } }) {
  if (report.reason !== 'realm_rule') return null;
  const { ruleRef, citedRule } = report;
  if (!ruleRef || !citedRule) return <p className="text-sm text-muted-foreground">{m.moderation_rule_unavailable()}</p>;
  const { number, title, description } = citedRule;
  const wording = (
    <>
      <ContentItemHeading level={3} className="font-semibold">
        {m.ctx_reader_rule({ number })} · <bdi>{title}</bdi>
      </ContentItemHeading>
      {description ? (
        <p className="whitespace-pre-line" dir="auto">
          {description}
        </p>
      ) : null}
    </>
  );
  return (
    <div className="min-w-0 max-w-prose border-s-2 ps-4 text-sm leading-6 wrap-anywhere">
      {title.length + description.length > 260 || description.split('\n').length > 3 ? (
        <NativeTextDisclosure
          moreLabel={m.disclosure_show_more()}
          lessLabel={m.disclosure_show_less()}
          preview={<div className="line-clamp-3">{wording}</div>}
        >
          {wording}
        </NativeTextDisclosure>
      ) : (
        wording
      )}
      <a
        className={moderationLink}
        target="_blank"
        rel="noopener noreferrer"
        href={exactRevisionHref(ruleRef, getLocale())}
      >
        {m.moderation_rule_open()}
      </a>
    </div>
  );
}
