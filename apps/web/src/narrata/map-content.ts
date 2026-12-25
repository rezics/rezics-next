import { contentRequests, type ResolveItem } from '@rezics/narrata/reader';
import type { ReaderMapV1 } from '@rezics/narrata/reader-map';
import type { NarrataLanguage } from './book';
import { narrataProvider } from './contract';
import type { NarrataMapChoice, NarrataMapEdge, NarrataMapNode } from './map/map-model';
import type { NarrataReaderClient, ResolvedNarrataContent } from './reader-client';

type Label = Extract<ResolvedNarrataContent, { status: 'ok' }>;
type LabelRequest = { id: string; item: ResolveItem };
const optionReference = (option: string) => ({ provider: narrataProvider, key: 'option-id.' + option });

export async function revealedNarrataMap(
  api: Pick<NarrataReaderClient, 'content'>,
  map: ReaderMapV1,
  language: NarrataLanguage,
  currentNode: string | undefined,
  fallback: { visited: string; ending: string; choice: string },
) {
  const requests: LabelRequest[] = [
    ...map.units.map((unit) => ({
      id: unit.unit_id,
      item: { content: { provider: unit.content.provider, key: 'chapter.' + unit.content.key } },
    })),
    ...[...new Set(map.edges.flatMap((edge) => (edge.option ? [edge.option] : [])))].map((option) => ({
      id: option,
      item: { content: optionReference(option) },
    })),
    ...map.sources.flatMap((source) =>
      source.frontier.map((choice) => ({
        id: choice.option,
        item: { content: choice.label ?? optionReference(choice.option) },
      })),
    ),
  ];
  const labels = new Map<string, Label>();
  let index = 0;
  for (const batch of contentRequests(
    requests.map(({ item }) => item),
    {},
    256,
  )) {
    const results = await api.content(map.artifact_id, language, batch.items);
    for (const result of results) {
      const request = requests[index++];
      if (request && result.status === 'ok') labels.set(request.id, result);
    }
  }
  const endings = new Set(map.endings);
  const choices: NarrataMapChoice[] = map.sources.flatMap((source) =>
    source.frontier.map((option) => ({
      id: option.option,
      label: labels.get(option.option)?.payload.text ?? fallback.choice,
      status: option.enabled ? 'available' : 'unavailable',
    })),
  );
  const nodes: NarrataMapNode[] = map.nodes.map((node) => {
    const ending = endings.has(node.node);
    const label = node.unit_id ? labels.get(node.unit_id) : undefined;
    return {
      id: node.node,
      x: node.x,
      y: node.y,
      title: label?.payload.text ?? (ending ? fallback.ending : fallback.visited),
      status: ending ? 'ending' : 'visited',
      href: node.unit_id ? (label?.href ?? null) : undefined,
      choices: node.node === currentNode ? choices : undefined,
    };
  });
  const edges: NarrataMapEdge[] = map.edges.map((edge, index) => ({
    id: `visit-${index}`,
    source: edge.source,
    target: edge.target,
    ...(edge.option ? { label: labels.get(edge.option)?.payload.text ?? fallback.choice, taken: true } : {}),
  }));
  return { nodes, edges };
}
