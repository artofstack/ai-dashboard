// 위젯을 접었을 때 보여 줄 대표 계정. 대시보드에서 정하고 위젯이 읽는다.
// 두 창은 같은 앱 저장소(localStorage)를 써서, 한쪽에서 바꾸면 다른 쪽에 storage 이벤트가 온다.
const KEY = 'quota-widget-pins';
export const PIN_LIMIT = 3;

export function readPins() {
  try {
    const ids = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(ids) ? ids.filter(id => typeof id === 'string').slice(0, PIN_LIMIT) : [];
  } catch {
    return [];
  }
}

export function writePins(ids) {
  try { localStorage.setItem(KEY, JSON.stringify(ids.slice(0, PIN_LIMIT))); } catch { /* 이번 실행 동안만 유지된다. */ }
}

export function onPinsChanged(callback) {
  addEventListener('storage', event => { if (event.key === KEY) callback(readPins()); });
}
