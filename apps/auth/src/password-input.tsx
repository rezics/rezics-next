import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@rezics/ui/shadcn/input-group';
import { cn } from '@rezics/ui/utils';
import { Eye, EyeOff } from 'lucide-react';
import { useId, useState, type ComponentProps } from 'react';
import { useHydrated } from './button';
import { m } from './paraglide/messages.js';

export function PasswordInput(props: Omit<ComponentProps<'input'>, 'type'>) {
  const [visible, setVisible] = useState(false);
  const hydrated = useHydrated();
  const generatedId = useId();
  const id = props.id ? props.id : generatedId;
  return (
    <InputGroup>
      <InputGroupInput
        {...props}
        id={id}
        type={visible ? 'text' : 'password'}
        className={cn('pointer-coarse:min-h-11', props.className)}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          type="button"
          size="icon-sm"
          className="pointer-coarse:size-11"
          aria-label={visible ? m.auth_security_hide_password() : m.auth_security_show_password()}
          aria-pressed={visible}
          aria-controls={id}
          disabled={!hydrated || props.disabled}
          onClick={() => setVisible((value) => !value)}
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}
