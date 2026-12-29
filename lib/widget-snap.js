// 위젯이 작업 영역 가장자리 가까이 오면 가장자리에서 SNAP_INSET 만큼 띄운 자리에 붙인다.
// 그 자리에서 SNAP_GAP 안쪽이면 붙고, 가장자리를 넘어가 옆 모니터에 걸쳐도 안으로 들인다.
// 작업 영역은 작업 표시줄을 뺀 영역이라 위젯이 작업 표시줄을 가리지 않는다.
export const SNAP_INSET = 12;
export const SNAP_GAP = 48;

// 한 축에서 위젯이 놓일 수 있는 범위. 영역이 위젯보다 좁으면 시작 쪽에 둔다.
export function edgeRange(size, start, length, inset = SNAP_INSET) {
  const low = start + inset;
  return { low, high: Math.max(low, start + length - size - inset) };
}

function snapAxis(position, size, start, length, gap) {
  const { low, high } = edgeRange(size, start, length);
  if (position <= low + gap) return low;
  if (position >= high - gap) return high;
  return position;
}

export function snapToEdges(bounds, area, gap = SNAP_GAP) {
  return {
    ...bounds,
    x: snapAxis(bounds.x, bounds.width, area.x, area.width, gap),
    y: snapAxis(bounds.y, bounds.height, area.y, area.height, gap),
  };
}
