import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { localAiSettings } from '../lib/local-ai-settings.mjs';
import { updateSettings } from '../lib/ai-settings.mjs';

test('local AI settings persist privately and allow key removal', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'okghumo-settings-'));
  try {
    const storage = localAiSettings(root);
    const configured = updateSettings({}, { provider: 'gemini', apiKey: 'AIza_test_key', model: '' });
    await storage.write(configured);
    assert.deepEqual(await storage.read(), configured);
    assert.equal((await fs.stat(path.join(root, '.local', 'ai-settings.json'))).mode & 0o777, 0o600);
    const cleared = updateSettings(await storage.read(), { provider: 'gemini', clearKey: true });
    await storage.write(cleared);
    assert.equal((await storage.read()).geminiKey, '');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
