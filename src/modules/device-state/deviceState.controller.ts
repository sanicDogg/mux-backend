// deviceState.controller.ts

import { Hono } from 'hono';
import { DeviceStateService } from './deviceState.service';
import { createBatchHandler } from '../common/createBatchHandler';
import {
  mapAndValidateDeviceState,
  saveAndBroadcastDeviceState,
  SINGLE_DEVICE_ID,
} from '../common/deviceState.shared';
import {
  createDeleteAllHandler,
  createDeleteByIdHandler,
  parseNumericId,
} from '../common/routeHelpers';
import type { IncomingDeviceState } from '../../db/schema';

export const deviceStateRouter = new Hono();
const deviceStateService = new DeviceStateService();

const DEFAULT_CLIPBOARD_LIMIT = 50;
const MAX_CLIPBOARD_LIMIT = 500;

// POST /device-state
deviceStateRouter.post(
  '/',
  createBatchHandler<IncomingDeviceState, IncomingDeviceState>({
    logLabel: 'DeviceState API',
    validateAndMap: mapAndValidateDeviceState,
    onProcessItem: async (payload) => {
      await saveAndBroadcastDeviceState(payload);
    },
  }),
);

// GET /device-state
deviceStateRouter.get('/', async (c) => {
  const state = await deviceStateService.getSingleDeviceState();
  return c.json(state || { message: 'No state recorded yet' });
});

// GET /device-state/clipboard
deviceStateRouter.get('/clipboard', async (c) => {
  const rawLimit = Number(c.req.query('limit'));
  const limit = Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.min(rawLimit, MAX_CLIPBOARD_LIMIT)
    : DEFAULT_CLIPBOARD_LIMIT;

  const history = await deviceStateService.getClipboardHistory(limit);
  return c.json(history);
});

// DELETE /device-state (all)
deviceStateRouter.delete(
  '/',
  createDeleteAllHandler({
    deleteFn: () => deviceStateService.deleteDeviceState(),
    event: { type: 'DEVICE_STATE_DELETED', deviceId: SINGLE_DEVICE_ID },
    successMessage: 'Device state cleared',
  }),
);

// DELETE /device-state/clipboard/:id
deviceStateRouter.delete(
  '/clipboard/:id',
  createDeleteByIdHandler({
    parseId: parseNumericId,
    deleteFn: (id) => deviceStateService.deleteClipboardEntry(id),
    getEvent: (id) => ({ type: 'CLIPBOARD_ITEM_DELETED', id }),
    notFoundMessage: 'Clipboard entry not found',
  }),
);

// DELETE /device-state/clipboard
deviceStateRouter.delete(
  '/clipboard',
  createDeleteAllHandler({
    deleteFn: () => deviceStateService.clearAllClipboard(),
    event: { type: 'CLIPBOARD_ALL_CLEARED', deviceId: SINGLE_DEVICE_ID },
    successMessage: 'Clipboard cleared',
  }),
);
