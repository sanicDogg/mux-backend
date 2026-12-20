// src/modules/files/files.service.ts

import * as path from 'path';
import { db } from '../../db';
import { sharedFiles } from '../../db/schema';
import { createCrudHelpers, withDbLogging } from '../common/dbHelpers';
import { createDiskStorage } from '../common/fileStorageHelpers';
import type { ParsedStreamFile } from './multipartStream';

const UPLOAD_DIR = path.join(process.cwd(), 'uploads');
const storage = createDiskStorage(UPLOAD_DIR);

const filesCrud = createCrudHelpers<typeof sharedFiles, string>(
  sharedFiles,
  sharedFiles.id,
  'file',
);

export class FilesService {
  getAllFiles() {
    return withDbLogging('Failed to fetch files', () =>
      db.select().from(sharedFiles),
    );
  }

  getFileById = filesCrud.findById;

  async saveSingleFile(file: File) {
    const fileId = crypto.randomUUID();
    let savedPath: string | null = null;

    try {
      savedPath = await storage.saveFile(file, fileId);

      return await withDbLogging(
        `Failed to insert metadata for "${file.name}"`,
        async () => {
          const [dbFile] = await db
            .insert(sharedFiles)
            .values({
              id: fileId,
              name: file.name,
              size: file.size,
              mimeType: file.type,
              path: savedPath!,
              createdAt: Date.now(),
            })
            .returning();

          if (!dbFile) {
            throw new Error('Database insert returned empty result');
          }

          return dbFile;
        },
        `File saved: ${file.name} (${fileId})`,
      );
    } catch (error) {
      console.error(`[FilesService] Upload failed for "${file.name}":`, error);
      if (savedPath) {
        await storage.removeFile(savedPath);
      }
      return undefined;
    }
  }

  async deleteFile(id: string): Promise<boolean> {
    const file = await this.getFileById(id);
    if (!file) return false;

    await storage.removeFile(file.path);
    return filesCrud.deleteById(id);
  }

  async deleteAllFiles(): Promise<boolean> {
    const allFiles = await this.getAllFiles();
    await storage.removeMany(allFiles.map((f) => f.path));

    return filesCrud.deleteAll();
  }

  async saveParsedFileMetadata(parsed: ParsedStreamFile) {
    try {
      return await withDbLogging(
        `Failed to insert metadata for "${parsed.fileName}"`,
        async () => {
          const [dbFile] = await db
            .insert(sharedFiles)
            .values({
              id: parsed.id,
              name: parsed.fileName,
              size: parsed.size,
              mimeType: parsed.mimeType,
              path: parsed.savedPath,
              createdAt: Date.now(),
            })
            .returning();

          if (!dbFile) {
            throw new Error('Database insert returned empty result');
          }

          return dbFile;
        },
        `File saved: ${parsed.fileName} (${parsed.id})`,
      );
    } catch (error) {
      await storage.removeFile(parsed.savedPath);
      return undefined;
    }
  }
}

export const filesService = new FilesService();
