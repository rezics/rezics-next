import type { DeveloperOrganization } from '@rezics/auth-contract';
import { ArrowUpRight, Building2, UserRound } from 'lucide-react';
import { appDirectoryMessages } from './app-directory-messages';
import { authFocusClass } from './auth-task-view';
import type { Locale } from './paraglide/runtime.js';
import { websiteOrigin } from './recovery-navigation';

const origin = websiteOrigin(import.meta.env.PUBLIC_ORIGIN ?? 'https://rezics.com');

export function AppPublisher({ organization, locale }: { organization: DeveloperOrganization | null; locale: Locale }) {
  if (organization === null)
    return (
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <UserRound size={16} aria-hidden="true" className="shrink-0" />
        {appDirectoryMessages(locale).personal}
      </p>
    );
  const handle = (
    <bdi dir="ltr" className="wrap-anywhere font-semibold">
      @{organization.handle}
    </bdi>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-2 text-sm">
      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
        <Building2 aria-hidden="true" className="shrink-0" size={16} />
        {appDirectoryMessages(locale).publisher}
      </span>
      {origin ? (
        <a
          href={`${origin}/${encodeURIComponent(locale)}/@${encodeURIComponent(organization.handle)}`}
          referrerPolicy="no-referrer"
          rel="noopener noreferrer"
          target="_blank"
          className={
            authFocusClass + ' inline-flex min-h-11 min-w-0 items-center gap-1 rounded-sm underline underline-offset-4'
          }
        >
          {handle}
          <ArrowUpRight aria-hidden="true" className="shrink-0" size={14} />
        </a>
      ) : (
        handle
      )}
    </div>
  );
}
