import metadata from '../assets/soup/ward-layered-v1/metadata.json';
import { evidenceTarget, hospitalUnproject, type HospitalTarget } from './hospital';
import type { NavigationMap } from './hospital-navigation';

export const WARD_WIDTH = metadata.canvas.width;
export const WARD_HEIGHT = metadata.canvas.height;

const at = (x: number, y: number) => hospitalUnproject({ x, y });

export const WARD_SPAWN = at(1250, 650);

export const WARD_MAP: NavigationMap = {
  walk: [at(171, 593), at(578, 331), at(1476, 661), at(1486, 675),
    at(1340, 777), at(1251, 743), at(1070, 895), at(765, 790),
    at(677, 852), at(519, 798), at(552, 765)],
  obstacles: metadata.layers.filter((layer) => layer.collisionPolygon.length > 0)
    .map((layer) => layer.collisionPolygon.map(hospitalUnproject)),
  circles: [],
  radius: 20,
  cellSize: 18,
};

const deathReport = at(482, 474);
const surveillanceConsole = at(1155, 598);
const lobbyDoor = at(1352, 641);

export const WARD_TARGETS: HospitalTarget[] = [
  evidenceTarget('D2', '银行汇款记录', at(1016, 548),
    { x: 940, y: 280, w: 150, h: 218 }, { x: 1013, y: 397 }),
  { type: 'evidence', id: 'D8', label: '死亡判定书',
    point: deathReport, approaches: [deathReport], range: 74,
    hit: { x: 402, y: 325, w: 137, h: 114 }, marker: { x: 474, y: 399 } },
  { type: 'evidence', id: 'D9', label: '病房监控录像',
    point: surveillanceConsole, approaches: [surveillanceConsole], range: 76,
    hit: { x: 1110, y: 421, w: 151, h: 126 }, marker: { x: 1183, y: 464 } },
  evidenceTarget('D6', '风险确认书 ×7', at(655, 602),
    { x: 572, y: 467, w: 150, h: 84 }, { x: 650, y: 510 }),
  { type: 'exit', id: 'hospital', label: '返回医院大厅',
    point: lobbyDoor, approaches: [lobbyDoor], range: 71,
    hit: { x: 1304, y: 313, w: 126, h: 318 }, marker: { x: 1359, y: 555 } },
];
