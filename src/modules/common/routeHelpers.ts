// src/common/routeHelpers.ts

import { AppError } from '../../honoHelpers';
import { broadcast } from '../events.controller';
import type { Context } from 'hono';
import type { BroadcastEvent } from '../events.controller';

interface DeleteByIdOptions<TId> {
  parseId?: (rawId: string) => TId;
  deleteFn: (id: TId) => Promise<unknown>;
  getEvent: (id: TId) => BroadcastEvent;
  notFoundMessage?: string;
  successMessage?: string | ((id: TId) => string);
}

interface DeleteAllOptions {
  deleteFn: () => Promise<unknown>;
  event: BroadcastEvent;
  successMessage: string;
}

export function createDeleteByIdHandler<TId = string>(
  options: DeleteByIdOptions<TId>,
) {
  return async (c: Context) => {
    const rawId = c.req.param('id');
    if (!rawId) {
      throw new AppError(400, 'ID parameter is required');
    }

    const id = options.parseId
      ? options.parseId(rawId)
      : (rawId as unknown as TId);
    const result = await options.deleteFn(id);

    if (isOperationFailed(result)) {
      throw new AppError(404, options.notFoundMessage ?? 'Item not found');
    }

    broadcast(options.getEvent(id));

    const message =
      typeof options.successMessage === 'function'
        ? options.successMessage(id)
        : (options.successMessage ?? 'Deleted successfully');

    return c.json({ success: true, message });
  };
}

export function createDeleteAllHandler(options: DeleteAllOptions) {
  return async (c: Context) => {
    const result = await options.deleteFn();

    if (isOperationFailed(result)) {
      throw new AppError(500, 'Failed to clear storage');
    }

    broadcast(options.event);
    return c.json({ success: true, message: options.successMessage });
  };
}

export function parseNumericId(rawId: string): number {
  const id = Number(rawId);
  if (Number.isNaN(id)) {
    throw new AppError(400, 'Invalid ID');
  }
  return id;
}

function isOperationFailed(result: unknown): boolean {
  if (result === false) return true;
  if (typeof result === 'object' && result !== null && 'success' in result) {
    return result.success === false;
  }
  return false;
}

export async function readJsonBody(
  c: Context,
): Promise<Record<string, unknown>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new AppError(400, 'Invalid JSON body');
  }

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new AppError(400, 'Request body must be a JSON object');
  }

  return raw as Record<string, unknown>;
}
