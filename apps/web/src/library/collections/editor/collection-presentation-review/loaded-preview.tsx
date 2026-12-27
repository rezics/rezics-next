import { memberHref, memberTitle, memberType } from '../../collection-resource';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { MemberListRow } from '@rezics/ui/list-presentation';
import { ReadingDisclosureScope } from '@rezics/ui/cover';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { coverSrc } from '../../../../media/cover-src';
import { subjectHref } from '../../../../subject/subject-href';
import { pageText } from '../../../../features/pages/shared';
import { libraryTitleValue } from '../../../title';
import { collectionMemberRatio } from '../../collection-presentation';
import type { CollectionListPresentations, CollectionTypeOption } from '../../collection-presentation';
import type { CollectionComparisonDefinitions } from '../../collection-comparison/model';
import { CollectionMemberDetails } from '../../reader/collection-member-row';
import type { CollectionMember } from '../../../reads';
import { ConfiguredAspect } from './choice-summary';
import { loadedTypeContexts } from './model';
import { GuideBranches } from './guide-branches';

/** A local view of supplied public member facts, isolated from reader and preview media reveal state. */
export function LoadedOccurrencePreview({
  members,
  types,
  listPresentations,
  comparisonDefinitions,
  typeRatios,
  scope,
  firstPage,
}: {
  members: readonly CollectionMember[];
  types: readonly CollectionTypeOption[] | null | undefined;
  listPresentations: CollectionListPresentations | undefined;
  comparisonDefinitions: CollectionComparisonDefinitions | undefined;
  typeRatios: Readonly<Record<string, string>> | undefined;
  scope: string;
  firstPage: boolean;
}) {
  const context = loadedTypeContexts(members, types, listPresentations);
  const locale = getLocale();
  return (
    <section className="min-w-0 space-y-4" data-local-occurrence-preview>
      <div className="space-y-2">
        <h4 className="font-semibold">{m.collection_choice_loaded_heading()}</h4>
        {!firstPage ? <p className="text-sm text-muted-foreground">{m.collection_choice_later_page()}</p> : null}
      </div>
      {context.types.length ? (
        <NativeDisclosure
          label={m.collection_choice_mixed_context()}
          className="bg-transparent"
          data-loaded-type-context
        >
          <ul className="grid min-w-0 gap-3 sm:grid-cols-2">
            {context.types.map((type) => (
              <li key={type.type} className="min-w-0 space-y-2 rounded-lg bg-muted/40 p-3 [overflow-wrap:anywhere]">
                <p className="font-medium">{type.label || m.collection_choice_type_unavailable()}</p>
                <p className="text-sm">{m.collection_choice_type_occurrences({ count: type.occurrences })}</p>
                <ConfiguredAspect presentation={type.presentation} />
              </li>
            ))}
          </ul>
        </NativeDisclosure>
      ) : null}
      {context.unavailable ? (
        <p className="text-sm text-muted-foreground" data-preview-unavailable-members>
          {m.collection_choice_unavailable_count({ count: context.unavailable })}
        </p>
      ) : null}
      <GuideBranches members={members} scope={scope} />
      {members.length ? (
        <ReadingDisclosureScope value={scope}>
          <ol className="min-w-0 space-y-4" data-preview-occurrences>
            {members.map((member) => {
              const subject = member.subject;
              if (member.resource)
                return (
                  <li
                    key={member.id}
                    data-preview-occurrence={member.id}
                    data-preview-availability="supplied"
                    className="min-w-0 wrap-anywhere"
                  >
                    <a className="font-medium hover:underline" href={memberHref(member, locale)!}>
                      {memberTitle(member)}
                    </a>
                    <p className="text-sm text-muted-foreground">{memberType(member)?.label}</p>
                  </li>
                );
              if (!subject)
                return (
                  <li
                    key={member.id}
                    className="min-w-0 space-y-2"
                    data-preview-occurrence={member.id}
                    data-preview-availability="unavailable"
                  >
                    <p className="font-medium">{m.library_subject_unavailable()}</p>
                  </li>
                );
              const title = pageText(libraryTitleValue(subject.label), locale);
              const presentation = listPresentations?.[subject.type];
              return (
                <MemberListRow
                  key={member.id}
                  href={subjectHref({ id: subject.id, label: title.text }, locale).href}
                  subject={{ id: subject.id, title: title.text, types: subject.types }}
                  title={title.text}
                  {...(title.lang ? { titleLang: title.lang } : {})}
                  cover={subject.cover}
                  src={coverSrc}
                  ratio={collectionMemberRatio(subject, typeRatios, listPresentations)}
                  {...(presentation ? { listPresentation: presentation } : {})}
                  labels={{
                    withheld: m.thread_cover_withheld(),
                    reveal: m.thread_cover_reveal(),
                    credit: m.thread_cover_credit(),
                    via: m.thread_cover_via(),
                  }}
                >
                  <div data-preview-occurrence={member.id} data-preview-availability="supplied" className="space-y-1">
                    <CollectionMemberDetails
                      member={member}
                      listPresentations={listPresentations}
                      comparisonDefinitions={comparisonDefinitions}
                    />
                  </div>
                </MemberListRow>
              );
            })}
          </ol>
        </ReadingDisclosureScope>
      ) : (
        <p className="text-sm text-muted-foreground">{m.collection_choice_no_loaded_members()}</p>
      )}
    </section>
  );
}
