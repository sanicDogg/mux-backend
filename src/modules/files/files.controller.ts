// src/modules/files/files.controller.ts

import * as path from 'path';
import { Hono } from 'hono';
import { filesService } from './files.service';
import { broadcast } from '../events.controller';
import { AppError } from '../../honoHelpers';
import {
  createDeleteAllHandler,
  createDeleteByIdHandler,
} from '../common/routeHelpers';
import { getPreviewMimeType } from './files.utils';
import { parseMultipartToDisk } from './multipartStream';
import type { BroadcastFileItem } from '../events.controller';

export const filesRouter = new Hono();

const mapFileToDto = (file: {
  id: string;
  name: string;
  size: number;
}): BroadcastFileItem => ({
  id: file.id,
  name: file.name,
  size: file.size,
});

// GET /files/list
filesRouter.get('/list', async (c) => {
  const dbFiles = await filesService.getAllFiles();
  return c.json({
    files: dbFiles.map(mapFileToDto),
  });
});

// POST /files/upload
filesRouter.post('/upload', async (c) => {
  const contentType = c.req.header('content-type') || '';
  if (!contentType.includes('multipart/form-data') || !c.req.raw.body) {
    throw new AppError(400, 'No files uploaded');
  }

  const uploadDir = path.join(process.cwd(), 'uploads');
  const parsedFiles = await parseMultipartToDisk(
    c.req.raw.body,
    contentType,
    uploadDir,
  );

  if (parsedFiles.length === 0) {
    throw new AppError(400, 'Invalid files format');
  }

  const resultFiles: BroadcastFileItem[] = [];

  for (const parsed of parsedFiles) {
    const dbFile = await filesService.saveParsedFileMetadata(parsed);
    if (!dbFile) continue;

    const fileData = mapFileToDto(dbFile);
    resultFiles.push(fileData);
    broadcast({ type: 'FILE_ADDED', file: fileData });
  }

  if (resultFiles.length === 0) {
    throw new AppError(500, 'All file uploads failed');
  }

  return c.json({ files: resultFiles });
});

// GET /files/download/:id
filesRouter.get('/download/:id', async (c) => {
  const id = c.req.param('id');
  const isInline = c.req.query('inline') === 'true';
  const file = await filesService.getFileById(id);

  if (!file) {
    throw new AppError(404, 'File not found');
  }

  const contentType = isInline
    ? getPreviewMimeType(file.mimeType, file.name)
    : file.mimeType;

  const dispositionType = isInline ? 'inline' : 'attachment';

  const diskFileName = path.basename(file.path);

  c.header('Content-Type', contentType);
  c.header(
    'Content-Disposition',
    `${dispositionType}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
  );

  // Defend from XSS
  if (isInline) {
    c.header('X-Content-Type-Options', 'nosniff');
    c.header(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline';",
    );
  }

  // hand over control to Nginx
  c.header('X-Accel-Redirect', `/internal-uploads/${diskFileName}`);

  return c.body(null);
});

// DELETE /files/all
filesRouter.delete(
  '/all',
  createDeleteAllHandler({
    deleteFn: () => filesService.deleteAllFiles(),
    event: { type: 'FILE_LIST_UPDATED', files: [] },
    successMessage: 'All files deleted successfully',
  }),
);

// DELETE /files/:id
filesRouter.delete(
  '/:id',
  createDeleteByIdHandler({
    deleteFn: (id) => filesService.deleteFile(id),
    getEvent: (id) => ({ type: 'FILE_DELETED', fileId: id }),
    notFoundMessage: 'File not found',
    successMessage: 'File deleted successfully',
  }),
);
