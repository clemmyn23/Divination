/** Call `go` once nothing is running, checking again every so often while something is. */
export function whenIdle(
  isBusy: () => boolean,
  go: () => void,
  later: (fn: () => void) => unknown = (fn) => setTimeout(fn, 100),
): void {
  if (isBusy()) {
    later(() => whenIdle(isBusy, go, later));
  } else {
    go();
  }
}
