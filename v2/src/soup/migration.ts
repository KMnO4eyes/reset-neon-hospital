import metadata from '../assets/soup/migration-layered-v1/metadata.json';
import { evidenceTarget, type HospitalTarget } from './hospital';
import { pointInPolygon, type NavigationMap, type Point } from './hospital-navigation';
import { floorProjection45 } from './floor-projection';

export const MIGRATION_WIDTH = metadata.canvas.width;
export const MIGRATION_HEIGHT = metadata.canvas.height;
export const MIGRATION_PROJECTION = floorProjection45({ x: 615, y: 1037 });

const { project, unproject } = MIGRATION_PROJECTION;
const at = (x: number, y: number): Point => unproject({ x, y });
const screenPoints = (pairs: number[][]): Point[] => pairs.map(([x, y]) => ({ x, y }));

// Physical floor coordinates under the deck. The ramp is the only opening in its sides.
const [left, far, right, front] = screenPoints([[922, 517], [1068, 415], [1259, 536], [1105, 641]]);
const [topLeft, topRight, footRight, footLeft] = screenPoints([[980, 557], [1080, 624], [1041, 644], [937, 574]]);
const platform = [left, far, right, front];
const ramp = [topLeft, topRight, footRight, footLeft];
const lift = 20;
const raised = ({ x, y }: Point): Point => ({ x, y: y - lift });
const upperRamp = [raised(topLeft), raised(topRight), footRight, footLeft];

function edge(a: Point, b: Point): Point[] {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const dx = (b.y - a.y) * 3 / d;
  const dy = (a.x - b.x) * 3 / d;
  return [at(a.x + dx, a.y + dy), at(b.x + dx, b.y + dy),
    at(b.x - dx, b.y - dy), at(a.x - dx, a.y - dy)];
}

export const MIGRATION_SPAWN = at(827, 868);
export const MIGRATION_NPCS = { shao: at(428, 672) };
export const MIGRATION_MAP: NavigationMap = {
  walk: [at(89, 688), at(775, 230), at(1305, 564), at(615, 1037)],
  obstacles: [
    ...metadata.layers.filter((layer) => layer.collisionPolygon.length > 0)
      .map((layer) => layer.collisionPolygon.map(unproject)),
    edge(left, far), edge(far, right), edge(right, front),
    edge(left, topLeft), edge(topRight, front),
    edge(footLeft, topLeft), edge(topRight, footRight),
  ],
  circles: Object.values(MIGRATION_NPCS).map((point) => ({ ...point, radius: 24 })),
  radius: 18,
  cellSize: 14,
};

const incline = (topRight.y - topLeft.y) / (topRight.x - topLeft.x);
const acrossRamp = (p: Point) => p.y - (p.x - footLeft.x) * incline - footLeft.y;
function rampLift(p: Point, top: Point): number {
  return lift * Math.max(0, Math.min(1, acrossRamp(p) / acrossRamp(top)));
}

export function migrationOnPlatform(p: Point): boolean {
  return pointInPolygon(project(p), platform);
}

export function migrationProjectFeet(p: Point): Point {
  const art = project(p);
  if (pointInPolygon(art, platform)) return raised(art);
  if (pointInPolygon(art, ramp)) art.y -= rampLift(art, topLeft);
  return art;
}

export function migrationUnprojectFloor(art: Point): Point {
  const ground = { x: art.x, y: art.y + lift };
  if (pointInPolygon(ground, platform)) return unproject(ground);
  if (pointInPolygon(art, upperRamp)) return at(art.x, art.y + rampLift(art, upperRamp[0]));
  return unproject(art);
}

const exit = at(727, 919);
const terminal = at(1104, 559);

export const MIGRATION_TERMINAL_MARKER = { x: 1121, y: 407 };
export const MIGRATION_TARGETS: HospitalTarget[] = [
  evidenceTarget('D5', '陈启衡的记录本', at(842, 472),
    { x: 694, y: 275, w: 98, h: 132 }, { x: 744, y: 343 }),
  { type: 'exit', id: 'street', label: '返回街区',
    point: exit, approaches: [exit], range: 61,
    hit: { x: 625, y: 799, w: 184, h: 211 }, marker: { x: 738, y: 926 } },
  { type: 'evidence', id: 'E_MIGRATION', label: '角落终端',
    point: terminal, approaches: [terminal, at(1075, 554)], range: 63,
    hit: { x: 1066, y: 354, w: 138, h: 165 }, marker: MIGRATION_TERMINAL_MARKER },
];
