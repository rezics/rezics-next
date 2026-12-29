import { useId } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import {
  hasPublicIntroduction,
  realmPresets,
  sameRealmPolicy,
  type RealmPolicy,
  type widensAudience,
} from './realm-policy';

type Preset = keyof typeof realmPresets;
const presetNames = Object.keys(realmPresets) as Preset[];

export function realmPolicySummary(policy: RealmPolicy, includeJoining = true) {
  const reading =
    policy.visibility === 'public'
      ? policy.discoverability === 'listed'
        ? m.realm_policy_public_listed()
        : m.realm_policy_public_unlisted()
      : policy.discoverability === 'listed'
        ? m.realm_policy_private_listed()
        : policy.discoverability === 'unlisted'
          ? m.realm_policy_private_unlisted()
          : m.realm_policy_private_hidden();
  const joining = {
    open: m.realm_policy_open(),
    approval_required: m.realm_policy_approval(),
    invite_only: m.realm_policy_invite(),
    closed: m.realm_policy_closed(),
  };
  return includeJoining ? [reading, joining[policy.joinPolicy]].join(' · ') : reading;
}

export function RealmPolicyFields({
  policy,
  change,
  publicDescription,
  describe,
  disabled,
}: {
  policy: RealmPolicy;
  change: (policy: RealmPolicy) => void;
  publicDescription: string;
  describe: (value: string) => void;
  disabled: boolean;
}) {
  const id = useId();
  const presets: Record<Preset, string> = {
    public: m.realm_policy_preset_public(),
    reviewed: m.realm_policy_preset_reviewed(),
    private: m.realm_policy_preset_private(),
    link: m.realm_policy_preset_link(),
    invitation: m.realm_policy_preset_invitation(),
    hidden: m.realm_policy_preset_hidden(),
    closed: m.realm_policy_preset_closed(),
  };
  const selected = presetNames.find((key) => sameRealmPolicy(realmPresets[key], policy));
  const isPublic = policy.visibility === 'public';
  return (
    <div className="min-w-0 space-y-2">
      <ChoiceField<Preset | 'custom'>
        label={m.realm_policy_mode()}
        aria-describedby={id}
        wrap
        value={selected ?? 'custom'}
        disabled={disabled}
        items={[
          ...presetNames.map((value) => ({ value, label: presets[value] })),
          ...(selected ? [] : [{ value: 'custom' as const, label: m.realm_policy_custom(), disabled: true }]),
        ]}
        onValueChange={(value) => {
          if (value !== 'custom') change(realmPresets[value]);
        }}
      />
      <FieldDescription id={id} role="status">
        {realmPolicySummary(policy, !selected)}
      </FieldDescription>
      {policy.joinPolicy !== 'open' && <FieldDescription>{m.realm_entry_direct()}</FieldDescription>}
      <NativeDisclosure label={m.realm_policy_customize()}>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <ChoiceField<RealmPolicy['visibility']>
            wrap
            disabled={disabled}
            label={m.realm_policy_read()}
            value={policy.visibility}
            items={[
              { value: 'public', label: m.realm_setup_public() },
              { value: 'protected', label: m.realm_policy_private() },
            ]}
            onValueChange={(visibility) => {
              if (visibility === policy.visibility) return;
              change({
                visibility,
                discoverability: policy.discoverability === 'hidden' ? 'unlisted' : policy.discoverability,
                joinPolicy: policy.joinPolicy === 'open' ? 'approval_required' : policy.joinPolicy,
              });
            }}
          />
          <ChoiceField<RealmPolicy['discoverability']>
            wrap
            disabled={disabled}
            label={m.realm_policy_discovery()}
            value={policy.discoverability}
            items={[
              { value: 'listed', label: m.realm_policy_listed() },
              { value: 'unlisted', label: m.realm_policy_unlisted() },
              { value: 'hidden', label: m.realm_policy_hidden(), disabled: isPublic },
            ]}
            onValueChange={(discoverability) =>
              change({
                ...policy,
                discoverability,
                joinPolicy:
                  discoverability === 'hidden' && policy.joinPolicy === 'approval_required'
                    ? 'invite_only'
                    : policy.joinPolicy,
              })
            }
          />
          <ChoiceField<RealmPolicy['joinPolicy']>
            wrap
            disabled={disabled}
            label={m.realm_policy_join()}
            value={policy.joinPolicy}
            items={[
              { value: 'open', label: m.realm_policy_open(), disabled: !isPublic },
              {
                value: 'approval_required',
                label: m.realm_policy_approval(),
                disabled: policy.discoverability === 'hidden',
              },
              { value: 'invite_only', label: m.realm_policy_invite() },
              { value: 'closed', label: m.realm_policy_closed() },
            ]}
            onValueChange={(joinPolicy) => change({ ...policy, joinPolicy })}
          />
        </div>
      </NativeDisclosure>
      {hasPublicIntroduction(policy) && (
        <Field>
          <FieldLabel htmlFor={id + '-intro'}>{m.realm_policy_description()}</FieldLabel>
          <Textarea
            id={id + '-intro'}
            value={publicDescription}
            disabled={disabled}
            aria-describedby={id + '-hint'}
            onChange={(event) => describe(event.currentTarget.value)}
            aria-invalid={[...publicDescription].length > 1024}
          />
          <FieldDescription id={id + '-hint'}>
            {m.realm_policy_description_hint()}{' '}
            <span className="whitespace-nowrap tabular-nums">{[...publicDescription].length}/1024</span>
          </FieldDescription>
        </Field>
      )}
    </div>
  );
}

export function ConsentToExposure({
  reason,
  disabled,
  checked,
  onChange,
}: {
  reason: NonNullable<ReturnType<typeof widensAudience>>;
  disabled: boolean;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  const id = useId();
  return (
    <Field orientation="horizontal" className="min-h-11 items-start gap-3">
      <Checkbox id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} className="mt-1" />
      <FieldLabel className="leading-6" htmlFor={id}>
        {reason === 'history'
          ? m.realm_policy_confirm_history()
          : reason === 'listing'
            ? m.realm_policy_confirm_listing()
            : m.realm_policy_confirm_introduction()}
      </FieldLabel>
    </Field>
  );
}
