import { Type } from 'typebox';
import { ACCESS_EVENTS } from '../access/events.ts';

/** The Account host writes only native Access events and the Auth erasure acknowledgement. */
export function accountEventTypes() {
  return {
    ...ACCESS_EVENTS(),
    'com.rezics.history.erasure-acknowledged.v1': Type.Object(
      {
        version: Type.Integer({ minimum: 1 }),
        outcome: Type.Union([Type.Literal('erased'), Type.Literal('none')]),
      },
      { additionalProperties: false },
    ),
  } as const;
}
