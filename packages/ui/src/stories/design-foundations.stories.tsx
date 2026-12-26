import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { BellIcon, BookmarkIcon, LibraryIcon, PlusIcon, SearchIcon, TypeIcon, UserRound } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { choiceGroupClass, choiceItemClass, choiceToggleClass } from '@rezics/ui/choice-controls';
import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { ContentItem } from '@rezics/ui/content-item';
import { ContentSectionHeader, ContentSectionTitleLink, ContentSectionDescription } from '@rezics/ui/content-section';
import { identityPeers, ShortIdentifier } from '@rezics/ui/short-identifier';
import { DisclosureLabels, NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Avatar, AvatarFallback } from '@rezics/ui/shadcn/avatar';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@rezics/ui/shadcn/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@rezics/ui/shadcn/input-group';
import { Popover, PopoverContent, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@rezics/ui/shadcn/table';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Toggle } from '@rezics/ui/shadcn/toggle';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';

const meta = {
  title: 'Design Foundations/Overview',
  id: 'design-foundations-overview',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

const sections = [
  ['choices', 'Navigation and choices'],
  ['controls', 'Control sizes and states'],
  ['forms', 'Fields and surfaces'],
  ['rows', 'Feed and table rows'],
  ['tokens', 'Color, type and spacing'],
] as const;

const caption = 'text-sm leading-relaxed text-muted-foreground';
const measure = 'font-mono text-xs text-muted-foreground';

function Guide() {
  const [current, setCurrent] = useState(window.location.hash || '#choices');
  useEffect(() => {
    const update = () => setCurrent(window.location.hash || '#choices');
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  return (
    <header className="grid items-center gap-6 py-8 sm:py-12 md:grid-cols-[1fr_18rem]">
      <div>
        <p className="font-mono text-xs tracking-widest uppercase">REZICS · Maia / Neutral</p>
        <h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">Design foundations</h1>
        <p className="mt-4 max-w-lg text-base leading-relaxed">
          Try the shared controls with a keyboard or pointer. Switch Theme and Viewport size in the toolbar to compare
          light, dark and touch layouts.
        </p>
        <p className={'mt-3 ' + caption}>Reference sizes use a 16 px root. Live measurements use CSS pixels.</p>
      </div>
      <nav aria-label="In this guide" className="grid gap-1">
        {sections.map(([id, title], index) => (
          <a
            key={id}
            href={'#' + id}
            aria-current={current === '#' + id ? 'location' : undefined}
            className={shellNavigationLinkClass}
          >
            <span className={measure}>0{index + 1}</span>
            {title}
          </a>
        ))}
      </nav>
    </header>
  );
}

function Chapter({ index, children }: { index: number; children: ReactNode }) {
  const [id, title] = sections[index]!;
  return (
    <section aria-labelledby={id} className="space-y-6 border-t py-8 sm:py-10">
      <h2 id={id} tabIndex={-1} className="flex scroll-mt-6 items-baseline gap-3 text-2xl font-semibold tracking-tight">
        <span className={measure}>0{index + 1}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function ReaderPanel() {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button size="icon" variant="ghost" className="ui-touch-target" aria-label="Reader menu" />}
      >
        <Avatar aria-hidden="true">
          <AvatarFallback>ML</AvatarFallback>
        </Avatar>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Reader menu" className="w-60 max-w-[var(--available-width)] gap-0 p-1">
        <a className="ui-menu-row" href="#forms" onClick={() => setOpen(false)}>
          <PlusIcon aria-hidden="true" />
          Create a shelf
        </a>
        <a className="ui-menu-row" href="#rows" onClick={() => setOpen(false)}>
          <LibraryIcon aria-hidden="true" />
          Reading progress
        </a>
        <a className="ui-menu-row" href="#tokens" onClick={() => setOpen(false)}>
          <TypeIcon aria-hidden="true" />
          Typography and color
        </a>
      </PopoverContent>
    </Popover>
  );
}

const notices = [
  { title: 'Mira mentioned you in Night Train', unread: true, mention: true },
  { title: 'Ren replied to your review', unread: true, mention: false },
  { title: 'Ada mentioned you in South Station', unread: false, mention: true },
];

function InboxExample() {
  const [query, setQuery] = useState('');
  const [read, setRead] = useState('all');
  const [mention, setMention] = useState(false);
  const visible = notices.filter(
    (notice) =>
      (read === 'all' || notice.unread) &&
      (!mention || notice.mention) &&
      notice.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <Chapter index={0}>
      <div className="flex min-h-16 flex-wrap items-center gap-2 border-b py-2">
        <InputGroup className="basis-full sm:me-auto sm:max-w-md sm:flex-1">
          <InputGroupInput
            type="search"
            aria-label="Search Inbox"
            placeholder="Search Inbox"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
          <InputGroupAddon>
            <SearchIcon aria-hidden="true" />
          </InputGroupAddon>
        </InputGroup>
        <a href="#forms" className={buttonVariants({ className: 'ui-control' })}>
          <PlusIcon data-icon="inline-start" aria-hidden="true" />
          Create
        </a>
        <a
          href="#inbox"
          aria-label="Go to Inbox"
          className={buttonVariants({ variant: 'ghost', size: 'icon', className: 'ui-touch-target' })}
        >
          <BellIcon aria-hidden="true" />
        </a>
        <ReaderPanel />
      </div>
      <div className="grid gap-6 md:grid-cols-2 md:gap-12">
        <div>
          <h3 id="inbox" tabIndex={-1} className="scroll-mt-6 text-lg font-semibold">
            Inbox
          </h3>
          <div className="my-4 flex flex-wrap items-center gap-2">
            <ToggleGroup
              aria-label="Read status"
              spacing={0}
              variant="outline"
              className={choiceGroupClass}
              value={[read]}
              onValueChange={([next]) => {
                if (next === 'all' || next === 'unread') setRead(next);
              }}
            >
              <ToggleGroupItem value="all" className={`${choiceItemClass} min-w-15`}>
                All
              </ToggleGroupItem>
              <ToggleGroupItem value="unread" className={`${choiceItemClass} min-w-20`}>
                Unread
              </ToggleGroupItem>
            </ToggleGroup>
            <Toggle variant="outline" className={choiceToggleClass} pressed={mention} onPressedChange={setMention}>
              Mention
            </Toggle>
          </div>
          <p role="status" className={measure}>
            {visible.length ? `${visible.length} of ${notices.length} notices` : 'No matching notices'}
          </p>
          <ul className="mt-2 space-y-2 text-sm">
            {visible.map(({ title, unread }) => (
              <li key={title} className="flex items-baseline justify-between gap-4">
                {title}
                <span className={caption}>{unread ? 'Unread' : 'Read'}</span>
              </li>
            ))}
          </ul>
        </div>
        <dl className="grid content-start gap-4 text-sm">
          <div>
            <dt className="font-semibold">Top bar · 64 px minimum</dt>
            <dd className={caption}>
              Align the field and triggers at 36 px. The 32 px portrait sits inside its target. Let the search field
              take its own line on a phone.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">One selection · 8 px to the next filter</dt>
            <dd className={caption}>
              All and Unread share a straight seam. Select either twice to see it stay selected. Mention works with
              both.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Navigation · 40 px rows, 8 px corners</dt>
            <dd className={caption}>
              The guide above marks the current destination. Open the ML reader menu to compare a panel with 18 px
              corners, a 4 px inset and 36 px rows with 14 px corners.
            </dd>
          </div>
        </dl>
      </div>
    </Chapter>
  );
}

const sizes = [
  ['xs', 'Inline tool', 24, 'ui-touch-target'],
  ['sm', 'Row action', 32, 'ui-control-sm'],
  ['default', 'Standard', 36, 'ui-control'],
  ['lg', 'Main action', 40, 'ui-control-lg'],
] as const;

function MeasuredAction({ size, long }: { size: (typeof sizes)[number]; long: boolean }) {
  const [name, role, height, className] = size;
  const ref = useRef<HTMLButtonElement>(null);
  const [box, setBox] = useState('');
  const [count, setCount] = useState(0);
  useEffect(() => {
    const button = ref.current!;
    const observer = new ResizeObserver(() => {
      setBox(`${button.offsetWidth} × ${button.offsetHeight} px`);
    });
    observer.observe(button, { box: 'border-box' });
    return () => observer.disconnect();
  }, []);
  return (
    <div className="grid min-w-0 grid-rows-[auto_1fr_auto_auto] justify-items-start gap-3">
      <p className="text-sm font-semibold">
        {role} · {height} px
      </p>
      <Button ref={ref} className={className + ' self-center'} size={name} onClick={() => setCount(count + 1)}>
        {long && name !== 'xs' ? 'Add a bookmark at the current paragraph' : 'Bookmark'}
      </Button>
      <p className={measure}>
        {name} · {box}
      </p>
      <span className="text-sm" role="status">
        {count} saved
      </span>
    </div>
  );
}

function Controls() {
  const [long, setLong] = useState(false);
  return (
    <Chapter index={1}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className={'max-w-xl ' + caption}>
          Hover, Tab to a button and hold Space to see the press. Release to save a bookmark. The selected toggle keeps
          its fill. Disabled actions skip keyboard focus.
        </p>
        <div className="flex flex-wrap gap-2">
          <Toggle variant="outline" className={choiceToggleClass} pressed={long} onPressedChange={setLong}>
            Long labels
          </Toggle>
          <Button disabled className="ui-control">
            Disabled
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
        {sizes.map((size) => (
          <MeasuredAction key={size[0]} size={size} long={long} />
        ))}
      </div>
      <p className={caption}>
        Each reading shows the live width × height. Below 768 px or with a coarse pointer, reserve at least 44 × 44 px
        per target. Keep inline tools short and let longer actions grow onto another line.
      </p>
    </Chapter>
  );
}

function ShelfForm() {
  const [name, setName] = useState('Night journeys');
  const [note, setNote] = useState('Stories set between the last train and dawn.');
  const [invalid, setInvalid] = useState(false);
  const [preview, setPreview] = useState(false);
  return (
    <Chapter index={2}>
      <div className="grid gap-8 md:grid-cols-2 md:gap-12">
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setInvalid(!name.trim());
            setPreview(Boolean(name.trim()));
          }}
        >
          <FieldGroup>
            <Field data-invalid={invalid || undefined}>
              <FieldLabel htmlFor="shelf-name">Shelf name</FieldLabel>
              <Input
                id="shelf-name"
                value={name}
                required
                aria-invalid={invalid}
                aria-describedby="name-help"
                onChange={(event) => {
                  setName(event.target.value);
                  setInvalid(false);
                }}
              />
              {invalid ? (
                <FieldError id="name-help">Enter a shelf name before opening the preview.</FieldError>
              ) : (
                <FieldDescription id="name-help">
                  Clear the name and preview to see a validation error.
                </FieldDescription>
              )}
            </Field>
            <Field>
              <FieldLabel htmlFor="shelf-note">Description</FieldLabel>
              <Textarea id="shelf-note" value={note} onChange={(event) => setNote(event.target.value)} />
            </Field>
            <Button type="submit" className="ui-control self-start">
              Preview shelf
            </Button>
          </FieldGroup>
        </form>
        <div className="space-y-4">
          <div className="bg-muted p-6">
            <Card className="wrap-anywhere">
              <CardHeader>
                <CardTitle>{name.trim() || 'Untitled shelf'}</CardTitle>
                {note && <CardDescription>{note}</CardDescription>}
              </CardHeader>
            </Card>
          </div>
          <p className={caption}>
            A 36 px field rounds at both ends. The growing text area uses 14 px corners. Compare the 18 px shelf card
            with the 26 px dialog. Press Escape to return to the form.
          </p>
        </div>
      </div>
      <Dialog open={preview} onOpenChange={setPreview}>
        <DialogContent className="wrap-anywhere" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{name}</DialogTitle>
            <DialogDescription>{note || 'No description'}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button className="ui-control" />}>Back to editing</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Chapter>
  );
}

const books = [
  { id: 'night-train', title: 'Night Train', progress: 42 },
  { id: 'south-station', title: 'South Station', progress: 25 },
];

function Rows() {
  const [saved, setSaved] = useState<string[]>(['night-train']);
  return (
    <Chapter index={3}>
      <div className="grid gap-8 md:grid-cols-2 md:gap-12">
        <div>
          <h3 className="font-semibold">Feed · content height</h3>
          <p className={caption}>Focus a title for the 14 px overlay. Follow it to the table or save independently.</p>
          <ul className="mt-2">
            {books.map(({ id, title }) => (
              <ContentItem
                key={id}
                headingLevel={4}
                title={title}
                href={'#' + id}
                context="Book club · Reading this week"
                railPlacement="beside"
                actions={
                  <Toggle
                    size="sm"
                    className="ui-touch-target"
                    aria-label={'Save ' + title}
                    pressed={saved.includes(id)}
                    onPressedChange={(on) => setSaved(on ? [...saved, id] : saved.filter((value) => value !== id))}
                  >
                    <BookmarkIcon aria-hidden="true" className={saved.includes(id) ? 'fill-current' : ''} />
                  </Toggle>
                }
              />
            ))}
          </ul>
        </div>
        <div className="min-w-0">
          <h3 className="font-semibold">Table · continuous bands</h3>
          <p className={caption}>Follow one highlight across all columns. Square edges keep the values aligned.</p>
          <Table aria-label="Reading progress" className="mt-2 [&_td]:whitespace-normal">
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Read</TableHead>
                <TableHead>Saved</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {books.map(({ id, title, progress }) => (
                <TableRow key={id} id={id} tabIndex={-1} className="target:bg-muted">
                  <TableCell>{title}</TableCell>
                  <TableCell className="tabular-nums">{progress}%</TableCell>
                  <TableCell>{saved.includes(id) ? 'Yes' : 'No'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </Chapter>
  );
}

const spacing = [
  [4, 'Panel inset'],
  [8, 'Independent controls'],
  [12, 'Field label to input'],
  [16, 'Compact card padding'],
  [24, 'Dialog padding'],
] as const;

const swatches = [
  ['background', 'Page'],
  ['foreground', 'Text'],
  ['primary', 'Action'],
  ['primary-foreground', 'Action label'],
  ['muted', 'Quiet surface'],
  ['muted-foreground', 'Metadata'],
  ['border', 'Divider'],
  ['ring', 'Focus'],
  ['destructive', 'Error'],
  ['brand', 'Identity'],
] as const;

function Tokens({ theme }: { theme: string }) {
  const [colors, setColors] = useState<Record<string, string>>({});
  useEffect(() => {
    const style = getComputedStyle(document.documentElement);
    setColors(Object.fromEntries(swatches.map(([token]) => [token, style.getPropertyValue('--' + token).trim()])));
  }, [theme]);
  return (
    <Chapter index={4}>
      <div>
        <h3 className="font-semibold">Neutral · {theme}</h3>
        <p className={caption}>Pair surfaces with their foregrounds. Reserve brand red for identity and loading.</p>
      </div>
      <dl className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">
        {swatches.map(([token, role]) => (
          <div key={token} className="min-w-0 wrap-anywhere">
            <dt className="text-sm font-semibold">
              <span className="mb-2 block h-12 border" style={{ backgroundColor: 'var(--' + token + ')' }} />
              {role}
            </dt>
            <dd className="mt-1 font-mono text-xs">--{token}</dd>
            <dd className={measure}>{colors[token]}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-8 pt-4 md:grid-cols-2 md:gap-12">
        <div className="space-y-3">
          <h3 className="font-semibold">Type by purpose</h3>
          <p className="text-xl font-semibold">A night at South Station</p>
          <p className="text-base">The final train left before the clocks struck twelve.</p>
          <p className={caption}>Manrope · 20 px heading, 16 px text, 14 px metadata</p>
          <p className="font-work-title text-3xl">Night Train</p>
          <p className={caption}>Work titles in documents and on covers · Iowan Old Style or Source Serif 4</p>
          <p className="font-mono text-xs">Geist Mono · 12 px · --radius</p>
        </div>
        <div>
          <h3 className="font-semibold">Spacing · 4 px steps</h3>
          <dl className="mt-4 grid gap-3">
            {spacing.map(([gap, use]) => (
              <div key={gap} className="grid grid-cols-[4rem_3rem_1fr] items-center text-sm">
                <dt className={measure}>{gap} px</dt>
                <dd
                  aria-hidden="true"
                  className="h-4 bg-primary"
                  style={{ width: `calc(var(--spacing) * ${gap / 4})` }}
                />
                <dd>{use}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </Chapter>
  );
}

export const Foundations: StoryObj<typeof meta> = {
  render: (_, { globals }) => (
    <main lang="en" className="mx-auto max-w-6xl bg-background px-5 pb-12 font-sans text-foreground sm:px-10">
      <Guide />
      <InboxExample />
      <Controls />
      <ShelfForm />
      <Rows />
      <Tokens theme={globals.theme === 'dark' ? 'dark' : 'light'} />
    </main>
  ),
};

const members = [
  {
    id: 'member-1',
    name: 'Ari Owner',
    handle: 'owner',
    role: 'Owner',
    restriction: 'Add another owner first. The last owner must keep this role.',
  },
  { id: 'member-2', name: 'Rae Reader', handle: 'reader', role: 'Member' },
  { id: 'member-3', name: 'Rae Reader', handle: 'rae.archive', role: 'Member' },
  {
    name: 'Account unavailable',
    role: 'Member',
    restriction: 'We couldn’t load this account to check whether its role can change.',
  },
  {
    id: 'member-4',
    name: 'Lin 周 · International Oral History Archive',
    handle: 'oralhistoryandtranslationworkinggroup',
    role: 'Member',
  },
];

const consequence = 'As an owner, this member could change roles and remove other members.';

function Roster({ inline }: { inline: boolean }) {
  return (
    <main lang="en" className="mx-auto max-w-3xl px-4 py-8 sm:px-8">
      <h1 className="text-2xl font-bold tracking-tight">Organization members</h1>
      <p className={'mt-2 ' + caption}>Preview making @rae.archive an owner. No roles will change.</p>
      <ul className="mt-6 divide-y border-y">
        {members.map(({ id, name, handle, role, restriction }) => {
          const subject = (
            <span className="sr-only">
              {' '}
              for {name} @{handle}
            </span>
          );
          return (
            <ContentItem
              key={id ?? name}
              visual={
                <AccountAvatar accountId={id ?? null}>
                  {id ? initials(name) : <UserRound className="size-5" />}
                </AccountAvatar>
              }
              title={name}
              metadata={
                <>
                  {handle && <span>@{handle}</span>}
                  <span className="font-medium text-foreground">{role}</span>
                </>
              }
              preview={
                restriction ??
                (inline && (
                  <NativeDisclosure
                    label={
                      <>
                        <DisclosureLabels moreLabel="Review role" lessLabel="Hide review" />
                        {subject}
                      </>
                    }
                  >
                    {consequence}
                  </NativeDisclosure>
                ))
              }
              actions={
                !restriction &&
                !inline && (
                  <Dialog>
                    <DialogTrigger render={<Button size="sm" variant="outline" className="ui-control-sm" />}>
                      Review role{subject}
                    </DialogTrigger>
                    <DialogContent className="wrap-anywhere" showCloseButton={false}>
                      <DialogHeader>
                        <DialogTitle>
                          {name} <span className="block text-sm font-normal text-muted-foreground">@{handle}</span>
                        </DialogTitle>
                        <DialogDescription>Proposed change from member to owner</DialogDescription>
                      </DialogHeader>
                      <p className="text-sm">{consequence}</p>
                      <DialogFooter>
                        <DialogClose render={<Button className="ui-control" />}>Back to members</DialogClose>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                )
              }
            />
          );
        })}
      </ul>
    </main>
  );
}
export const InlineReview: StoryObj<typeof meta> = { render: () => <Roster inline /> };
export const RoleReview: StoryObj<typeof meta> = { render: () => <Roster inline={false} /> };

const paperback = {
  year: 2024,
  title: 'The Three-Body Problem',
  detail: 'Ken Liu · English · Paperback',
  zh: '劉宇昆 譯 · 英文 · 平裝',
};
const editions = [
  { ...paperback, id: '00000000-0000-4000-8000-000000000c402' },
  { ...paperback, id: '00000000-0000-4000-9000-000000000c402' },
  {
    id: '00000000-0000-4000-8000-000000000c403',
    year: 2014,
    title: 'The Three-Body Problem',
    detail: 'Ken Liu · English · Hardcover',
    zh: '劉宇昆 譯 · 英文 · 精裝',
  },
  ...['初', '再'].map((printing) => ({
    id: `臺灣版/${printing}刷/中文科幻作品典藏/華文科幻長篇小說/地球往事三部曲/2011/001`,
    year: 2011,
    title: '三體',
    detail: 'Traditional Chinese · Paperback',
    zh: '繁體中文 · 平裝',
  })),
  {
    id: '00000000-0000-4000-8000-000000000c404',
    year: 2008,
    title: '三体',
    detail: 'Simplified Chinese · Paperback',
    zh: '簡體中文 · 平裝',
  },
];
function Editions({ chinese }: { chinese: boolean }) {
  const matches = identityPeers(
    editions,
    (edition) => edition.id,
    (edition) => [edition.title, edition.year, chinese ? edition.zh : edition.detail],
  );
  const labels = chinese
    ? {
        copy: '複製完整識別碼',
        copied: '已複製',
        failed: '複製失敗，請手動複製。',
      }
    : {
        copy: 'Copy full ID',
        copied: 'Copied',
        failed: 'Copy failed. Select the ID to copy it manually.',
      };
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-8">
      <ContentSectionHeader>
        <ContentSectionTitleLink className="text-2xl font-bold tracking-tight" href="#editions">
          {chinese ? '版本' : 'Editions'}
        </ContentSectionTitleLink>
        <ContentSectionDescription>
          {chinese ? '三體 · 劉慈欣' : 'The Three-Body Problem · Liu Cixin'}
        </ContentSectionDescription>
      </ContentSectionHeader>
      <ul
        id="editions"
        tabIndex={-1}
        className="mt-5 divide-y border-y focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {editions.map(({ id, title, year, detail, zh }) => (
          <li
            key={id}
            id={year === 2014 ? 'edition-2014' : undefined}
            tabIndex={-1}
            className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 py-3 sm:gap-x-6 sm:py-4"
          >
            <span className="text-sm font-semibold text-muted-foreground tabular-nums">{year}</span>
            <div className="flex min-w-0 flex-wrap items-center gap-x-3">
              <div>
                <h2 className="text-base font-semibold">{title}</h2>
                <p className="text-sm text-muted-foreground">{chinese ? zh : detail}</p>
              </div>
              {matches.has(id) && <ShortIdentifier value={id} peers={matches.get(id)} labels={labels} />}
            </div>
          </li>
        ))}
      </ul>
      <NativeDisclosure className="mt-4" label={chinese ? '英譯本的譯者' : 'Who translated the English editions?'}>
        {chinese ? (
          <>
            劉宇昆翻譯了
            <a href="#edition-2014" className="text-destination underline underline-offset-4">
              2014 年精裝版
            </a>
            與 2024 年平裝版。
          </>
        ) : (
          <>
            Ken Liu translated the{' '}
            <a href="#edition-2014" className="text-destination underline underline-offset-4">
              2014 hardcover
            </a>{' '}
            and the 2024 paperback.
          </>
        )}
      </NativeDisclosure>
    </main>
  );
}

export const EditionIdentifiers: StoryObj<typeof meta> = {
  render: (_, { globals }) => <Editions chinese={globals.locale === 'zh-Hant'} />,
};

export const CopyEditionReference: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  render: () => <Editions chinese={false} />,
  async play({ canvasElement }) {
    const rows = within(canvasElement).getAllByRole('listitem');
    const second = within(rows[1]!);
    const trigger = second.getByRole('button', { name: /Copy full ID/ });
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    try {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
      await userEvent.click(trigger);
      await expect(await second.findByText(editions[1]!.id)).toBeVisible();
      let copied = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            copied = text;
          },
        },
      });
      trigger.focus();
      await userEvent.keyboard('{Enter}');
      await expect(await second.findByText('Copied')).toBeInTheDocument();
      await expect(copied).toBe(editions[1]!.id);
      await expect(second.queryByText(editions[1]!.id)).toBeNull();
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  },
};
