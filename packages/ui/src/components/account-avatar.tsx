import type { ReactNode } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '../shadcn/avatar';
import { cn } from '../utils';

const tones = [
  'bg-indigo-800 text-white dark:bg-indigo-200 dark:text-indigo-950',
  'bg-teal-800 text-white dark:bg-teal-200 dark:text-teal-950',
  'bg-amber-800 text-white dark:bg-amber-200 dark:text-amber-950',
  'bg-sky-800 text-white dark:bg-sky-200 dark:text-sky-950',
  'bg-rose-800 text-white dark:bg-rose-200 dark:text-rose-950',
  'bg-violet-800 text-white dark:bg-violet-200 dark:text-violet-950',
  'bg-emerald-800 text-white dark:bg-emerald-200 dark:text-emerald-950',
  'bg-orange-800 text-white dark:bg-orange-200 dark:text-orange-950',
];

// A local recognition cue. The colour never puts the account identifier in markup.
function tone(id: string) {
  let n = 0;
  for (let i = 0; i < id.length; i++) n = (Math.imul(n, 31) + id.charCodeAt(i)) >>> 0;
  return tones[n % tones.length];
}

/** Decorative portrait beside admitted identity text. Only supply an image admitted with that identity. */
export function AccountAvatar({
  accountId,
  organization = false,
  size = 'lg',
  src,
  children,
}: {
  accountId: string | null;
  organization?: boolean;
  size?: 'sm' | 'default' | 'lg' | 'xl';
  src?: string | undefined;
  children: ReactNode;
}) {
  return (
    <Avatar
      key={src}
      aria-hidden="true"
      size={size === 'xl' ? 'lg' : size}
      className={cn(
        size === 'xl' && 'data-[size=lg]:size-14',
        organization && (size === 'sm' ? 'rounded-md after:rounded-md' : 'rounded-lg after:rounded-lg'),
      )}
    >
      {src && <AvatarImage src={src} alt="" loading="lazy" className="rounded-[inherit]" />}
      <AvatarFallback
        className={cn('font-semibold', accountId && tone(accountId), 'rounded-[inherit]', size === 'xl' && 'text-lg')}
      >
        {children}
      </AvatarFallback>
    </Avatar>
  );
}
