export function frameScheduler(active: () => boolean, paint: () => void) {
  let pending = 0;
  function refresh() {
    if (!active()) {
      if (pending) cancelAnimationFrame(pending);
      pending = 0;
    } else if (!pending) pending = requestAnimationFrame(draw);
  }
  function draw() {
    pending = 0;
    if (active()) paint();
    refresh();
  }
  return refresh;
}
