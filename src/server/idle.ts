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

/**
 * Call `go` once nothing is running and nothing was a moment before either. What has just
 * finished (a review that reached GitHub) still has its answer to send to the page, and
 * `go` is usually the end of the process.
 */
export function whenSettled(
  isBusy: () => boolean,
  go: () => void,
  later: (fn: () => void) => unknown = (fn) => setTimeout(fn, 100),
): void {
  const lookAgain = () => {
    if (isBusy()) {
      whenSettled(isBusy, go, later);
    } else {
      go();
    }
  };
  whenIdle(isBusy, () => later(lookAgain), later);
}
