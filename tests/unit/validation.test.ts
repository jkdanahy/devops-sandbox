import { describe, expect, it } from 'vitest';
import { HttpError } from '../../src/errors.js';
import {
  parseCreateTask,
  parseId,
  parseUpdateTask,
  TITLE_MAX,
} from '../../src/tasks/validation.js';

function validationErrors(fn: () => unknown): string[] {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(HttpError);
    return (err as HttpError).details ?? [(err as HttpError).message];
  }
  throw new Error('expected validation to fail');
}

describe('parseCreateTask', () => {
  it('applies defaults and trims the title', () => {
    expect(parseCreateTask({ title: '  Write tests  ' })).toEqual({
      title: 'Write tests',
      description: '',
      completed: false,
    });
  });

  it('accepts all fields', () => {
    expect(parseCreateTask({ title: 'a', description: 'b', completed: true })).toEqual({
      title: 'a',
      description: 'b',
      completed: true,
    });
  });

  it('rejects a missing or blank title', () => {
    expect(validationErrors(() => parseCreateTask({}))).toContain(
      'title must be a non-empty string',
    );
    expect(validationErrors(() => parseCreateTask({ title: '   ' }))).toContain(
      'title must be a non-empty string',
    );
  });

  it('rejects an over-long title', () => {
    expect(validationErrors(() => parseCreateTask({ title: 'x'.repeat(TITLE_MAX + 1) }))).toContain(
      `title must be at most ${TITLE_MAX} characters`,
    );
  });

  it('rejects wrong types and unknown fields, reporting all errors', () => {
    const errors = validationErrors(() =>
      parseCreateTask({ title: 1, description: 2, completed: 'yes', id: 5 }),
    );
    expect(errors).toEqual(
      expect.arrayContaining([
        'title must be a non-empty string',
        'description must be a string',
        'completed must be a boolean',
        'unknown field: id',
      ]),
    );
  });

  it('rejects non-object bodies', () => {
    expect(validationErrors(() => parseCreateTask([]))).toEqual([
      'Request body must be a JSON object',
    ]);
    expect(validationErrors(() => parseCreateTask(null))).toEqual([
      'Request body must be a JSON object',
    ]);
  });
});

describe('parseUpdateTask', () => {
  it('returns only the provided fields', () => {
    expect(parseUpdateTask({ completed: true })).toEqual({ completed: true });
  });

  it('requires at least one field', () => {
    expect(validationErrors(() => parseUpdateTask({}))).toContain(
      'at least one of title, description, completed is required',
    );
  });
});

describe('parseId', () => {
  it('parses positive integers', () => {
    expect(parseId('42')).toBe(42);
  });

  it.each(['0', '-1', 'abc', '1.5', '1e3', '99999999999'])('rejects %s', (raw) => {
    expect(() => parseId(raw)).toThrow(HttpError);
  });
});
