// A scheduler opportunity only runs frames already requested when it begins.
export function frameClock(window) {
  let next = 0;
  const pending = new Map();
  window.requestAnimationFrame = callback => { pending.set(++next, callback); return next; };
  window.cancelAnimationFrame = id => pending.delete(id);
  return {
    get pending() { return pending.size; },
    tick() {
      const frame = [...pending.keys()];
      for (const id of frame) {
        const callback = pending.get(id);
        pending.delete(id);
        callback?.(0);
      }
    },
  };
}
