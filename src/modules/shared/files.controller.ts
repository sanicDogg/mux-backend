// src/modules/shared/files.controller.ts

import { createReadStream } from 'fs';
import { Readable } from 'stream';
import { Hono } from 'hono';
import { stream } from 'hono/streaming';
import { filesService } from './files.service';
import { globalEventEmitter } from '../events.controller';
import { AppError } from '../../honoHelpers';

export const filesRouter = new Hono();

const mapFileToDto = (file: { id: string; name: string; size: number }) => ({
  id: file.id,
  name: file.name,
  size: file.size,
});

// GET /shared/list
filesRouter.get('/list', async (c) => {
  const dbFiles = await filesService.getAllFiles();
  return c.json({
    files: dbFiles.map(mapFileToDto),
  });
});

// POST /shared/upload
filesRouter.post('/upload', async (c) => {
  const body = await c.req.parseBody({ all: true });
  const filesInput = body['files'];

  if (!filesInput) {
    throw new AppError(400, 'No files uploaded');
  }

  const filesArray = Array.isArray(filesInput) ? filesInput : [filesInput];
  const validFiles = filesArray.filter((f): f is File => f instanceof File);

  if (validFiles.length === 0) {
    throw new AppError(400, 'Invalid files format');
  }

  const resultFiles = [];

  for (const file of validFiles) {
    const dbFile = await filesService.saveSingleFile(file);

    if (!dbFile) {
      console.warn(`[Upload API]: Failed to save file ${file.name}`);
      continue;
    }

    const fileData = mapFileToDto(dbFile);
    resultFiles.push(fileData);

    globalEventEmitter.emit('broadcast', {
      type: 'FILE_ADDED',
      file: fileData,
    });
  }

  if (resultFiles.length === 0) {
    throw new AppError(500, 'All file uploads failed');
  }

  return c.json({ files: resultFiles });
});

// GET /shared/download/:id
filesRouter.get('/download/:id', async (c) => {
  const id = c.req.param('id');
  const file = await filesService.getFileById(id);

  if (!file) {
    throw new AppError(404, 'File not found');
  }

  c.header('Content-Type', file.mimeType);
  c.header(
    'Content-Disposition',
    `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
  );
  c.header('Content-Length', file.size.toString());

  return stream(c, async (stream) => {
    const nodeStream = createReadStream(file.path);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;
    await stream.pipe(webStream);
  });
});

// DELETE /shared/all
filesRouter.delete('/all', async (c) => {
  const success = await filesService.deleteAllFiles();

  if (!success) {
    throw new AppError(500, 'Failed to clear storage');
  }

  globalEventEmitter.emit('broadcast', {
    type: 'FILE_LIST_UPDATED',
    files: [],
  });

  return c.json({ success: true, message: 'All files deleted successfully' });
});

// DELETE /shared/:id
filesRouter.delete('/:id', async (c) => {
  const id = c.req.param('id');
  const deleted = await filesService.deleteFile(id);

  if (!deleted) {
    throw new AppError(404, 'File not found');
  }

  globalEventEmitter.emit('broadcast', {
    type: 'FILE_DELETED',
    fileId: id,
  });

  return c.json({ success: true, message: 'File deleted successfully' });
});
