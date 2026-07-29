import { Vector3 } from "@babylonjs/core/Maths/math.vector";

/** Catmull-Rom point on a polyline of control points (open curve). */
export function catmullRom(points: Vector3[], t: number): Vector3 {
  if (points.length === 0) return Vector3.Zero();
  if (points.length === 1) return points[0].clone();
  if (points.length === 2) {
    return Vector3.Lerp(points[0], points[1], clamp01(t));
  }

  const n = points.length - 1;
  const u = clamp01(t) * n;
  const i = Math.min(Math.floor(u), n - 1);
  const local = u - i;

  const p0 = points[Math.max(i - 1, 0)];
  const p1 = points[i];
  const p2 = points[Math.min(i + 1, points.length - 1)];
  const p3 = points[Math.min(i + 2, points.length - 1)];

  const t2 = local * local;
  const t3 = t2 * local;

  return new Vector3(
    0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * local +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * local +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
    0.5 *
      (2 * p1.z +
        (-p0.z + p2.z) * local +
        (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
        (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
  );
}

export function polylineLength(points: Vector3[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Vector3.Distance(points[i - 1], points[i]);
  }
  return len;
}

/** Snappy ease: calm near 0, punch into the lock. */
export function snappyProgress(u: number): number {
  const t = clamp01(u);
  // ease-out cubic with a slight over-commit feel capped at 1
  return 1 - Math.pow(1 - t, 2.4);
}

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/** Headless feel checks (Inkfall physics-test pattern). */
export function runFeelSelfTest(): string[] {
  const errors: string[] = [];
  const pts = [
    new Vector3(0, 0, 0),
    new Vector3(2, 0, 0),
    new Vector3(4, 0, 2),
    new Vector3(6, 0, 2),
  ];
  const mid = catmullRom(pts, 0.5);
  if (!Number.isFinite(mid.x)) errors.push("catmullRom non-finite");
  if (polylineLength(pts) < 6) errors.push("polylineLength too small");
  if (snappyProgress(0) !== 0) errors.push("snappyProgress(0) must be 0");
  if (snappyProgress(1) !== 1) errors.push("snappyProgress(1) must be 1");
  if (snappyProgress(0.5) <= 0.5) errors.push("snappyProgress should front-load");
  return errors;
}
