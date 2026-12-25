import { createGraphController, type GraphScreen } from '@rezics/narrata/graph';
import { useEffect, useRef, useState } from 'react';
import * as v from 'valibot';
import type { NarrataLanguage } from './book';
import { graphDescription, narrataProvider } from './contract';
import NarrataMap, { type NarrataMapNode } from './map/narrata-map';
import type { NarrataMapChoice } from './map/map-model';
import type { NarrataReaderClient } from './reader-client';
import type { NarrataReaderCopy } from './reader-copy';

type Controller = ReturnType<typeof createGraphController>;
type View = {
  controller: Controller;
  screen: GraphScreen;
  links: ReadonlyMap<string, string>;
  choiceRefs: v.InferOutput<typeof graphDescription>['choicesByNode'];
};

export default function NarrataFullGraph({
  api,
  artifact,
  language,
  copy,
}: {
  api: NarrataReaderClient;
  artifact: string;
  language: NarrataLanguage;
  copy: NarrataReaderCopy;
}) {
  const [view, setView] = useState<View>();
  const [headings, setHeadings] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [issue, setIssue] = useState<'error' | 'limit'>();
  const [choices, setChoices] = useState<{ frame: GraphScreen; byNode: ReadonlyMap<string, NarrataMapChoice[]> }>();
  const active = useRef<Controller | null>(null);
  useEffect(() => {
    let live = true;
    let dispose = () => {};
    void (async () => {
      const files = v.parse(graphDescription, await api.graph(artifact));
      if (!live) return;
      if (files.artifact_id !== artifact) throw new Error('Graph does not match the reader artifact');
      const links = new Map<string, string>();
      const controller = createGraphController({
        indexId: files.index_object_id,
        labels: files.labels.map((label) => ({ cluster: label.cluster.slice(8), objectId: label.object_id })),
        fetchObject: (id) => api.graphObject(artifact, id),
        overviewTitleLimit: 32,
        maxNodes: 1500,
        maxEdges: 5000,
        resolver: {
          async resolve(request) {
            const result = await api.content(artifact, language, request.items);
            return result.map((value, index) => {
              if (value.status === 'document') return { status: 'unavailable' };
              const content = request.items[index]?.content;
              if (value.status === 'ok' && value.href && content && 'key' in content)
                links.set(JSON.stringify([content.provider, content.key]), value.href);
              return value;
            });
          },
        },
      });
      active.current = controller;
      const unsubscribe = controller.subscribe(() => {
        if (!live) return;
        const state = controller.getSnapshot();
        if (state.phase === 'ready' && state.screen)
          setView({ controller, screen: state.screen, links: new Map(links), choiceRefs: files.choicesByNode });
        setIssue(state.limited ? 'limit' : state.error || state.phase === 'error' ? 'error' : undefined);
      });
      dispose = () => {
        unsubscribe();
        controller.dispose();
      };
      await controller.start();
    })().catch(() => {
      if (live) setIssue('error');
    });
    return () => {
      live = false;
      active.current = null;
      dispose();
    };
  }, [api, artifact, language]);

  const frame = view?.screen;
  const choiceRefs = view?.choiceRefs;
  useEffect(() => {
    if (frame?.level !== 'node' || !choiceRefs) return;
    const refs = frame.nodes.flatMap(({ id }) =>
      (choiceRefs[`node:${id}`] ?? []).map(({ optionId, labelKey }) => ({
        node: id,
        id: optionId,
        content: { provider: narrataProvider, key: labelKey },
      })),
    );
    if (!refs.length) return;
    let live = true;
    void api
      .content(
        artifact,
        language,
        refs.map(({ content }) => ({ content })),
      )
      .then((results) => {
        if (!live) return;
        const byNode = new Map<string, NarrataMapChoice[]>();
        for (const [index, ref] of refs.entries()) {
          const result = results[index];
          if (result?.status !== 'ok') continue;
          const related = byNode.get(ref.node) ?? [];
          related.push({ id: ref.id, label: result.payload.text });
          byNode.set(ref.node, related);
        }
        setChoices({ frame, byNode });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [api, artifact, choiceRefs, frame, language]);

  if (!view || view.controller !== active.current)
    return (
      <p role={issue ? 'alert' : 'status'}>
        {issue === 'limit' ? copy.graphLimit : issue ? copy.mapUnavailable : copy.loadingMap}
      </p>
    );

  const { screen, controller, links } = view;
  const nodes: NarrataMapNode[] = screen.nodes.map((node, i) => {
    const type = screen.level === 'work' ? 'group' : screen.level === 'cluster' ? 'section' : 'chapter';
    const fallback = screen.level === 'work' ? copy.group : screen.level === 'cluster' ? copy.section : copy.chapter;
    return {
      id: node.id,
      x: node.x,
      y: node.y,
      title: node.label === `〔${node.id}〕` ? `${fallback} ${i + 1}` : node.label,
      status: node.ghost ? 'boundary' : type,
      href:
        node.content && !node.enter ? links.get(JSON.stringify([node.content.provider, node.content.key])) : undefined,
      enter: node.enter,
      choices: choices?.frame === screen ? choices.byNode.get(node.id) : undefined,
    };
  });
  return (
    <>
      {issue ? <p role="alert">{issue === 'limit' ? copy.graphLimit : copy.mapUnavailable}</p> : null}
      <NarrataMap
        label={headings.get(`${screen.cluster}/${screen.partition}`) ?? copy.full}
        nodes={nodes}
        edges={screen.edges}
        coordinates="publication"
        labels={copy.mapLabels}
        scope={`${artifact}/${screen.level}/${screen.cluster}/${screen.partition}`}
        onBack={screen.level === 'work' ? undefined : () => void controller.back()}
        onDrillDown={({ enter, title }) => {
          if (!enter) return;
          // A GraphScreen has coordinates but no title. Keep the admitted label from its parent.
          setHeadings((previous) => new Map(previous).set(`${enter.cluster}/${enter.partition ?? null}`, title));
          void (enter.partition === undefined
            ? controller.enterCluster(enter.cluster)
            : controller.enterPartition(enter.cluster, enter.partition));
        }}
      />
    </>
  );
}
