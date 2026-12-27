import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../../paraglide/messages.js';
import { readRequirements, requirementFields } from './address';
import type { Fact, Pair } from './model';

export type ComparisonRow = {
  key: string | undefined;
  left: Fact[];
  right: Fact[];
  requirement?: {
    label: Fact['label'];
    wanted: string | undefined;
    key: string | undefined;
  };
};

/** Resolve the public value again on every reading. Neither translated text nor list positions are identities. */
export function requirementChoices(pair: Pair, locale: string, needs?: string, selectedOnly = false) {
  const selected = needs ? readRequirements(needs) : undefined;
  const { left, right } = pair;
  if (!selected && !left.fields && !right.fields) return [];
  const o = { locale: locale as never };
  const choices = [];
  for (const [code, property] of Object.entries(requirementFields)) {
    const selectedValue = selected?.get(code);
    const field = left.fields?.[code] ?? right.fields?.[code];
    if (selectedValue === undefined && (!field || selectedOnly)) continue;
    const belongs = (fact: Fact) => fact.property === property;
    const row = { key: code, left: left.facts.filter(belongs), right: right.facts.filter(belongs) };
    const values = new Map([...row.left, ...row.right].map(({ value }) => [value.key, value]));
    const peers = identityPeers(
      [...values.values()],
      (value) => value.key,
      (value) => [value.text],
    );
    const options = [...values.values()].map(({ text, key }) => ({
      value: bytesToHex(sha256(utf8ToBytes(JSON.stringify([property, key])))),
      label: peers.has(key) ? text + ' · ' + shortenIdentifier(key, peers.get(key)) : text,
      key,
    }));
    const match = options.find((option) => option.value === selectedValue);
    const wanted = selectedValue ? (match?.label ?? m.subject_compare_need_gone({}, o)) : undefined;
    const label = field ?? row.left[0]?.label ?? row.right[0]?.label ?? { text: property, lang: undefined };
    const requirement = { label, wanted, key: match?.key };
    choices.push({
      code,
      label,
      options,
      selectedValue,
      row: { ...row, requirement },
    });
  }
  return choices;
}
