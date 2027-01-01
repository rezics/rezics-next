import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useRouter } from '@tanstack/react-router';
import { useId, useMemo, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { isLocale } from '../../../paraglide/runtime.js';
import { useConditionComposition } from '../../../search/condition-composition';
import { useRegisterHeaderSearchPreset } from '../../../search/header-search/preset';
import { accountHref } from '../../../subject/subject-href';
import {
  profileActivityHref,
  profileActivityText,
  profileActivityTextLimit,
  type ProfileActivitySelection,
  type ProfileActivityView,
} from './model';

type Address = { locale: string; handle: string };

/** Only the routed overview offers a choice before submission. Named pages own their selection in the URL. */
export function AuthorSearch({ posts, discussion, ...address }: Address & { posts: boolean; discussion: boolean }) {
  const initial = posts ? 'posts' : 'discussion';
  const [view, select] = useState<ProfileActivityView>(initial);
  const choices = useMemo(() => {
    const items: ProfileActivityView[] = [];
    if (posts) items.push('posts', 'comments');
    if (discussion) items.push('discussion');
    return items;
  }, [posts, discussion]);
  return <ProfileSearchField {...address} selection={{ view, text: '' }} choices={choices} select={select} />;
}

export function ProfileSearchField({
  handle,
  locale,
  selection,
  search = '',
  hash = '',
  choices,
  select,
}: Address & {
  selection: ProfileActivitySelection;
  search?: string;
  hash?: string;
  choices?: ProfileActivityView[];
  select?: (view: ProfileActivityView) => void;
}) {
  const router = useRouter();
  const id = useId();
  const { view, text } = selection;
  const pathname = accountHref(locale, handle, view === 'comments' ? 'posts' : view);
  const composition = useConditionComposition(pathname);
  const options = useMemo(() => ({ locale: isLocale(locale) ? locale : ('en' as const) }), [locale]);
  const preset = useMemo(() => {
    const labels = {
      posts: m.board_discussion_search_scope({}, options),
      comments: m.profile_activity_comments({}, options),
      discussion: m.subject_discussion({}, options),
    };
    const scopeLabel = `@${handle}`;
    const label = m.header_search_in_scope({ scope: `${scopeLabel} · ${labels[view]}` }, options);
    return {
      list: {
        label,
        scopeLabel,
        compactPlaceholder: labels[view],
        clearLabel: m.profile_activity_search_clear({}, options),
        query: text,
        maxLength: profileActivityTextLimit,
        matchControl:
          choices && choices.length > 1 ? (
            <ChoiceField
              className="max-w-full"
              aria-label={m.profile_activity_kind({}, options)}
              value={view}
              onValueChange={select}
              items={choices.map((value) => ({ value, label: labels[value] }))}
            />
          ) : undefined,
        onCancelDraft() {
          if (choices?.[0]) select?.(choices[0]);
        },
        onSubmit(value: string) {
          const query = profileActivityText(value);
          if (query === undefined || (choices && !query)) return;
          router.history.push(profileActivityHref(pathname, search, hash, { view, text: query }));
        },
      },
    };
  }, [handle, view, text, choices, select, options, router, pathname, search, hash]);
  const inHeader = useRegisterHeaderSearchPreset(preset);
  if (inHeader) return null;
  const { label, matchControl, onSubmit } = preset.list;
  return (
    <form
      action={pathname}
      method="get"
      role="search"
      aria-label={m.profile_activity_search_label({}, options)}
      className="flex flex-wrap items-end gap-2"
      {...composition.handlers}
      onSubmit={(event) => {
        event.preventDefault();
        if (composition.isComposing()) return;
        const query = event.currentTarget.elements.namedItem('q');
        if (!(query instanceof HTMLInputElement)) return;
        if (!profileActivityText(query.value)) {
          query.focus();
          return;
        }
        onSubmit(query.value);
      }}
    >
      {view === 'comments' && <input type="hidden" name="activity" value="comments" />}
      <div className="grid min-w-0 flex-1 basis-48 gap-1 sm:max-w-md">
        <label htmlFor={id} className="text-sm font-medium wrap-anywhere">
          {label}
        </label>
        <Input
          key={choices ? handle : JSON.stringify([handle, view, text])}
          id={id}
          type="search"
          name="q"
          required
          pattern={String.raw`.*\S.*`}
          maxLength={profileActivityTextLimit * 2}
          defaultValue={text}
          onInput={(event) => {
            const field = event.currentTarget;
            field.setCustomValidity(
              profileActivityText(field.value) === undefined ? m.profile_activity_search_invalid({}, options) : '',
            );
          }}
        />
      </div>
      {matchControl}
      <Button className="ui-control" type="submit" variant="outline">
        {m.search_submit({}, options)}
      </Button>
    </form>
  );
}
