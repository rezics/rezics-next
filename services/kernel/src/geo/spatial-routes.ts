import { t } from 'elysia';
import type { createApp } from '../http/app.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import { defineRateLimit } from '../http/rate-limit.ts';
import { IDEMPOTENCY_HEADER, idempotencyKeyOf } from '../http/request.ts';
import type { Actor } from '../request/access.ts';
import type { SpatialAnnotations } from './spatial-application.ts';
import { SPATIAL_PAGE_LIMIT, type SpatialBindingFilter } from './spatial-contract.ts';
import { spatialFrameDefinitionSchema, spatialSelectorSchema } from './spatial-geometry.ts';

const closed = { additionalProperties: false } as const;

function detail(operationId: string, action: 'geo:read' | 'geo:annotate') {
  return {
    operationId,
    'x-exposure': 'gate:geo_read',
    'x-action': action,
    'x-private-response': true,
    ...(action === 'geo:annotate'
      ? {
          'x-body-limit': 65_536,
          'x-rate-limit': defineRateLimit({ family: 'write', units: 1 }),
        }
      : {}),
    security: [{ bearerAuth: [] }],
  };
}

function failures() {
  return {
    400: problemSchema('invalid_request', 'invalid_cursor'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('platform_closed', 'forbidden', 'account_suspended'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict'),
    410: problemSchema('command_result_erased'),
    413: problemSchema('content_too_large'),
    422: problemSchema('idempotency_conflict'),
    429: problemSchema('rate_limited'),
    503: problemSchema('dependency_unavailable', 'deadline_exceeded', 'overloaded', 'partition_unavailable'),
  };
}

export function spatialAnnotationRoutes(
  app: ReturnType<typeof createApp>,
  dependencies: { spatialAnnotations: () => SpatialAnnotations },
) {
  const spatial = dependencies.spatialAnnotations;
  const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' });
  const pin = t.Object({ id, versionId: id }, closed);
  const params = t.Object({ id }, closed);
  const version = t.Object({ versionId: id }, closed);
  const sourceKind = t.Union([t.Literal('post'), t.Literal('discussion')]);
  const source = { kind: sourceKind, threadId: id, postId: id, revisionId: id };
  const scopeKind = t.Union([t.Literal('public'), t.Literal('realm'), t.Literal('private')]);
  const scope = t.Union([
    t.Object({ kind: t.Literal('public') }, closed),
    t.Object({ kind: t.Literal('realm'), realmId: id }, closed),
    t.Object({ kind: t.Literal('private') }, closed),
  ]);
  const definition = spatialFrameDefinitionSchema();
  const selector = spatialSelectorSchema();
  const resultItem = t.Object(
    {
      binding: pin,
      frame: t.Object({ ...pin.properties, scope: scopeKind, definition }, closed),
      anchor: t.Object({ ...pin.properties, selector, description: t.String() }, closed),
      source: t.Object(
        {
          ...source,
          href: t.String(),
          discussionHref: t.String(),
          label: t.Union([t.String(), t.Null()]),
        },
        closed,
      ),
    },
    closed,
  );
  const anchorBody = { frame: pin, selector };
  const bindingBody = { anchor: pin, source: t.Object(source, closed) };
  type ReadRouteContext = { actor: Actor; job: { deadline: number }; set: { headers: Record<string, unknown> } };
  function readContext(ctx: ReadRouteContext) {
    ctx.set.headers['cache-control'] = 'private, no-store';
    return { actor: ctx.actor, deadline: ctx.job.deadline };
  }
  function command(ctx: ReadRouteContext & { request: Request }) {
    return { ...readContext(ctx), key: idempotencyKeyOf(ctx.request.headers.get(IDEMPOTENCY_HEADER)) };
  }
  const removeOptions = {
    params,
    query: version,
    response: { 200: pin, ...failures() },
  };

  return app
    .get(
      '/v1/geo/annotations',
      {
        query: t.Object(
          {
            frameId: t.Optional(id),
            sourceKind: t.Optional(sourceKind),
            postId: t.Optional(id),
            cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
            limit: t.Optional(t.Numeric({ minimum: 1, maximum: SPATIAL_PAGE_LIMIT, multipleOf: 1 })),
          },
          closed,
        ),
        response: {
          200: t.Object(
            {
              items: t.Array(resultItem, { maxItems: SPATIAL_PAGE_LIMIT }),
              next: t.Union([t.String(), t.Null()]),
            },
            closed,
          ),
          ...failures(),
        },
        detail: detail('geo_annotation.list', 'geo:read'),
      },
      (ctx) => {
        const context = readContext(ctx);
        const { frameId, sourceKind, postId, limit, cursor } = ctx.query;
        let filter: SpatialBindingFilter;
        if (frameId && !sourceKind && !postId) filter = { frameId };
        else if (!frameId && sourceKind && postId) filter = { source: { kind: sourceKind, postId } };
        else throw new ProblemError('invalid_request');
        return spatial().list(
          {
            filter,
            ...(limit === undefined ? {} : { limit }),
            ...(cursor === undefined ? {} : { cursor }),
          },
          context,
        );
      },
    )
    .get(
      '/v1/geo/annotations/:id',
      {
        params,
        query: t.Object({ versionId: t.Optional(id) }, closed),
        response: { 200: resultItem, ...failures() },
        detail: detail('geo_annotation.read', 'geo:read'),
      },
      (ctx) => spatial().read(ctx.params.id, ctx.query.versionId, readContext(ctx)),
    )
    .post(
      '/v1/geo/annotation-frames',
      {
        body: t.Object({ scope, definition }, closed),
        response: { 200: pin, ...failures() },
        detail: detail('geo_frame.create', 'geo:annotate'),
      },
      (ctx) => spatial().putFrame(ctx.body, command(ctx)),
    )
    .patch(
      '/v1/geo/annotation-frames/:id',
      {
        params,
        body: t.Object({ versionId: id, definition }, closed),
        response: { 200: pin, ...failures() },
        detail: detail('geo_frame.revise', 'geo:annotate'),
      },
      (ctx) =>
        spatial().putFrame(
          {
            definition: ctx.body.definition,
            revise: { id: ctx.params.id, versionId: ctx.body.versionId },
          },
          command(ctx),
        ),
    )
    .delete(
      '/v1/geo/annotation-frames/:id',
      {
        ...removeOptions,
        detail: detail('geo_frame.delete', 'geo:annotate'),
      },
      (ctx) => spatial().remove({ kind: 'frame', id: ctx.params.id, versionId: ctx.query.versionId }, command(ctx)),
    )
    .post(
      '/v1/geo/annotation-anchors',
      {
        body: t.Object(anchorBody, closed),
        response: { 200: pin, ...failures() },
        detail: detail('geo_anchor.create', 'geo:annotate'),
      },
      (ctx) => spatial().putAnchor(ctx.body, command(ctx)),
    )
    .patch(
      '/v1/geo/annotation-anchors/:id',
      {
        params,
        body: t.Object({ ...anchorBody, versionId: id }, closed),
        response: { 200: pin, ...failures() },
        detail: detail('geo_anchor.revise', 'geo:annotate'),
      },
      (ctx) =>
        spatial().putAnchor(
          {
            frame: ctx.body.frame,
            selector: ctx.body.selector,
            revise: { id: ctx.params.id, versionId: ctx.body.versionId },
          },
          command(ctx),
        ),
    )
    .delete(
      '/v1/geo/annotation-anchors/:id',
      {
        ...removeOptions,
        detail: detail('geo_anchor.delete', 'geo:annotate'),
      },
      (ctx) => spatial().remove({ kind: 'anchor', id: ctx.params.id, versionId: ctx.query.versionId }, command(ctx)),
    )
    .post(
      '/v1/geo/annotations',
      {
        body: t.Object(bindingBody, closed),
        response: { 200: pin, ...failures() },
        detail: detail('geo_annotation.create', 'geo:annotate'),
      },
      (ctx) => spatial().putBinding(ctx.body, command(ctx)),
    )
    .patch(
      '/v1/geo/annotations/:id',
      {
        params,
        body: t.Object({ ...bindingBody, versionId: id }, closed),
        response: { 200: pin, ...failures() },
        detail: detail('geo_annotation.revise', 'geo:annotate'),
      },
      (ctx) =>
        spatial().putBinding(
          {
            anchor: ctx.body.anchor,
            source: ctx.body.source,
            revise: { id: ctx.params.id, versionId: ctx.body.versionId },
          },
          command(ctx),
        ),
    )
    .delete(
      '/v1/geo/annotations/:id',
      {
        ...removeOptions,
        detail: detail('geo_annotation.delete', 'geo:annotate'),
      },
      (ctx) => spatial().remove({ kind: 'binding', id: ctx.params.id, versionId: ctx.query.versionId }, command(ctx)),
    );
}
