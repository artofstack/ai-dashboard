import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { readQuotaResult } from '../lib/quota-cli.js';

const rate = rate_limit_info => ({ type: 'rate_limit_event', rate_limit_info });
const success = { type: 'result', subtype: 'success', is_error: false, result: 'OK' };
const stream = (...rows) => rows.map(row => JSON.stringify(row)).join('\r\n');

test('both official unified windows, including zero remaining and resets', () => {
  const info = {
    rateLimitType: 'five_hour', utilization: 0.9,
    unifiedWindows: {
      five_hour: { utilization: 0.21, resetsAt: 1800000000 },
      seven_day: { utilization: 1, resetsAt: 1800100000 },
    },
  };
  const res = readQuotaResult(stream(rate(info), success), 0);
  assert.equal(res.status, 'ok');
  assert.deepEqual(res.windows, {
    five: { remaining: 79, resetsAt: 1800000000000 }, week: { remaining: 0, resetsAt: 1800100000000 },
  });
  assert.ok(Number.isSafeInteger(res.at));
});

test('only matching quota windows can supply a fallback', () => {
  const res = readQuotaResult(stream(
    rate({ rateLimitType: 'seven_day', utilization: 0, resetsAt: -1 }),
    rate({ rateLimitType: 'seven_day_opus', utilization: 0.99 }),
    rate({ unifiedWindows: { five_hour: { utilization: -1 }, seven_day: { utilization: '1' } } }),
    success,
  ), 0);
  assert.equal(res.status, 'partial');
  assert.deepEqual(res.windows, { week: { remaining: 100, resetsAt: null } });
  assert.equal(readQuotaResult(stream(rate({ utilization: 0 }), success), 0).status, 'error');
});

test('rejected, revoked, malformed and incomplete streams are distinguishable', () => {
  const limited = rate({ status: 'rejected', rateLimitType: 'five_hour', utilization: 1 });
  const failure = { type: 'result', subtype: 'success', is_error: true, result: 'Rate limited' };
  assert.equal(readQuotaResult(stream(limited, failure), 1).windows.five.remaining, 0);
  const revoked = { type: 'assistant', error: 'authentication_failed' };
  const result = readQuotaResult(stream(limited, revoked, failure), 1);
  assert.equal(result.status, 'auth');
  assert.deepEqual(result.windows, {});
  assert.equal(readQuotaResult(stream({ ...failure, result: '401 OAuth token revoked' }), 1).status, 'auth');
  assert.equal(readQuotaResult(stream(limited), 1).status, 'error');
  assert.equal(readQuotaResult('bad json\n' + stream(success), 0).status, 'error');
  assert.equal(readQuotaResult(stream(rate({ rateLimitType: 'five_hour', utilization: 0.2 }), failure), 1).status, 'error');
});

test('each query uses only the selected credential and a private working directory', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'quota-fixture-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const fakePackage = join(temp, 'node_modules', '@anthropic-ai', 'claude-code');
  await mkdir(fakePackage, { recursive: true });
  const log = join(temp, 'calls.jsonl');
  const profile = join(temp, 'account with spaces');
  await mkdir(profile);
  await writeFile(join(fakePackage, 'cli.js'), `
    const fs = require('node:fs');
    const args = process.argv.slice(2);
    const env = process.env;
    const log = ${JSON.stringify(log)};
    const isolated = !env.ANTHROPIC_API_KEY && !env.ANTHROPIC_BASE_URL && !env.UNRELATED && !env.CLAUDE_CODE_OAUTH_TOKEN;
    const auth = args.includes('status');
    const selected = env.PICKED ? 'env' : env.CLAUDE_CONFIG_DIR === ${JSON.stringify(profile)} ? 'profile' : 'other';
    fs.appendFileSync(log, JSON.stringify({ auth, selected, isolated, args, cwd: process.cwd() }) + '\\n');
    const decision = fs.readFileSync(log + '.mode', 'utf8');
    if (args.includes('login')) {
      if (decision === 'wait') setInterval(() => {}, 1000);
      else process.exit(decision === 'denied' ? 1 : 0);
    } else if (auth) {
      console.log(JSON.stringify({
        loggedIn: true, apiProvider: decision === 'gateway' ? 'thirdParty' : 'firstParty',
        authMethod: selected === 'profile' ? 'claude.ai' : 'picked', email: 'someone@example.com', orgId: 'org-1',
        configDirectory: decision === 'wrong-folder' ? __dirname : env.CLAUDE_CONFIG_DIR,
      }));
    } else {
      console.log(${JSON.stringify(stream(rate({ rateLimitType: 'five_hour', utilization: 0.44 }), success))});
    }
  `);
  const runner = new URL('../lib/quota-cli.js', import.meta.url).href;
  const supplied = {
    PATH: temp, HOME: temp, USERPROFILE: temp, TEMP: temp, TMP: temp, TMPDIR: temp,
    ...(process.env.SystemRoot && { SystemRoot: process.env.SystemRoot }),
    UNRELATED: 'x', CLAUDE_CODE_OAUTH_TOKEN: 'wrong-account',
    ANTHROPIC_API_KEY: 'wrong-key', ANTHROPIC_BASE_URL: 'https://wrong.invalid',
  };
  async function run(code, mode) {
    await writeFile(log + '.mode', mode);
    const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', `import { queryQuota, signIn } from ${JSON.stringify(runner)}; ${code}`], { env: supplied, cwd: temp });
    return JSON.parse(stdout);
  }
  const query = (connection, mode) => run(`console.log(JSON.stringify(await queryQuota(${JSON.stringify(connection)})))`, mode);
  const picked = { env: { PICKED: 'yes' }, authMethod: 'picked' };
  assert.equal((await query(picked, 'ok')).status, 'partial');
  assert.equal((await query({ configDir: profile }, 'ok')).status, 'partial');
  assert.equal((await query({ configDir: profile }, 'gateway')).status, 'auth');
  assert.equal((await query({ configDir: profile }, 'wrong-folder')).status, 'auth');
  assert.equal((await query({ env: { PICKED: 'yes' } }, 'ok')).status, 'auth');
  for (const configDir of [join(temp, 'missing'), 'relative', '']) assert.equal((await query({ configDir }, 'ok')).status, 'auth');
  const trace = await readFile(log, 'utf8');
  const calls = trace.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(calls.map(row => [row.selected, row.auth]), [
    ['env', true], ['env', false], ['profile', true], ['profile', false], ['profile', true], ['profile', true], ['env', true],
  ]);
  for (const call of calls) {
    assert.ok(call.isolated);
    assert.ok(call.args.includes('--safe-mode'));
    assert.ok(call.args.includes('--setting-sources'));
    await assert.rejects(stat(call.cwd), { code: 'ENOENT' });
    if (!call.auth) {
      assert.ok(call.args.includes('--no-session-persistence'));
      assert.ok(call.args.includes('--strict-mcp-config'));
      assert.equal(call.args[call.args.indexOf('--tools') + 1], '');
      assert.equal(call.args[call.args.indexOf('--max-turns') + 1], '1');
    }
  }
  assert.notEqual(calls[0].cwd, calls[2].cwd);
  assert.ok((await stat(profile)).isDirectory());

  const attempt = signal => `
    try { console.log(JSON.stringify(await signIn(${JSON.stringify(profile)}, ${signal}))); }
    catch (error) { console.log(JSON.stringify({ message: error.message })); }`;
  const identity = await run(attempt('undefined'), 'ok');
  assert.match(identity, /^[a-f0-9]{64}$/);
  const last = JSON.parse((await readFile(log, 'utf8')).trim().split('\n').at(-2));
  assert.deepEqual([last.args, last.selected, last.isolated], [['auth', 'login', '--claudeai'], 'profile', true]);
  assert.match((await run(attempt('undefined'), 'denied')).message, /실패/);
  assert.match((await run(attempt('undefined'), 'gateway')).message, /확인할 수 없습니다/);
  assert.match((await run(attempt('AbortSignal.timeout(500)'), 'wait')).message, /취소/);
});
