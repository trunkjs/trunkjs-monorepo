/** Delay the DOM change until the optional CSS leave animation has finished. */
export function animate(
  elements: Element[], phase: 'enter' | 'leave', name: string | null, done: () => void,
): () => void {
  if (name === null || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    done();
    return () => {};
  }
  const clean = () => {
    for (const element of elements) {
      element.removeAttribute('data-tj-transition');
      element.removeAttribute('data-tj-transition-phase');
    }
  };
  for (const element of elements) {
    element.setAttribute('data-tj-transition', name || 'fade');
    element.setAttribute('data-tj-transition-phase', phase);
  }
  const milliseconds = (value: string) => value.split(',').map(part => {
    const n = parseFloat(part);
    return Number.isFinite(n) ? n * (part.trim().endsWith('ms') ? 1 : 1000) : 0;
  });
  const duration = Math.max(0, ...elements.map(element => {
    const css = getComputedStyle(element);
    return Math.max(...milliseconds(css.animationDuration), ...milliseconds(css.transitionDuration))
      + Math.max(...milliseconds(css.animationDelay), ...milliseconds(css.transitionDelay), 0);
  }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const finish = () => { clean(); done(); };
  if (duration > 0) timer = setTimeout(finish, duration + 32);
  else finish();
  return () => { clearTimeout(timer); clean(); };
}
