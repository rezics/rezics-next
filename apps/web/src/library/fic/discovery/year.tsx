import type { FicItem } from '@rezics/operations/fic';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { identityPeers } from '@rezics/ui/short-identifier';
import { Share2 } from 'lucide-react';
import { useState } from 'react';
import type { Locale } from '../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import { monthName } from '../../reported-months';
import { todayLocal } from '../model';
import type { FicShelf } from '../shelf';
import { discoveryLabels, type Labels } from './copy';
import { addYearPage, shareCounts, startYear, yearText, type Recap, type ShareCount } from './recap';
import { useScan } from './scan';
import { Status } from './status';

type Props = { locale: Locale; shelf: FicShelf; onOpen: (item: FicItem) => void; visible?: boolean };

function Counts({ t, year, shelf }: { t: Labels; year: Recap; shelf: FicShelf }) {
  const [selected, setSelected] = useState<ShareCount[]>(['finishes']);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const text = yearText(year, selected, t);
  async function copy() {
    if (!shelf.isCurrent() || !text || busy) return;
    setBusy(true);
    try {
      await navigator.clipboard.writeText(text);
      if (shelf.isCurrent()) setMessage(t.copied);
    } catch {
      if (shelf.isCurrent()) setMessage(t.manual);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <DialogTitle>
        {t.year} · {year.year}
      </DialogTitle>
      <DialogDescription>{t.privateCopy}</DialogDescription>
      <fieldset disabled={busy}>
        {shareCounts.map((key) => (
          <label key={key} className="flex min-h-11 items-center gap-2">
            <Checkbox
              checked={selected.includes(key)}
              onCheckedChange={(checked) => {
                setMessage('');
                setSelected(checked ? [...selected, key] : selected.filter((value) => key !== value));
              }}
            />
            {t[key]} · {year[key]}
          </label>
        ))}
      </fieldset>
      {text && <p className="select-text whitespace-pre-wrap border-y py-3">{text}</p>}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <DialogClose render={<Button type="button" variant="outline" className="ui-control" />}>{t.cancel}</DialogClose>
        <Button type="button" className="ui-control" disabled={!text || busy} onClick={copy}>
          {t.copy}
        </Button>
      </div>
    </>
  );
}

function Report({ t, year, shelf, onOpen }: { t: Labels; year: Recap; shelf: FicShelf; onOpen: Props['onOpen'] }) {
  const peak = Math.max(...year.months);
  const peers = identityPeers(
    [...year.recent, ...year.revisited, ...(year.correction ? [{ item: year.correction }] : [])],
    ({ item }) => item.id,
    ({ item }) => [item.label],
  );
  const open = (item: FicItem) => {
    if (shelf.isCurrent()) onOpen(item);
  };
  const entry = (item: FicItem, prefix?: string) => (
    <div className="flex min-w-0 flex-wrap items-center gap-x-1">
      <button
        type="button"
        className="ui-touch-target text-start font-medium text-destination hover:underline"
        onClick={() => open(item)}
      >
        {prefix && prefix + ' · '}
        <bdi>{item.label}</bdi>
        {item.version && (
          <>
            {' '}
            · <bdi>{item.version}</bdi>
          </>
        )}
      </button>
      {peers.has(item.id) && <ResourceIdentifier value={item.id} peers={peers.get(item.id)} label={t.label} />}
    </div>
  );
  const numbers = ['finishes', 'entries', 'repeats', 'linked', 'undated'] as const;
  return (
    <div className="grid min-w-0 gap-6 @min-[40rem]/year:grid-cols-2">
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h3 className="font-semibold">
            {t.year} · {year.year}
          </h3>
          {year.finishes > 0 && (
            <Dialog>
              <DialogTrigger render={<Button type="button" variant="outline" className="ui-control-sm" />}>
                <Share2 aria-hidden />
                {t.share}
              </DialogTrigger>
              <DialogContent className="max-h-[90dvh] gap-3 overflow-y-auto wrap-anywhere" showCloseButton={false}>
                <Counts t={t} year={year} shelf={shelf} />
              </DialogContent>
            </Dialog>
          )}
        </div>
        <dl className="divide-y border-y">
          {numbers.map((key) => (
            <div key={key} className="flex justify-between gap-2 py-2">
              <dt>{t[key]}</dt>
              <dd className="font-semibold tabular-nums">{year[key]}</dd>
            </div>
          ))}
        </dl>
        {year.correction && entry(year.correction, t.missing)}
        {(['revisited', 'recent'] as const).map(
          (key) =>
            year[key].length > 0 && (
              <section key={key}>
                <h4 className="font-semibold">{key === 'recent' ? t.recent : t.revisit}</h4>
                <ul className="divide-y">
                  {year[key].map(({ item, date, count }) => (
                    <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-2 py-1">
                      {entry(item)}
                      <span className="text-muted-foreground tabular-nums">
                        {key === 'recent' ? <time dateTime={date}>{date}</time> : t.repeats + ' · ' + count}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ),
        )}
      </div>
      {peak > 0 && (
        <table className="h-fit w-full text-sm">
          <caption className="sr-only">
            {t.finishes} · {year.year}
          </caption>
          <thead>
            <tr className="text-muted-foreground">
              <th scope="col" className="w-1/3 pb-2 text-start font-medium">
                {t.month}
              </th>
              <th scope="col" className="pb-2 text-end font-medium">
                {t.finishes}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y border-y">
            {year.months.map((count, index) => (
              <tr key={index}>
                <th scope="row" className="py-2 text-start font-normal">
                  {monthName(index + 1)}
                </th>
                <td>
                  <div className="flex items-center gap-3">
                    <span aria-hidden className="h-1.5 flex-1 rounded-full bg-muted">
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{ width: (count * 100) / peak + '%' }}
                      />
                    </span>
                    <span className="min-w-6 text-end font-medium tabular-nums">{count}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function requestFor(year: string) {
  return { initial: startYear(year), reduce: addYearPage };
}
export function FicYear({ locale, shelf, onOpen, visible }: Props) {
  const t = discoveryLabels(locale);
  const [year, setYear] = useState(() => todayLocal().slice(0, 4));
  const [request, setRequest] = useState<ReturnType<typeof requestFor>>();
  const scan = useScan(shelf, request, visible);
  const selected = scan.pass?.status === 'done' ? scan.pass.value : undefined;
  return (
    <section className="@container/year min-w-0 space-y-4 text-sm wrap-anywhere">
      <p className="max-w-prose text-muted-foreground">{t.yearScope}</p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (shelf.isCurrent() && /^[0-9]{4}$/.test(year) && Number(year) > 0) setRequest(requestFor(year));
        }}
      >
        <label className="grid gap-1">
          <span>{t.finishYear}</span>
          <Input
            className="ui-control max-w-36 tabular-nums"
            required
            inputMode="numeric"
            maxLength={4}
            pattern="(?!0000)[0-9]{4}"
            value={year}
            onChange={(event) => {
              setYear(event.target.value);
              setRequest(undefined);
            }}
          />
        </label>
        <Button type="submit" className="ui-control" disabled={scan.pass?.status === 'running'}>
          {t.showYear}
        </Button>
      </form>
      {request && <Status t={t} scan={scan} restart={() => setRequest(requestFor(year))} />}
      {scan.pass?.status === 'done' && !scan.pass.scanned && <p>{t.noItems}</p>}
      {selected && <Report t={t} year={selected} shelf={shelf} onOpen={onOpen} />}
    </section>
  );
}
