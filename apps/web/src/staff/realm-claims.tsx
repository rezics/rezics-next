import { useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { useStaffWorkspace } from './workspace';

/** The claim owner admits one exact Realm. No membership list supplies platform authority. */
export function RealmClaims() {
  const router = useRouter();
  const { permitted, valid } = useStaffWorkspace();
  return (
    <form
      className="max-w-xl space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const entry = permitted('claims');
        const id = new FormData(event.currentTarget).get('realm');
        if (entry && valid(entry) && typeof id === 'string')
          void router.navigate({ href: localizeHref(`/realms/${encodeURIComponent(id.toLowerCase())}/claims`) });
      }}
    >
      <p className="text-sm text-muted-foreground">{m.realm_review_intro()}</p>
      <label className="grid gap-2 text-sm font-medium">
        {m.staff_nav_realm_id()} (UUID)
        <Input
          name="realm"
          dir="ltr"
          spellCheck={false}
          className="font-mono"
          required
          autoComplete="off"
          pattern="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[78][a-fA-F0-9]{3}-[89abAB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}"
        />
      </label>
      <Button className="ui-control" type="submit">
        {m.realm_review_open()}
      </Button>
    </form>
  );
}
