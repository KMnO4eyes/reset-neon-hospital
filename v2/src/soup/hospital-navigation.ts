export interface Point {
  x: number;
  y: number;
}

export interface Circle extends Point {
  radius: number;
}

export interface NavigationMap {
  walk: Point[];
  obstacles: Point[][];
  circles: Circle[];
  radius: number;
  cellSize: number;
}

const EPSILON = 1e-9;

function finitePoint(p: Point): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y);
}

function distanceSquared(a: Point, b: Point): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

function closestOnEdge(p: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
    ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared,
  ));
  return { x: a.x + dx * t, y: a.y + dy * t };
}

function edgeDistance(p: Point, a: Point, b: Point): number {
  return Math.sqrt(distanceSquared(p, closestOnEdge(p, a, b)));
}

// Polygon boundaries count as inside; foot clearance is checked separately.
export function pointInPolygon(p: Point, polygon: Point[]): boolean {
  if (!finitePoint(p) || polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j];
    const b = polygon[i];
    if (!finitePoint(a) || !finitePoint(b)) return false;
    if (edgeDistance(p, a, b) <= EPSILON) return true;
    if ((a.y > p.y) !== (b.y > p.y)
      && p.x < a.x + (p.y - a.y) * (b.x - a.x) / (b.y - a.y)) {
      inside = !inside;
    }
  }
  return inside;
}

function polygonClearance(p: Point, polygon: Point[], radius: number): boolean {
  for (let i = 0; i < polygon.length; i++) {
    if (edgeDistance(p, polygon[i], polygon[(i + 1) % polygon.length]) + EPSILON < radius) return false;
  }
  return true;
}

export function isFree(p: Point, map: NavigationMap): boolean {
  if (!finitePoint(p) || !Number.isFinite(map.radius) || map.radius < 0
    || !pointInPolygon(p, map.walk) || !polygonClearance(p, map.walk, map.radius)) return false;
  for (const obstacle of map.obstacles) {
    if (pointInPolygon(p, obstacle) || !polygonClearance(p, obstacle, map.radius)) return false;
  }
  for (const circle of map.circles) {
    if (!finitePoint(circle) || !Number.isFinite(circle.radius) || circle.radius < 0
      || Math.sqrt(distanceSquared(p, circle)) + EPSILON < map.radius + circle.radius) return false;
  }
  return true;
}

function cross(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function edgesCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const abC = cross(a, b, c);
  const abD = cross(a, b, d);
  const cdA = cross(c, d, a);
  const cdB = cross(c, d, b);
  return ((abC > 0 && abD < 0) || (abC < 0 && abD > 0))
    && ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0));
}

function segmentEdgeDistance(a: Point, b: Point, c: Point, d: Point): number {
  if (edgesCross(a, b, c, d)) return 0;
  return Math.min(edgeDistance(a, c, d), edgeDistance(b, c, d),
    edgeDistance(c, a, b), edgeDistance(d, a, b));
}

function sampleStep(map: NavigationMap): number {
  return map.radius > 0 ? map.radius / 3
    : Number.isFinite(map.cellSize) && map.cellSize > 0 ? map.cellSize / 3 : 1;
}

export function segmentFree(a: Point, b: Point, map: NavigationMap): boolean {
  if (!isFree(a, map) || !isFree(b, map)) return false;
  const length = Math.sqrt(distanceSquared(a, b));
  if (length === 0) return true;
  const count = Math.max(1, Math.ceil(length / sampleStep(map)));
  for (let i = 1; i < count; i++) {
    const t = i / count;
    if (!isFree({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, map)) return false;
  }
  // Exact swept clearance supplements samples at thin walls and grazing corners.
  for (const polygon of [map.walk, ...map.obstacles]) {
    for (let i = 0; i < polygon.length; i++) {
      const c = polygon[i];
      const d = polygon[(i + 1) % polygon.length];
      const clearance = segmentEdgeDistance(a, b, c, d);
      if (clearance + EPSILON < map.radius) return false;
      if (map.radius === 0 && (edgesCross(a, b, c, d)
        || (polygon !== map.walk && clearance <= EPSILON))) return false;
    }
  }
  for (const circle of map.circles) {
    if (edgeDistance(circle, a, b) + EPSILON < map.radius + circle.radius) return false;
  }
  return true;
}

interface Grid {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  size: number;
  columns: number;
  rows: number;
}

function floorGrid(map: NavigationMap, finer = false): Grid | null {
  if (map.walk.length < 3 || map.walk.some((p) => !finitePoint(p))
    || !Number.isFinite(map.radius) || map.radius < 0) return null;
  const minX = Math.min(...map.walk.map((p) => p.x));
  const minY = Math.min(...map.walk.map((p) => p.y));
  const maxX = Math.max(...map.walk.map((p) => p.x));
  const maxY = Math.max(...map.walk.map((p) => p.y));
  const requested = Number.isFinite(map.cellSize) && map.cellSize > 0 ? map.cellSize : map.radius || 1;
  const size = map.radius > 0 ? Math.min(requested, map.radius / (finer ? 2 : 1)) : requested;
  const columns = Math.ceil((maxX - minX) / size) + 1;
  const rows = Math.ceil((maxY - minY) / size) + 1;
  if (!Number.isSafeInteger(columns * rows) || maxX <= minX || maxY <= minY) return null;
  return { minX, minY, maxX, maxY, size, columns, rows };
}

function gridPoint(grid: Grid, column: number, row: number): Point {
  return { x: Math.min(grid.maxX, grid.minX + column * grid.size),
    y: Math.min(grid.maxY, grid.minY + row * grid.size) };
}

export function nearestFree(point: Point, map: NavigationMap): Point | null {
  if (!finitePoint(point)) return null;
  if (isFree(point, map)) return { ...point };
  const grid = floorGrid(map, true);
  if (!grid) return null;
  let best: Point | null = null;
  let bestDistance = Infinity;
  // Search only the floor bounding box, including its non-integral/negative bounds.
  for (let row = 0; row < grid.rows; row++) {
    for (let column = 0; column < grid.columns; column++) {
      const candidate = gridPoint(grid, column, row);
      const distance = distanceSquared(point, candidate);
      if (distance < bestDistance && isFree(candidate, map)) {
        best = candidate;
        bestDistance = distance;
      }
    }
  }
  return best;
}

function safeAdvance(from: Point, delta: Point, map: NavigationMap): Point {
  const target = { x: from.x + delta.x, y: from.y + delta.y };
  if (segmentFree(from, target, map)) return target;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 12; i++) {
    const t = (low + high) / 2;
    const candidate = { x: from.x + delta.x * t, y: from.y + delta.y * t };
    if (segmentFree(from, candidate, map)) low = t;
    else high = t;
  }
  return { x: from.x + delta.x * low, y: from.y + delta.y * low };
}

function closestTangent(p: Point, map: NavigationMap): Point | null {
  let clearance = Infinity;
  let tangent: Point | null = null;
  for (const polygon of [map.walk, ...map.obstacles]) {
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i];
      const b = polygon[(i + 1) % polygon.length];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const distance = edgeDistance(p, a, b) - map.radius;
      if (length > 0 && distance < clearance) {
        clearance = distance;
        tangent = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
      }
    }
  }
  for (const circle of map.circles) {
    const dx = p.x - circle.x;
    const dy = p.y - circle.y;
    const length = Math.hypot(dx, dy);
    const distance = length - map.radius - circle.radius;
    if (length > 0 && distance < clearance) {
      clearance = distance;
      tangent = { x: -dy / length, y: dx / length };
    }
  }
  return tangent;
}

export function moveWithCollision(from: Point, delta: Point, map: NavigationMap): Point {
  const start = isFree(from, map) ? { ...from } : nearestFree(from, map);
  // A Point return value cannot represent a floor with no free position.
  if (!start) throw new RangeError('Hospital navigation map has no free position.');
  let current: Point = start;
  if (!finitePoint(delta)) return current;
  const length = Math.hypot(delta.x, delta.y);
  if (length === 0) return current;
  const count = Math.max(1, Math.ceil(length / sampleStep(map)));
  const step = { x: delta.x / count, y: delta.y / count };
  for (let i = 0; i < count; i++) {
    const target = { x: current.x + step.x, y: current.y + step.y };
    if (segmentFree(current, target, map)) {
      current = target;
      continue;
    }
    const contact = safeAdvance(current, step, map);
    const remaining = { x: target.x - contact.x, y: target.y - contact.y };
    const xFirst = safeAdvance(safeAdvance(contact, { x: remaining.x, y: 0 }, map),
      { x: 0, y: remaining.y }, map);
    const yFirst = safeAdvance(safeAdvance(contact, { x: 0, y: remaining.y }, map),
      { x: remaining.x, y: 0 }, map);
    const candidates = [contact, xFirst, yFirst];
    const tangent = closestTangent(contact, map);
    if (tangent) {
      const amount = remaining.x * tangent.x + remaining.y * tangent.y;
      candidates.push(safeAdvance(contact, { x: tangent.x * amount, y: tangent.y * amount }, map));
    }
    let best = contact;
    for (const candidate of candidates) {
      if (isFree(candidate, map) && distanceSquared(candidate, target) < distanceSquared(best, target)) best = candidate;
    }
    if (distanceSquared(current, best) <= EPSILON * EPSILON) break;
    current = best;
  }
  return current;
}

interface HeapEntry {
  id: number;
  cost: number;
  priority: number;
}

class MinHeap {
  private entries: HeapEntry[] = [];

  push(entry: HeapEntry): void {
    let i = this.entries.length;
    this.entries.push(entry);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.entries[parent].priority <= entry.priority) break;
      this.entries[i] = this.entries[parent];
      i = parent;
    }
    this.entries[i] = entry;
  }

  pop(): HeapEntry | undefined {
    const first = this.entries[0];
    const last = this.entries.pop();
    if (!last || this.entries.length === 0) return first;
    let i = 0;
    while (i * 2 + 1 < this.entries.length) {
      let child = i * 2 + 1;
      if (child + 1 < this.entries.length
        && this.entries[child + 1].priority < this.entries[child].priority) child++;
      if (last.priority <= this.entries[child].priority) break;
      this.entries[i] = this.entries[child];
      i = child;
    }
    this.entries[i] = last;
    return first;
  }
}

function enclosingIndices(value: number, min: number, size: number, count: number): number[] {
  const lower = Math.max(0, Math.min(count - 1, Math.floor((value - min) / size)));
  if (Math.abs(value - (min + lower * size)) <= EPSILON || lower === count - 1) return [lower];
  return [lower, lower + 1];
}

function smoothPath(path: Point[], map: NavigationMap): Point[] {
  const result = [path[0]];
  let index = 0;
  while (index < path.length - 1) {
    let next = path.length - 1;
    while (next > index + 1 && !segmentFree(path[index], path[next], map)) next--;
    result.push(path[next]);
    index = next;
  }
  return result;
}

export function findHospitalPath(from: Point, to: Point, map: NavigationMap): Point[] {
  if (!isFree(from, map) || !isFree(to, map)) return [];
  if (distanceSquared(from, to) === 0) return [{ ...from }];
  if (segmentFree(from, to, map)) return [{ ...from }, { ...to }];
  const grid = floorGrid(map);
  if (!grid) return [];
  const total = grid.columns * grid.rows;
  const free = new Int8Array(total).fill(-1);
  const costs = new Float64Array(total).fill(Infinity);
  const parents = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const heap = new MinHeap();
  const pointAt = (id: number): Point => gridPoint(grid, id % grid.columns, Math.floor(id / grid.columns));
  const nodeFree = (id: number): boolean => {
    if (free[id] === -1) free[id] = isFree(pointAt(id), map) ? 1 : 0;
    return free[id] === 1;
  };
  const connectors = (p: Point): number[] => {
    const result: number[] = [];
    const columns = enclosingIndices(p.x, grid.minX, grid.size, grid.columns);
    const rows = enclosingIndices(p.y, grid.minY, grid.size, grid.rows);
    for (const row of rows) {
      for (const column of columns) {
        const id = row * grid.columns + column;
        const q = pointAt(id);
        if (!nodeFree(id) || !segmentFree(p, q, map)) continue;
        // Exact endpoints attach only to their enclosing cell, never snap through a corner.
        if (Math.abs(q.x - p.x) > EPSILON && Math.abs(q.y - p.y) > EPSILON
          && (!isFree({ x: q.x, y: p.y }, map) || !isFree({ x: p.x, y: q.y }, map))) continue;
        result.push(id);
      }
    }
    return result;
  };
  const starts = connectors(from);
  const goals = new Set(connectors(to));
  if (starts.length === 0 || goals.size === 0) return [];
  for (const id of starts) {
    const cost = Math.sqrt(distanceSquared(from, pointAt(id)));
    costs[id] = cost;
    heap.push({ id, cost, priority: cost + Math.sqrt(distanceSquared(pointAt(id), to)) });
  }
  let bestGoal = -1;
  let bestCost = Infinity;
  for (let entry = heap.pop(); entry; entry = heap.pop()) {
    if (entry.priority >= bestCost) break;
    const { id } = entry;
    if (closed[id] || entry.cost !== costs[id]) continue;
    closed[id] = 1;
    const p = pointAt(id);
    if (goals.has(id)) {
      const cost = entry.cost + Math.sqrt(distanceSquared(p, to));
      if (cost < bestCost) {
        bestCost = cost;
        bestGoal = id;
      }
      continue;
    }
    const column = id % grid.columns;
    const row = Math.floor(id / grid.columns);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx === 0 && dy === 0) || column + dx < 0 || column + dx >= grid.columns
          || row + dy < 0 || row + dy >= grid.rows) continue;
        const next = (row + dy) * grid.columns + column + dx;
        if (closed[next] || !nodeFree(next)) continue;
        const q = pointAt(next);
        if (dx !== 0 && dy !== 0) {
          const sideX = row * grid.columns + column + dx;
          const sideY = (row + dy) * grid.columns + column;
          if (!nodeFree(sideX) || !nodeFree(sideY)
            || !segmentFree(p, pointAt(sideX), map) || !segmentFree(p, pointAt(sideY), map)
            || !segmentFree(pointAt(sideX), q, map) || !segmentFree(pointAt(sideY), q, map)) continue;
        }
        if (!segmentFree(p, q, map)) continue;
        const cost = entry.cost + Math.sqrt(distanceSquared(p, q));
        if (cost >= costs[next]) continue;
        costs[next] = cost;
        parents[next] = id;
        heap.push({ id: next, cost, priority: cost + Math.sqrt(distanceSquared(q, to)) });
      }
    }
  }
  if (bestGoal === -1) return [];
  const middle: Point[] = [];
  for (let id = bestGoal; id !== -1; id = parents[id]) middle.push(pointAt(id));
  middle.reverse();
  const path: Point[] = [{ ...from }];
  for (const p of middle) {
    if (distanceSquared(path[path.length - 1], p) > EPSILON * EPSILON) path.push(p);
  }
  if (distanceSquared(path[path.length - 1], to) === 0) path[path.length - 1] = { ...to };
  else path.push({ ...to });
  return smoothPath(path, map);
}
