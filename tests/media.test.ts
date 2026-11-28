import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveMediaPath } from '../src/media.ts';

describe('resolveMediaPath', () => {
  const root = resolve('/srv/data/media');
  it.each(['../app.db', '..%2Fapp.db', resolve('/etc/passwd'), '../media2/x.jpg', '%E0%A4%A', ''])('rejects %j', (p) => {
    expect(resolveMediaPath(root, p)).toBeNull();
  });

  it('resolves a file inside the root', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'media-'));
    await writeFile(join(dir, 'a.jpg'), 'x');
    expect(resolveMediaPath(dir, 'a.jpg')).toBe(join(dir, 'a.jpg'));
  });
});
