import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import test from 'node:test';
import { parseConfig } from '../lib/config.js';

test('without config.json the dashboard is internet-only', () => {
  const config = parseConfig(null);
  assert.equal(config.nexus, null);
  assert.equal(config.claudeInstaller, null);
  assert.ok(config.appId);
});

test('a Nexus address alone is enough', () => {
  assert.deepEqual(parseConfig('{"nexus":{"url":"https://nexus.example.com:8081"}}').nexus, {
    url: 'https://nexus.example.com:8081/',
    npmRepository: 'npm-group',
    claudeDownloadsRepository: 'claude-downloads',
  });
});

test('a broken config.json stops the app instead of falling back to the internet', () => {
  assert.throws(() => parseConfig('{"nexus":'), SyntaxError);
});

test('config.example.json is a complete configuration', () => {
  const config = parseConfig(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8'));
  assert.equal(config.nexus.url, 'https://nexus.example.com/');
  assert.ok(isAbsolute(config.claudeInstaller));
  assert.equal(config.appId, 'com.example.ai-dashboard');
});
