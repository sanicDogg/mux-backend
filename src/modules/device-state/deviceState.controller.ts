// deviceState.controller.ts

import { Hono } from 'hono';
import { DeviceStateService } from './deviceState.service';
import { globalEventEmitter } from '../events.controller';
import { createBatchHandler } from '../common/createBatchHandler';
import {
  mapAndValidateDeviceState,
  SINGLE_DEVICE_ID,
} from '../common/deviceState.shared';
import { AppError } from '../../honoHelpers';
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
      const { cleanState, newClipboardEntry } =
        await deviceStateService.saveDeviceState(payload);

      globalEventEmitter.emit('broadcast', {
        type: 'DEVICE_STATE',
        ...cleanState,
        deviceId: SINGLE_DEVICE_ID,
      });

      if (newClipboardEntry) {
        globalEventEmitter.emit('broadcast', {
          type: 'CLIPBOARD_UPDATED',
          data: newClipboardEntry,
        });
      }
    },
  }),
);

// GET /device-state
deviceStateRouter.get('/', async (c) => {
  const state = await deviceStateService.getSingleDeviceState();
  return c.json(state || { message: 'No state recorded yet' });
});

// DELETE /device-state
deviceStateRouter.delete('/', async (c) => {
  await deviceStateService.deleteDeviceState();

  globalEventEmitter.emit('broadcast', {
    type: 'DEVICE_STATE_DELETED',
    deviceId: SINGLE_DEVICE_ID,
  });

  return c.json({ success: true, message: 'Device state cleared' });
});

// GET /device-state/clipboard
deviceStateRouter.get('/clipboard', async (c) => {
  const rawLimit = Number(c.req.query('limit'));
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(rawLimit, MAX_CLIPBOARD_LIMIT)
      : DEFAULT_CLIPBOARD_LIMIT;

  const history = await deviceStateService.getClipboardHistory(limit);
  return c.json(history);
});

// DELETE /device-state/clipboard/:id
deviceStateRouter.delete('/clipboard/:id', async (c) => {
  const id = Number(c.req.param('id'));

  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid clipboard item ID');
  }

  await deviceStateService.deleteClipboardEntry(id);

  globalEventEmitter.emit('broadcast', {
    type: 'CLIPBOARD_ITEM_DELETED',
    id,
  });

  return c.json({ success: true, message: 'Clipboard item deleted' });
});

// DELETE /device-state/clipboard
deviceStateRouter.delete('/clipboard', async (c) => {
  await deviceStateService.clearAllClipboard();

  globalEventEmitter.emit('broadcast', {
    type: 'CLIPBOARD_ALL_CLEARED',
    deviceId: SINGLE_DEVICE_ID,
  });

  return c.json({ success: true, message: 'Clipboard history cleared' });
});
