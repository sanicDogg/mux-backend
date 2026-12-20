// src/modules/fcm/fcm.controller.ts

import { Hono } from 'hono';
import { fcmService } from './fcm.service';
import { AppError } from '../../honoHelpers';
import { readJsonBody } from '../common/routeHelpers';

import type { Context } from 'hono';
import type { IncomingFcmTokenPayload } from './fcm.interfaces';

export const fcmTokenRouter = new Hono();

// POST /fcm-token
fcmTokenRouter.post('/', async (c) => {
  const payload = await parseSaveTokenPayload(c);
  const saved = await fcmService.saveToken(payload);

  if (!saved) {
    throw new AppError(500, 'Failed to persist FCM token');
  }

  return c.json(
    {
      success: true,
      deviceId: saved.deviceId,
      syncedAt: saved.syncedAt,
    },
    201,
  );
});

// GET /fcm-token
fcmTokenRouter.get('/', async (c) => {
  const record = await fcmService.getTokenRecord();
  if (!record) {
    return c.json({ registered: false });
  }

  return c.json({
    registered: true,
    deviceId: record.deviceId,
    deviceModel: record.deviceModel,
    sdkInt: record.sdkInt,
    syncedAt: record.syncedAt,
  });
});

// DELETE /fcm-token
fcmTokenRouter.delete('/', async (c) => {
  await fcmService.deleteToken();
  return c.json({ success: true });
});

async function parseSaveTokenPayload(
  c: Context,
): Promise<IncomingFcmTokenPayload> {
  const body = await readJsonBody(c);

  const fcmToken =
    typeof body.fcmToken === 'string' ? body.fcmToken.trim() : '';
  if (!fcmToken || fcmToken.length > 4096) {
    throw new AppError(
      400,
      'Field "fcmToken" must be a non-empty string (max 4096)',
    );
  }

  const payload: IncomingFcmTokenPayload = { fcmToken };

  if (body.deviceModel !== undefined) {
    if (
      typeof body.deviceModel !== 'string' ||
      body.deviceModel.trim().length > 128
    ) {
      throw new AppError(400, 'Field "deviceModel" must be a string (max 128)');
    }
    payload.deviceModel = body.deviceModel.trim();
  }

  if (body.sdkInt !== undefined) {
    if (!Number.isInteger(body.sdkInt) || (body.sdkInt as number) < 1) {
      throw new AppError(400, 'Field "sdkInt" must be a positive integer');
    }
    payload.sdkInt = body.sdkInt as number;
  }

  return payload;
}
