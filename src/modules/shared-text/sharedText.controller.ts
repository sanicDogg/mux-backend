// sharedText.controller.ts

import { Hono } from 'hono';
import { sharedTextService } from './sharedText.service';
import { broadcast } from '../events.controller';
import { AppError } from '../../honoHelpers';

export const sharedTextRouter = new Hono();

// GET /shared-text
sharedTextRouter.get('/', async (c) => {
  const data = await sharedTextService.getText();
  return c.json(data);
});

// PUT /shared-text
sharedTextRouter.put('/', async (c) => {
  const body = await c.req.json<{ content?: unknown; senderId?: unknown }>();

  if (typeof body.content !== 'string') {
    throw new AppError(400, 'Field "content" must be a string');
  }

  const senderId =
    typeof body.senderId === 'string' ? body.senderId : undefined;

  const saved = await sharedTextService.saveText(body.content);

  if (!saved) {
    throw new AppError(500, 'Failed to update shared text');
  }

  // PUT /shared-text
  broadcast({
    type: 'SHARED_TEXT_UPDATED',
    content: saved.content,
    updatedAt: saved.updatedAt,
    ...(senderId !== undefined && { senderId }),
  });

  return c.json(saved);
});

// DELETE /shared-text
sharedTextRouter.delete('/', async (c) => {
  const cleared = await sharedTextService.clearText();

  if (!cleared) {
    throw new AppError(500, 'Failed to clear shared text');
  }

  const senderId = c.req.query('senderId');

  broadcast({
    type: 'SHARED_TEXT_UPDATED',
    content: cleared.content,
    updatedAt: cleared.updatedAt,
    ...(senderId !== undefined && { senderId }),
  });

  return c.json({ success: true, message: 'Shared text cleared' });
});
