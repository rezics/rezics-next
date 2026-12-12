import { cn } from '@rezics/ui/utils';
import { buttonVariants } from '@rezics/ui/shadcn/button';
export const action = 'ui-control justify-start text-start';
export const linkClass = cn(buttonVariants({ variant: 'link' }), action, 'underline');
