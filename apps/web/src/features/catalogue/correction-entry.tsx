import { Button } from '@rezics/ui/shadcn/button';
import { websiteSignInHref } from '../../session/return-target';

/** Keep the task and its layout stable. Only the activation changes for a known guest. */
export function CorrectionEntry({
  returnTo,
  label,
  className = 'ui-control h-auto whitespace-normal wrap-anywhere',
}: {
  returnTo: string;
  label: string;
  className?: string;
}) {
  return (
    <Button
      nativeButton={false}
      variant="outline"
      className={className}
      render={<a role="link" href={websiteSignInHref(returnTo)} />}
    >
      {label}
    </Button>
  );
}
