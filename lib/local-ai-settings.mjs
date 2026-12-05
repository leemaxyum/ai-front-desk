import fs from 'node:fs/promises';
import path from 'node:path';
import { cleanSettings } from './ai-settings.mjs';

export function localAiSettings(root) {
  const dir = path.join(root, '.local');
  const file = path.join(dir, 'ai-settings.json');
  return {
    async read() {
      try { return cleanSettings(JSON.parse(await fs.readFile(file, 'utf8'))); }
      catch (error) {
        if (error.code === 'ENOENT') return cleanSettings();
        throw error;
      }
    },
    async write(settings) {
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      const temp = path.join(dir, `ai-settings-${crypto.randomUUID()}.tmp`);
      try {
        await fs.writeFile(temp, JSON.stringify(cleanSettings(settings)), { mode: 0o600, flag: 'wx' });
        await fs.rename(temp, file);
      } finally {
        await fs.rm(temp, { force: true });
      }
    },
  };
}
