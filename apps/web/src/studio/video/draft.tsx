import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import type { VideoDraft, VideoOccurrence, VideoRights, VideoSubmission } from '@rezics/definitions/video';
import { ChoiceField } from '@rezics/ui/choice-field';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ExternalLink } from 'lucide-react';
import { useId, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { contextHref } from '../../features/pages/context-navigation';
import { coverSrc } from '../../media/cover-src';
import { ResourceIdentifier } from '../../resource-identifier';
import { subjectHref } from '../../subject/subject-href';
import { CutPicker } from './cut-picker';
import { chosenCut, type CutChoice } from './cuts';
import { dateInput, dateRange, languagesCover, listCodes, uuid, uuidValue } from './format';
import { GalleryChoice, useGallery } from './gallery';
import { Reading, useRead, useStudio, type Command } from './session';

const workTypes = ['rezics:VideoWork', 'schema:Movie', 'schema:Episode'] as const;

export function WorkLink({
  id,
  title,
  realmId,
  children,
}: {
  id: string;
  title?: string | undefined;
  realmId?: string | undefined;
  children?: ReactNode;
}) {
  const { locale, copy } = useStudio();
  return (
    <span className="video-row">
      <a
        className="video-link"
        href={contextHref(subjectHref({ id, label: title || '' }, locale).href, realmId)}
        target="_blank"
        rel="noreferrer"
      >
        <bdi>{title || copy.openWork}</bdi> <ExternalLink aria-hidden className="size-3.5" />
        <span className="sr-only">{copy.newTab}</span>
      </a>
      <ResourceIdentifier value={id} label={copy.subjectId} locale={locale} />
      {children}
    </span>
  );
}

export function WindowFields({ rights }: { rights?: VideoRights | undefined }) {
  const { copy } = useStudio();
  return (
    <div className="video-columns">
      <label>
        {copy.starts} · UTC
        <Input name="startsAt" type="datetime-local" step="0.001" defaultValue={dateInput(rights?.startsAt)} />
      </label>
      <label>
        {copy.ends} · UTC
        <Input name="endsAt" type="datetime-local" step="0.001" defaultValue={dateInput(rights?.endsAt)} />
      </label>
    </div>
  );
}

export function Rights({ draft }: { draft: VideoDraft }) {
  const { copy, locale } = useStudio();
  const { rights, context } = draft;
  return (
    <dl className="video-facts">
      <dt>{copy.context}</dt>
      <dd>
        {context === PAGE_GLOBAL_CONTEXT ? (
          copy.global
        ) : (
          <ResourceIdentifier value={context} label={copy.context} locale={locale} />
        )}
      </dd>
      <dt>{copy.evidence}</dt>
      <dd className="whitespace-pre-wrap">
        <bdi>{rights.evidence}</bdi>
      </dd>
      {rights.credit && (
        <>
          <dt>{copy.credit}</dt>
          <dd>
            <bdi>{rights.credit}</bdi>
          </dd>
        </>
      )}
      <dt>{copy.territories}</dt>
      <dd>{rights.territories.join(', ') || copy.all}</dd>
      <dt>{copy.languages}</dt>
      <dd>{rights.languages.join(', ') || copy.all}</dd>
      {rights.startsAt && (
        <>
          <dt>{copy.starts} · UTC</dt>
          <dd>{dateInput(rights.startsAt).replace('T', ' ')}</dd>
        </>
      )}
      {rights.endsAt && (
        <>
          <dt>{copy.ends} · UTC</dt>
          <dd>{dateInput(rights.endsAt).replace('T', ' ')}</dd>
        </>
      )}
      <dt>{copy.embed}</dt>
      <dd>{rights.allowEmbed ? copy.yes : copy.no}</dd>
      <dt>{copy.master}</dt>
      <dd>{rights.retainMaster ? copy.yes : copy.no}</dd>
    </dl>
  );
}

export function WorkPicker({ choose, create }: { choose: (item: EntityPickerSubject) => void; create?: boolean }) {
  const { copy, current, searchWorks, locale } = useStudio();
  const inputId = useId();
  const [type, setType] = useState<string>(workTypes[0]);
  const search = useMemo(
    () =>
      Object.assign((text: string, signal: AbortSignal) => searchWorks(text, signal, type, current), {
        page: (text: string, signal: AbortSignal, cursor?: string) =>
          searchWorks.page(text, signal, cursor, type, current),
        canSearchAll: searchWorks.canSearchAll,
      }),
    [type, current, searchWorks],
  );
  return (
    <>
      <div className="video-search">
        <ChoiceField
          label={copy.kind}
          items={workTypes.map((value, i) => ({ value, label: [copy.video, copy.film, copy.episode][i] }))}
          value={type}
          onValueChange={setType}
        />
        <div className="grid min-w-0 gap-1.5">
          <label htmlFor={inputId}>{copy.subjectLink}</label>
          <EntityPicker
            key={type}
            label={copy.subjectLink}
            inputId={inputId}
            src={coverSrc}
            search={search}
            onValueChange={(items) => {
              if (items[0] && current()) choose(items[0]);
            }}
          />
        </div>
      </div>
      {create && (
        <a
          className="video-link"
          href={'/' + locale + '/catalogue/new?type=rezics%3AVideoWork'}
          target="_blank"
          rel="noreferrer"
        >
          {copy.catalogue} <ExternalLink aria-hidden className="size-3.5" />
          <span className="sr-only">{copy.newTab}</span>
        </a>
      )}
    </>
  );
}

export function useWorkPreview(id: string | undefined) {
  const { current, searchWorks } = useStudio();
  return useRead(id, async (signal) => {
    const [choice] = await searchWorks(id!, signal, undefined, current);
    if (!choice || choice.id !== id || !workTypes.some((type) => choice.types.includes(type)))
      throw new Error('Unavailable work');
    return choice;
  });
}

export function DraftForm({
  record,
  subjectId,
  occurrence,
  master,
  command,
  close,
}: {
  record?: VideoSubmission;
  subjectId?: string | undefined;
  occurrence?: VideoOccurrence | undefined;
  master: boolean;
  command: Command;
  close: () => void;
}) {
  const { client, copy, dirty } = useStudio();
  const [work, setWork] = useState<{ id: string; title?: string } | undefined>(() =>
    subjectId ? { id: subjectId } : undefined,
  );
  const [title, setTitle] = useState(record?.title);
  const [contextInput, setContext] = useState(record && record.context !== PAGE_GLOBAL_CONTEXT ? record.context : '');
  const context = contextInput || PAGE_GLOBAL_CONTEXT;
  const validContext = uuidValue.test(context);
  const [cut, chooseCut] = useState<CutChoice>(() =>
    record?.subjectId ? { kind: 'saved', id: record.timelineId } : { kind: 'new' },
  );
  const timelineId = chosenCut(cut);
  const [invalid, setInvalid] = useState<string>();
  const rights = record?.rights;
  const [retainMaster, retain] = useState(!!rights?.retainMaster);
  const [embed, setEmbed] = useState(!record?.galleryStorage && !!rights?.allowEmbed);
  const [contributing, contribute] = useState(!!record?.galleryStorage);
  const frozen = !!record && record.state !== 'draft';
  const placement =
    work && work.id === subjectId ? (record?.galleryStorage ?? (!frozen ? occurrence : undefined)) : undefined;
  const gallery = useGallery(placement, frozen ? undefined : work?.id);
  const conflict = context !== PAGE_GLOBAL_CONTEXT || retainMaster;
  const blocked = contributing && (!placement || conflict || (!frozen && !gallery.available));
  const retentionBlocked = retainMaster && !master;
  const retentionHelp = useId();
  const lookup = useWorkPreview(work && !work.title ? work.id : undefined);
  const named = work?.title ?? lookup.value?.title;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? '').trim();
    if (blocked || retentionBlocked || !validContext || timelineId === null || (timelineId && !work))
      return setInvalid(copy.invalid);
    const credit = value('credit');
    const evidence = value('evidence');
    const territories = listCodes(value('territories'), true);
    const languages = listCodes(value('languages'), false);
    const dates = dateRange(form);
    const label = (title ?? named?.slice(0, 240))?.trim();
    if (
      (work && !work.title && !lookup.value) ||
      !dates ||
      !evidence ||
      !territories ||
      !languages ||
      !label ||
      label.length > 240
    )
      return setInvalid(copy.invalid);
    if (record?.plan && !languagesCover(languages, record.plan.tracks)) return setInvalid(copy.outside);
    setInvalid(undefined);
    const draft: VideoDraft = {
      context,
      title: label,
      ...(work ? { subjectId: work.id } : {}),
      ...(contributing && placement ? { galleryStorage: placement } : {}),
      ...(timelineId ? { timelineId } : {}),
      rights: {
        evidence,
        ...(credit ? { credit } : {}),
        territories,
        languages,
        allowEmbed: contributing || embed,
        retainMaster,
        ...dates,
      },
    };
    command.run((options) =>
      record
        ? client.edit({ id: record.id, revision: record.revision, draft }, options)
        : client.create(draft, options),
    );
  }

  return (
    <form
      onSubmit={save}
      onChange={() => {
        dirty.current = true;
      }}
      className="video-stack"
    >
      <fieldset disabled={command.locked} className="video-stack">
        {!record && !work && <p className="video-muted">{copy.private}</p>}
        <div className="video-group">
          {work ? (
            <>
              <WorkLink id={work.id} title={named}>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={contributing}
                  onClick={() => {
                    dirty.current = true;
                    chooseCut({ kind: 'new' });
                    setWork(undefined);
                  }}
                >
                  {copy.remove}
                </Button>
              </WorkLink>
              <Reading read={lookup} />
            </>
          ) : (
            <WorkPicker
              create
              choose={(choice) => {
                dirty.current = true;
                chooseCut({ kind: 'new' });
                setWork({ id: choice.id, title: choice.title });
                if (!title?.trim()) setTitle(choice.title.slice(0, 240));
              }}
            />
          )}
          {placement && (
            <GalleryChoice
              occurrence={placement}
              gallery={gallery}
              checked={contributing}
              change={contribute}
              conflict={conflict}
              frozen={frozen}
            />
          )}
          <label>
            {copy.privateTitle} *
            <Input
              required
              maxLength={240}
              value={title ?? (named ?? '').slice(0, 240)}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
        </div>
        <div className="video-group">
          <label>
            {copy.context}
            <Input
              name="context"
              disabled={contributing}
              aria-invalid={!validContext}
              pattern={uuid}
              placeholder={copy.global}
              value={contextInput}
              onChange={(event) => {
                setContext(event.currentTarget.value.trim().toLowerCase());
                chooseCut({ kind: 'new' });
              }}
            />
          </label>
          {work && (work.title || lookup.value) && validContext && (
            <CutPicker
              key={JSON.stringify([work.id, context])}
              scope={{ subjectId: work.id, context }}
              current={record?.subjectId === work.id && record.context === context ? record.timelineId : undefined}
              choice={cut}
              change={(next) => {
                dirty.current = true;
                chooseCut(next);
              }}
            />
          )}
        </div>
        <div className="video-group">
          <h2>{copy.rights}</h2>
          <label>
            {copy.evidence} *
            <Textarea name="evidence" required maxLength={4096} defaultValue={rights?.evidence} />
          </label>
          <label>
            {copy.credit}
            <Input name="credit" maxLength={512} defaultValue={rights?.credit} />
          </label>
          <div className="video-columns">
            <label>
              {copy.territories}
              <Input
                name="territories"
                placeholder="JP, FR"
                maxLength={1000}
                defaultValue={rights?.territories.join(', ')}
              />
            </label>
            <label>
              {copy.languages}
              <Input
                name="languages"
                placeholder="ja, fr-CA"
                maxLength={2400}
                defaultValue={rights?.languages.join(', ')}
              />
            </label>
          </div>
          <p className="video-muted">{copy.unrestricted}</p>
          <WindowFields rights={rights} />
          <label className="video-option">
            <input
              type="checkbox"
              name="embed"
              checked={contributing || embed}
              disabled={contributing}
              onChange={(event) => setEmbed(event.currentTarget.checked)}
            />
            {copy.embed}
          </label>
          {(master || rights?.retainMaster) && (
            <label className="video-option">
              <input
                type="checkbox"
                name="master"
                aria-describedby={retentionBlocked ? retentionHelp : undefined}
                disabled={contributing || !!record?.plan || (!master && !retainMaster)}
                checked={retainMaster}
                onChange={(event) => {
                  if (!record?.plan && (!event.currentTarget.checked || master)) retain(event.currentTarget.checked);
                }}
              />
              {copy.master}
            </label>
          )}
          {retentionBlocked && (
            <p id={retentionHelp} className="video-warning" role="status">
              {record?.plan ? copy.noAccess : copy.dropMaster}
            </p>
          )}
          {!master && !retainMaster && !contributing && <p className="video-muted">{copy.localSource}</p>}
        </div>
        {invalid && <p role="alert">{invalid}</p>}
        <div className="video-row">
          <Button
            className="ui-control"
            type="submit"
            disabled={
              blocked ||
              retentionBlocked ||
              timelineId === null ||
              !validContext ||
              (!!work && !work.title && !lookup.value)
            }
          >
            {record ? copy.save : copy.create}
          </Button>
          <Button type="button" variant="outline" onClick={close}>
            {copy.cancel}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
