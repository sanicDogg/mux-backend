// common/fileStorageHelpers.ts

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';

export function createDiskStorage(uploadDir: string) {
  const ready = fs.mkdir(uploadDir, { recursive: true }).catch((err) => {
    console.error(`[IO_ERROR] Failed to create upload dir ${uploadDir}:`, err);
  });

  return {
    async saveFile(file: File, fileId: string): Promise<string> {
      await ready;
      const extension = path.extname(file.name);
      const filePath = path.join(uploadDir, `${fileId}${extension}`);

      const readable = Readable.fromWeb(
        file.stream() as unknown as NodeReadableStream,
      );
      const writable = createWriteStream(filePath);

      try {
        await pipeline(readable, writable);
        return filePath;
      } catch (err) {
        await this.removeFile(filePath);
        throw err;
      }
    },

    async removeFile(filePath: string): Promise<void> {
      try {
        await fs.unlink(filePath);
      } catch {
        console.warn(
          `[IO_WARN] File not found or already removed: ${filePath}`,
        );
      }
    },

    async removeMany(filePaths: string[]): Promise<void> {
      await Promise.allSettled(
        filePaths.map((filePath) => this.removeFile(filePath)),
      );
    },
  };
}
