// src/modules/fcm/command.controller.ts

import { Hono } from 'hono';
import { fcmService } from './fcm.service';
import { AppError } from '../../honoHelpers';
import { readJsonBody } from '../common/routeHelpers';

import type { Context } from 'hono';
import type { RemoteCommandName } from './fcm.service';

export const commandRouter = new Hono();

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

// POST /command
commandRouter.post('/', async (c) => {
  const { command, param } = await parseCommandPayload(c);
  const result = await fcmService.sendCommand(command, param);
  return c.json(result);
});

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
