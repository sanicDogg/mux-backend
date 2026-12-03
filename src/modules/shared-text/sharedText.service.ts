// sharedText.service.ts

import { db } from '../../db';
import { sharedText } from '../../db/schema';
import { findEntityById, withDbLogging } from '../common/dbHelpers';

const SHARED_TEXT_ID = 'global-shared-doc';

export class SharedTextService {
  async getText() {
    const record = await findEntityById(
      sharedText,
      sharedText.id,
      SHARED_TEXT_ID,
      'shared text',
    );

    return record ?? { id: SHARED_TEXT_ID, content: '', updatedAt: Date.now() };
  }

  saveText(content: string) {
    return withDbLogging('Failed to save shared text', async () => {
      const updatedAt = Date.now();

      const [updated] = await db
        .insert(sharedText)
        .values({
          id: SHARED_TEXT_ID,
          content,
          updatedAt,
        })
        .onConflictDoUpdate({
          target: sharedText.id,
          set: { content, updatedAt },
        })
        .returning();

      return updated;
    });
  }

  clearText() {
    return this.saveText('');
  }
}

export const sharedTextService = new SharedTextService();
