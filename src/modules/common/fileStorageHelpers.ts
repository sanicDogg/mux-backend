// common/fileStorageHelpers.ts
import * as fs from 'fs/promises';
import * as path from 'path';

export function createDiskStorage(uploadDir: string) {
  const ready = fs.mkdir(uploadDir, { recursive: true }).catch((err) => {
    console.error(`[IO_ERROR] Failed to create upload dir ${uploadDir}:`, err);
  });

  return {
    async saveFile(file: File, fileId: string): Promise<string> {
      await ready;
      const extension = path.extname(file.name);
      const filePath = path.join(uploadDir, `${fileId}${extension}`);
      const buffer = Buffer.from(await file.arrayBuffer());

      await fs.writeFile(filePath, buffer);
      return filePath;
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
