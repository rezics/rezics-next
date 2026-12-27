import type { DocumentSnapshot } from '@rezics/document';
import {
  isRealmRulesDocument,
  realmRuleSections,
  realmRulesDocumentByteLimit,
  type RealmRuleSection,
} from '@rezics/document/realm-rules';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useMemo, useState } from 'react';
import { m } from '../../paraglide/messages.js';

export function ReportChoices({ sections }: { sections: readonly RealmRuleSection[] }) {
  const [open, setOpen] = useState(false);
  if (!sections.length) return <p className="text-sm text-muted-foreground">{m.realm_rules_report_general()}</p>;
  return (
    <NativeDisclosure
      label={m.realm_rules_report_choices({ count: sections.length })}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {open && (
        <ol className="max-h-64 min-w-0 overflow-auto p-1 wrap-anywhere">
          {sections.map(({ blockId, title, description }, index) => {
            const name = (
              <span>
                {index + 1}. <bdi dir="auto">{title}</bdi>
              </span>
            );
            return (
              <li key={blockId}>
                {description ? (
                  <details>
                    <NativeDisclosureSummary className="min-h-9 py-2 font-medium">{name}</NativeDisclosureSummary>
                    <p className="max-w-prose pb-2 whitespace-pre-wrap text-muted-foreground" dir="auto">
                      {description}
                    </p>
                  </details>
                ) : (
                  <p className="py-2 font-medium">{name}</p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </NativeDisclosure>
  );
}

export function DocumentReportChoices({ body, editing }: { body: DocumentSnapshot; editing?: boolean }) {
  const sections = useMemo(() => realmRuleSections(body), [body]);
  if (!sections.length && !isRealmRulesDocument(body))
    return <p role="alert">{m.thread_inspect_too_large({ bytes: realmRulesDocumentByteLimit })}</p>;
  return (
    <div className="min-w-0 space-y-1">
      {editing && (
        <p className="text-sm text-muted-foreground">
          {m.realm_rules_report_guide({ blocks: `¶ ${m.editor_blocks()}`, heading: m.editor_heading_2() })}
        </p>
      )}
      {editing && !sections.length ? (
        <p role="status" className="text-sm">
          {m.realm_rules_report_empty()}
        </p>
      ) : (
        <ReportChoices sections={sections} />
      )}
    </div>
  );
}
