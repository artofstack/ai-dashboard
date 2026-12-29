import { exec } from 'node:child_process';
import { errorText, log } from './log.js';

function execute(command, timeout) {
  return new Promise((resolve, reject) => {
    exec(command, { timeout, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stdout, stderr }));
      else resolve(stdout.trim());
    });
  });
}

// 고정된 명령만 넘길 것. 셸을 거쳐 실행된다. 실패하면 로그에 남긴다.
export async function run(command, timeout = 20_000) {
  try {
    return await execute(command, timeout);
  } catch (err) {
    log('run', `실패 (exit ${err.code ?? '?'}${err.killed ? ', 시간 초과' : ''}): ${errorText(err)}`);
    throw err;
  }
}

// 없는 명령을 찾는 건 흔한 일이라 로그에 남기지 않는다.
export function commandExists(name) {
  return execute(`where ${name}`, 20_000).then(
    () => true,
    () => false,
  );
}

export function parseVersion(text) {
  return text.match(/\d+(?:\.\d+)+/)?.[0] ?? null;
}
