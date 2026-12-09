import { HttpError } from '../errors.js';

export const TITLE_MAX = 200;
export const DESCRIPTION_MAX = 2000;

export interface CreateTaskInput {
  title: string;
  description: string;
  completed: boolean;
}

export type UpdateTaskInput = Partial<CreateTaskInput>;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkTitle(value: unknown, errors: string[]): string | undefined {
  if (typeof value !== 'string' || value.trim() === '') {
    errors.push('title must be a non-empty string');
    return undefined;
  }
  const title = value.trim();
  if (title.length > TITLE_MAX) errors.push(`title must be at most ${TITLE_MAX} characters`);
  return title;
}

function checkDescription(value: unknown, errors: string[]): string | undefined {
  if (typeof value !== 'string') {
    errors.push('description must be a string');
    return undefined;
  }
  if (value.length > DESCRIPTION_MAX) {
    errors.push(`description must be at most ${DESCRIPTION_MAX} characters`);
  }
  return value;
}

function checkCompleted(value: unknown, errors: string[]): boolean | undefined {
  if (typeof value !== 'boolean') {
    errors.push('completed must be a boolean');
    return undefined;
  }
  return value;
}

const ALLOWED_FIELDS = new Set(['title', 'description', 'completed']);

function checkUnknownFields(body: Record<string, unknown>, errors: string[]): void {
  for (const key of Object.keys(body)) {
    if (!ALLOWED_FIELDS.has(key)) errors.push(`unknown field: ${key}`);
  }
}

export function parseCreateTask(body: unknown): CreateTaskInput {
  if (!isObject(body)) throw new HttpError(400, 'Request body must be a JSON object');
  const errors: string[] = [];
  checkUnknownFields(body, errors);

  const title = checkTitle(body.title, errors);
  const description =
    body.description === undefined ? '' : checkDescription(body.description, errors);
  const completed = body.completed === undefined ? false : checkCompleted(body.completed, errors);

  if (errors.length > 0) throw new HttpError(400, 'Validation failed', errors);
  return { title: title!, description: description!, completed: completed! };
}

// PUT accepts any subset of fields; omitted fields keep their current value.
export function parseUpdateTask(body: unknown): UpdateTaskInput {
  if (!isObject(body)) throw new HttpError(400, 'Request body must be a JSON object');
  const errors: string[] = [];
  checkUnknownFields(body, errors);

  const input: UpdateTaskInput = {};
  if (body.title !== undefined) input.title = checkTitle(body.title, errors);
  if (body.description !== undefined)
    input.description = checkDescription(body.description, errors);
  if (body.completed !== undefined) input.completed = checkCompleted(body.completed, errors);

  if (errors.length === 0 && Object.keys(input).length === 0) {
    errors.push('at least one of title, description, completed is required');
  }
  if (errors.length > 0) throw new HttpError(400, 'Validation failed', errors);
  return input;
}

export function parseId(raw: string): number {
  if (!/^\d+$/.test(raw)) throw new HttpError(400, 'id must be a positive integer');
  const id = Number(raw);
  // Postgres INTEGER max
  if (id < 1 || id > 2_147_483_647) throw new HttpError(400, 'id must be a positive integer');
  return id;
}
