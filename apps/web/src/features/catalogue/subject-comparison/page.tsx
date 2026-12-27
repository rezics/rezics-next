import { ChoiceField } from '@rezics/ui/choice-field';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { useSession } from '../../../session/query';
import { PageHeading } from '../../../shell/page-heading';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import { candidateContext } from '../candidate-context';
import { GalleryCopyLink } from '../subject-gallery/copy-link';
import { comparisonHref, type ComparisonSearch, type ComparisonView } from './address';
import { comparisonChoices, Reload, useComparison } from './picker';
import { ComparisonTable } from './table';

export { comparisonSearch } from './address';

type Props = {
  locale: string;
  search: ComparisonSearch;
  navigate: (next: ComparisonSearch, replace: boolean) => Promise<void>;
};

export function ComparisonPage(props: Props) {
  const session = useSession();
  const { locale } = props;
  if (session.state === 'unknown') return <p role="status">{m.candidate_loading({}, { locale: locale as never })}</p>;
  if (session.state === 'unavailable' || (session.state === 'signed-in' && !session.subject))
    return <Reload locale={locale} />;
  return <Observed {...props} viewer={session.state === 'signed-in' ? (session.subject ?? null) : null} />;
}

function Observed({ viewer, ...props }: Props & { viewer: string | null }) {
  const lifetime = useSubjectCommunityReading({
    source: props.locale,
    descriptor: props.locale,
    reader: viewer,
  });
  if (!lifetime.available) return <Reload locale={props.locale} />;
  return <Reading key={lifetime.key} {...props} current={lifetime.isCurrent} />;
}

function Reading({ locale, search, navigate, current }: Props & { current: () => boolean }) {
  const o = { locale: locale as never };
  const { left, right, view = 'all' } = search;
  const { selection, compare, panel, input, preview, remember } = useComparison({
    locale,
    current,
    context: candidateContext,
    reader: null,
    route: search,
    // A suggestion can be personal. Admit both anonymous readings before changing the public address.
    onAdmit: (id, other) =>
      id !== left || other !== right ? navigate({ ...search, left: id, right: other }, false) : undefined,
  });
  const ready = selection?.state === 'ready' && selection.pair.left.id === left && selection.pair.right.id === right;
  const failed = selection?.state === 'failed';

  function change(side: 'left' | 'right') {
    const label = side === 'left' ? m.subject_compare_change_first({}, o) : m.subject_compare_change_second({}, o);
    const title = ready ? selection.pair[side].title : undefined;
    function choose([choice]: EntityPickerSubject[]) {
      if (!choice || !current()) return;
      void compare(side === 'left' ? choice.id : left, side === 'right' ? choice.id : right, undefined, choice);
    }
    return (
      <Dialog>
        <DialogTrigger render={<Button className="ui-control-sm" type="button" variant="outline" aria-label={label} />}>
          {failed ? label : m.subject_compare_change({}, o)}
        </DialogTrigger>
        <DialogContent showCloseButton={false} className="max-h-[90dvh] overflow-y-auto">
          <DialogTitle>{label}</DialogTitle>
          {title?.text && (
            <DialogDescription className="wrap-anywhere" lang={title.lang}>
              {title.text}
            </DialogDescription>
          )}
          <EntityPicker
            multiple={false}
            inlineResults
            label={label}
            placeholder={m.subject_lookup_hint({}, o)}
            search={comparisonChoices(current, [left, right])}
            src={coverSrc}
            onValueChange={choose}
          />
          <DialogClose render={<Button type="button" className="ui-control w-fit" variant="outline" />}>
            {m.action_cancel({}, o)}
          </DialogClose>
        </DialogContent>
      </Dialog>
    );
  }

  const href = comparisonHref(locale, search);
  return (
    <div className="min-w-0 space-y-4 wrap-anywhere" ref={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeading className="text-2xl sm:text-3xl">{m.subject_compare_title({}, o)}</PageHeading>
        {ready && <GalleryCopyLink key={href} href={href} />}
      </div>
      <p role="status" className={ready ? 'sr-only' : undefined}>
        {ready ? m.subject_compare_ready({}, o) : failed ? m.subject_compare_failed({}, o) : m.candidate_loading({}, o)}
      </p>
      {failed && (
        <div className="flex flex-wrap gap-3">
          <Button
            id={input}
            type="button"
            className="ui-control"
            onClick={() => void compare(selection.id, selection.other, 'retry')}
          >
            {m.subject_section_retry({}, o)}
          </Button>
          {change('left')}
          {change('right')}
        </div>
      )}
      {ready && (
        <ComparisonTable
          pair={selection.pair}
          locale={locale}
          context={candidateContext}
          returning={selection.returning}
          preview={preview.current}
          remember={remember}
          refresh={(origin) => void compare(left, right, origin)}
          change={change}
          view={view}
          tools={
            <ChoiceField<ComparisonView>
              id={input}
              aria-label={m.subject_compare_view({}, o)}
              className="max-w-full flex-1 sm:max-w-xs"
              wrap
              items={[
                { value: 'all', label: m.subject_compare_all({}, o) },
                { value: 'shared', label: m.subject_compare_shared({}, o) },
                { value: 'different', label: m.subject_compare_different({}, o) },
                { value: 'single', label: m.subject_compare_single({}, o) },
              ]}
              value={view}
              onValueChange={(next) => {
                if (current()) void navigate({ left, right, ...(next === 'all' ? {} : { view: next }) }, true);
              }}
            />
          }
        />
      )}
    </div>
  );
}
