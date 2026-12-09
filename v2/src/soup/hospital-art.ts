import base from '../assets/soup/hospital-layered-v1/base.webp';
import entranceDoor from '../assets/soup/hospital-layered-v1/entrance-door.webp';
import extraVending from '../assets/soup/hospital-layered-v1/extra-vending.webp';
import plantLeft from '../assets/soup/hospital-layered-v1/plant-left.webp';
import reception from '../assets/soup/hospital-layered-v1/reception.webp';
import record from '../assets/soup/hospital-layered-v1/record.webp';
import table from '../assets/soup/hospital-layered-v1/table.webp';
import vendingRight from '../assets/soup/hospital-layered-v1/vending-right.webp';
import waitingSeats from '../assets/soup/hospital-layered-v1/waiting-seats.webp';
import metadata from '../assets/soup/hospital-layered-v1/metadata.json';
import wardBase from '../assets/soup/ward-layered-v1/base.webp';
import wardMetadata from '../assets/soup/ward-layered-v1/metadata.json';
import apartmentBase from '../assets/soup/apartment-layered-v1/base.webp';
import apartmentMetadata from '../assets/soup/apartment-layered-v1/metadata.json';
import migrationBase from '../assets/soup/migration-layered-v1/base.webp';
import migrationMetadata from '../assets/soup/migration-layered-v1/metadata.json';
import { HOSPITAL_VISITOR_LOG } from './hospital';
import type { Point } from './hospital-navigation';
import type { LayeredIndoorArea } from './model';

const sources: Record<string, string> = {
  reception,
  'waiting-seats': waitingSeats,
  'plant-left': plantLeft,
  'vending-right': vendingRight,
  'entrance-door': entranceDoor,
  'extra-vending': extraVending,
  table,
  record,
};

interface IndoorArtLayer {
  src: string;
  rect: { x: number; y: number; w: number; h: number };
  anchor: Point;
  sortLine?: readonly [Point, Point, Point];
  requiresAccess?: 'D8';
}

export const HOSPITAL_BASE = base;

// 底图的原始像素轮廓。分层家具和墙体仍各自绘制。
export const INDOOR_BASE_OUTLINES: Record<LayeredIndoorArea, string> = {
  hospital: 'M84 413 L348 232 L349 216 L359 209 L355 151 L616 0 H725 '
    + 'L1075 140 L1124 100 L1150 113 L1208 52 L1607 205 L1700 411 '
    + 'L1685 753 L1660 760 L1646 749 L1614 768 L1610 711 L1547 794 '
    + 'L1447 747 L1373 899 L1230 839 L1026 1015 L701 829 L587 922 '
    + 'L546 895 L468 938 L303 833 L384 781 L384 761 L114 637 Z',
  ward: 'M135 242 L562 15 L1427 253 L1520 372 V688 L1347 821 L1255 790 L1075 938 '
    + 'L768 835 L676 899 L515 833 V787 L135 626 Z',
  apartment: 'M68 806 L958 285 L1354 538 L504 1100 Z',
  migration: 'M77 690 L786 225 L1314 566 L615 1064 Z',
};

export const HOSPITAL_LAYERS: IndoorArtLayer[] = metadata.layers.filter(({ id }) => id !== 'terminal').map((layer) => {
  const src = sources[layer.id];
  if (!src) throw new Error(`Missing hospital image for ${layer.id}`);
  if (layer.id === 'reception') {
    // The front edge is the depth of each slice, including the short right return.
    return { src, rect: layer.rect, anchor: layer.footAnchor,
      sortLine: [{ x: 658, y: 327 }, { x: 1000, y: 472 }, { x: 1070, y: 412 }] };
  }
  if (layer.id === 'record') {
    const { x, y } = HOSPITAL_VISITOR_LOG;
    return { src, rect: { ...layer.rect, x: x - layer.rect.w / 2, y: y - layer.rect.h / 2 },
      anchor: { x, y: 426 } };
  }
  return { src, rect: layer.rect, anchor: layer.footAnchor };
});

const wardTextures = import.meta.glob<string>('../assets/soup/ward-layered-v1/*.webp', {
  eager: true, import: 'default', query: '?url',
});

export const WARD_BASE = wardBase;

export const WARD_LAYERS: IndoorArtLayer[] = wardMetadata.layers.filter(({ id }) => id !== 'visitor-log').map((layer) => {
  const src = wardTextures[`../assets/soup/ward-layered-v1/${layer.file}`];
  if (!src) throw new Error(`Missing ward image for ${layer.id}`);
  return { src, rect: layer.rect, anchor: layer.footAnchor, requiresAccess: layer.id === 'death-report' ? 'D8' : undefined };
});

const apartmentTextures = import.meta.glob<string>('../assets/soup/apartment-layered-v1/*.webp', {
  eager: true, import: 'default', query: '?url',
});

export const APARTMENT_BASE = apartmentBase;

export const APARTMENT_LAYERS: IndoorArtLayer[] = apartmentMetadata.layers.filter(({ id }) => id !== 'terminal').map((layer) => {
  const src = apartmentTextures[`../assets/soup/apartment-layered-v1/${layer.file}`];
  if (!src) throw new Error(`Missing apartment image for ${layer.id}`);
  const line = layer.sortLine;
  return { src, rect: layer.rect, anchor: layer.footAnchor,
    sortLine: line ? [line[0], line[1], line[2]] : undefined };
});

const migrationTextures = import.meta.glob<string>('../assets/soup/migration-layered-v1/*.webp', {
  eager: true, import: 'default', query: '?url',
});

export const MIGRATION_BASE = migrationBase;
export const MIGRATION_LAYERS: IndoorArtLayer[] = migrationMetadata.layers.map((layer) => {
  const src = migrationTextures[`../assets/soup/migration-layered-v1/${layer.file}`];
  if (!src) throw new Error(`Missing migration laboratory image for ${layer.id}`);
  const line = layer.sortLine;
  return { src, rect: layer.rect, anchor: layer.footAnchor,
    sortLine: line ? [line[0], line[1], line[2]] : undefined };
});
