import {
  directoryAppTarget,
  developerOrganizationTarget,
  developerPublicUrl,
  isDeveloperOrganizationId,
} from '@rezics/auth-contract';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { EmptyState } from '@rezics/ui/empty-state';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Item, ItemContent, ItemGroup } from '@rezics/ui/shadcn/item';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import {
  AppWindow,
  ArrowLeft,
  CircleCheck,
  Clock,
  FileDown,
  FlaskConical,
  Globe,
  LockKeyhole,
  Monitor,
  Plus,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { useId, useLayoutEffect, useRef } from 'react';
import { accountDataMessages } from './account-data-messages';
import { appDirectoryMessages } from './app-directory-messages';
import { AuthIdentifier } from './auth-identifier';
import { AuthActions, authFocusClass, AuthNotice } from './auth-task-view';
import { AuthButton, authLinkClass } from './button';
import { clientLimit, developerRequest, type Client } from './developer-apps';
import { DeveloperGuide } from './developer-guide';
import { developerMessages } from './developer-messages';
import { PublicationDetails, PublicationForm } from './developer-publication';
import { DeveloperPublisher } from './developer-publisher';
import { RegistrationForm } from './developer-registration';
import { useDeveloperSession } from './developer-session';
import { AuthPage } from './frame';
import { useInterfaceLocale } from './locale-observation';
import { DeveloperTarget } from './developer-target';
import { m } from './paraglide/messages.js';
import './developer-console.css';

type Session = ReturnType<typeof useDeveloperSession>;
const login = '/login?return_to=%2Fdevelopers';

type DeveloperConsoleProps = { request?: typeof developerRequest; organizationId?: string | undefined };

export function DeveloperConsole(props: DeveloperConsoleProps) {
  const { organizationId } = props;
  const locale = useInterfaceLocale();
  const t = developerMessages(locale);
  return (
    <AuthPage heading={m.auth_home_developers()}>
      <div className="developer-console">
        <nav
          aria-labelledby="auth-heading"
          className="mt-2 flex flex-wrap items-center justify-between gap-x-3 text-sm font-medium"
        >
          <a
            className={authFocusClass + ' inline-flex items-center gap-2 rounded-sm underline-offset-4 hover:underline'}
            href="/"
          >
            <ArrowLeft aria-hidden="true" size={16} />
            {m.auth_security_rezics_account()}
          </a>
          <div className="flex flex-wrap items-center gap-x-3">
            <a href="/apps" className={authFocusClass + ' rounded-sm underline underline-offset-4'}>
              {appDirectoryMessages(locale).heading}
            </a>
            <a
              className={authFocusClass + ' developer-guide-link rounded-sm underline underline-offset-4'}
              href="#guide"
            >
              {t.guide}
            </a>
          </div>
        </nav>
        <div className="developer-workspace">
          {organizationId !== undefined && !isDeveloperOrganizationId(organizationId) ? (
            <DeveloperPublisher organizationId="" />
          ) : (
            <DeveloperWorkspace key={organizationId ?? 'personal'} {...props} />
          )}
          <DeveloperGuide />
        </div>
      </div>
    </AuthPage>
  );
}

function ChangeNotice({ session, headingId }: { session: Session; headingId?: string }) {
  const t = developerMessages();
  const { review } = session;
  return (
    <AuthNotice
      id="developer-review"
      role="alert"
      aria-labelledby={headingId}
      tabIndex={-1}
      className={authFocusClass + ' scroll-my-24 gap-2'}
    >
      {review ? (
        <>
          <strong>
            {t.checkChange} · {t[review.action]}
          </strong>
          <p>
            {review.action !== 'create' && !review.target
              ? t.missingTarget
              : review.action === 'create' || review.action === 'register'
                ? t.checkRegistration
                : t.compare[review.action]}
          </p>
        </>
      ) : null}
      <p>{t.unknown}</p>
      <AuthButton
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={() => {
          document.getElementById(headingId ?? 'developer-clients')?.focus({ preventScroll: true });
          session.dismiss();
        }}
      >
        {m.auth_security_target_return_dismiss()}
      </AuthButton>
    </AuthNotice>
  );
}

function DeveloperWorkspace({ organizationId, request = developerRequest }: DeveloperConsoleProps) {
  const t = developerMessages();
  const session = useDeveloperSession(request, organizationId);
  const { page } = session;
  const reviewing = !!session.review;
  const recovery = useRef<HTMLDivElement>(null);
  const recovering = useRef(false);
  const started = useRef(false);
  useLayoutEffect(() => {
    if (page.kind === 'loading') return;
    if (page.kind === 'ready') {
      if (recovering.current || reviewing)
        recovery.current?.querySelector<HTMLElement>(reviewing ? '#developer-review' : '#developer-clients')?.focus();
      recovering.current = false;
    } else {
      if (started.current) recovery.current?.focus();
      recovering.current = true;
    }
    started.current = true;
  }, [page.kind, reviewing]);
  return (
    <div className="grid min-w-0 gap-4">
      <DeveloperPublisher
        organizationId={organizationId}
        accountId={page.kind === 'ready' ? page.inventory.account_id : undefined}
        organization={page.kind === 'ready' ? page.inventory.organization : undefined}
        editing={page.kind === 'ready' && (!!page.editor || !!page.busy)}
      />
      <div ref={recovery} tabIndex={-1} className="grid min-w-0 gap-4">
        {session.uncertain && !session.review?.target && (page.kind === 'loading' || page.kind === 'ready') ? (
          <ChangeNotice session={session} />
        ) : null}
        {page.kind === 'loading' ? (
          <div className="grid gap-4" role="status">
            <p className="text-sm text-muted-foreground">{m.auth_inventory_loading()}</p>
            <Skeleton className="h-10 w-1/2" />
            <Skeleton className="h-28 w-full" />
          </div>
        ) : page.kind === 'ready' ? (
          <AppList key={page.inventory.account_id} session={session} />
        ) : (
          <EmptyState
            role={page.kind === 'signedOut' ? 'status' : 'alert'}
            description={session.uncertain ? t.unknown : null}
            icon={page.kind === 'signedOut' || page.kind === 'denied' ? <LockKeyhole /> : <AppWindow />}
            title={
              page.kind === 'limited'
                ? m.auth_failure_rate_limited()
                : organizationId && page.kind === 'signedOut'
                  ? t.orgVerify
                  : organizationId && page.kind === 'denied'
                    ? t.orgDenied
                    : t[page.kind]
            }
            actions={
              <>
                {page.kind === 'signedOut' ? (
                  <a
                    className={authLinkClass('default')}
                    href={
                      organizationId
                        ? '/step-up?return_to=' + encodeURIComponent(developerOrganizationTarget(organizationId))
                        : login
                    }
                  >
                    {organizationId ? m.auth_step_up_heading() : m.auth_home_sign_in()}
                  </a>
                ) : page.kind === 'denied' && !organizationId ? (
                  <a className={authLinkClass('default')} href={login + '&prompt=select_account'}>
                    {m.auth_login_switch_account()}
                  </a>
                ) : (
                  <AuthButton onClick={session.reload}>
                    <RefreshCw aria-hidden="true" size={16} />
                    {m.auth_inventory_reload()}
                  </AuthButton>
                )}
                {session.uncertain ? (
                  <AuthButton
                    variant="outline"
                    onClick={() => {
                      recovery.current?.focus({ preventScroll: true });
                      session.dismiss();
                    }}
                  >
                    {m.auth_security_target_return_dismiss()}
                  </AuthButton>
                ) : null}
              </>
            }
          />
        )}
      </div>
    </div>
  );
}

function AppList({ session }: { session: Session }) {
  const { page, edit, submit, cancel, reload } = session;
  if (page.kind !== 'ready') return null;
  const t = developerMessages();
  const { apps, organization } = page.inventory;
  const testing = organization ? t.orgTesting : t.testingOnly;
  const { editor, busy = false, invalid = false } = page;
  const disabled = busy || !!editor;
  const full = apps.length >= clientLimit;
  const groups = Map.groupBy(apps, (client) => client.app_id);
  const namesakes = identityPeers(
    apps,
    (client) => client.app_id,
    (client) => [client.name],
  );
  const form =
    editor?.action === 'create' ? (
      <RegistrationForm
        publisher={organization ? `@${organization.handle}` : t.personal}
        testing={testing}
        app={editor.app}
        clients={apps}
        busy={busy}
        invalid={invalid}
        submit={submit}
        cancel={cancel}
      />
    ) : null;

  return (
    <section aria-labelledby="developer-clients" className="grid min-w-0 gap-4" aria-busy={busy}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="developer-clients"
            tabIndex={-1}
            className="flex flex-wrap items-baseline gap-2 text-xl font-semibold tracking-tight"
          >
            {t.clients}
            <span className="text-sm font-medium text-muted-foreground tabular-nums">
              {apps.length} / {clientLimit}
            </span>
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AuthButton
            variant="ghost"
            size="icon"
            className="ui-touch-target"
            disabled={disabled}
            aria-label={m.auth_inventory_reload()}
            title={m.auth_inventory_reload()}
            aria-busy={busy && !editor}
            onClick={reload}
          >
            {busy && !editor ? null : <RefreshCw size={16} aria-hidden="true" />}
          </AuthButton>
          {!full ? (
            <AuthButton disabled={disabled} onClick={(event) => edit({ action: 'create' }, event.currentTarget)}>
              <Plus size={16} aria-hidden="true" />
              {t.newApp}
            </AuthButton>
          ) : null}
        </div>
      </div>
      {full ? <AuthNotice>{t.limit}</AuthNotice> : null}
      {editor?.action === 'create' && !editor.app ? form : null}
      {!apps.length && !editor ? (
        <EmptyState role="status" title={t.empty} description={t.emptyHelp} icon={<AppWindow />} />
      ) : null}
      {[...groups].map(([appId, clients]) => {
        const app = clients[0]!;
        const peers = namesakes.get(appId);
        const title = peers ? app.name + ' · ' + shortenIdentifier(appId, peers) : app.name;
        const samePlatform = identityPeers(
          clients,
          (client) => client.client_id,
          (client) => [client.platform],
        );
        const listed = clients.filter((client) => client.status === 'published' && client.publication?.listed);
        const reviewing = session.review?.action === 'register' && session.review.target?.app_id === appId;
        return (
          <section key={appId} className="grid gap-3" aria-label={title}>
            <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/55 p-4">
              <div className="flex min-w-0 flex-1 basis-full flex-wrap items-baseline gap-x-3 gap-y-1 wrap-anywhere sm:basis-48">
                <h3
                  id={reviewing ? 'developer-review-app' : undefined}
                  tabIndex={-1}
                  aria-label={peers ? title : undefined}
                  className="text-lg font-semibold tracking-tight"
                >
                  <bdi>{app.name}</bdi>
                </h3>
                <AuthIdentifier value={appId} label={t.appId} peers={peers} />
              </div>
              {listed.length ? (
                <a
                  href={directoryAppTarget(appId)}
                  className={
                    authFocusClass +
                    ' inline-flex items-center min-h-11 gap-2 text-sm font-medium underline underline-offset-4'
                  }
                >
                  <Globe size={16} aria-hidden="true" />
                  {appDirectoryMessages().detail}
                  <span className="sr-only">
                    {' '}
                    <bdi>{title}</bdi>
                  </span>
                </a>
              ) : null}
              {!full && clients.some((client) => client.status !== 'retired') ? (
                <AuthButton
                  size="sm"
                  variant="outline"
                  disabled={disabled}
                  aria-label={`${t.add} · ${title}`}
                  onClick={(event) => edit({ action: 'create', app }, event.currentTarget)}
                >
                  <Plus size={16} aria-hidden="true" />
                  {t.add}
                </AuthButton>
              ) : null}
            </header>
            {reviewing ? <ChangeNotice session={session} headingId="developer-review-app" /> : null}
            {editor?.action === 'create' && editor.app?.app_id === appId ? form : null}
            <ItemGroup className="auth-inventory-rows">
              {clients.map((client) => (
                <ClientRow
                  key={client.client_id}
                  client={client}
                  appTitle={title}
                  peers={samePlatform.get(client.client_id)}
                  session={session}
                  listed={listed}
                />
              ))}
            </ItemGroup>
          </section>
        );
      })}
      {!organization && apps.length > 0 && !disabled ? (
        <a
          href="/data"
          className={
            authFocusClass + ' inline-flex min-h-11 w-fit items-center gap-2 text-sm underline underline-offset-4'
          }
        >
          <FileDown size={16} className="shrink-0" aria-hidden="true" />
          {accountDataMessages().heading}
        </a>
      ) : null}
    </section>
  );
}

const platformIcon = { web: Globe, desktop: Monitor, mobile: Smartphone };
const statusIcon = { testing: FlaskConical, submitted: Clock, published: CircleCheck, retired: LockKeyhole };

function ClientRow({
  client,
  appTitle,
  peers,
  session,
  listed,
}: {
  client: Client;
  appTitle: string;
  peers: readonly string[] | undefined;
  session: Session;
  listed: Client[];
}) {
  const id = useId();
  const t = developerMessages();
  const { page, submit, edit, cancel } = session;
  const editor = page.kind === 'ready' ? page.editor : undefined;
  const busy = page.kind === 'ready' && !!page.busy;
  const changed = page.kind === 'ready' && page.changed?.client_id === client.client_id;
  const reviewing = session.review?.action !== 'register' && session.review?.target === client;
  const confirmation = editor && editor.action !== 'create' && editor.client_id === client.client_id ? editor : null;
  const outcome = useRef<HTMLParagraphElement>(null);
  const warning = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (confirmation) warning.current?.focus();
    else if (changed) outcome.current?.focus();
  }, [confirmation, changed]);

  const Platform = platformIcon[client.platform];
  const Status = statusIcon[client.status];
  const publishable = !!developerPublicUrl(new URL(client.redirect_uri).origin, client.redirect_uri);
  const disabled = !!editor || busy;
  const publisher = page.kind === 'ready' ? page.inventory.organization : undefined;
  const target = confirmation && (
    <DeveloperTarget
      name={appTitle}
      platform={client.platform}
      publisher={publisher ? `@${publisher.handle}` : t.personal}
      callback={client.redirect_uri}
      clientId={client.client_id}
    />
  );
  return (
    <Item render={<li />} size="sm">
      <ItemContent className="gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h4 id={id} tabIndex={-1} className="flex min-w-0 items-center gap-2 font-semibold">
            <Platform aria-hidden="true" size={16} />
            {t[client.platform]}
            <span className={reviewing ? 'min-w-0 wrap-anywhere' : 'sr-only'}>
              {' · '}
              <bdi>{appTitle}</bdi>
              {peers ? ' · ' + shortenIdentifier(client.client_id, peers) : ''}
            </span>
          </h4>
          <Badge variant={client.status === 'published' ? 'default' : 'secondary'} className="h-auto min-h-5">
            <Status aria-hidden="true" />
            {t[client.status]}
          </Badge>
          {changed ? (
            <p ref={outcome} tabIndex={-1} role="status" aria-describedby={id} className={authFocusClass}>
              {t.saved}
            </p>
          ) : null}
        </div>
        {reviewing ? <ChangeNotice session={session} headingId={id} /> : null}
        {client.status === 'testing' || client.status === 'submitted' ? (
          <p className="text-muted-foreground">{publisher ? t.orgTesting : t.testingOnly}</p>
        ) : null}
        <dl className="grid gap-2">
          <div className="grid gap-1 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3">
            <dt className="text-muted-foreground">{m.auth_owned_identifier()}</dt>
            <dd className="min-w-0">
              <AuthIdentifier full value={client.client_id} label={m.auth_owned_identifier()} />
            </dd>
          </div>
          <div className="grid gap-1 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3">
            <dt className="text-muted-foreground">{t.redirect}</dt>
            <dd dir="ltr">
              <code className="select-all">{client.redirect_uri}</code>
            </dd>
          </div>
          <div className="grid gap-1 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3">
            <dt className="text-muted-foreground">{m.auth_owned_scopes()}</dt>
            <dd dir="ltr">
              <code className="select-all">{['openid', ...client.claims].join(' ')}</code>
            </dd>
          </div>
        </dl>
        <PublicationDetails client={client} />
        {!publishable && client.status !== 'retired' ? <p className="text-muted-foreground">{t.local}</p> : null}
        {client.status !== 'retired' ? (
          <div className={confirmation ? 'hidden' : 'flex flex-wrap items-center gap-2'}>
            {client.status === 'testing' && publishable ? (
              <AuthButton
                size="sm"
                variant="outline"
                disabled={disabled}
                aria-describedby={id}
                onClick={(event) => edit({ action: 'submit', client_id: client.client_id }, event.currentTarget)}
              >
                {client.feedback ? t.resubmit : t.submit}
              </AuthButton>
            ) : null}
            {client.status === 'published' && client.publication?.listed ? (
              <AuthButton
                size="sm"
                variant="outline"
                disabled={disabled}
                aria-describedby={id}
                onClick={(event) => edit({ action: 'unlist', client_id: client.client_id }, event.currentTarget)}
              >
                {t.unlist}
              </AuthButton>
            ) : null}
            <AuthButton
              size="sm"
              variant="ghost"
              disabled={disabled}
              aria-describedby={id}
              onClick={(event) => edit({ action: 'retire', client_id: client.client_id }, event.currentTarget)}
            >
              {t.retire}
            </AuthButton>
          </div>
        ) : null}
        {confirmation?.action === 'submit' ? (
          <PublicationForm
            client={client}
            target={target}
            busy={busy}
            invalid={page.kind === 'ready' && !!page.invalid}
            submit={submit}
            cancel={cancel}
          />
        ) : confirmation ? (
          <AuthNotice className="gap-3 p-4">
            <div ref={warning} tabIndex={-1} id={id + '-notice'} className={authFocusClass}>
              {target}
              <p className="pt-2">{confirmation.action === 'retire' ? t.retireNotice : t.unlistNotice}</p>
              {listed.includes(client) && listed.length > 1 ? (
                <div className="grid gap-1 pt-2">
                  <p className="font-medium">
                    {appDirectoryMessages().heading} · {t.listed}
                  </p>
                  {listed
                    .filter((other) => other !== client)
                    .map((other) => (
                      <p key={other.client_id} className="flex flex-wrap items-baseline gap-x-2">
                        {t[other.platform]}
                        <AuthIdentifier full value={other.client_id} label={m.auth_owned_identifier()} />
                      </p>
                    ))}
                </div>
              ) : null}
            </div>
            <AuthActions>
              <AuthButton variant="outline" disabled={busy} onClick={cancel}>
                {m.auth_inventory_cancel()}
              </AuthButton>
              <AuthButton
                variant={confirmation.action === 'retire' ? 'destructive' : 'default'}
                disabled={busy}
                aria-busy={busy}
                aria-describedby={id + '-notice'}
                onClick={() => submit(confirmation)}
              >
                {t[confirmation.action]}
              </AuthButton>
            </AuthActions>
          </AuthNotice>
        ) : null}
      </ItemContent>
    </Item>
  );
}
