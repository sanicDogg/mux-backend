// src/modules/fcm/fcm.controller.ts

import { Hono } from 'hono';
import { fcmService } from './fcm.service';
import { AppError } from '../../honoHelpers';
import { readJsonBody } from '../common/routeHelpers';

import type { Context } from 'hono';
import type { RemoteCommandName } from './fcm.service';
import type { IncomingFcmTokenPayload } from './fcm.interfaces';

export const fcmRouter = new Hono();

const ALLOWED_COMMANDS: readonly RemoteCommandName[] = [
  'ping',
  'capture_device_state',
  'stop_all',
  'start_server',
  'stop_server',
];

const COMMANDS_WITH_PARAM = new Set<RemoteCommandName>([
  'start_server',
  'stop_server',
]);

const ALLOWED_PARAMS = ['RCLONE', 'TUNA', 'RSYNC', 'CUSTOM'] as const;
type AllowedParam = (typeof ALLOWED_PARAMS)[number];

// POST /api/fcm-token
fcmRouter.post('/', async (c) => {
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

// GET /api/fcm-token
fcmRouter.get('/', async (c) => {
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

// DELETE /api/fcm-token
fcmRouter.delete('/', async (c) => {
  await fcmService.deleteToken();
  return c.json({ success: true });
});

// POST /api/fcm-token/command
fcmRouter.post('/command', async (c) => {
  const { command, param } = await parseCommandPayload(c);
  const result = await fcmService.sendCommand(command, param);
  return c.json(result);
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

async function parseCommandPayload(
  c: Context,
): Promise<{ command: RemoteCommandName; param?: AllowedParam }> {
  const body = await readJsonBody(c);

  if (
    typeof body.command !== 'string' ||
    !ALLOWED_COMMANDS.includes(body.command as RemoteCommandName)
  ) {
    throw new AppError(
      400,
      `Invalid command. Allowed: ${ALLOWED_COMMANDS.join(', ')}`,
    );
  }

  const command = body.command as RemoteCommandName;

  if (!COMMANDS_WITH_PARAM.has(command)) {
    if (body.param !== undefined) {
      throw new AppError(400, `Command "${command}" does not accept "param"`);
    }
    return { command };
  }

  const param =
    typeof body.param === 'string' ? body.param.trim().toUpperCase() : '';

  if (!ALLOWED_PARAMS.includes(param as AllowedParam)) {
    throw new AppError(
      400,
      `Command "${command}" requires "param" (${ALLOWED_PARAMS.join(', ')})`,
    );
  }

  return { command, param: param as AllowedParam };
}
