// pushes.controller.ts

import { Hono } from 'hono';
import { PushesService } from './pushes.service';
import { broadcast } from '../events.controller';
import { createBatchHandler } from '../common/createBatchHandler';
import {
  mapAndValidateDeviceState,
  SINGLE_DEVICE_ID,
} from '../common/deviceState.shared';
import { DeviceStateService } from '../device-state/deviceState.service';
import type { NotificationPayload } from '../../db/schema';
import type { UnvalidatedDeviceState } from '../common/deviceState.shared';

interface IncomingPushItem extends Partial<NotificationPayload> {
  id: string;
  packageName: string;
  deviceState?: UnvalidatedDeviceState | null;
}
interface ProcessedPushItem extends NotificationPayload {
  deviceState: ReturnType<typeof mapAndValidateDeviceState> | null;
}

export const pushesRouter = new Hono();
const pushesService = new PushesService();

const deviceStateService = new DeviceStateService();

const mapIncomingPushToPayload = (
  item: Partial<IncomingPushItem>,
): ProcessedPushItem => {
  if (!item.id || !item.packageName) {
    throw new Error('Missing required fields: id or packageName');
  }

  return {
    id: item.id,
    packageName: item.packageName,
    appName: item.appName || 'Unknown',
    title: item.title || '',
    text: item.text || item.bigText || item.subText || '',
    subText: item.subText || null,
    bigText: item.bigText || null,
    postTime: item.postTime || Date.now(),
    timestampIso: item.timestampIso || new Date().toISOString(),
    channelId: item.channelId || null,
    notificationKey: item.notificationKey || null,
    isOngoing: item.isOngoing ?? false,
    // we adding device-state here to reduce battery impact
    // (both notif and state comes in one HTTP request)
    deviceState: item.deviceState
      ? {
        ...mapAndValidateDeviceState(item.deviceState),
        trigger: item.deviceState.trigger || 'NOTIFICATION',
      }
      : null,
  };
};

// POST /pushes
pushesRouter.post(
  '/',
  createBatchHandler<IncomingPushItem, ProcessedPushItem>({
    logLabel: 'Pushes API',
    validateAndMap: mapIncomingPushToPayload,
    onProcessItem: async (payload) => {
      const { deviceState, ...pushData } = payload;

      await pushesService.savePush(pushData);
      broadcast({ ...pushData, type: 'NOTIF' });

      if (deviceState) {
        const { cleanState, newClipboardEntry } = await deviceStateService
          .saveDeviceState(deviceState);

        broadcast({
          ...cleanState,
          type: 'DEVICE_STATE',
          deviceId: SINGLE_DEVICE_ID,
        });

        if (newClipboardEntry) {
          broadcast({
            type: 'CLIPBOARD_UPDATED',
            data: newClipboardEntry,
          });
        }
      }
    },
  }),
);

// GET /pushes
pushesRouter.get('/', async (c) => {
  const list = await pushesService.getAllPushes();
  return c.json(list);
});

// DELETE /pushes
pushesRouter.delete('/', async (c) => {
  await pushesService.deleteAllPushes();
  broadcast({ type: 'NOTIF_CLEAR_ALL' });

  return c.json({ success: true, message: 'All notifications deleted' });
});

// DELETE /pushes/:id
pushesRouter.delete('/:id', async (c) => {
  const id = c.req.param('id');
  await pushesService.deletePushById(id);
  broadcast({ type: 'NOTIF_DELETED', id });

  return c.json({ success: true, message: `Notification ${id} deleted` });
});
