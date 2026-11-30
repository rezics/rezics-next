import { cn } from '@rezics/ui/utils';
import { buttonVariants } from '@rezics/ui/shadcn/button';
export const action = 'max-w-full justify-start whitespace-normal text-start [overflow-wrap:anywhere]';
export const linkClass = cn(buttonVariants({ variant: 'link', size: 'sm' }), action, 'underline');
