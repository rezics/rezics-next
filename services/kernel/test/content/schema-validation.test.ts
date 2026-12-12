import { expect, test } from 'bun:test';
import { Type } from 'typebox';
import { contentValidator, strictContentSchema } from '../../src/content/schema-validation.ts';

test('strict Content validation preserves valid values and rejects wrong or extra fields on every call', () => {
  const shape = Type.Object({ title: Type.String() }, { additionalProperties: false });
  const schema = strictContentSchema(shape)['~standard'];
  const valid = { title: 'A public title' };
  expect(schema.jsonSchema.input()).toBe(shape);
  expect(schema.jsonSchema.output()).toBe(shape);
  for (let call = 0; call < 2; call++) {
    expect(schema.validate(valid)).toEqual({ value: valid });
    expect(schema.validate({ title: 42 })).toHaveProperty('issues');
    expect(schema.validate({ ...valid, hidden: 'private' })).toHaveProperty('issues');
  }
});

test('a custom Content validator retains its semantic refusals and the original accepted value', () => {
  const schema = strictContentSchema(Type.String(), (value) =>
    value === 'published' ? [] : [{ pointer: '', code: 'not_published' }],
  )['~standard'];
  expect(schema.validate('draft')).toHaveProperty('issues');
  expect(schema.validate('published')).toEqual({ value: 'published' });
  expect(schema.validate(null)).toHaveProperty('issues');
});

test('HTTP preparation leaves the copied response validator closed on every invocation', () => {
  const shape = Type.Object({ threads: Type.Array(Type.String()) }, { additionalProperties: false });
  const validator = contentValidator(shape);
  const routed = { ...validator.wire };
  expect(Object.keys(routed)).toEqual(['~standard']);
  expect(routed['~standard'].jsonSchema.output()).toBe(shape);
  const payload = { threads: ['a'] };
  for (let call = 0; call < 2; call++) {
    validator.prepare();
    expect(routed['~standard'].validate(payload)).toEqual({ value: payload });
    expect(routed['~standard'].validate({ ...payload, draft: true })).toHaveProperty('issues');
    expect(routed['~standard'].validate({ threads: [null] })).toHaveProperty('issues');
  }
});

test('preparation leaves a custom checker in charge without a synthetic request', () => {
  let count = 0;
  const validator = contentValidator(Type.String(), () => {
    count++;
    return [{ pointer: '', code: 'concealed' }];
  });
  validator.prepare();
  expect(count).toBe(0);
  expect(validator.wire['~standard'].validate('public')).toHaveProperty('issues');
  expect(count).toBe(1);
});
