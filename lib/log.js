import { app } from 'electron';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';

// 다른 PC 에서 생긴 문제를 오류 리포트로 받아 보려고 남기는 기록이다.
// 한 줄에 하나씩 '시각 범위 내용' 으로 쓰고, 1MB 가 넘으면 이전 파일 하나만 남기고 새로 쓴다.
const MAX_BYTES = 1024 * 1024;

export const LOG_DIR = join(app.getPath('userData'), 'logs');
const CURRENT = join(LOG_DIR, 'dashboard.log');
const PREVIOUS = join(LOG_DIR, 'dashboard.old.log');

function rotate() {
  if (existsSync(CURRENT) && statSync(CURRENT).size > MAX_BYTES) renameSync(CURRENT, PREVIOUS);
}

const stamp = () => new Date().toLocaleString('sv-SE').replace(' ', 'T');

// 여러 줄인 내용(명령의 stderr 등)은 들여 써서 한 항목으로 보이게 한다.
export function log(scope, message) {
  const text = String(message).trimEnd().replaceAll(/\r?\n/g, '\n    ');
  try {
    mkdirSync(LOG_DIR, { recursive: true });
    rotate();
    appendFileSync(CURRENT, `${stamp()} [${scope}] ${text}\n`);
  } catch {
    // 기록을 못 남겨도 대시보드는 그대로 동작해야 한다.
  }
}

// exec 의 오류 message 에는 명령과 stderr 가 이미 들어 있어서 stdout 만 덧붙인다.
export function errorText(err) {
  return [err?.message ?? String(err), err?.stdout?.trim()].filter(Boolean).join('\n');
}

// 오류 리포트에 붙일 최근 기록. 이전 파일까지 이어 붙여 끝에서 lines 줄만 돌려준다.
export function recentLog(lines) {
  const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
  return `${read(PREVIOUS)}${read(CURRENT)}`.split('\n').filter(Boolean).slice(-lines).join('\n');
}
