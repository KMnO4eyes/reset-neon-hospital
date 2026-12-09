import type { Point } from './hospital-navigation';

// Parallel camera axes at 45° azimuth and 45° elevation.
export function floorProjection45(origin: Point) {
  const horizontal = Math.SQRT1_2;
  return {
    project(p: Point): Point {
      return { x: origin.x + (p.x - p.y) * horizontal, y: origin.y + (p.x + p.y) / 2 };
    },
    unproject(p: Point): Point {
      const dx = (p.x - origin.x) / horizontal;
      const dy = 2 * (p.y - origin.y);
      return { x: (dy + dx) / 2, y: (dy - dx) / 2 };
    },
  };
}
