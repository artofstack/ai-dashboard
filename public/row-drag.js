// 표의 행(tr[data-id])을 위아래로 끌어 순서를 바꾼다.
// 누른 채 6px 넘게 움직이면 끌기로 보고, 그보다 짧으면 평소처럼 클릭이다.
// 끄는 동안 행을 다시 그리면 손에서 놓친다. 그리는 쪽은 active() 가 참이면 미루고 onEnd 에서 다시 그린다.
const START_DISTANCE = 6;

// onDrop(id, to): 놓은 자리. to 는 옮긴 뒤 목록에서의 번호다.
export function enableRowDrag(body, { onDrop, onEnd }) {
  let press = null;
  let drag = null;
  let swallowClick = false;

  // 끄는 중에 화면을 굴려도 맞도록 표 위쪽을 기준으로 잰다.
  const yOf = event => event.clientY - body.getBoundingClientRect().top;

  function begin() {
    const rows = [...body.rows];
    const from = rows.findIndex(row => row.dataset.id === press.id);
    if (from < 0 || rows.length < 2) return;
    const top = body.getBoundingClientRect().top;
    const boxes = rows.map(row => {
      const box = row.getBoundingClientRect();
      return { top: box.top - top, bottom: box.bottom - top, middle: box.top - top + box.height / 2, height: box.height };
    });
    drag = { id: press.id, rows, boxes, from, to: from };
    rows[from].setPointerCapture(press.pointer);
    rows[from].classList.add('is-dragging');
    body.classList.add('is-sorting');
  }

  function follow(y) {
    const { rows, boxes, from } = drag;
    const own = boxes[from];
    const dy = Math.max(-own.top, Math.min(boxes.at(-1).bottom - own.bottom, y - press.y));
    // 끄는 행의 가장자리가 다른 행의 가운데를 넘으면 자리를 바꾼다.
    const below = boxes.filter((box, i) => i > from && box.middle < own.bottom + dy).length;
    const above = boxes.filter((box, i) => i < from && box.middle > own.top + dy).length;
    const to = drag.to = from + below - above;
    rows.forEach((row, i) => {
      const shift = i === from ? dy : i > from && i <= to ? -own.height : i < from && i >= to ? own.height : 0;
      row.style.transform = shift ? `translateY(${shift}px)` : '';
    });
  }

  async function end(event) {
    if (event.pointerId !== press?.pointer) return;
    press = null;
    if (!drag) return;
    swallowClick = true;
    setTimeout(() => { swallowClick = false; });
    const { id, from, to } = drag;
    try {
      if (event.type === 'pointerup' && to !== from) await onDrop(id, to);
    } finally {
      drag = null;
      body.classList.remove('is-sorting');
      onEnd();
    }
  }

  body.addEventListener('pointerdown', event => {
    const row = event.target.closest('tr[data-id]');
    if (!row || drag || event.button !== 0 || event.target.closest('[data-pin]')) return;
    press = { id: row.dataset.id, pointer: event.pointerId, x: event.clientX, clientY: event.clientY, y: yOf(event) };
  });
  body.addEventListener('pointermove', event => {
    if (event.pointerId !== press?.pointer) return;
    if (!drag && Math.hypot(event.clientX - press.x, event.clientY - press.clientY) >= START_DISTANCE) begin();
    if (drag) follow(yOf(event));
  });
  body.addEventListener('pointerup', end);
  body.addEventListener('pointercancel', end);
  // 끌고 나서 오는 클릭이 행을 고르지 않게 한다.
  body.addEventListener('click', event => { if (swallowClick) event.stopPropagation(); }, true);

  return { active: () => drag !== null };
}
