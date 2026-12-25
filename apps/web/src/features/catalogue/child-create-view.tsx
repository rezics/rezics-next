import { useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import type { ComponentProps } from 'react';
import { m } from '../../paraglide/messages.js';
import { withSubjectVisitReturn } from '../pages/subject-visit-navigation';
import { CreateSubjectForm } from './create-subject-form';
import { prepareChildDraft, type ChildIntent } from './child-create';

export function ChildCreate({
  intent,
  reader,
  live,
  ...props
}: Pick<
  ComponentProps<typeof CreateSubjectForm>,
  'transport' | 'identityIntake' | 'session' | 'locale' | 'onNavigate'
> & {
  intent: ChildIntent;
  reader: string;
  live: () => boolean;
}) {
  const o = { locale: props.locale as never };
  const read = useQuery({
    queryKey: ['catalogue-create-child', intent, props.locale, reader],
    queryFn: async () => (await prepareChildDraft(intent, props.transport)) ?? null,
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const draft = read.data;
  if (read.isPending) return <p role="status">{m.candidate_loading({}, o)}</p>;
  if (!draft || !live())
    return (
      <section className="space-y-3">
        <p role="alert">{m.catalogue_create_unavailable({}, o)}</p>
        <Button variant="outline" onClick={() => void read.refetch()} disabled={read.isFetching}>
          {m.catalogue_create_retry({}, o)}
        </Button>
      </section>
    );
  return (
    <CreateSubjectForm
      {...props}
      childDraft={draft}
      onNavigate={(href) => props.onNavigate?.(withSubjectVisitReturn(href, draft.parentHref, props.locale))}
    />
  );
}
