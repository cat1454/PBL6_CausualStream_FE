import { expect, it } from 'vitest';
import { contains, nearestImage, overlaps, windowAt } from './evidenceTime';

it('keeps ongoing actions across buckets and excludes the end boundary', () => {
  const action = { start_ms: 890000, end_ms: 930000 };
  expect(overlaps(action, 900000, 1800000)).toBe(true);
  expect(contains(action, 900000)).toBe(true);
  expect(contains(action, 930000)).toBe(false);
  expect(contains({ start_ms: 1000, end_ms: 1000 }, 1000)).toBe(true);
});

it('never borrows an image from another window for a time lookup', () => {
  const scope = windowAt(110000);
  const images = [60000, 104999, 105000, 108000, 120000].map(timestamp_ms => ({ timestamp_ms }));
  const local = images.filter(image => contains(scope, image.timestamp_ms));
  expect(local.map(image => image.timestamp_ms)).toEqual([105000, 108000]);
  expect(nearestImage(local, 110000)?.timestamp_ms).toBe(108000);
  expect(nearestImage(images.slice(0, 1).filter(image => contains(scope, image.timestamp_ms)), 110000)).toBeUndefined();
});
