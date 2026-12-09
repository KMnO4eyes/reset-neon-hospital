import type { NpcId } from './model';
import { isFree, segmentFree, type NavigationMap, type Point } from './hospital-navigation';
import artMetadata from '../assets/soup/hospital-layered-v1/metadata.json';

export const HOSPITAL_REVISION = 'layered-2d-1';
export const HOSPITAL_WIDTH = artMetadata.canvas.width;
export const HOSPITAL_HEIGHT = artMetadata.canvas.height;
export const HOSPITAL_RADIUS = 20;
const COS_30 = Math.sqrt(3) / 2;

export function hospitalProject(p: Point): Point {
  return { x: 650 + (p.x - p.y) * COS_30, y: 250 + (p.x + p.y) / 2 };
}

export function hospitalUnproject(p: Point): Point {
  const dx = (p.x - 650) / COS_30;
  const dy = (p.y - 250) * 2;
  return { x: (dy + dx) / 2, y: (dy - dx) / 2 };
}

const at = (x: number, y: number): Point => hospitalUnproject({ x, y });
const polygon = (points: number[][]): Point[] => points.map(([x, y]) => at(x, y));

export const HOSPITAL_SPAWN = at(610, 752);
const wardDoor = at(572, 348);
export const HOSPITAL_WARD_RETURN = at(590, 378);
export const HOSPITAL_VISITOR_LOG: Point = { x: 862, y: 326 };
export const HOSPITAL_NPCS: Partial<Record<NpcId, Point>> = {
  lin: at(777, 520),
  wei: at(1212, 523),
};

export const HOSPITAL_MAP: NavigationMap = {
  walk: polygon([
    [143, 627], [400, 451], [651, 247], [1105, 426], [1214, 306],
    [1614, 461], [1624, 702], [1550, 757], [1442, 716],
    [1361, 879], [1231, 817], [1007, 975], [704, 819],
    [576, 899], [391, 781],
  ]),
  obstacles: [
    ...artMetadata.layers.filter(({ id }) => id !== 'terminal').flatMap(({ collisionPolygon, collisionParts }) =>
      (collisionParts ?? (collisionPolygon.length ? [collisionPolygon] : []))
        .map((footprint) => footprint.map(hospitalUnproject))),
    // Fixed wall between the counter and the elevator alcove.
    polygon([[1104, 338], [1144, 293], [1173, 315], [1105, 438]]),
  ],
  circles: Object.values(HOSPITAL_NPCS).map((p) => ({ ...p!, radius: 24 })),
  radius: HOSPITAL_RADIUS,
  cellSize: 18,
};

export interface HospitalTarget {
  type: 'npc' | 'evidence' | 'truth' | 'enter' | 'exit';
  id: string;
  label: string;
  point: Point;
  approaches: Point[];
  range: number;
  hit: { x: number; y: number; w: number; h: number };
  marker: Point;
}

export function evidenceTarget(
  id: string, label: string, approach: Point, hit: HospitalTarget['hit'], marker: Point,
): HospitalTarget {
  return { type: id === 'E_TRUTH' ? 'truth' : 'evidence', id, label, point: approach,
    approaches: [approach], range: 68, hit, marker };
}

const evidence = evidenceTarget;

export const HOSPITAL_TARGETS: HospitalTarget[] = [
  { type: 'exit', id: 'street', label: '正门 · 返回街区', point: at(481, 762),
    approaches: [at(481, 762)], range: 65,
    hit: { x: 374, y: 581, w: 202, h: 305 }, marker: { x: 480, y: 685 } },
  { type: 'enter', id: 'ward', label: '进入病房', point: wardDoor,
    approaches: [wardDoor], range: 68,
    hit: { x: 487, y: 136, w: 111, h: 216 }, marker: { x: 542, y: 224 } },
  evidence('D4', '探视登记表', at(839, 462),
    { x: HOSPITAL_VISITOR_LOG.x - 23, y: HOSPITAL_VISITOR_LOG.y - 19, w: 46, h: 38 }, HOSPITAL_VISITOR_LOG),
  evidence('E_TRUTH', 'F-13 · 顶层电梯', at(1307, 367),
    { x: 1257, y: 150, w: 154, h: 214 }, { x: 1329, y: 249 }),
];

export function hospitalNpcTarget(id: NpcId, label: string, point = HOSPITAL_NPCS[id], project = hospitalProject): HospitalTarget | null {
  if (!point) return null;
  const p = project(point);
  const approaches = Array.from({ length: 16 }, (_, i) => {
    const angle = i * Math.PI / 8;
    return { x: point.x + Math.cos(angle) * 68, y: point.y + Math.sin(angle) * 68 };
  });
  return { type: 'npc', id, label, point, approaches, range: 94,
    hit: { x: p.x - 39, y: p.y - 145, w: 78, h: 152 }, marker: { x: p.x, y: p.y - 146 } };
}

export function hospitalCanInteract(from: Point, target: HospitalTarget, map = HOSPITAL_MAP): boolean {
  if (Math.hypot(from.x - target.point.x, from.y - target.point.y) > target.range) return false;
  if (target.type !== 'npc') return segmentFree(from, target.point, map);
  const d = Math.hypot(from.x - target.point.x, from.y - target.point.y);
  const end = { x: target.point.x + (from.x - target.point.x) / d * 48,
    y: target.point.y + (from.y - target.point.y) / d * 48 };
  return isFree(from, map) && segmentFree(from, end, map);
}

export function hospitalCamera(width: number, height: number, artWidth = HOSPITAL_WIDTH, artHeight = HOSPITAL_HEIGHT): { scale: number; x: number; y: number } {
  const mobile = width <= 760 || window.matchMedia('(pointer: coarse)').matches;
  const landscape = mobile && width > height;
  const top = landscape ? 64 : mobile ? 95 : 108;
  const bottom = landscape ? 92 : mobile ? 168 : 68;
  const availableHeight = Math.max(110, height - top - bottom);
  const scale = Math.min((width - (mobile ? 12 : 32)) / artWidth, availableHeight / artHeight);
  return { scale, x: (width - artWidth * scale) / 2,
    y: top + (availableHeight - artHeight * scale) / 2 };
}
