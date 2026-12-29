import test from 'node:test';
import assert from 'node:assert/strict';
import { edgeRange, snapToEdges } from '../lib/widget-snap.js';

// 1920×1032 작업 영역(아래 48px 은 작업 표시줄), 위젯 260×120.
// 붙는 자리는 가장자리에서 12px 안쪽: 왼쪽 12, 오른쪽 1648, 위 12, 아래 900.
const area = { x: 0, y: 0, width: 1920, height: 1032 };
const at = (x, y) => snapToEdges({ x, y, width: 260, height: 120 }, area);

test('가장자리 가까이 오면 12px 띄운 자리에 붙는다', () => {
  assert.deepEqual(at(40, 500), { x: 12, y: 500, width: 260, height: 120 });
  assert.equal(at(1920 - 260 - 48, 500).x, 1648);
  assert.equal(at(800, 1032 - 120 - 30).y, 900);
});

test('가장자리에 딱 붙여 놓아도 12px 띄운다', () => {
  assert.deepEqual(at(1660, 912), { x: 1648, y: 900, width: 260, height: 120 });
  assert.deepEqual(at(0, 0), { x: 12, y: 12, width: 260, height: 120 });
});

test('실제로 모서리에 놓았던 자리(오른쪽 38px, 아래 35px 떨어짐)에서 모서리에 붙는다', () => {
  assert.deepEqual(snapToEdges({ x: 1586, y: 806, width: 296, height: 191 }, area), { x: 1612, y: 829, width: 296, height: 191 });
});

test('가장자리를 넘어 옆 모니터에 걸치면 넘어간 만큼과 상관없이 안으로 들인다', () => {
  assert.equal(at(-8, 500).x, 12);
  assert.equal(at(1660 + 90, 500).x, 1648);
  assert.equal(at(500, 1032 - 40).y, 900);
});

test('붙는 자리에서 48px 넘게 떨어지면 그대로 둔다', () => {
  assert.deepEqual(at(400, 300), { x: 400, y: 300, width: 260, height: 120 });
  assert.equal(at(61, 300).x, 61);
  assert.equal(at(1648 - 49, 300).x, 1599);
});

test('두 번째 모니터처럼 원점이 다른 영역도 맞춘다', () => {
  const right = { x: 1920, y: 0, width: 1920, height: 1032 };
  assert.deepEqual(snapToEdges({ x: 1930, y: 10, width: 260, height: 120 }, right), { x: 1932, y: 12, width: 260, height: 120 });
  assert.equal(snapToEdges({ x: 1880, y: 300, width: 260, height: 120 }, right).x, 1932);
});

test('영역이 위젯보다 좁으면 시작 쪽에 둔다', () => {
  assert.deepEqual(edgeRange(500, 0, 400), { low: 12, high: 12 });
});
