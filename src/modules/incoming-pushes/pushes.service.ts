// pushes.service.ts

import { db } from '../../db';
import { pushes } from '../../db/schema';
import { desc } from 'drizzle-orm';
import { createCrudHelpers, withDbLogging } from '../common/dbHelpers';
import type { NotificationPayload } from '../../db/schema';

const pushesCrud = createCrudHelpers<typeof pushes, string>(
  pushes,
  pushes.id,
  'push',
);

export class PushesService {
  savePush(payload: NotificationPayload) {
    return withDbLogging(
      `Failed to save push from ${payload.appName}`,
      () =>
        db
          .insert(pushes)
          .values(payload)
          .onConflictDoUpdate({ target: pushes.id, set: payload }),
      `Updated or saved push from ${payload.appName}`,
    );
  }

  getAllPushes(limit = 50) {
    return withDbLogging(
      'Failed to fetch pushes',
      () =>
        db.select().from(pushes).orderBy(desc(pushes.postTime)).limit(limit),
    );
  }

  deletePushById = pushesCrud.deleteById;
  deleteAllPushes = () => pushesCrud.deleteAll();
}
