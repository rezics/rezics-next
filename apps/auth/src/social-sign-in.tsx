import { AuthButton as Button } from './button';
import { m } from './paraglide/messages.js';
import { socialProviders, type SocialProvider } from './social';

export function SocialSignIn({
  providers,
  pending,
  onChoose,
}: {
  providers: SocialProvider[];
  pending: boolean;
  onChoose: (provider: SocialProvider) => void;
}) {
  return (
    <section className="grid min-w-0 gap-2" aria-labelledby="social-choice">
      <p id="social-choice" className="text-sm text-muted-foreground">
        {m.auth_social_choose()}
      </p>
      <div className="flex flex-wrap gap-2">
        {providers.map((provider) => (
          <Button
            key={provider}
            variant="outline"
            className="flex-[1_1_5.5rem] px-2"
            size="lg"
            aria-label={m.auth_social_continue({ provider: socialProviders[provider].name })}
            disabled={pending}
            onClick={() => onChoose(provider)}
          >
            {socialProviders[provider].name}
          </Button>
        ))}
      </div>
    </section>
  );
}
