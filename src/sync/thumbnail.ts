import type { APIRequestContext } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MEDIA_DIR } from '../config.ts';
import type { Source } from '../sources/source.ts';

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png', 'image/gif': 'gif' };

/** Uses the browser context's request API so the session cookies go along. */
export async function downloadThumbnail(
  request: APIRequestContext, url: string, source: Source, externalId: string,
): Promise<string | null> {
  try {
    const res = await request.get(url);
    const type = (res.headers()['content-type'] ?? '').split(';')[0]!.trim();
    const ext = EXTENSIONS[type];
    if (!res.ok() || !ext) {
      console.warn(`thumbnail ${externalId}: status ${res.status()}, content-type "${type}"`);
      return null;
    }
    const name = `${source.name}_${externalId}.${ext}`;
    await mkdir(MEDIA_DIR, { recursive: true });
    await writeFile(join(MEDIA_DIR, name), await res.body());
    return name;
  } catch (err) {
    console.warn(`thumbnail ${externalId}: ${(err as Error).message}`);
    return null;
  }
}
