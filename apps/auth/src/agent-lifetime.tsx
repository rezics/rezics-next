import { PERSONAL_AGENT_LIFETIMES, isPersonalAgentLifetime, type PersonalAgentLifetime } from '@rezics/auth-contract';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { m } from './paraglide/messages.js';

export function agentLifetimeLabel(value: PersonalAgentLifetime) {
  switch (value) {
    case 'once':
      return m.auth_agent_lifetime_once();
    case 'session':
      return m.auth_agent_lifetime_session();
    case 'day':
      return m.auth_agent_lifetime_day();
    case 'extended':
      return m.auth_agent_lifetime_extended();
  }
}

export function AgentLifetime({
  value,
  disabled,
  change,
}: {
  value: PersonalAgentLifetime;
  disabled: boolean;
  change: (value: PersonalAgentLifetime) => void;
}) {
  const hint = value === 'once' ? m.auth_agent_once_hint() : value === 'extended' ? m.auth_agent_extended_hint() : null;
  return (
    <div className="grid min-w-0 gap-1">
      <p id="agent-lifetime-label" className="font-medium">
        {m.auth_agent_access_duration()}
      </p>
      <RadioGroup
        aria-labelledby="agent-lifetime-label"
        aria-describedby={hint ? 'agent-lifetime-hint' : undefined}
        className="grid-cols-2 gap-1 text-sm"
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (isPersonalAgentLifetime(next)) change(next);
        }}
      >
        {PERSONAL_AGENT_LIFETIMES.map((choice) => (
          <label
            key={choice}
            className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2 wrap-anywhere hover:bg-muted has-[[aria-checked=true]]:bg-muted has-[[aria-checked=true]]:font-semibold"
          >
            <RadioGroupItem value={choice} />
            {agentLifetimeLabel(choice)}
          </label>
        ))}
      </RadioGroup>
      {hint ? (
        <p id="agent-lifetime-hint" role="status" className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
