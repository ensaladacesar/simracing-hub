export interface Throttle<T> {
  push(value: T): void;
  dispose(): void;
}

/**
 * Emits at most once per `intervalMs`. The first value goes out immediately;
 * values arriving within the interval collapse into the latest one, which is
 * emitted when the interval ends. Nothing is delayed by more than one interval.
 */
export function createThrottle<T>(
  intervalMs: number,
  emit: (value: T) => void,
): Throttle<T> {
  let lastEmit = -Infinity;
  let pending: { value: T } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    timer = undefined;
    if (!pending) return;
    const { value } = pending;
    pending = undefined;
    lastEmit = Date.now();
    emit(value);
  };

  return {
    push(value) {
      const elapsed = Date.now() - lastEmit;
      if (elapsed >= intervalMs && !timer) {
        lastEmit = Date.now();
        emit(value);
        return;
      }
      pending = { value };
      timer ??= setTimeout(flush, Math.max(0, intervalMs - elapsed));
    },
    dispose() {
      clearTimeout(timer);
      timer = undefined;
      pending = undefined;
    },
  };
}
