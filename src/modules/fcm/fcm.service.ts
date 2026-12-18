// src/modules/fcm/fcm.service.ts

import { eq } from 'drizzle-orm';
import { db } from '../../db';
import { fcmTokens } from '../../db/schema';
import { SINGLE_DEVICE_ID } from '../common/deviceState.shared';
import {
  deleteAllEntities,
  findEntityById,
  withDbLogging,
} from '../common/dbHelpers';
import { AppError } from '../../honoHelpers';
import {
  FETCH_TIMEOUT_MS,
  getGoogleAccessToken,
  getServiceAccount,
  isTokenUnregisteredError,
} from './fcm.utils';
import type {
  FcmSuccessResponse,
  IncomingFcmTokenPayload,
} from './fcm.interfaces';

export type RemoteCommandName =
  | 'ping'
  | 'capture_device_state'
  | 'stop_all'
  | 'start_server'
  | 'stop_server';

export class FcmService {
  saveToken(payload: IncomingFcmTokenPayload) {
    return withDbLogging(
      'Failed to save FCM token',
      async () => {
        const syncedAt = Date.now();

        const [saved] = await db
          .insert(fcmTokens)
          .values({
            deviceId: SINGLE_DEVICE_ID,
            fcmToken: payload.fcmToken,
            deviceModel: payload.deviceModel ?? null,
            sdkInt: payload.sdkInt ?? null,
            syncedAt,
          })
          .onConflictDoUpdate({
            target: fcmTokens.deviceId,
            set: {
              fcmToken: payload.fcmToken,
              deviceModel: payload.deviceModel ?? null,
              sdkInt: payload.sdkInt ?? null,
              syncedAt,
            },
          })
          .returning();

        return saved;
      },
      `Saved FCM token for ${SINGLE_DEVICE_ID}`,
    );
  }

  getTokenRecord() {
    return findEntityById(
      fcmTokens,
      fcmTokens.deviceId,
      SINGLE_DEVICE_ID,
      'FCM token',
    );
  }

  deleteToken() {
    return deleteAllEntities(
      fcmTokens,
      'FCM token',
      eq(fcmTokens.deviceId, SINGLE_DEVICE_ID),
    );
  }

  async sendCommand(command: RemoteCommandName, param?: string) {
    const record = await this.getTokenRecord();
    if (!record?.fcmToken) {
      throw new AppError(404, 'FCM token not registered for device yet');
    }

    const sa = await getServiceAccount();
    const accessToken = await getGoogleAccessToken();
    const url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;

    const data: Record<string, string> = { command };
    if (param !== undefined) {
      data.param = param;
    }

    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token: record.fcmToken,
            data,
            android: {
              priority: 'high',
              ttl: '60s',
            },
          },
        }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch (err) {
      console.error('[FCM] Network or timeout error during send:', err);
      throw new AppError(502, 'Failed to connect to FCM service');
    }

    if (!res.ok) {
      const errorText = await res.text();
      if (isTokenUnregisteredError(errorText)) {
        console.warn('[FCM] Removing unregistered token from DB');
        await this.deleteToken();
        throw new AppError(410, 'FCM token is no longer valid and was removed');
      }

      console.error(`[FCM] API error (${res.status}):`, errorText);
      throw new AppError(502, 'Failed to deliver command via FCM');
    }

    const result = (await res.json()) as FcmSuccessResponse;
    console.log(
      `[FCM] Sent "${command}"${param !== undefined ? ` (${param})` : ''} -> ${result.name}`,
    );

    return { success: true as const, messageId: result.name };
  }
}

export const fcmService = new FcmService();
