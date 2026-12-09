import metadata from '../assets/soup/apartment-layered-v1/metadata.json';
import { evidenceTarget, type HospitalTarget } from './hospital';
import type { NavigationMap, Point } from './hospital-navigation';
import { floorProjection45 } from './floor-projection';

export const APARTMENT_REVISION = metadata.version;
export const APARTMENT_WIDTH = metadata.canvas.width;
export const APARTMENT_HEIGHT = metadata.canvas.height;

export const APARTMENT_PROJECTION = floorProjection45({ x: 504, y: 1077 });
const { unproject } = APARTMENT_PROJECTION;
const at = (x: number, y: number): Point => unproject({ x, y });

export const APARTMENT_SPAWN = at(455, 948);
export const APARTMENT_NPCS = { chen: at(735, 809) };

export const APARTMENT_MAP: NavigationMap = {
  walk: [at(84, 788), at(956, 287), at(1337, 525), at(504, 1077)],
  obstacles: metadata.layers.filter((layer) => layer.collisionPolygon.length > 0)
    .map((layer) => layer.collisionPolygon.map(unproject)),
  circles: Object.values(APARTMENT_NPCS).map((point) => ({ ...point, radius: 24 })),
  radius: 19,
  cellSize: 15,
};

const exit = at(365, 953);
const phoneApproach = at(1122, 492);
export const APARTMENT_PHONE = { x: 1210, y: 356 };

export const APARTMENT_TARGETS: HospitalTarget[] = [
  evidenceTarget('D1', '抽屉里的寿险保单', at(763, 750),
    { x: 627, y: 641, w: 96, h: 61 }, { x: 675, y: 671 }),
  evidenceTarget('D3', '卖房凭证', at(573, 693),
    { x: 477, y: 448, w: 95, h: 108 }, { x: 524, y: 501 }),
  evidenceTarget('D7', '保险金捐赠协议书', at(676, 918),
    { x: 550, y: 829, w: 110, h: 69 }, { x: 605, y: 865 }),
  { type: 'evidence', id: 'D10', label: '手机 · 被删的语音记录',
    point: phoneApproach, approaches: [phoneApproach, at(1139, 505)], range: 67,
    hit: { x: 1170, y: 325, w: 83, h: 66 }, marker: APARTMENT_PHONE },
  { type: 'exit', id: 'street', label: '返回街区',
    point: exit, approaches: [exit], range: 65,
    hit: { x: 306, y: 824, w: 96, h: 198 }, marker: { x: 356, y: 910 } },
];
