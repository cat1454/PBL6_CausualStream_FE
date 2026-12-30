export type Interval = { start_ms: number; end_ms: number };

export function contains(interval: Interval, ms: number) {
  return interval.start_ms <= ms && ms < Math.max(interval.end_ms, interval.start_ms + 1);
}

export function overlaps(action: Interval, start: number, end: number) {
  return action.start_ms < end && Math.max(action.end_ms, action.start_ms + 1) > start;
}

export function windowAt(ms: number): Interval {
  const start = Math.floor(ms / 15000) * 15000;
  return { start_ms: start, end_ms: start + 15000 };
}

export function nearestImage<T extends { timestamp_ms: number }>(images: T[], focus: number) {
  return images.reduce<T | undefined>((best, image) => {
    if (!best || Math.abs(image.timestamp_ms - focus) < Math.abs(best.timestamp_ms - focus)) return image;
    return best;
  }, undefined);
}
