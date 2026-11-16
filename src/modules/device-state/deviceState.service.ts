import { db } from '../../db';
import { clipboardHistory, deviceState } from '../../db/schema';
import { desc, eq } from 'drizzle-orm';
import { SINGLE_DEVICE_ID } from '../common/deviceState.shared';
import {
  createCrudHelpers,
  deleteAllEntities,
  findEntityById,
  withDbLogging,
} from '../common/dbHelpers';
import type { ClipboardEntry, IncomingDeviceState } from '../../db/schema';

const clipboardCrud = createCrudHelpers<typeof clipboardHistory, number>(
  clipboardHistory,
  clipboardHistory.id,
  'clipboard entry',
);

const normalizeTimestamp = (value: string | number): number => {
  const parsed = typeof value === 'string' ? Date.parse(value) : value;
  return Number.isNaN(parsed) ? Date.now() : parsed;
};

export class DeviceStateService {
  saveDeviceState(payload: IncomingDeviceState) {
    return withDbLogging('Failed to save device state', async () => {
      const { clipboardText, clipboardCapturedAt, ...cleanState } = payload;

      await db
        .insert(deviceState)
        .values({ ...cleanState, deviceId: SINGLE_DEVICE_ID })
        .onConflictDoUpdate({
          target: deviceState.deviceId,
          set: cleanState,
        });

      const newClipboardEntry = clipboardText
        ? await this.saveClipboardHistory(
          SINGLE_DEVICE_ID,
          clipboardText,
          clipboardCapturedAt ?? payload.timestamp,
        )
        : null;

      console.log('[DB] Updated state for the single device');
      return { success: true, cleanState, newClipboardEntry };
    });
  }

  private async saveClipboardHistory(
    deviceId: string,
    text: string,
    capturedAt: string | number,
  ): Promise<ClipboardEntry | null> {
    const [lastEntry] = await db
      .select({ text: clipboardHistory.text })
      .from(clipboardHistory)
      .where(eq(clipboardHistory.deviceId, deviceId))
      .orderBy(desc(clipboardHistory.id))
      .limit(1);

    if (lastEntry?.text === text) {
      return null; // if no change, skip
    }

    const [inserted] = await db
      .insert(clipboardHistory)
      .values({
        deviceId,
        text,
        capturedAt: normalizeTimestamp(capturedAt),
      })
      .returning();

    if (inserted === undefined) {
      console.error('[DB] Cannot save new clipboard entry');
      return null;
    }

    console.log('[DB] Saved new clipboard entry');
    return inserted;
  }

  getClipboardHistory(limit = 50) {
    return withDbLogging('Failed to fetch clipboard history', () =>
      db
        .select()
        .from(clipboardHistory)
        .where(eq(clipboardHistory.deviceId, SINGLE_DEVICE_ID))
        .orderBy(desc(clipboardHistory.id))
        .limit(limit));
  }

  getSingleDeviceState() {
    return findEntityById(
      deviceState,
      deviceState.deviceId,
      SINGLE_DEVICE_ID,
      'device state',
    );
  }

  deleteDeviceState() {
    return deleteAllEntities(
      deviceState,
      'device state',
      eq(deviceState.deviceId, SINGLE_DEVICE_ID),
    );
  }

  deleteClipboardEntry(id: number) {
    return clipboardCrud.deleteById(
      id,
      eq(clipboardHistory.deviceId, SINGLE_DEVICE_ID),
    );
  }

  clearAllClipboard() {
    return clipboardCrud.deleteAll(
      eq(clipboardHistory.deviceId, SINGLE_DEVICE_ID),
    );
  }
}
