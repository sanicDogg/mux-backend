// src/modules/files/multipartStream.ts

import * as fs from 'node:fs';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';

export interface ParsedStreamFile {
  id: string;
  fieldName: string;
  fileName: string;
  mimeType: string;
  savedPath: string;
  size: number;
}

export async function parseMultipartToDisk(
  rawBody: ReadableStream<Uint8Array>,
  contentType: string,
  uploadDir: string,
): Promise<ParsedStreamFile[]> {
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (!match) throw new Error('Missing multipart boundary');

  const boundaryStr = `--${match[1] || match[2]}`;
  const boundaryBuf = Buffer.from(`\r\n${boundaryStr}`);
  const firstBoundaryBuf = Buffer.from(boundaryStr);

  await fs.promises.mkdir(uploadDir, { recursive: true });

  const results: ParsedStreamFile[] = [];
  const nodeStream = Readable.fromWeb(rawBody as unknown as NodeReadableStream);

  let buffer = Buffer.alloc(0);
  let state: 'INIT' | 'HEADERS' | 'BODY' = 'INIT';
  let currentFile: {
    id: string;
    fieldName: string;
    fileName: string;
    mimeType: string;
    savedPath: string;
    size: number;
    stream: fs.WriteStream;
  } | null = null;

  const writeChunk = (stream: fs.WriteStream, chunk: Buffer): Promise<void> => {
    if (stream.write(chunk)) return Promise.resolve();
    return new Promise((resolve) => stream.once('drain', resolve));
  };

  const closeStream = (stream: fs.WriteStream): Promise<void> =>
    new Promise((resolve, reject) => {
      stream.end(() => resolve());
      stream.on('error', reject);
    });

  try {
    for await (const rawChunk of nodeStream) {
      buffer = Buffer.concat([buffer, Buffer.from(rawChunk)]);

      while (true) {
        if (state === 'INIT') {
          const idx = buffer.indexOf(firstBoundaryBuf);
          if (idx === -1) break;
          buffer = buffer.subarray(idx + firstBoundaryBuf.length);
          if (buffer.subarray(0, 2).toString() === '--') return results;
          if (buffer.subarray(0, 2).toString() === '\r\n') {
            buffer = buffer.subarray(2);
            state = 'HEADERS';
            continue;
          }
          break;
        }

        if (state === 'HEADERS') {
          const headerEnd = buffer.indexOf('\r\n\r\n');
          if (headerEnd === -1) break;

          const rawHeaders = buffer.subarray(0, headerEnd).toString('utf8');
          buffer = buffer.subarray(headerEnd + 4);

          const dispMatch = rawHeaders.match(
            /Content-Disposition:[^\r\n]*name="([^"]+)"/i,
          );
          const fileMatch = rawHeaders.match(
            /filename\*=UTF-8''([^\r\n;]+)|filename="([^"]+)"/i,
          );
          const typeMatch = rawHeaders.match(/Content-Type:\s*([^\r\n]+)/i);

          const fieldName = dispMatch?.[1] || '';
          const rawFileName = fileMatch?.[1]
            ? decodeURIComponent(fileMatch[1])
            : fileMatch?.[2];

          if (rawFileName) {
            const fileName = path.basename(rawFileName);
            const id = crypto.randomUUID();
            const ext = path.extname(fileName);
            const savedPath = path.join(uploadDir, `${id}${ext}`);

            currentFile = {
              id,
              fieldName,
              fileName,
              mimeType: typeMatch?.[1]?.trim() || 'application/octet-stream',
              savedPath,
              size: 0,
              stream: fs.createWriteStream(savedPath),
            };
          } else {
            currentFile = null;
          }

          state = 'BODY';
          continue;
        }

        if (state === 'BODY') {
          const bIdx = buffer.indexOf(boundaryBuf);
          if (bIdx !== -1) {
            const dataPart = buffer.subarray(0, bIdx);
            if (currentFile) {
              await writeChunk(currentFile.stream, dataPart);
              currentFile.size += dataPart.length;
              await closeStream(currentFile.stream);

              if (currentFile.fieldName === 'files') {
                results.push({
                  id: currentFile.id,
                  fieldName: currentFile.fieldName,
                  fileName: currentFile.fileName,
                  mimeType: currentFile.mimeType,
                  savedPath: currentFile.savedPath,
                  size: currentFile.size,
                });
              } else {
                await fs.promises.unlink(currentFile.savedPath).catch(() => {});
              }
              currentFile = null;
            }

            buffer = buffer.subarray(bIdx + boundaryBuf.length);
            if (buffer.subarray(0, 2).toString() === '--') return results;
            if (buffer.subarray(0, 2).toString() === '\r\n') {
              buffer = buffer.subarray(2);
            }
            state = 'HEADERS';
            continue;
          }

          const safeLen = buffer.length - boundaryBuf.length;
          if (safeLen > 0) {
            const safeChunk = buffer.subarray(0, safeLen);
            if (currentFile) {
              await writeChunk(currentFile.stream, safeChunk);
              currentFile.size += safeChunk.length;
            }
            buffer = buffer.subarray(safeLen);
          }
          break;
        }
      }
    }
  } catch (err) {
    if (currentFile) {
      currentFile.stream.destroy();
      await fs.promises.unlink(currentFile.savedPath).catch(() => {});
    }
    for (const f of results) {
      await fs.promises.unlink(f.savedPath).catch(() => {});
    }
    throw err;
  }

  return results;
}
