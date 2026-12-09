import {
  ADMIN_SPRITES,
  EVIDENCE,
  INDOORS,
  NPC_BY_ID,
  NPCS,
  STREET_NODES,
  STREET_NODE_BY_ID,
  evidenceCollected,
  nodeUnlocked,
  spotInScene,
  truthRoomUnlocked,
  type StreetNodeDef,
} from './content';
import {
  game,
  getCase,
  isLayeredIndoorArea,
  saveGame,
  type AreaId,
  type NodeId,
  type NpcId,
} from './model';

import {
  HOSPITAL_MAP, HOSPITAL_NPCS, HOSPITAL_REVISION,
  HOSPITAL_SPAWN, HOSPITAL_TARGETS, HOSPITAL_WARD_RETURN, hospitalCamera,
  hospitalCanInteract, hospitalNpcTarget, hospitalProject, hospitalUnproject,
  type HospitalTarget,
} from './hospital';
import { findHospitalPath, isFree, moveWithCollision, nearestFree, pointInPolygon } from './hospital-navigation';
import { APARTMENT_LAYERS, HOSPITAL_LAYERS, INDOOR_BASE_OUTLINES, MIGRATION_LAYERS, WARD_LAYERS } from './hospital-art';
import { WARD_MAP, WARD_TARGETS } from './ward';
import {
  APARTMENT_MAP, APARTMENT_NPCS, APARTMENT_PROJECTION, APARTMENT_REVISION, APARTMENT_SPAWN, APARTMENT_TARGETS,
  APARTMENT_PHONE,
} from './apartment';
import {
  MIGRATION_MAP, MIGRATION_NPCS, MIGRATION_PROJECTION, MIGRATION_TARGETS,
  migrationOnPlatform, migrationProjectFeet, migrationUnprojectFloor,
} from './migration';
import { PlayerWalk } from './player-walk';
import { caseAccess, hasEvidence, LOCKED_LOCATION_MESSAGE } from './case-flow';

const HOSPITAL_PROJECTION = { project: hospitalProject, unproject: hospitalUnproject };

export interface InteractTarget {
  type: 'npc' | 'evidence' | 'truth' | 'crossing' | 'enter' | 'exit';
  id: string;
}

export interface WorldCallbacks {
  onPrompt: (text: string | null) => void;
  onInteract: (target: InteractTarget) => void;
  onArea: (area: AreaId, node: NodeId) => void;
  onToast: (text: string) => void;
  onMinimap: (hint: string | null) => void;
  onChoose?: (targets: Array<InteractTarget & { label: string }>) => void;
  /** 场景切换：由 UI 做黑屏淡出，淡到全黑后再执行 apply，然后淡入 */
  onTransition?: (apply: () => void) => void;
}

interface Vec {
  x: number;
  y: number;
}

interface Projected {
  x: number;
  y: number;
  v: number;
  scale: number;
}

const PLAYER_SPEED = 255;
const SPRINT_MULT = 1.75;
const PLAYER_RADIUS = 26;
const ISO_Y = 0.64;
const ISO_Z = 0.86;
const H_WALL = 0.5;
const STREET_PLAYER_SCALE = 0.5;
const STREET_PLAYER_HEIGHT = 330 * STREET_PLAYER_SCALE;
const GROUND_Y = 0.6;

const ROADS = [
  { x: -160, z: -980, w: 320, d: 2200 },
  { x: -1360, z: -180, w: 2720, d: 360 },
  { x: -1360, z: 760, w: 2720, d: 320 },
];

const SIDEWALKS = [
  { x: -205, z: -1000, w: 410, d: 2240 },
  { x: -1380, z: -225, w: 2760, d: 450 },
  { x: -1380, z: 715, w: 2760, d: 410 },
];

const PUDDLES = [
  { x: -60, z: 120, r: 70, c: 'rgba(255,214,150,0.42)' },
  { x: 110, z: 420, r: 55, c: 'rgba(255,186,140,0.36)' },
  { x: -95, z: 690, r: 80, c: 'rgba(255,214,150,0.36)' },
  { x: -620, z: 30, r: 60, c: 'rgba(255,200,130,0.34)' },
  { x: 640, z: 40, r: 52, c: 'rgba(255,214,150,0.38)' },
  { x: -260, z: 930, r: 64, c: 'rgba(255,186,140,0.32)' },
  { x: 420, z: 940, r: 46, c: 'rgba(255,214,150,0.32)' },
  { x: -1120, z: 720, r: 54, c: 'rgba(255,200,130,0.30)' },
];

type Rgb = [number, number, number];
type WallKey = 'front' | 'back' | 'left' | 'right';

interface WallFrame {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  nx: number;
  nz: number;
  len: number;
}

interface BuildingStyle {
  wall: Rgb;
  trim: Rgb;
  roof: Rgb;
  accent: string;
  awning?: [string, string];
  sign?: string;
  signBg?: string;
  signFg?: string;
}

const SUN_TO = { x: 0.74, z: 0.67 };
const SUN_SHADOW = { x: -0.52, z: -0.47 };
const SHADOW_COLOR = 'rgba(84,40,52,0.26)';
const SHADE_TINT: Rgb = [92, 66, 96];
const WARM_TINT: Rgb = [255, 196, 128];

const BUILDING_STYLES: Record<string, BuildingStyle> = {
  hospital: { wall: [226, 214, 196], trim: [176, 160, 146], roof: [150, 138, 126], accent: '#d9483f', sign: '第七码头医院', signBg: 'rgba(44,74,84,0.94)', signFg: '#f4fbff' },
  apartment: { wall: [176, 98, 72], trim: [222, 200, 170], roof: [112, 84, 72], accent: '#e8b36a', awning: ['rgba(150,60,50,0.95)', 'rgba(236,214,180,0.95)'] },
  school: { wall: [230, 190, 124], trim: [248, 236, 212], roof: [168, 98, 72], accent: '#4f8a6a', sign: '青禾小学', signBg: 'rgba(60,110,84,0.94)', signFg: '#fff6e0' },
  studio: { wall: [158, 132, 144], trim: [214, 198, 190], roof: [110, 88, 98], accent: '#ff8fb0', sign: '摄影馆', signBg: 'rgba(60,40,52,0.94)', signFg: '#ffc2d4', awning: ['rgba(120,70,90,0.95)', 'rgba(210,180,190,0.95)'] },
  store: { wall: [222, 222, 204], trim: [96, 160, 120], roof: [150, 150, 136], accent: '#5fbf86', sign: '便利店 24H', signBg: 'rgba(60,140,96,0.96)', signFg: '#ffffff', awning: ['rgba(70,150,104,0.96)', 'rgba(246,244,232,0.96)'] },
  station: { wall: [178, 166, 154], trim: [228, 212, 186], roof: [122, 110, 102], accent: '#e0a040', sign: '海岸公交总站', signBg: 'rgba(170,92,48,0.95)', signFg: '#fff3dc' },
  migration: { wall: [198, 206, 212], trim: [128, 146, 160], roof: [140, 148, 154], accent: '#ff7aa8', sign: '人格迁移中心', signBg: 'rgba(40,46,58,0.94)', signFg: '#ffd1e0' },
};

function litColor(base: Rgb, light: number, k = 1): Rgb {
  const l = Math.max(-1, Math.min(1, light));
  const f = (0.72 + 0.3 * Math.max(0, l)) * k;
  const shadeMix = Math.max(0, -l) * 0.38 + (l < 0.2 ? 0.1 : 0);
  const warm = Math.max(0, l) * 0.16;
  return base.map((v, i) => {
    let c = v * f;
    c = c * (1 - shadeMix) + SHADE_TINT[i] * shadeMix;
    c = c * (1 - warm) + WARM_TINT[i] * warm;
    return Math.max(0, Math.min(255, c));
  }) as Rgb;
}

function rgb(c: Rgb): string {
  return `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
}

function desaturate(c: Rgb): Rgb {
  const g = (c[0] + c[1] + c[2]) / 3;
  return c.map((v, i) => (v * 0.35 + g * 0.65) * 0.72 * 0.8 + SHADE_TINT[i] * 0.2) as Rgb;
}

function convexHull(points: Vec[]): Vec[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return pts;
  const cross = (o: Vec, a: Vec, b: Vec) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Vec[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Vec[] = [];
  for (let i = pts.length - 1; i >= 0; i -= 1) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

const STREET_BOUNDS = { x1: -1420, x2: 1420, z1: -1020, z2: 1220 };
const MINIMAP_STREET = { x1: -1450, x2: 1450, z1: -1050, z2: 1260 };

/** Place `content` inside `view`: centre it when it fits, otherwise clamp the origin. */
const LAMPS = [
  { x: -230, z: -120 },
  { x: 230, z: -120 },
  { x: -230, z: 520 },
  { x: 230, z: 520 },
  { x: -760, z: -200 },
  { x: 760, z: -200 },
  { x: -760, z: 780 },
  { x: 760, z: 780 },
  { x: -1180, z: 30 },
  { x: 1180, z: 30 },
];

const TREES = [
  { x: -330, z: -780 },
  { x: 330, z: -780 },
  { x: -330, z: 300 },
  { x: 330, z: 300 },
  { x: -800, z: 950 },
  { x: 800, z: 950 },
  { x: -1290, z: -760 },
  { x: 1290, z: -760 },
  { x: -1290, z: 1100 },
  { x: 1290, z: 1100 },
];

interface Rect {
  x: number;
  z: number;
  w: number;
  d: number;
}

interface Circle {
  x: number;
  z: number;
  r: number;
}

const CORNER_ASSIST = 34;
const CORNER_PUSH = 260;
const NPC_RADIUS = 30;
const NPC_APPROACH = 70;
const STREET_SOLIDS: Rect[] = STREET_NODES.filter((n) => n.id !== 'crossing').map((n) => ({ x: n.x, z: n.z, w: n.w, d: n.d }));
const STREET_POSTS: Circle[] = [
  ...LAMPS.map((l) => ({ x: l.x, z: l.z, r: 14 })),
  ...TREES.map((t) => ({ x: t.x, z: t.z, r: 30 })),
];

interface Ripple {
  x: number;
  y: number;
  born: number;
  life: number;
  r: number;
  color: string;
  indoor: boolean;
}

export class World {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private mini: HTMLCanvasElement;
  private mctx: CanvasRenderingContext2D;
  private cb: WorldCallbacks;
  private raf = 0;
  private last = 0;
  private elapsed = 0;
  private dpr = 1;
  private w = 800;
  private h = 600;
  private playerImgs = { m: new Image(), f: new Image() };
  private playerWalk = new PlayerWalk();
  private backgrounds: Record<string, HTMLImageElement> = {};
  private hospitalImages: Record<string, HTMLImageElement> = {};
  private hospitalHover: InteractTarget | null = null;
  private keys = new Set<string>();
  private joystick: Vec = { x: 0, y: 0 };
  private moving = false;
  private sprinting = false;
  private facing = 1;
  private nearest: InteractTarget | null = null;
  private nearestLabel: string | null = null;
  private navPath: Vec[] = [];
  private navTarget: Vec | null = null;
  private pending: InteractTarget | null = null;
  private lastSave = 0;
  private promptTimer = 0;
  private dust: Array<{ x: number; y: number; vx: number; vy: number; r: number; a: number; phase: number }> = [];
  private readonly touchInput = window.matchMedia('(pointer: coarse)');
  private zoom = this.touchInput.matches ? 1.18 : 1;
  private streetBaseScale = 0.6;
  private camX = 0;
  private camZ = 0;
  private camYaw = 0;
  private velX = 0;
  private navStuck = 0;
  private velZ = 0;
  private miniView: { area: string } = { area: 'street' };
  private destroyed = false;
  private indoorScale = 1;
  private indoorCamX = 0;
  private indoorCamY = 0;
  /** User zoom on top of the fit-to-room scale (1 = whole room visible). */
  private indoorZoom = this.touchInput.matches ? 1.28 : 1;
  /** Art-space point at the centre of the view while zoomed; null = default camera. */
  private indoorFocus: Vec | null = null;
  private indoorBaseScale = 1;
  private baseCamX = 0;
  private baseCamY = 0;
  private baseReady = false;
  private readonly indoorBaseClips = {
    hospital: new Path2D(INDOOR_BASE_OUTLINES.hospital),
    ward: new Path2D(INDOOR_BASE_OUTLINES.ward),
    apartment: new Path2D(INDOOR_BASE_OUTLINES.apartment),
    migration: new Path2D(INDOOR_BASE_OUTLINES.migration),
  };
  private pointers = new Map<number, Vec>();
  private pinch: { dist: number; zoom: number; art: Vec | null } | null = null;
  private multiTouch = false;
  private panLast: Vec | null = null;
  private clickStart: Vec | null = null;
  private clickMoved = false;
  private dragYawStart = 0;
  private dragStartX = 0;
  private ripples: Ripple[] = [];
  private lastStep = 0;
  private marker: { x: number; y: number; born: number; indoor: boolean } | null = null;
  private npcCache: Record<string, HTMLImageElement> = {};
  private bindings: Array<[EventTarget, string, EventListener, boolean]> = [];

  constructor(canvas: HTMLCanvasElement, mini: HTMLCanvasElement, cb: WorldCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas 2d unavailable');
    this.ctx = ctx;
    this.mini = mini;
    const mctx = mini.getContext('2d');
    if (!mctx) throw new Error('canvas 2d unavailable');
    this.mctx = mctx;
    this.cb = cb;
    this.playerImgs.m.src = ADMIN_SPRITES.m;
    this.playerImgs.f.src = ADMIN_SPRITES.f;
    for (const area of Object.keys(INDOORS) as Array<Exclude<AreaId, 'street'>>) {
      const img = new Image();
      img.src = INDOORS[area].bg;
      this.backgrounds[area] = img;
    }
    for (const { src } of [...HOSPITAL_LAYERS, ...WARD_LAYERS, ...APARTMENT_LAYERS, ...MIGRATION_LAYERS]) {
      const img = new Image();
      img.src = src;
      this.hospitalImages[src] = img;
    }
    const c = getCase();
    if (c.area === 'hospital' && c.flags.hospital_layout !== HOSPITAL_REVISION) {
      c.indoor = { ...HOSPITAL_SPAWN };
      c.flags.hospital_layout = HOSPITAL_REVISION;
      saveGame();
    } else if (c.area === 'apartment' && c.flags.apartment_layout !== APARTMENT_REVISION) {
      c.indoor = { ...APARTMENT_SPAWN };
      c.flags.apartment_layout = APARTMENT_REVISION;
      saveGame();
    }
    if (isLayeredIndoorArea(c.area) && !isFree(c.indoor, this.hospitalMap)) {
      c.indoor = nearestFree(c.indoor, this.hospitalMap) ?? { ...INDOORS[c.area].spawn };
      saveGame();
    }
    const storedYaw = getCase().street.yaw;
    this.camYaw = Math.abs(Math.abs(storedYaw) - Math.PI) < 0.01 ? 0 : storedYaw;
    getCase().street.yaw = this.camYaw;
    this.camX = getCase().street.x;
    this.camZ = getCase().street.z;
    this.buildDust();
    this.resize();
    this.bind();
    this.syncIndoorCamera(true);
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    for (const [target, name, fn, capture] of this.bindings) target.removeEventListener(name, fn, capture);
    this.bindings = [];
  }

  mount(): void {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number) => {
      if (this.destroyed) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.elapsed += dt;
      this.update(dt);
      this.render();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  setZoom(z: number): void {
    this.zoom = Math.max(0.7, Math.min(this.touchInput.matches ? 1.85 : 1.55, z));
  }

  changeZoom(factor: number): void {
    if (this.isPaused()) return;
    if (this.area() === 'street') this.setZoom(this.zoom * factor);
    else this.setIndoorZoom(this.indoorZoom * factor);
  }

  /** Indoor zoom, anchored at a canvas-local point (defaults to screen centre). */
  setIndoorZoom(z: number, anchor?: Vec): void {
    const next = Math.max(1, Math.min(3, z));
    const a = anchor ?? { x: this.w / 2, y: this.h / 2 };
    const art = { x: a.x / this.indoorScale + this.indoorCamX, y: a.y / this.indoorScale + this.indoorCamY };
    if (next <= 1.001) {
      this.indoorZoom = 1;
      this.indoorFocus = null;
      return;
    }
    const scale = this.indoorBaseScale * next;
    this.indoorFocus = {
      x: art.x + (this.w / 2 - a.x) / scale,
      y: art.y + (this.h / 2 - a.y) / scale,
    };
    this.indoorZoom = next;
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(320, rect.width);
    const h = Math.max(280, rect.height);
    const sceneResized = w !== this.w || h !== this.h || dpr !== this.dpr;
    this.dpr = dpr;
    this.w = w;
    this.h = h;
    this.streetBaseScale = this.touchInput.matches
      ? Math.min(0.6, Math.max(0.42, w / 1400))
      : w < 720 ? 0.46 : 0.6;
    const width = Math.floor(w * dpr);
    const height = Math.floor(h * dpr);
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    const mrect = this.mini.getBoundingClientRect();
    const miniWidth = Math.floor(Math.max(60, mrect.width) * dpr);
    const miniHeight = Math.floor(Math.max(40, mrect.height) * dpr);
    if (this.mini.width !== miniWidth) this.mini.width = miniWidth;
    if (this.mini.height !== miniHeight) this.mini.height = miniHeight;
    if (sceneResized || !this.dust.length) {
      this.buildDust();
      this.syncIndoorCamera(true);
    }
    if (this.raf && sceneResized) this.render();
  }

  setJoystick(x: number, y: number): void {
    this.joystick = this.multiTouch ? { x: 0, y: 0 } : { x, y };
  }

  interact(): void {
    if (this.isPaused()) return;
    if (!this.nearest) {
      this.cb.onToast(this.area() === 'street' ? '再靠近一点。' : '这里没有可互动的东西。');
      return;
    }
    this.fire(this.nearest);
  }

  navigateNode(id: NodeId): void {
    const c = getCase();
    const node = STREET_NODE_BY_ID[id];
    if (!node || node.decor) return;
    if (!nodeUnlocked(id)) {
      this.cb.onToast(LOCKED_LOCATION_MESSAGE);
      return;
    }
    if (c.area !== 'street') {
      this.cb.onToast('先回到街区。');
      return;
    }
    const collected = Boolean(node.evidence && evidenceCollected(node.evidence));
    this.navTarget = { x: node.door.x, y: node.door.z };
    this.navPath = this.findPath(c.street.x, c.street.z, node.door.x, node.door.z);
    this.pending = node.area ? { type: 'enter', id: node.area } : node.evidence && !collected ? { type: 'evidence', id: node.evidence } : id === 'crossing' ? { type: 'crossing', id: 'crossing' } : null;
    this.marker = { x: node.door.x, y: node.door.z, born: this.elapsed, indoor: false };
    this.cb.onToast(collected ? `前往：${node.name}（线索已收入背包）` : `前往：${node.name}`);
  }

  navigateIndoor(type: 'npc' | 'evidence' | 'truth', id: string): void {
    const c = getCase();
    if (c.area === 'street') return;
    if (isLayeredIndoorArea(c.area)) {
      const target = this.hospitalTargets().find((t) => t.type === type && t.id === id);
      if (target) this.navigateHospitalTarget(target);
      else this.cb.onToast('这件东西已经收进线索背包了。');
      return;
    }
    let x = c.indoor.x;
    let y = c.indoor.y;
    if (type === 'npc') {
      const npc = NPC_BY_ID[id as NpcId];
      const def = INDOORS[c.area];
      if (!npc || !def) return;
      const dx = c.indoor.x - npc.x;
      const dy = c.indoor.y - npc.y;
      const d = Math.hypot(dx, dy);
      const ux = d > 1 ? dx / d : npc.x > def.width / 2 ? -1 : 1;
      const uy = d > 1 ? dy / d : 0;
      x = Math.max(def.walk.x1, Math.min(def.walk.x2, npc.x + ux * NPC_APPROACH));
      y = Math.max(def.walk.y1, Math.min(def.walk.y2, npc.y + uy * NPC_APPROACH));
    } else if (type === 'evidence') {
      const spot = EVIDENCE.find((e) => e.id === id);
      if (!spot) return;
      if (!spotInScene(spot)) {
        this.cb.onToast('这件东西已经收进线索背包了。');
        return;
      }
      x = spot.x;
      y = spot.y;
    } else {
      x = 1260;
      y = 480;
    }
    this.navTarget = { x, y };
    this.navPath = [{ x, y }];
    this.pending = type === 'truth' ? { type: 'truth', id: 'E_TRUTH' } : { type, id };
    this.marker = { x, y, born: this.elapsed, indoor: true };
  }

  /** 带黑屏过渡的区域切换；没有 UI 过渡时直接切。 */
  changeArea(area: AreaId): void {
    if (area === 'school' || !caseAccess(area)) {
      this.cb.onToast(LOCKED_LOCATION_MESSAGE);
      return;
    }
    const apply = () => this.enterArea(area);
    if (this.cb.onTransition) this.cb.onTransition(apply);
    else apply();
  }

  enterArea(area: AreaId): void {
    if (area === 'school' || !caseAccess(area)) {
      this.cb.onToast(LOCKED_LOCATION_MESSAGE);
      return;
    }
    const c = getCase();
    this.indoorZoom = this.touchInput.matches ? 1.28 : 1;
    this.indoorFocus = null;
    this.pinch = null;
    this.multiTouch = false;
    this.pointers.clear();
    this.clickStart = null;
    this.clickMoved = false;
    this.panLast = null;
    this.baseReady = false;
    this.velX = 0;
    this.velZ = 0;
    this.playerWalk.stand();
    this.ripples = [];
    this.marker = null;
    if (area === 'street') {
      const prev = STREET_NODE_BY_ID[c.node];
      c.area = 'street';
      if (prev) {
        c.street.x = prev.door.x;
        c.street.z = prev.door.z + (prev.id === 'migration' ? -80 : 80);
      }
      c.street.yaw = 0;
      this.camX = c.street.x;
      this.camZ = c.street.z;
      this.camYaw = 0;
      this.navPath = [];
      this.navTarget = null;
      this.pending = null;
      this.cb.onArea('street', c.node);
      this.cb.onPrompt(null);
      saveGame();
      return;
    }
    const def = INDOORS[area];
    if (!def) return;
    const fromWard = c.area === 'ward';
    const node = area === 'ward' ? 'hospital' : area;
    c.area = area;
    c.node = node;
    c.indoor = { ...def.spawn };
    if (area === 'hospital') {
      if (fromWard) c.indoor = { ...HOSPITAL_WARD_RETURN };
      c.flags.hospital_layout = HOSPITAL_REVISION;
    } else if (area === 'apartment') {
      c.flags.apartment_layout = APARTMENT_REVISION;
    }
    this.keys.clear();
    this.joystick = { x: 0, y: 0 };
    this.hospitalHover = null;
    this.navStuck = 0;
    if (!c.visitedNodes.includes(node)) c.visitedNodes.push(node);
    this.navPath = [];
    this.navTarget = null;
    this.pending = null;
    this.nearest = null;
    this.syncIndoorCamera(true);
    this.cb.onArea(area, node);
    this.cb.onPrompt(null);
    saveGame();
  }

  private area(): AreaId {
    return getCase().area;
  }

  private get hospitalMap() {
    const area = this.area();
    if (area === 'apartment') return APARTMENT_MAP;
    if (area === 'migration') return MIGRATION_MAP;
    return area === 'ward' ? WARD_MAP : HOSPITAL_MAP;
  }

  private get layeredProjection() {
    const area = this.area();
    if (area === 'migration') return MIGRATION_PROJECTION;
    return area === 'apartment' ? APARTMENT_PROJECTION : HOSPITAL_PROJECTION;
  }

  private layeredFeet(p: Vec): Vec {
    return this.area() === 'migration' ? migrationProjectFeet(p) : this.layeredProjection.project(p);
  }

  private canInteractWithLayeredTarget(from: Vec, target: HospitalTarget, map = this.hospitalMap): boolean {
    if (this.area() === 'migration' && (target.id === 'E_MIGRATION' || target.id === 'ai')) {
      return migrationOnPlatform(from) && hospitalCanInteract(from, { ...target, type: 'evidence' }, map);
    }
    return hospitalCanInteract(from, target, map);
  }

  private playerImg(): HTMLImageElement {
    return game.save.profile.gender === 'f' ? this.playerImgs.f : this.playerImgs.m;
  }

  private bind(): void {
    const on = (target: EventTarget, name: string, fn: EventListener, capture = false) => {
      target.addEventListener(name, fn, capture);
      this.bindings.push([target, name, fn, capture]);
    };
    on(window, 'keydown', ((e: KeyboardEvent) => {
      if (this.isTyping()) return;
      const key = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'e', 'f', 'q', 'r', 'shift'].includes(key)) {
        if (key === 'e' || key === 'f') {
          if (!e.repeat) this.interact();
          e.preventDefault();
          return;
        }
        if (!e.repeat) this.keys.add(key);
        if (key.startsWith('arrow') || key === 'q' || key === 'r') e.preventDefault();
      }
    }) as EventListener);
    on(window, 'keyup', ((e: KeyboardEvent) => {
      this.keys.delete(e.key.toLowerCase());
    }) as EventListener);
    const pointerDown = (e: PointerEvent) => {
      if (this.isPaused() || e.button !== 0) return;
      const onCanvas = e.target === this.canvas;
      const onJoystick = e.pointerType === 'touch' && e.target instanceof Element && e.target.closest('.joystick');
      if (!onCanvas && !onJoystick) return;
      if (onCanvas) this.canvas.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size > 1) {
        this.multiTouch = true;
        this.setJoystick(0, 0);
        if (this.pointers.size === 2) this.beginPinch();
        this.clickStart = null;
        this.panLast = null;
        return;
      }
      if (!onCanvas) return;
      this.clickStart = { x: e.clientX, y: e.clientY };
      this.clickMoved = false;
      this.dragStartX = e.clientX;
      this.dragYawStart = getCase().street.yaw;
      this.panLast = { x: e.clientX, y: e.clientY };
    };
    const pointerMove = (e: PointerEvent) => {
      if (this.isPaused()) return;
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pinch) {
        this.updatePinch();
        return;
      }
      if (isLayeredIndoorArea(this.area()) && !this.isPaused()) {
        const rect = this.canvas.getBoundingClientRect();
        const art = { x: (e.clientX - rect.left) / this.indoorScale + this.indoorCamX,
          y: (e.clientY - rect.top) / this.indoorScale + this.indoorCamY };
        const hit = this.hospitalHits(art)[0];
        this.hospitalHover = hit ? { type: hit.type, id: hit.id } : null;
      }
      if (!this.clickStart || !this.pointers.has(e.pointerId)) return;
      const dx = e.clientX - this.clickStart.x;
      const dy = e.clientY - this.clickStart.y;
      const threshold = e.pointerType === 'touch' ? 10 : 6;
      if (this.clickMoved || Math.abs(dx) > threshold || Math.abs(dy) > threshold) {
        this.clickMoved = true;
        if (this.area() === 'street') {
          const yaw = this.dragYawStart - (e.clientX - this.dragStartX) * 0.004;
          getCase().street.yaw = yaw;
        } else if (this.indoorZoom > 1.001 && this.panLast) {
          const scale = this.indoorScale;
          const pdx = e.clientX - this.panLast.x;
          const pdy = e.clientY - this.panLast.y;
          this.panLast = { x: e.clientX, y: e.clientY };
          this.indoorFocus = {
            x: (this.indoorFocus?.x ?? this.indoorCamX + (this.w / scale) / 2) - pdx / scale,
            y: (this.indoorFocus?.y ?? this.indoorCamY + (this.h / scale) / 2) - pdy / scale,
          };
        }
      }
    };
    const finishPointer = (e: PointerEvent) => {
      if (!this.pointers.delete(e.pointerId)) return;
      if (this.pointers.size >= 2) this.beginPinch();
      else this.pinch = null;
      if (!this.pointers.size) this.multiTouch = false;
      this.panLast = null;
      if (!this.clickStart) return;
      const wasMoved = this.clickMoved;
      this.clickStart = null;
      this.clickMoved = false;
      if (wasMoved || e.type !== 'pointerup' || this.isPaused()) return;
      this.onTap(e.clientX, e.clientY);
    };
    on(this.canvas.parentElement ?? this.canvas, 'pointerdown', pointerDown as EventListener, true);
    on(window, 'pointermove', pointerMove as EventListener);
    on(window, 'pointerup', finishPointer as EventListener, true);
    on(window, 'pointercancel', finishPointer as EventListener, true);
    on(window, 'lostpointercapture', finishPointer as EventListener, true);
    on(this.canvas, 'wheel', ((e: WheelEvent) => {
      const area = this.area();
      if (area === 'street') {
        e.preventDefault();
        this.setZoom(this.zoom - e.deltaY * 0.0007);
        return;
      }
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * 0.0015);
      this.setIndoorZoom(this.indoorZoom * factor, { x: e.clientX - rect.left, y: e.clientY - rect.top });
    }) as EventListener);
    on(this.mini, 'pointerup', ((e: PointerEvent) => {
      const rect = this.mini.getBoundingClientRect();
      this.onMiniClick(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
    }) as EventListener);
    on(window, 'resize', (() => this.resize()) as EventListener);
  }

  private beginPinch(): void {
    const pts = [...this.pointers.values()].slice(0, 2);
    if (pts.length < 2) return;
    const dist = Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
    if (this.area() === 'street') {
      this.pinch = { dist, zoom: this.zoom, art: null };
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const mid = { x: (pts[0].x + pts[1].x) / 2 - rect.left, y: (pts[0].y + pts[1].y) / 2 - rect.top };
    const art = { x: mid.x / this.indoorScale + this.indoorCamX, y: mid.y / this.indoorScale + this.indoorCamY };
    this.pinch = { dist, zoom: this.indoorZoom, art };
  }

  private updatePinch(): void {
    if (!this.pinch) return;
    const pts = [...this.pointers.values()].slice(0, 2);
    if (pts.length < 2) return;
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    const requested = this.pinch.zoom * (dist / this.pinch.dist);
    if (!this.pinch.art) {
      this.setZoom(requested);
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const mid = { x: (pts[0].x + pts[1].x) / 2 - rect.left, y: (pts[0].y + pts[1].y) / 2 - rect.top };
    const next = Math.max(1, Math.min(3, requested));
    if (next <= 1.001) {
      this.indoorZoom = 1;
      this.indoorFocus = null;
      return;
    }
    const scale = this.indoorBaseScale * next;
    this.indoorZoom = next;
    this.indoorFocus = {
      x: this.pinch.art.x + (this.w / 2 - mid.x) / scale,
      y: this.pinch.art.y + (this.h / 2 - mid.y) / scale,
    };
  }

  private isPaused(): boolean {
    return game.dialogOpen || game.modalOpen || game.panel !== 'none' || game.screen !== 'game' || game.aiBusy;
  }

  private isTyping(): boolean {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return false;
    return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
  }

  private onTap(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const area = this.area();
    if (area === 'street') {
      let best: { node: StreetNodeDef; depth: number } | null = null;
      for (const node of STREET_NODES) {
        if (node.kind !== 'building') continue;
        const pts = this.nodeScreenBox(node);
        if (!pts) continue;
        if (x >= pts.minX && x <= pts.maxX && y >= pts.minY && y <= pts.maxY) {
          const depth = this.project(node.x, node.z, 0).v;
          if (!best || depth < best.depth) best = { node, depth };
        }
      }
      if (best) {
        this.navigateNode(best.node.id);
        return;
      }
      const world = this.unproject(x, y);
      const tx = Math.max(STREET_BOUNDS.x1 + 30, Math.min(STREET_BOUNDS.x2 - 30, world.x));
      const tz = Math.max(STREET_BOUNDS.z1 + 30, Math.min(STREET_BOUNDS.z2 - 30, world.y));
      this.navTarget = { x: tx, y: tz };
      this.navPath = this.findPath(getCase().street.x, getCase().street.z, tx, tz);
      this.pending = null;
      this.marker = { x: tx, y: tz, born: this.elapsed, indoor: false };
      return;
    }
    if (isLayeredIndoorArea(area)) {
      const art = { x: x / this.indoorScale + this.indoorCamX, y: y / this.indoorScale + this.indoorCamY };
      const hits = this.hospitalHits(art);
      if (hits.length > 1 && this.cb.onChoose) this.cb.onChoose(hits.map((t) => ({ type: t.type, id: t.id, label: t.label })));
      else if (hits.length) this.navigateHospitalTarget(hits[0]);
      else {
        const point = area === 'migration' ? migrationUnprojectFloor(art) : this.layeredProjection.unproject(art);
        if (pointInPolygon(point, this.hospitalMap.walk)) this.navigateHospitalGround(point);
      }
      return;
    }
    const world = this.indoorToWorld(x, y);
    const def = INDOORS[area];
    let best: { target: InteractTarget; dist: number } | null = null;
    for (const npc of NPCS.filter((n) => n.area === area)) {
      const d = Math.hypot(npc.x - world.x, npc.y - world.y);
      if (d < 110 && (!best || d < best.dist)) best = { target: { type: 'npc', id: npc.id }, dist: d };
    }
    for (const spot of EVIDENCE.filter((e) => e.area === area && spotInScene(e))) {
      const d = Math.hypot(spot.x - world.x, spot.y - world.y);
      if (d < 100 && (!best || d < best.dist)) best = { target: { type: 'evidence', id: spot.id }, dist: d };
    }
    if (best) {
      this.navigateIndoor(best.target.type as 'npc' | 'evidence', best.target.id);
      return;
    }
    const tx = Math.max(def.walk.x1, Math.min(def.walk.x2, world.x));
    const ty = Math.max(def.walk.y1, Math.min(def.walk.y2, world.y));
    this.navTarget = { x: tx, y: ty };
    this.navPath = [{ x: tx, y: ty }];
    this.pending = null;
    this.marker = { x: tx, y: ty, born: this.elapsed, indoor: true };
  }

  private fire(target: InteractTarget): void {
    if (isLayeredIndoorArea(this.area())) {
      const t = this.hospitalTargets().find((t) => t.type === target.type && t.id === target.id);
      if (!t || !this.canInteractWithLayeredTarget(getCase().indoor, t)) return;
    }
    if (target.type === 'exit') {
      this.changeArea(target.id === 'hospital' ? 'hospital' : 'street');
      return;
    }
    if (target.type === 'enter') {
      this.changeArea(target.id as AreaId);
      return;
    }
    this.cb.onInteract(target);
  }

  private update(dt: number): void {
    if (this.isPaused()) {
      this.moving = false;
      this.sprinting = false;
      this.playerWalk.stand();
      return;
    }
    const area = this.area();
    const c = getCase();
    const startX = area === 'street' ? c.street.x : c.indoor.x;
    const startY = area === 'street' ? c.street.z : c.indoor.y;
    if (area === 'street') {
      this.updateStreet(dt);
      this.updateNearestStreet(c.street.x, c.street.z);
    } else {
      this.updateIndoor(dt);
      this.updateNearestIndoor();
    }
    const speed = Math.hypot(this.velX, this.velZ);
    const dx = (area === 'street' ? c.street.x : c.indoor.x) - startX;
    const dy = (area === 'street' ? c.street.z : c.indoor.y) - startY;
    const travel = Math.hypot(dx, dy);
    this.moving = travel > 10 * dt;
    this.updatePlayerWalk(area, dx, dy, travel);
    this.sprinting = this.moving && (this.keys.has('shift') || Math.hypot(this.joystick.x, this.joystick.y) > 0.94);
    if (this.navTarget) {
      const px = area === 'street' ? c.street.x : c.indoor.x;
      const py = area === 'street' ? c.street.z : c.indoor.y;
      const dist = Math.hypot(this.navTarget.x - px, this.navTarget.y - py);
      this.navStuck = speed < 24 ? this.navStuck + dt : 0;
      const layered = isLayeredIndoorArea(area);
      const arrived = dist < (layered ? 14 : this.pending ? 34 : 22);
      const blocked = this.navStuck > (layered ? 1.1 : 0.35);
      if (arrived || blocked) {
        this.navTarget = null;
        this.navPath = [];
        this.navStuck = 0;
        if (this.pending) {
          const p = this.pending;
          this.pending = null;
          if (arrived || (!layered && dist < 120)) this.fire(p);
          else if (layered) this.cb.onToast('前方受阻，请选择另一条通路。');
        }
      }
    }
    this.ripples = this.ripples.filter((r) => this.elapsed - r.born < r.life);
    if (this.elapsed - this.lastSave > 0.6) {
      this.lastSave = this.elapsed;
      saveGame();
    }
    if (this.elapsed - this.promptTimer > 0.15) {
      this.promptTimer = this.elapsed;
      this.cb.onPrompt(this.nearestLabel);
    }
  }

  private updatePlayerWalk(area: AreaId, dx: number, dy: number, travel: number): void {
    if (!this.moving) {
      this.playerWalk.stand();
      return;
    }
    const travelTime = travel / PLAYER_SPEED;
    if (area === 'street') {
      const sin = Math.sin(this.camYaw);
      const cos = Math.cos(this.camYaw);
      this.playerWalk.advance(dx * cos - dy * sin, dx * sin + dy * cos, travelTime);
    } else if (isLayeredIndoorArea(area)) {
      const projection = this.layeredProjection;
      const origin = projection.project({ x: 0, y: 0 });
      const end = projection.project({ x: dx, y: dy });
      this.playerWalk.advance(end.x - origin.x, (end.y - origin.y) / Math.SQRT1_2, travelTime);
    } else {
      this.playerWalk.advance(dx, dy, travelTime);
    }
  }

  private updateStreet(dt: number): void {
    const c = getCase();
    let ix = 0;
    let iz = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) iz += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) iz -= 1;
    if (this.keys.has('a')) ix -= 1;
    if (this.keys.has('d')) ix += 1;
    ix += this.joystick.x;
    iz -= this.joystick.y;
    if (this.keys.has('arrowleft') || this.keys.has('q')) c.street.yaw += dt * 1.7;
    if (this.keys.has('arrowright') || this.keys.has('r')) c.street.yaw -= dt * 1.7;

    let tx = 0;
    let tz = 0;
    let navigating = false;
    if (this.navPath.length) {
      const target = this.navPath[0];
      const dx = target.x - c.street.x;
      const dz = target.y - c.street.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 16) {
        this.navPath.shift();
      } else {
        tx = dx / dist;
        tz = dz / dist;
        navigating = true;
      }
    }
    if (!navigating) {
      const len = Math.hypot(ix, iz);
      if (len > 0.08) {
        ix /= Math.max(1, len);
        iz /= Math.max(1, len);
        const sin = Math.sin(this.camYaw);
        const cos = Math.cos(this.camYaw);
        tx = ix * cos - iz * sin;
        tz = -ix * sin - iz * cos;
      }
    }

    const sprint = this.keys.has('shift') || Math.hypot(this.joystick.x, this.joystick.y) > 0.94;
    const speed = PLAYER_SPEED * (sprint ? SPRINT_MULT : 1);
    const targetVX = tx * speed;
    const targetVZ = tz * speed;
    const accel = tx || tz ? 10.5 : 15;
    const k = 1 - Math.exp(-accel * dt);
    this.velX += (targetVX - this.velX) * k;
    this.velZ += (targetVZ - this.velZ) * k;
    if (!tx && !tz && Math.hypot(this.velX, this.velZ) < 2) {
      this.velX = 0;
      this.velZ = 0;
    }

    const nx = c.street.x + this.velX * dt;
    const nz = c.street.z + this.velZ * dt;
    const resolved = this.collideStreet(c.street.x, c.street.z, nx, nz, dt);
    c.street.x = resolved.x;
    c.street.z = resolved.y;

    const screenVx = this.velX * Math.cos(this.camYaw) - this.velZ * Math.sin(this.camYaw);
    if (Math.abs(screenVx) > 6) this.facing = screenVx > 0 ? 1 : -1;

    const look = 0.13;
    const targetCamX = c.street.x + this.velX * look;
    const targetCamZ = c.street.z + this.velZ * look;
    const camK = 1 - Math.exp(-8 * dt);
    this.camX += (targetCamX - this.camX) * camK;
    this.camZ += (targetCamZ - this.camZ) * camK;
    this.camYaw = this.lerpAngle(this.camYaw, c.street.yaw, 1 - Math.exp(-12 * dt));

    if (this.moving && this.elapsed - this.lastStep > (sprint ? 0.16 : 0.28)) {
      this.lastStep = this.elapsed;
      this.ripples.push({
        x: c.street.x,
        y: c.street.z,
        born: this.elapsed,
        life: sprint ? 0.55 : 0.75,
        r: sprint ? 20 : 14,
        color: sprint ? 'rgba(255,232,196,0.36)' : 'rgba(240,214,176,0.26)',
        indoor: false,
      });
    }
  }

  private collideStreet(x0: number, z0: number, nx: number, nz: number, dt: number): Vec {
    const r = PLAYER_RADIUS;
    let x = nx;
    let z = z0;
    for (const rect of STREET_SOLIDS) {
      const hw = rect.w / 2 + r;
      const hd = rect.d / 2 + r;
      if (Math.abs(x - rect.x) < hw && Math.abs(z - rect.z) < hd) {
        x = rect.x + Math.sign(x0 - rect.x || -this.velX || 1) * hw;
        const toMin = z - (rect.z - hd);
        const toMax = rect.z + hd - z;
        const edge = Math.min(toMin, toMax);
        if (edge < CORNER_ASSIST && Math.abs(this.velX) > Math.abs(this.velZ)) {
          const push = Math.min(edge + 0.5, CORNER_PUSH * dt);
          z += toMin < toMax ? -push : push;
        }
        this.velX = 0;
      }
    }
    z = nz + (z - z0);
    for (const rect of STREET_SOLIDS) {
      const hw = rect.w / 2 + r;
      const hd = rect.d / 2 + r;
      if (Math.abs(x - rect.x) < hw && Math.abs(z - rect.z) < hd) {
        z = rect.z + Math.sign(z0 - rect.z || -this.velZ || 1) * hd;
        const toMin = x - (rect.x - hw);
        const toMax = rect.x + hw - x;
        const edge = Math.min(toMin, toMax);
        if (edge < CORNER_ASSIST && Math.abs(this.velZ) > Math.abs(this.velX)) {
          const push = Math.min(edge + 0.5, CORNER_PUSH * dt);
          x += toMin < toMax ? -push : push;
        }
        this.velZ = 0;
      }
    }
    const out = this.pushCircles(x, z, STREET_POSTS, r * 0.7);
    x = out.x;
    z = out.y;
    if (x < STREET_BOUNDS.x1 || x > STREET_BOUNDS.x2) this.velX = 0;
    if (z < STREET_BOUNDS.z1 || z > STREET_BOUNDS.z2) this.velZ = 0;
    return {
      x: Math.max(STREET_BOUNDS.x1, Math.min(STREET_BOUNDS.x2, x)),
      y: Math.max(STREET_BOUNDS.z1, Math.min(STREET_BOUNDS.z2, z)),
    };
  }

  private pushCircles(x: number, z: number, circles: Circle[], radius: number): Vec {
    let px = x;
    let pz = z;
    for (const circle of circles) {
      const dx = px - circle.x;
      const dz = pz - circle.z;
      const min = circle.r + radius;
      const d = Math.hypot(dx, dz);
      if (d >= min) continue;
      const ux = d > 0.001 ? dx / d : 1;
      const uz = d > 0.001 ? dz / d : 0;
      px = circle.x + ux * min;
      pz = circle.z + uz * min;
      const vn = this.velX * ux + this.velZ * uz;
      if (vn < 0) {
        this.velX -= vn * ux;
        this.velZ -= vn * uz;
      }
    }
    return { x: px, y: pz };
  }

  navigateHospitalExit(): void {
    const target = this.hospitalTargets().find((t) => t.type === 'exit');
    if (target) this.navigateHospitalTarget(target);
  }

  navigateHospitalInteraction(target: InteractTarget): void {
    const found = this.hospitalTargets().find((t) => t.id === target.id && t.type === target.type);
    if (found) this.navigateHospitalTarget(found);
  }

  private hospitalTargets(): HospitalTarget[] {
    const { area } = getCase();
    if (!isLayeredIndoorArea(area)) return [];
    const room = INDOORS[area];
    const candidates = area === 'migration' ? MIGRATION_TARGETS : area === 'apartment' ? APARTMENT_TARGETS
      : area === 'ward' ? WARD_TARGETS : HOSPITAL_TARGETS;
    const targets = candidates.filter((t) => t.type !== 'evidence'
      || (room.spots.includes(t.id)
        && (t.id !== 'E_MIGRATION' || caseAccess('ai'))
        && EVIDENCE.some((e) => e.id === t.id && spotInScene(e))));
    for (const id of room.npcs) {
      const npc = NPC_BY_ID[id];
      if (id === 'ai') {
        const index = targets.findIndex((target) => target.id === 'E_MIGRATION');
        if (index !== -1) {
          const receiver = { ...targets[index], type: 'npc' as const, id, label: `问询${npc.name}` };
          if (hasEvidence('E_MIGRATION')) targets.splice(index, 1, receiver);
          else targets.push(receiver);
        }
        continue;
      }
      const point = this.layeredNpcPoint(id);
      const t = point && hospitalNpcTarget(npc.id, npc.name, point, this.layeredProjection.project);
      if (t) targets.push(t);
    }
    return targets;
  }

  private layeredNpcPoint(id: NpcId): Vec | undefined {
    if (this.area() === 'apartment') return id === 'chen' ? APARTMENT_NPCS.chen : undefined;
    if (this.area() === 'migration') return id === 'shao' ? MIGRATION_NPCS.shao : undefined;
    return HOSPITAL_NPCS[id];
  }

  private hospitalHits(art: Vec): HospitalTarget[] {
    const extra = this.w <= 760 || window.matchMedia('(pointer: coarse)').matches
      ? Math.max(0, 12 / this.indoorScale - 18) : 0;
    return this.hospitalTargets().filter(({ hit }) => art.x >= hit.x - extra
      && art.x <= hit.x + hit.w + extra && art.y >= hit.y - extra && art.y <= hit.y + hit.h + extra)
      .sort((a, b) => {
        const score = (t: HospitalTarget) => Math.hypot((art.x - t.hit.x - t.hit.w / 2) / t.hit.w,
          (art.y - t.hit.y - t.hit.h / 2) / t.hit.h);
        return score(a) - score(b);
      });
  }

  private navigateHospitalTarget(target: HospitalTarget): void {
    const c = getCase();
    if (!isLayeredIndoorArea(c.area)) return;
    const map = this.hospitalMap;
    this.clearHospitalNavigation();
    if ((target.type === 'enter' && !caseAccess(target.id)) || (target.type === 'truth' && !truthRoomUnlocked())) {
      this.cb.onToast(LOCKED_LOCATION_MESSAGE);
      return;
    }
    if (this.canInteractWithLayeredTarget(c.indoor, target, map)) {
      this.fire({ type: target.type, id: target.id });
      return;
    }
    const approaches = [...target.approaches].filter((p) => isFree(p, map)
      && this.canInteractWithLayeredTarget(p, target, map)).sort((a, b) =>
      Math.hypot(a.x - c.indoor.x, a.y - c.indoor.y) - Math.hypot(b.x - c.indoor.x, b.y - c.indoor.y));
    for (const approach of approaches) {
      const path = findHospitalPath(c.indoor, approach, map);
      if (!path.length) continue;
      this.navPath = path;
      this.navTarget = { ...approach };
      this.pending = { type: target.type, id: target.id };
      this.marker = { ...approach, born: this.elapsed, indoor: true };
      this.cb.onToast(`前往：${target.label}`);
      return;
    }
    this.cb.onToast('没有可到达的交互位置，请从通道另一侧接近。');
  }

  private clearHospitalNavigation(): void {
    this.navPath = [];
    this.navTarget = null;
    this.pending = null;
    this.navStuck = 0;
    this.marker = null;
    this.velX = 0;
    this.velZ = 0;
  }

  private navigateHospitalGround(point: Vec): void {
    const target = nearestFree(point, this.hospitalMap);
    if (!target) return;
    const path = findHospitalPath(getCase().indoor, target, this.hospitalMap);
    this.clearHospitalNavigation();
    if (!path.length) {
      this.cb.onToast('这里没有连通的通路。');
      return;
    }
    this.navPath = path;
    this.navTarget = target;
    this.marker = { ...target, born: this.elapsed, indoor: true };
  }

  private updateHospital(dt: number): void {
    const c = getCase();
    let ix = Number(this.keys.has('d') || this.keys.has('arrowright'))
      - Number(this.keys.has('a') || this.keys.has('arrowleft')) + this.joystick.x;
    let iy = Number(this.keys.has('s') || this.keys.has('arrowdown'))
      - Number(this.keys.has('w') || this.keys.has('arrowup')) + this.joystick.y;
    const manual = Math.hypot(ix, iy) > 0.08;
    if (manual && this.navTarget) this.clearHospitalNavigation();
    let tx = 0;
    let ty = 0;
    if (manual) {
      const magnitude = Math.min(1, Math.hypot(ix, iy));
      const projection = this.layeredProjection;
      const origin = projection.project({ x: 0, y: 0 });
      const delta = projection.unproject({ x: origin.x + ix, y: origin.y + iy });
      const length = Math.hypot(delta.x, delta.y);
      tx = delta.x / length * magnitude;
      ty = delta.y / length * magnitude;
    } else if (this.navPath.length) {
      const p = this.navPath[0];
      const dx = p.x - c.indoor.x;
      const dy = p.y - c.indoor.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 10) this.navPath.shift();
      else { tx = dx / distance; ty = dy / distance; }
    }
    const sprint = this.keys.has('shift') || Math.hypot(this.joystick.x, this.joystick.y) > 0.94;
    const speed = PLAYER_SPEED * (sprint ? SPRINT_MULT : 1);
    const k = 1 - Math.exp(-(tx || ty ? 14 : 18) * dt);
    this.velX += (tx * speed - this.velX) * k;
    this.velZ += (ty * speed - this.velZ) * k;
    let delta = { x: this.velX * dt, y: this.velZ * dt };
    if (!manual && this.navPath.length) {
      const p = this.navPath[0];
      const distance = Math.hypot(p.x - c.indoor.x, p.y - c.indoor.y);
      if (distance < Math.hypot(delta.x, delta.y)) delta = { x: p.x - c.indoor.x, y: p.y - c.indoor.y };
    }
    const next = moveWithCollision(c.indoor, delta, this.hospitalMap);
    this.velX = (next.x - c.indoor.x) / dt;
    this.velZ = (next.y - c.indoor.y) / dt;
    c.indoor = next;
    const screenVX = this.velX - this.velZ;
    if (Math.abs(screenVX) > 6) this.facing = screenVX > 0 ? 1 : -1;
  }

  private indoorBlockers(): Circle[] {
    const area = this.area();
    return NPCS.filter((n) => n.area === area).map((n) => ({ x: n.x, z: n.y, r: NPC_RADIUS }));
  }

  private updateIndoor(dt: number): void {
    const c = getCase();
    if (isLayeredIndoorArea(c.area)) {
      this.updateHospital(dt);
      return;
    }
    const def = INDOORS[c.area as Exclude<AreaId, 'street'>];
    if (!def) return;
    let ix = 0;
    let iy = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) iy -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) iy += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) ix -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) ix += 1;
    ix += this.joystick.x;
    iy += this.joystick.y;

    let tx = 0;
    let ty = 0;
    let navigating = false;
    if (this.navPath.length) {
      const target = this.navPath[0];
      const dx = target.x - c.indoor.x;
      const dy = target.y - c.indoor.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) this.navPath.shift();
      else {
        tx = dx / dist;
        ty = dy / dist;
        navigating = true;
      }
    }
    if (!navigating) {
      const len = Math.hypot(ix, iy);
      if (len > 0.08) {
        ix /= Math.max(1, len);
        iy /= Math.max(1, len);
        tx = ix;
        ty = iy;
      }
    }

    const sprint = this.keys.has('shift') || Math.hypot(this.joystick.x, this.joystick.y) > 0.94;
    const speed = PLAYER_SPEED * (sprint ? SPRINT_MULT : 1);
    const accel = tx || ty ? 11 : 16;
    const k = 1 - Math.exp(-accel * dt);
    this.velX += (tx * speed - this.velX) * k;
    this.velZ += (ty * speed - this.velZ) * k;
    if (!tx && !ty && Math.hypot(this.velX, this.velZ) < 2) {
      this.velX = 0;
      this.velZ = 0;
    }

    let nx = c.indoor.x + this.velX * dt;
    let ny = c.indoor.y + this.velZ * dt;
    if (nx < def.walk.x1 || nx > def.walk.x2) this.velX = 0;
    if (ny < def.walk.y1 || ny > def.walk.y2) this.velZ = 0;
    nx = Math.max(def.walk.x1, Math.min(def.walk.x2, nx));
    ny = Math.max(def.walk.y1, Math.min(def.walk.y2, ny));
    const pushed = this.pushCircles(nx, ny, this.indoorBlockers(), PLAYER_RADIUS * 0.6);
    c.indoor.x = Math.max(def.walk.x1, Math.min(def.walk.x2, pushed.x));
    c.indoor.y = Math.max(def.walk.y1, Math.min(def.walk.y2, pushed.y));
    if (Math.abs(this.velX) > 6) this.facing = this.velX > 0 ? 1 : -1;

    if (this.moving && this.elapsed - this.lastStep > (sprint ? 0.18 : 0.3)) {
      this.lastStep = this.elapsed;
      this.ripples.push({
        x: c.indoor.x,
        y: c.indoor.y,
        born: this.elapsed,
        life: sprint ? 0.6 : 0.8,
        r: sprint ? 16 : 11,
        color: sprint ? 'rgba(150,230,255,0.3)' : 'rgba(130,200,230,0.2)',
        indoor: true,
      });
    }

    this.syncIndoorCamera(false, dt);
  }

  private syncIndoorCamera(instant: boolean, dt = 0.016): void {
    const c = getCase();
    if (c.area === 'street') return;
    const def = INDOORS[c.area];
    if (!def) return;
    let baseScale: number;
    let baseCamX: number;
    let baseCamY: number;
    if (isLayeredIndoorArea(c.area)) {
      const camera = hospitalCamera(this.w, this.h, def.width, def.height);
      baseScale = camera.scale;
      baseCamX = -camera.x / camera.scale;
      baseCamY = -camera.y / camera.scale;
    } else {
      baseScale = Math.max(this.w / def.width, this.h / def.height) * 0.96;
      const viewW = this.w / baseScale;
      const viewH = this.h / baseScale;
      const targetX = viewW >= def.width ? (def.width - viewW) / 2 : Math.max(0, Math.min(def.width - viewW, c.indoor.x - viewW / 2));
      const targetY = viewH >= def.height ? (def.height - viewH) / 2 : Math.max(0, Math.min(def.height - viewH, c.indoor.y - viewH / 2));
      if (instant || !this.baseReady) {
        this.baseCamX = targetX;
        this.baseCamY = targetY;
      } else {
        const k = 1 - Math.exp(-7 * dt);
        this.baseCamX += (targetX - this.baseCamX) * k;
        this.baseCamY += (targetY - this.baseCamY) * k;
      }
      this.baseReady = true;
      baseCamX = this.baseCamX;
      baseCamY = this.baseCamY;
    }
    this.indoorBaseScale = baseScale;
    const zoom = this.indoorZoom;
    const scale = baseScale * zoom;
    const viewW = this.w / scale;
    const viewH = this.h / scale;
    const baseCx = baseCamX + (this.w / baseScale) / 2;
    const baseCy = baseCamY + (this.h / baseScale) / 2;
    let cx = this.indoorFocus ? this.indoorFocus.x : baseCx;
    let cy = this.indoorFocus ? this.indoorFocus.y : baseCy;
    if (this.indoorFocus) {
      // Keep the player from walking off-screen: nudge the view only when they reach the edge.
      const mx = this.w * 0.08;
      const my = this.h * 0.08;
      const playerArt = isLayeredIndoorArea(c.area) ? this.layeredFeet(c.indoor) : c.indoor;
      const px = (playerArt.x - (cx - viewW / 2)) * scale;
      const py = (playerArt.y - (cy - viewH / 2)) * scale;
      if (px < mx) cx -= (mx - px) / scale;
      else if (px > this.w - mx) cx += (px - (this.w - mx)) / scale;
      if (py < my) cy -= (my - py) / scale;
      else if (py > this.h - my) cy += (py - (this.h - my)) / scale;
    }
    if (viewW < def.width) cx = Math.max(viewW / 2, Math.min(def.width - viewW / 2, cx));
    else cx = baseCx;
    if (viewH < def.height) cy = Math.max(viewH / 2, Math.min(def.height - viewH / 2, cy));
    else cy = baseCy;
    if (this.indoorFocus && Math.abs(cx - this.indoorFocus.x) > 0.5) this.indoorFocus.x = cx;
    if (this.indoorFocus && Math.abs(cy - this.indoorFocus.y) > 0.5) this.indoorFocus.y = cy;
    this.indoorScale = scale;
    this.indoorCamX = cx - viewW / 2;
    this.indoorCamY = cy - viewH / 2;
  }

  private updateNearestStreet(x: number, z: number): void {
    let best: { target: InteractTarget; label: string; dist: number } | null = null;
    for (const node of STREET_NODES) {
      if (node.decor) continue;
      if (!node.area && !nodeUnlocked(node.id)) continue;
      if (!node.area && node.evidence && evidenceCollected(node.evidence)) continue;
      const d = Math.hypot(node.door.x - x, node.door.z - z);
      if (d < 118) {
        const label = node.id === 'crossing' ? '查看 事故路口' : node.area ? `进入 ${node.name}` : `调查 ${node.name}`;
        if (!best || d < best.dist) {
          best = {
            target: node.area
              ? { type: 'enter', id: node.area }
              : node.evidence
                ? { type: 'evidence', id: node.evidence }
                : { type: 'crossing', id: 'crossing' },
            label: `E · ${label}`,
            dist: d,
          };
        }
      }
    }
    this.nearest = best?.target ?? null;
    this.nearestLabel = best?.label ?? null;
  }

  private updateNearestIndoor(): void {
    const c = getCase();
    if (isLayeredIndoorArea(c.area)) {
      const target = this.hospitalTargets().filter((t) => this.canInteractWithLayeredTarget(c.indoor, t))
        .sort((a, b) => Math.hypot(a.point.x - c.indoor.x, a.point.y - c.indoor.y)
          - Math.hypot(b.point.x - c.indoor.x, b.point.y - c.indoor.y))[0];
      this.nearest = target ? { type: target.type, id: target.id } : null;
      this.nearestLabel = target ? `E · ${target.label}` : null;
      return;
    }
    const area = c.area;
    let best: { target: InteractTarget; label: string; dist: number } | null = null;
    for (const npc of NPCS.filter((n) => n.area === area)) {
      const d = Math.hypot(npc.x - c.indoor.x, npc.y - c.indoor.y);
      if (d < 92 && (!best || d < best.dist)) {
        best = { target: { type: 'npc', id: npc.id }, label: `E · 与 ${npc.name} 对话`, dist: d };
      }
    }
    for (const spot of EVIDENCE.filter((e) => e.area === area && spotInScene(e))) {
      const d = Math.hypot(spot.x - c.indoor.x, spot.y - c.indoor.y);
      if (d < 82 && (!best || d < best.dist)) {
        const label = spot.id === 'E_TRUTH' ? `E · ${truthRoomUnlocked() ? '前往真相室' : '查看顶层电梯'}` : `E · 查看 ${spot.name}`;
        best = { target: { type: spot.id === 'E_TRUTH' ? 'truth' : 'evidence', id: spot.id }, label, dist: d };
      }
    }
    this.nearest = best?.target ?? null;
    this.nearestLabel = best?.label ?? null;
  }

  private streetScale(): number {
    return this.streetBaseScale * this.zoom;
  }

  private project(x: number, z: number, height = 0): Projected {
    const s = this.streetScale();
    const sin = Math.sin(this.camYaw);
    const cos = Math.cos(this.camYaw);
    const dx = x - this.camX;
    const dz = z - this.camZ;
    const rx = dx * cos - dz * sin;
    const rz = dx * sin + dz * cos;
    return {
      x: this.w / 2 + rx * s,
      y: this.h * GROUND_Y + rz * s * ISO_Y - height * s * H_WALL,
      v: rz,
      scale: s,
    };
  }

  private unproject(sx: number, sy: number): Vec {
    const s = this.streetScale();
    const sin = Math.sin(this.camYaw);
    const cos = Math.cos(this.camYaw);
    const rx = (sx - this.w / 2) / s;
    const rz = (sy - this.h * GROUND_Y) / (s * ISO_Y);
    return { x: this.camX + rx * cos + rz * sin, y: this.camZ - rx * sin + rz * cos };
  }

  private nodeScreenBox(node: StreetNodeDef): { minX: number; minY: number; maxX: number; maxY: number } | null {
    const hw = node.w / 2;
    const hd = node.d / 2;
    const pts = [
      this.project(node.x - hw, node.z - hd, 0),
      this.project(node.x + hw, node.z - hd, 0),
      this.project(node.x + hw, node.z + hd, 0),
      this.project(node.x - hw, node.z + hd, 0),
      this.project(node.x - hw, node.z - hd, node.h),
      this.project(node.x + hw, node.z - hd, node.h),
      this.project(node.x + hw, node.z + hd, node.h),
      this.project(node.x - hw, node.z + hd, node.h),
    ];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    if (maxX < 0 || minX > this.w) return null;
    return { minX, minY, maxX, maxY };
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    const area = this.area();
    if (area === 'street') this.renderStreet();
    else this.renderIndoor();
    this.renderMini();
  }

  private quadPath(pts: Vec[]): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  }

  private fillQuad(pts: Vec[], fill: string, stroke?: string): void {
    const ctx = this.ctx;
    this.quadPath(pts);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  private renderStreet(): void {
    const ctx = this.ctx;
    this.drawCityGround();
    this.drawGroundProps();

    const labels: Array<{ x: number; y: number; node: StreetNodeDef }> = [];
    const drawables: Array<{ v: number; draw: () => void }> = [];
    for (const node of STREET_NODES) {
      if (node.kind !== 'building') continue;
      const p = this.project(node.x, node.z, 0);
      drawables.push({ v: p.v, draw: () => this.drawBuilding(node, labels) });
    }
    for (const lamp of LAMPS) {
      const p = this.project(lamp.x, lamp.z, 0);
      drawables.push({ v: p.v, draw: () => this.drawLamp(lamp.x, lamp.z) });
    }
    for (const tree of TREES) {
      const p = this.project(tree.x, tree.z, 0);
      drawables.push({ v: p.v, draw: () => this.drawTree(tree.x, tree.z) });
    }
    const c = getCase();
    const player = this.project(c.street.x, c.street.z, 0);
    drawables.push({ v: player.v + 0.2, draw: () => this.drawPlayer(player) });
    drawables.sort((a, b) => a.v - b.v);
    for (const d of drawables) d.draw();

    for (const label of labels) this.drawNodeLabel(label.node, label.x, label.y);

    this.drawDust(false);
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    const haze = ctx.createLinearGradient(0, 0, 0, this.h);
    haze.addColorStop(0, 'rgba(255,176,104,0.24)');
    haze.addColorStop(0.32, 'rgba(255,176,104,0.06)');
    haze.addColorStop(0.75, 'rgba(255,176,104,0)');
    haze.addColorStop(1, 'rgba(92,40,48,0.16)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, this.w, this.h);
    const glare = ctx.createRadialGradient(this.w * 0.92, -this.h * 0.04, 0, this.w * 0.92, -this.h * 0.04, this.h * 0.95);
    glare.addColorStop(0, 'rgba(255,222,150,0.30)');
    glare.addColorStop(0.45, 'rgba(255,170,96,0.08)');
    glare.addColorStop(1, 'rgba(255,170,96,0)');
    ctx.fillStyle = glare;
    ctx.fillRect(0, 0, this.w, this.h);
    const tint = ctx.createRadialGradient(this.w / 2, this.h * 0.52, this.h * 0.25, this.w / 2, this.h * 0.56, this.h * 1.05);
    tint.addColorStop(0, 'rgba(60,24,30,0)');
    tint.addColorStop(0.75, 'rgba(60,24,30,0.12)');
    tint.addColorStop(1, 'rgba(48,18,26,0.28)');
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.restore();
  }

  private drawCityGround(): void {
    const ctx = this.ctx;
    const b = STREET_BOUNDS;
    const slab = [
      this.project(b.x1, b.z1, 0),
      this.project(b.x2, b.z1, 0),
      this.project(b.x2, b.z2, 0),
      this.project(b.x1, b.z2, 0),
    ];
    const slabGrad = ctx.createLinearGradient(0, Math.min(...slab.map((p) => p.y)), 0, Math.max(...slab.map((p) => p.y)));
    slabGrad.addColorStop(0, '#a88462');
    slabGrad.addColorStop(1, '#8a6a50');
    this.quadPath(slab);
    ctx.fillStyle = slabGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,226,180,0.3)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.save();
    ctx.strokeStyle = 'rgba(92,62,44,0.16)';
    ctx.lineWidth = 1;
    for (let x = b.x1 + 80; x < b.x2; x += 80) this.line3(x, b.z1, x, b.z2);
    for (let z = b.z1 + 80; z < b.z2; z += 80) this.line3(b.x1, z, b.x2, z);
    ctx.restore();

    for (const walk of SIDEWALKS) this.fillRoad(walk, '#efeae2', 'rgba(208,203,196,0.55)');
    ctx.save();
    ctx.strokeStyle = 'rgba(120,88,64,0.32)';
    ctx.lineWidth = 1;
    for (const walk of SIDEWALKS) {
      if (walk.d > walk.w) {
        for (let z = walk.z + 60; z < walk.z + walk.d; z += 60) this.line3(walk.x, z, walk.x + walk.w, z);
      } else {
        for (let x = walk.x + 60; x < walk.x + walk.w; x += 60) this.line3(x, walk.z, x, walk.z + walk.d);
      }
    }
    ctx.restore();
    for (const road of ROADS) this.fillRoad(road, '#4b5058', 'rgba(34,38,44,0.65)');
    ctx.save();
    ctx.strokeStyle = 'rgba(232,206,170,0.55)';
    ctx.lineWidth = 2;
    for (const road of ROADS) {
      this.quadPath([
        this.project(road.x, road.z, 0),
        this.project(road.x + road.w, road.z, 0),
        this.project(road.x + road.w, road.z + road.d, 0),
        this.project(road.x, road.z + road.d, 0),
      ]);
      ctx.stroke();
    }
    ctx.restore();
    this.drawLaneMarks();

    for (let i = -3; i <= 3; i += 1) {
      const x = i * 30;
      this.fillQuad(
        [this.project(x - 10, 790, 0), this.project(x + 10, 790, 0), this.project(x + 10, 990, 0), this.project(x - 10, 990, 0)],
        'rgba(255,244,226,0.62)',
      );
    }
    for (let i = -3; i <= 3; i += 1) {
      const z = 120 + i * 30;
      this.fillQuad(
        [this.project(-300, z - 10, 0), this.project(-200, z - 10, 0), this.project(-200, z + 10, 0), this.project(-300, z + 10, 0)],
        'rgba(255,244,226,0.5)',
      );
    }

    for (const p of PUDDLES) {
      const pt = this.project(p.x, p.z, 0);
      const rx = Math.max(5, pt.scale * p.r);
      const ry = Math.max(2, rx * ISO_Y);
      ctx.save();
      const grad = ctx.createRadialGradient(pt.x - rx * 0.2, pt.y - ry * 0.2, 1, pt.x, pt.y, rx);
      grad.addColorStop(0, p.c);
      grad.addColorStop(0.7, 'rgba(214,132,96,0.18)');
      grad.addColorStop(1, 'rgba(120,80,70,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(238,244,250,0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, rx * (0.55 + 0.1 * Math.sin(this.elapsed * 1.4 + p.x)), ry * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    this.drawCrossingGround();
  }

  private line3(x1: number, z1: number, x2: number, z2: number, h = 0): void {
    const a = this.project(x1, z1, h);
    const b = this.project(x2, z2, h);
    if ((a.x < -40 && b.x < -40) || (a.x > this.w + 40 && b.x > this.w + 40) || (a.y < -40 && b.y < -40) || (a.y > this.h + 40 && b.y > this.h + 40)) return;
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  private fillRoad(road: Rect, fill: string, stroke: string): void {
    this.fillQuad(
      [
        this.project(road.x, road.z, 0),
        this.project(road.x + road.w, road.z, 0),
        this.project(road.x + road.w, road.z + road.d, 0),
        this.project(road.x, road.z + road.d, 0),
      ],
      fill,
      stroke,
    );
  }

  private drawLaneMarks(): void {
    for (let z = -900; z < 1160; z += 150) {
      if (z > 700 && z < 1000) continue;
      this.fillQuad(
        [this.project(-6, z, 0), this.project(6, z, 0), this.project(6, z + 76, 0), this.project(-6, z + 76, 0)],
        'rgba(255,214,120,0.72)',
      );
    }
    for (let x = -1280; x < 1320; x += 170) {
      if (x > -320 && x < 240) continue;
      for (const z of [0, 920]) {
        this.fillQuad(
          [this.project(x, z - 6, 0), this.project(x + 84, z - 6, 0), this.project(x + 84, z + 6, 0), this.project(x, z + 6, 0)],
          'rgba(255,236,200,0.6)',
        );
      }
    }
  }

  private drawCrossingGround(): void {
    const node = STREET_NODE_BY_ID.crossing;
    if (!node) return;
    const unlocked = nodeUnlocked('crossing');
    const p = this.project(node.x, node.z, 0);
    const ctx = this.ctx;
    const rx = Math.max(22, p.scale * 95);
    const ry = rx * ISO_Y;
    ctx.save();
    ctx.globalAlpha = unlocked ? 0.95 : 0.45;
    ctx.strokeStyle = unlocked ? 'rgba(255,250,236,0.75)' : 'rgba(238,244,250,0.35)';
    ctx.lineWidth = 1.6;
    for (let i = -2; i <= 2; i += 1) {
      ctx.beginPath();
      ctx.ellipse(p.x + i * rx * 0.3, p.y, rx * 0.13, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (unlocked) {
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 2.2);
      const grad = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, rx);
      grad.addColorStop(0, `rgba(255,248,230,${0.22 + pulse * 0.16})`);
      grad.addColorStop(1, 'rgba(255,248,230,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private shadowTip(x: number, z: number, height: number): Projected {
    return this.project(x + SUN_SHADOW.x * height, z + SUN_SHADOW.z * height, 0);
  }

  private drawGroundProps(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = SHADOW_COLOR;
    for (const node of STREET_NODES) {
      if (node.kind !== 'building') continue;
      const hw = node.w / 2;
      const hd = node.d / 2;
      const corners = [
        [node.x - hw, node.z - hd],
        [node.x + hw, node.z - hd],
        [node.x + hw, node.z + hd],
        [node.x - hw, node.z + hd],
      ];
      const pts: Vec[] = [];
      for (const [x, z] of corners) {
        pts.push(this.project(x, z, 0));
        pts.push(this.shadowTip(x, z, node.h));
      }
      const hull = convexHull(pts);
      if (hull.length < 3) continue;
      ctx.beginPath();
      ctx.moveTo(hull[0].x, hull[0].y);
      for (let i = 1; i < hull.length; i += 1) ctx.lineTo(hull[i].x, hull[i].y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.lineCap = 'round';
    for (const tree of TREES) {
      const base = this.project(tree.x, tree.z, 0);
      const crown = this.shadowTip(tree.x, tree.z, 520);
      ctx.strokeStyle = SHADOW_COLOR;
      ctx.lineWidth = Math.max(2, base.scale * 14);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(crown.x, crown.y);
      ctx.stroke();
      ctx.fillStyle = SHADOW_COLOR;
      ctx.beginPath();
      ctx.ellipse(crown.x, crown.y, base.scale * 96, base.scale * 96 * ISO_Y, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const lamp of LAMPS) {
      const base = this.project(lamp.x, lamp.z, 0);
      const tip = this.shadowTip(lamp.x, lamp.z, 420);
      ctx.strokeStyle = SHADOW_COLOR;
      ctx.lineWidth = Math.max(1.5, base.scale * 6);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();
    }
    const c = getCase();
    const pb = this.project(c.street.x, c.street.z, 0);
    const pt = this.shadowTip(c.street.x, c.street.z, STREET_PLAYER_HEIGHT * 0.9);
    const ang = Math.atan2(pt.y - pb.y, pt.x - pb.x);
    const len = Math.hypot(pt.x - pb.x, pt.y - pb.y);
    const shadowWidth = Math.max(4, pb.scale * 26 * STREET_PLAYER_SCALE);
    ctx.fillStyle = 'rgba(70,34,40,0.32)';
    ctx.beginPath();
    ctx.ellipse((pb.x + pt.x) / 2, (pb.y + pt.y) / 2, len / 2, shadowWidth, ang, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    for (const tree of TREES) {
      const ring = [
        this.project(tree.x - 58, tree.z - 58, 0),
        this.project(tree.x + 58, tree.z - 58, 0),
        this.project(tree.x + 58, tree.z + 58, 0),
        this.project(tree.x - 58, tree.z + 58, 0),
      ];
      this.fillQuad(ring, '#8a6a4e', 'rgba(255,230,196,0.45)');
      const inner = [
        this.project(tree.x - 46, tree.z - 46, 0),
        this.project(tree.x + 46, tree.z - 46, 0),
        this.project(tree.x + 46, tree.z + 46, 0),
        this.project(tree.x - 46, tree.z + 46, 0),
      ];
      this.fillQuad(inner, '#6f6a3c');
    }

    for (const lamp of LAMPS) {
      const p = this.project(lamp.x, lamp.z, 0);
      const r = p.scale * 110;
      const grad = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, r);
      grad.addColorStop(0, 'rgba(255,214,140,0.26)');
      grad.addColorStop(1, 'rgba(255,214,140,0)');
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1, ISO_Y);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (const r of this.ripples) {
      if (r.indoor) continue;
      const p = this.project(r.x, r.y, 0);
      const t = (this.elapsed - r.born) / r.life;
      const rad = r.r * p.scale * (0.5 + t * 1.6);
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.fillStyle = r.color;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - t * 6, rad, rad * ISO_Y, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (this.marker && !this.marker.indoor) {
      const t = (this.elapsed - this.marker.born) / 1.4;
      if (t < 1) {
        const p = this.project(this.marker.x, this.marker.y, 0);
        const rad = 16 + t * 26;
        ctx.save();
        ctx.globalAlpha = (1 - t) * 0.9;
        ctx.strokeStyle = 'rgba(255,248,226,0.95)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, rad * p.scale, rad * p.scale * ISO_Y, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private wallFrame(node: StreetNodeDef, key: WallKey): WallFrame {
    const hw = node.w / 2;
    const hd = node.d / 2;
    const x1 = node.x - hw;
    const x2 = node.x + hw;
    const z1 = node.z - hd;
    const z2 = node.z + hd;
    if (key === 'front') return { ax: x1, az: z2, bx: x2, bz: z2, nx: 0, nz: 1, len: node.w };
    if (key === 'back') return { ax: x2, az: z1, bx: x1, bz: z1, nx: 0, nz: -1, len: node.w };
    if (key === 'right') return { ax: x2, az: z2, bx: x2, bz: z1, nx: 1, nz: 0, len: node.d };
    return { ax: x1, az: z1, bx: x1, bz: z2, nx: -1, nz: 0, len: node.d };
  }

  private wp(f: WallFrame, along: number, height: number, out = 0): Projected {
    const u = along / f.len;
    return this.project(f.ax + (f.bx - f.ax) * u + f.nx * out, f.az + (f.bz - f.az) * u + f.nz * out, height);
  }

  private wallRect(f: WallFrame, a0: number, a1: number, h0: number, h1: number, out = 0): Projected[] {
    return [this.wp(f, a0, h0, out), this.wp(f, a1, h0, out), this.wp(f, a1, h1, out), this.wp(f, a0, h1, out)];
  }

  private drawBox(x: number, z: number, w: number, d: number, y0: number, h: number, base: Rgb): void {
    const hw = w / 2;
    const hd = d / 2;
    const frames: Array<{ ax: number; az: number; bx: number; bz: number; nx: number; nz: number }> = [
      { ax: x - hw, az: z + hd, bx: x + hw, bz: z + hd, nx: 0, nz: 1 },
      { ax: x + hw, az: z - hd, bx: x - hw, bz: z - hd, nx: 0, nz: -1 },
      { ax: x + hw, az: z + hd, bx: x + hw, bz: z - hd, nx: 1, nz: 0 },
      { ax: x - hw, az: z - hd, bx: x - hw, bz: z + hd, nx: -1, nz: 0 },
    ];
    const sin = Math.sin(this.camYaw);
    const cos = Math.cos(this.camYaw);
    for (const f of frames) {
      if (f.nx * sin + f.nz * cos <= 0.001) continue;
      const light = f.nx * SUN_TO.x + f.nz * SUN_TO.z;
      this.fillQuad(
        [this.project(f.ax, f.az, y0), this.project(f.bx, f.bz, y0), this.project(f.bx, f.bz, y0 + h), this.project(f.ax, f.az, y0 + h)],
        rgb(litColor(base, light, 0.92)),
      );
    }
    this.fillQuad(
      [this.project(x - hw, z - hd, y0 + h), this.project(x + hw, z - hd, y0 + h), this.project(x + hw, z + hd, y0 + h), this.project(x - hw, z + hd, y0 + h)],
      rgb(litColor(base, 0.9, 1.08)),
      'rgba(238,244,250,0.25)',
    );
  }

  private drawTank(x: number, z: number, y0: number, h: number, radius: number, base: Rgb): void {
    const ctx = this.ctx;
    const b = this.project(x, z, y0);
    const t = this.project(x, z, y0 + h);
    const r = radius * b.scale;
    const ry = r * ISO_Y;
    const body = ctx.createLinearGradient(b.x - r, 0, b.x + r, 0);
    body.addColorStop(0, rgb(litColor(base, -0.4, 0.9)));
    body.addColorStop(0.65, rgb(litColor(base, 0.9, 1)));
    body.addColorStop(1, rgb(litColor(base, 0.3, 0.95)));
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(b.x - r, t.y);
    ctx.lineTo(b.x - r, b.y);
    ctx.ellipse(b.x, b.y, r, ry, 0, Math.PI, 0, true);
    ctx.lineTo(b.x + r, t.y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgb(litColor(base, 1, 1.12));
    ctx.beginPath();
    ctx.ellipse(t.x, t.y, r, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,40,36,0.4)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 3; i += 1) {
      const y = b.y + (t.y - b.y) * (i / 3);
      ctx.beginPath();
      ctx.ellipse(b.x, y, r, ry, 0, 0, Math.PI);
      ctx.stroke();
    }
  }

  private drawBuilding(node: StreetNodeDef, labels: Array<{ x: number; y: number; node: StreetNodeDef }>): void {
    const ctx = this.ctx;
    const unlocked = node.decor ? true : nodeUnlocked(node.id);
    const style = BUILDING_STYLES[node.id] ?? BUILDING_STYLES.station;
    const hw = node.w / 2;
    const hd = node.d / 2;
    const topPts = [
      this.project(node.x - hw, node.z - hd, node.h),
      this.project(node.x + hw, node.z - hd, node.h),
      this.project(node.x + hw, node.z + hd, node.h),
      this.project(node.x - hw, node.z + hd, node.h),
    ];
    const basePts = [
      this.project(node.x - hw, node.z - hd, 0),
      this.project(node.x + hw, node.z - hd, 0),
      this.project(node.x + hw, node.z + hd, 0),
      this.project(node.x - hw, node.z + hd, 0),
    ];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of [...basePts, ...topPts]) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    if (maxX < -200 || minX > this.w + 200 || maxY < -260 || minY > this.h + 200) return;
    const c = getCase();
    const player = this.project(c.street.x, c.street.z, 0);
    const centerDepth = this.project(node.x, node.z, 0).v;
    const occludes = player.v < centerDepth && Math.abs(c.street.x - node.x) < hw + 34 && Math.abs(c.street.z - node.z) < hd + 34;

    const wallBase: Rgb = unlocked ? style.wall : desaturate(style.wall);
    const trim: Rgb = unlocked ? style.trim : desaturate(style.trim);
    const sin = Math.sin(this.camYaw);
    const cos = Math.cos(this.camYaw);
    const floors = Math.max(2, Math.round(node.h / 200));
    const floorH = node.h / floors;

    ctx.save();
    ctx.globalAlpha = occludes ? (unlocked ? 0.62 : 0.42) : 1;

    const keys: WallKey[] = ['back', 'left', 'right', 'front'];
    const visible = keys
      .map((key) => ({ key, f: this.wallFrame(node, key) }))
      .filter((w) => w.f.nx * sin + w.f.nz * cos > 0.001)
      .sort((a, b) => (a.f.nx * sin + a.f.nz * cos) - (b.f.nx * sin + b.f.nz * cos));

    for (const { key, f } of visible) {
      const light = f.nx * SUN_TO.x + f.nz * SUN_TO.z;
      const quad = this.wallRect(f, 0, f.len, 0, node.h);
      const topY = Math.min(quad[2].y, quad[3].y);
      const bottomY = Math.max(quad[0].y, quad[1].y);
      const grad = ctx.createLinearGradient(0, topY, 0, bottomY);
      grad.addColorStop(0, rgb(litColor(wallBase, light, 1.06)));
      grad.addColorStop(0.7, rgb(litColor(wallBase, light, 0.96)));
      grad.addColorStop(1, rgb(litColor(wallBase, light, 0.8)));
      this.quadPath(quad);
      ctx.fillStyle = grad;
      ctx.fill();
      if (light > 0.2) {
        const sheen = ctx.createLinearGradient(quad[0].x, 0, quad[1].x, 0);
        sheen.addColorStop(0, 'rgba(255,196,120,0)');
        sheen.addColorStop(1, `rgba(255,196,120,${0.16 * light})`);
        ctx.fillStyle = sheen;
        ctx.fill();
      }

      this.fillQuad(this.wallRect(f, 0, f.len, 0, 34), rgb(litColor(trim, light, 0.62)));
      for (let i = 1; i < floors; i += 1) {
        this.fillQuad(this.wallRect(f, 0, f.len, i * floorH - 6, i * floorH + 4, 2), rgb(litColor(trim, light, 0.95)));
      }
      this.fillQuad(this.wallRect(f, -6, f.len + 6, node.h - 26, node.h, 6), rgb(litColor(trim, light, 1.05)));
      this.fillQuad(this.wallRect(f, -6, f.len + 6, node.h - 30, node.h - 24, 8), rgb(litColor(trim, light, 0.72)));

      const isFront = key === 'front';
      const doorAlong = isFront ? Math.max(70, Math.min(f.len - 70, node.door.x - (node.x - hw))) : -999;
      const width = Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y);
      if (unlocked && width > 40) {
        this.drawFacadeWindows(node, f, light, floors, floorH, trim, isFront ? doorAlong : null, key);
      }
      if (!isFront && width > 30) {
        ctx.save();
        ctx.strokeStyle = rgb(litColor(trim, light, 0.55));
        ctx.lineWidth = Math.max(1.5, 3 * this.streetScale());
        const p1 = this.wp(f, 14, 0, 4);
        const p2 = this.wp(f, 14, node.h - 30, 4);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
      }
      if (isFront) this.drawFrontDetails(node, f, light, trim, style, doorAlong, unlocked);

      ctx.strokeStyle = 'rgba(70,40,40,0.35)';
      ctx.lineWidth = 1;
      this.quadPath(quad);
      ctx.stroke();
    }

    const roofBase: Rgb = unlocked ? style.roof : desaturate(style.roof);
    this.quadPath(topPts);
    ctx.fillStyle = rgb(litColor(roofBase, 0.9, 1.05));
    ctx.fill();
    ctx.strokeStyle = 'rgba(238,244,250,0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    const inset = 18;
    const inner = [
      this.project(node.x - hw + inset, node.z - hd + inset, node.h),
      this.project(node.x + hw - inset, node.z - hd + inset, node.h),
      this.project(node.x + hw - inset, node.z + hd - inset, node.h),
      this.project(node.x - hw + inset, node.z + hd - inset, node.h),
    ];
    this.fillQuad(inner, rgb(litColor(roofBase, 0.2, 0.82)), 'rgba(60,34,30,0.35)');
    if (unlocked) this.drawRoofDetails(node, style);

    ctx.restore();

    const baseCenter = this.project(node.x, node.z, 0);
    const onScreen = baseCenter.x > 70 && baseCenter.x < this.w - 70 && baseCenter.y > 30 && baseCenter.y < this.h + 60;
    if (onScreen) {
      labels.push({ x: Math.max(70, Math.min(this.w - 70, (minX + maxX) / 2)), y: Math.max(74, minY - 22), node });
    }

    if (!unlocked) {
      const p = this.project(node.x, node.z + hd, node.h * 0.55);
      ctx.save();
      ctx.fillStyle = 'rgba(255,240,214,0.7)';
      ctx.font = '700 26px "Cascadia Code", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('?', p.x, p.y);
      ctx.restore();
    }
  }

  private drawFacadeWindows(
    node: StreetNodeDef,
    f: WallFrame,
    light: number,
    floors: number,
    floorH: number,
    trim: Rgb,
    doorAlong: number | null,
    key: WallKey,
  ): void {
    const ctx = this.ctx;
    const cols = Math.max(1, Math.floor((f.len - 50) / 92));
    const gap = (f.len - 40) / cols;
    const winW = Math.min(52, gap * 0.56);
    const startFloor = node.id === 'store' && key === 'front' ? 1 : 0;
    for (let fl = startFloor; fl < floors; fl += 1) {
      const h0 = fl * floorH + floorH * 0.28 + (fl === 0 ? 14 : 0);
      const h1 = fl * floorH + floorH * 0.8;
      if (h1 > node.h - 32) continue;
      for (let ci = 0; ci < cols; ci += 1) {
        const mid = 20 + gap * (ci + 0.5);
        if (fl === 0 && doorAlong !== null && Math.abs(mid - doorAlong) < 70) continue;
        const a0 = mid - winW / 2;
        const a1 = mid + winW / 2;
        const frame = this.wallRect(f, a0 - 5, a1 + 5, h0 - 6, h1 + 6, 1);
        if (frame[1].x < -30 || frame[0].x > this.w + 30) continue;
        this.fillQuad(frame, rgb(litColor(trim, light, 1.02)));
        const glass = this.wallRect(f, a0, a1, h0, h1, 1.5);
        const seed = (Math.abs(Math.round(node.x * 0.37 + node.z * 0.11)) + fl * 7 + ci * 13 + key.length * 5) % 11;
        const lit = seed < 3;
        const g = ctx.createLinearGradient(0, Math.min(glass[2].y, glass[3].y), 0, Math.max(glass[0].y, glass[1].y));
        if (lit) {
          g.addColorStop(0, 'rgba(224,238,255,0.98)');
          g.addColorStop(1, 'rgba(255,176,96,0.92)');
        } else if (light > 0.1) {
          g.addColorStop(0, 'rgba(255,214,168,0.95)');
          g.addColorStop(0.45, 'rgba(206,132,110,0.95)');
          g.addColorStop(1, 'rgba(92,60,74,0.96)');
        } else {
          g.addColorStop(0, 'rgba(132,96,120,0.95)');
          g.addColorStop(1, 'rgba(66,46,62,0.96)');
        }
        this.quadPath(glass);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = rgb(litColor(trim, light, 0.78));
        ctx.lineWidth = 1;
        const m1 = this.wp(f, mid, h0, 1.6);
        const m2 = this.wp(f, mid, h1, 1.6);
        ctx.beginPath();
        ctx.moveTo(m1.x, m1.y);
        ctx.lineTo(m2.x, m2.y);
        const t1 = this.wp(f, a0, h0 + (h1 - h0) * 0.62, 1.6);
        const t2 = this.wp(f, a1, h0 + (h1 - h0) * 0.62, 1.6);
        ctx.moveTo(t1.x, t1.y);
        ctx.lineTo(t2.x, t2.y);
        ctx.stroke();
        this.fillQuad(this.wallRect(f, a0 - 8, a1 + 8, h0 - 12, h0 - 5, 6), rgb(litColor(trim, light, 1.12)));
        if (!lit && node.id === 'apartment' && (seed === 5 || seed === 8)) {
          this.fillQuad(this.wallRect(f, a0 - 2, a1 + 2, h0 - 4, h0 + 18, 14), 'rgba(120,96,70,0.85)');
          this.fillQuad(this.wallRect(f, a0, a1, h0 + 18, h0 + 26, 15), seed === 5 ? 'rgba(196,90,80,0.9)' : 'rgba(110,150,96,0.9)');
        }
      }
    }
  }

  private drawFrontDetails(
    node: StreetNodeDef,
    f: WallFrame,
    light: number,
    trim: Rgb,
    style: BuildingStyle,
    doorAlong: number,
    unlocked: boolean,
  ): void {
    const ctx = this.ctx;
    const doorW = node.id === 'hospital' || node.id === 'station' ? 120 : 76;
    const doorH = Math.min(170, node.h * 0.2);
    const step = [
      this.wp(f, doorAlong - doorW / 2 - 16, 0, 0),
      this.wp(f, doorAlong + doorW / 2 + 16, 0, 0),
      this.wp(f, doorAlong + doorW / 2 + 16, 0, 34),
      this.wp(f, doorAlong - doorW / 2 - 16, 0, 34),
    ];
    this.fillQuad(step, rgb(litColor(trim, 0.9, 0.98)), 'rgba(80,50,40,0.4)');
    this.fillQuad(this.wallRect(f, doorAlong - doorW / 2 - 10, doorAlong + doorW / 2 + 10, 0, doorH + 12, 1), rgb(litColor(trim, light, 0.85)));
    const door = this.wallRect(f, doorAlong - doorW / 2, doorAlong + doorW / 2, 0, doorH, 1.5);
    const dg = ctx.createLinearGradient(0, Math.min(door[2].y, door[3].y), 0, Math.max(door[0].y, door[1].y));
    if (unlocked) {
      dg.addColorStop(0, 'rgba(255,224,160,0.98)');
      dg.addColorStop(1, 'rgba(214,140,80,0.95)');
    } else {
      dg.addColorStop(0, 'rgba(110,88,92,0.95)');
      dg.addColorStop(1, 'rgba(70,54,60,0.95)');
    }
    this.quadPath(door);
    ctx.fillStyle = dg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,56,44,0.6)';
    ctx.lineWidth = 1;
    const dm1 = this.wp(f, doorAlong, 0, 1.6);
    const dm2 = this.wp(f, doorAlong, doorH, 1.6);
    ctx.beginPath();
    ctx.moveTo(dm1.x, dm1.y);
    ctx.lineTo(dm2.x, dm2.y);
    ctx.stroke();

    if (node.id === 'store') {
      const shop = this.wallRect(f, 24, f.len - 24, 26, doorH + 6, 1.2);
      const sg = ctx.createLinearGradient(0, Math.min(shop[2].y, shop[3].y), 0, Math.max(shop[0].y, shop[1].y));
      sg.addColorStop(0, 'rgba(255,240,200,0.95)');
      sg.addColorStop(1, 'rgba(250,206,140,0.9)');
      this.quadPath(shop);
      ctx.fillStyle = sg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(70,110,84,0.8)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      for (let a = 24 + 54; a < f.len - 24; a += 54) {
        const s1 = this.wp(f, a, 26, 1.4);
        const s2 = this.wp(f, a, doorH + 6, 1.4);
        ctx.beginPath();
        ctx.moveTo(s1.x, s1.y);
        ctx.lineTo(s2.x, s2.y);
        ctx.stroke();
      }
    }

    if (style.awning) {
      const a0 = node.id === 'store' ? 12 : doorAlong - doorW / 2 - 30;
      const a1 = node.id === 'store' ? f.len - 12 : doorAlong + doorW / 2 + 30;
      const top = doorH + 34;
      const stripes = Math.max(3, Math.round((a1 - a0) / 26));
      for (let i = 0; i < stripes; i += 1) {
        const s0 = a0 + ((a1 - a0) * i) / stripes;
        const s1 = a0 + ((a1 - a0) * (i + 1)) / stripes;
        const quad = [this.wp(f, s0, top, 0), this.wp(f, s1, top, 0), this.wp(f, s1, top - 40, 62), this.wp(f, s0, top - 40, 62)];
        this.fillQuad(quad, i % 2 === 0 ? style.awning[0] : style.awning[1]);
      }
      const lip = [this.wp(f, a0, top - 40, 62), this.wp(f, a1, top - 40, 62), this.wp(f, a1, top - 58, 62), this.wp(f, a0, top - 58, 62)];
      this.fillQuad(lip, style.awning[0], 'rgba(80,40,30,0.35)');
    }

    if (style.sign && unlocked) {
      const sTop = node.id === 'store' ? doorH + 110 : doorH + 96;
      const sw = Math.min(f.len - 40, Math.max(150, style.sign.length * 30));
      const sign = this.wallRect(f, f.len / 2 - sw / 2, f.len / 2 + sw / 2, sTop - 44, sTop, 4);
      this.fillQuad(sign, style.signBg ?? 'rgba(70,40,36,0.92)', 'rgba(238,244,250,0.5)');
      const center = this.wp(f, f.len / 2, sTop - 22, 5);
      const ss = this.streetScale();
      ctx.save();
      ctx.fillStyle = style.signFg ?? '#ffe7b8';
      ctx.font = `700 ${Math.max(8, 20 * ss)}px "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(style.sign, center.x, center.y);
      ctx.restore();
    }

    if (node.id === 'hospital' && unlocked) {
      const cx = f.len / 2;
      const cy = node.h - 120;
      this.fillQuad(this.wallRect(f, cx - 44, cx + 44, cy - 44, cy + 44, 4), 'rgba(250,244,232,0.96)', 'rgba(140,60,50,0.4)');
      this.fillQuad(this.wallRect(f, cx - 10, cx + 10, cy - 32, cy + 32, 5), '#d9483f');
      this.fillQuad(this.wallRect(f, cx - 32, cx + 32, cy - 10, cy + 10, 5), '#d9483f');
    }

    if (node.id === 'station' && unlocked) {
      const canopy = [this.wp(f, 10, doorH + 40, 0), this.wp(f, f.len - 10, doorH + 40, 0), this.wp(f, f.len - 10, doorH + 30, 110), this.wp(f, 10, doorH + 30, 110)];
      this.fillQuad(canopy, 'rgba(206,120,64,0.95)', 'rgba(80,40,30,0.4)');
      for (const a of [30, f.len / 2, f.len - 30]) {
        const p1 = this.wp(f, a, 0, 104);
        const p2 = this.wp(f, a, doorH + 30, 104);
        ctx.strokeStyle = 'rgba(80,54,46,0.9)';
        ctx.lineWidth = Math.max(1.5, 4 * this.streetScale());
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
    }

    if (node.tint && unlocked) {
      const s1 = this.wp(f, f.len - 26, 60, 3);
      const s2 = this.wp(f, f.len - 26, node.h - 60, 3);
      ctx.save();
      ctx.strokeStyle = style.accent;
      ctx.lineWidth = Math.max(2, 6 * this.streetScale());
      ctx.globalAlpha *= 0.85;
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y);
      ctx.lineTo(s2.x, s2.y);
      ctx.stroke();
      ctx.restore();
    }

    if (unlocked) {
      const dp = this.project(node.door.x, node.door.z, 0);
      const pulse = 0.55 + 0.35 * Math.sin(this.elapsed * 2 + node.x * 0.01);
      const r = Math.max(18, 70 * dp.scale);
      const glow = ctx.createRadialGradient(dp.x, dp.y, 2, dp.x, dp.y, r);
      glow.addColorStop(0, `rgba(255,236,190,${0.3 + pulse * 0.25})`);
      glow.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(dp.x, dp.y, r, r * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawRoofDetails(node: StreetNodeDef, style: BuildingStyle): void {
    const ctx = this.ctx;
    const hw = node.w / 2;
    const hd = node.d / 2;
    const y = node.h;
    const unit: Rgb = [196, 184, 168];
    if (node.id === 'hospital') {
      const p = this.project(node.x - hw * 0.35, node.z, y);
      const r = 70 * p.scale;
      ctx.save();
      ctx.fillStyle = 'rgba(96,84,76,0.9)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * ISO_Y, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,236,190,0.85)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,236,190,0.92)';
      ctx.font = `800 ${Math.max(8, 40 * p.scale)}px "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('H', p.x, p.y);
      ctx.restore();
      this.drawBox(node.x + hw * 0.32, node.z - 20, 110, 70, y, 70, unit);
      this.drawBox(node.x + hw * 0.62, node.z + 30, 60, 46, y, 40, unit);
    } else if (node.id === 'apartment' || node.id === 'school') {
      this.drawBox(node.x - hw * 0.3, node.z - 10, 60, 50, y, 50, unit);
      this.drawBox(node.x - hw * 0.3 + 10, node.z - 10, 24, 24, y + 50, 70, [150, 130, 120]);
      this.drawTank(node.x + hw * 0.35, node.z - 8, y, 90, 34, node.id === 'school' ? [176, 196, 196] : [190, 160, 130]);
    } else if (node.id === 'studio') {
      const sky = [
        this.project(node.x - 60, node.z - 40, y + 4),
        this.project(node.x + 60, node.z - 40, y + 4),
        this.project(node.x + 60, node.z + 30, y + 4),
        this.project(node.x - 60, node.z + 30, y + 4),
      ];
      this.fillQuad(sky, 'rgba(255,214,168,0.85)', 'rgba(90,60,70,0.7)');
    } else if (node.id === 'store') {
      this.drawBox(node.x - hw * 0.4, node.z - 20, 70, 46, y, 36, unit);
      this.drawBox(node.x + hw * 0.4, node.z - 20, 50, 40, y, 30, unit);
    } else if (node.id === 'station') {
      this.drawBox(node.x, node.z - 20, 90, 80, y, 150, [214, 196, 170]);
      const p = this.project(node.x, node.z + 20, y + 100);
      const r = 26 * p.scale;
      ctx.save();
      ctx.fillStyle = '#fff3dc';
      ctx.strokeStyle = 'rgba(90,60,50,0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y - r * 0.7);
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + r * 0.5, p.y + r * 0.1);
      ctx.stroke();
      ctx.restore();
    } else if (node.id === 'migration') {
      this.drawBox(node.x - hw * 0.25, node.z, 100, 90, y, 60, [200, 206, 210]);
      const base = this.project(node.x + hw * 0.4, node.z - 10, y);
      const top = this.project(node.x + hw * 0.4, node.z - 10, y + 260);
      ctx.save();
      ctx.strokeStyle = 'rgba(90,80,86,0.9)';
      ctx.lineWidth = Math.max(1.2, 4 * base.scale);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();
      const blink = 0.4 + 0.6 * Math.abs(Math.sin(this.elapsed * 1.6));
      ctx.fillStyle = `rgba(255,96,96,${blink})`;
      ctx.beginPath();
      ctx.arc(top.x, top.y, Math.max(2, 6 * base.scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (style.accent && node.h > 900 && node.id !== 'migration') {
      const top = this.project(node.x + hw - 40, node.z - hd + 40, y + 160);
      const base = this.project(node.x + hw - 40, node.z - hd + 40, y);
      ctx.save();
      ctx.strokeStyle = 'rgba(90,80,86,0.85)';
      ctx.lineWidth = Math.max(1, 3 * base.scale);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();
      ctx.fillStyle = `rgba(255,96,96,${0.4 + 0.6 * Math.abs(Math.sin(this.elapsed * 1.3))})`;
      ctx.beginPath();
      ctx.arc(top.x, top.y, Math.max(2, 5 * base.scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawNodeLabel(node: StreetNodeDef, x: number, y: number): void {
    if (node.decor) return;
    const ctx = this.ctx;
    const unlocked = nodeUnlocked(node.id);
    const collected = Boolean(!node.area && node.evidence && evidenceCollected(node.evidence));
    const sub = !unlocked ? '档案未解锁' : collected ? '线索已收入背包' : node.sub;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 13px "Microsoft YaHei", sans-serif';
    const nameW = ctx.measureText(node.name).width;
    ctx.font = '10px "Microsoft YaHei", sans-serif';
    const w = Math.max(nameW, ctx.measureText(sub).width) + 28;
    ctx.shadowColor = 'rgba(60,24,20,0.35)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = unlocked ? 'rgba(52,30,30,0.84)' : 'rgba(52,36,40,0.62)';
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 17, w, 34, 9);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = unlocked ? (collected ? 'rgba(160,220,170,0.6)' : 'rgba(255,206,140,0.6)') : 'rgba(238,244,250,0.2)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 6, y + 17);
    ctx.lineTo(x, y + 23);
    ctx.lineTo(x + 6, y + 17);
    ctx.closePath();
    ctx.fillStyle = unlocked ? 'rgba(52,30,30,0.84)' : 'rgba(52,36,40,0.62)';
    ctx.fill();
    ctx.font = '700 13px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = unlocked ? '#fff3df' : 'rgba(255,236,214,0.62)';
    ctx.fillText(node.name, x, y - 2);
    ctx.font = '10px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = !unlocked ? 'rgba(255,220,190,0.5)' : collected ? 'rgba(170,230,180,0.95)' : 'rgba(255,200,130,0.95)';
    ctx.fillText(sub, x, y + 11);
    ctx.restore();
  }

  private drawLamp(x: number, z: number): void {
    const ctx = this.ctx;
    const base = this.project(x, z, 0);
    const top = this.project(x, z, 420);
    const s = base.scale;
    const arm = this.project(x + 46, z, 410);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.fillStyle = '#4b3a36';
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, Math.max(3, 14 * s), Math.max(1.5, 14 * s * ISO_Y), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3f302e';
    ctx.lineWidth = Math.max(1.6, s * 7);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,214,160,0.45)';
    ctx.lineWidth = Math.max(0.8, s * 2);
    ctx.beginPath();
    ctx.moveTo(base.x + s * 2.5, base.y);
    ctx.lineTo(top.x + s * 2.5, top.y);
    ctx.stroke();
    ctx.strokeStyle = '#3f302e';
    ctx.lineWidth = Math.max(1.2, s * 4);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.quadraticCurveTo(top.x + (arm.x - top.x) * 0.5, top.y - 10 * s, arm.x, arm.y);
    ctx.stroke();
    const r = Math.max(14, s * 90);
    const grad = ctx.createRadialGradient(arm.x, arm.y + 4 * s, 1, arm.x, arm.y + 4 * s, r);
    grad.addColorStop(0, 'rgba(255,236,190,0.85)');
    grad.addColorStop(0.3, 'rgba(255,196,120,0.22)');
    grad.addColorStop(1, 'rgba(255,196,120,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(arm.x, arm.y + 4 * s, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff2d2';
    ctx.beginPath();
    ctx.ellipse(arm.x, arm.y + 4 * s, Math.max(2.5, 10 * s), Math.max(1.5, 5 * s), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawTree(x: number, z: number): void {
    const ctx = this.ctx;
    const base = this.project(x, z, 0);
    const trunk = this.project(x, z, 300);
    const s = base.scale;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#5a3f30';
    ctx.lineWidth = Math.max(2, s * 14);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(trunk.x, trunk.y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,190,120,0.4)';
    ctx.lineWidth = Math.max(1, s * 4);
    ctx.beginPath();
    ctx.moveTo(base.x + s * 4, base.y);
    ctx.lineTo(trunk.x + s * 4, trunk.y);
    ctx.stroke();
    const blobs = [
      { dx: -40, h: 430, r: 70, c: '#4f5a2f' },
      { dx: 42, h: 450, r: 66, c: '#56602f' },
      { dx: 0, h: 520, r: 88, c: '#626b34' },
      { dx: -20, h: 610, r: 62, c: '#727a3a' },
      { dx: 26, h: 640, r: 46, c: '#7f8540' },
    ];
    for (const blob of blobs) {
      const p = this.project(x + blob.dx, z, blob.h);
      const r = blob.r * s;
      const grad = ctx.createRadialGradient(p.x + r * 0.35, p.y - r * 0.35, r * 0.08, p.x, p.y, r);
      grad.addColorStop(0, 'rgba(236,200,110,0.95)');
      grad.addColorStop(0.45, blob.c);
      grad.addColorStop(1, 'rgba(58,52,34,0.98)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * 0.86, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawPlayer(p: Projected): void {
    const ctx = this.ctx;
    const img = this.playerImg();
    const hPx = STREET_PLAYER_HEIGHT * p.scale * ISO_Z;
    const ratio = img.naturalWidth ? img.naturalWidth / img.naturalHeight : 0.45;
    const wPx = hPx * ratio;
    const bob = this.moving ? Math.sin(this.elapsed * (this.sprinting ? 17 : 12)) * (this.sprinting ? 3 : 2) : Math.sin(this.elapsed * 1.6) * 0.7;
    const squash = this.moving ? Math.sin(this.elapsed * (this.sprinting ? 17 : 12)) * 0.018 : 0;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(1, ISO_Y);
    ctx.beginPath();
    ctx.arc(0, 0, wPx * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(60,28,30,0.5)';
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = 'rgba(255,240,210,0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, wPx * 0.56, wPx * 0.56 * ISO_Y, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    ctx.save();
    if (this.playerWalk.ready) {
      ctx.shadowColor = this.sprinting ? 'rgba(255,214,150,0.75)' : 'rgba(255,236,200,0.55)';
      ctx.shadowBlur = this.sprinting ? 18 : 8;
      this.playerWalk.draw(ctx, p.x, p.y, hPx);
    } else {
      ctx.translate(p.x, p.y - hPx * 0.5 + bob);
      ctx.scale(this.facing < 0 ? -1 : 1, 1 + squash);
      ctx.translate(0, hPx * 0.5);
      if (img.complete && img.naturalWidth) {
        ctx.drawImage(img, -wPx / 2, -hPx, wPx, hPx);
      } else {
        ctx.fillStyle = '#f2b46e';
        ctx.fillRect(-wPx / 2, -hPx, wPx, hPx);
      }
    }
    ctx.restore();
    if (this.sprinting) {
      ctx.save();
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = 'rgba(255,236,200,0.6)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 3; i += 1) {
        const a = this.elapsed * 8 + i * 2;
        ctx.beginPath();
        ctx.moveTo(p.x - Math.cos(a) * wPx * 0.7, p.y - 8 - Math.sin(a) * 6);
        ctx.lineTo(p.x - Math.cos(a) * wPx * 1.2, p.y - 8 - Math.sin(a) * 9);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawDust(indoor: boolean): void {
    const ctx = this.ctx;
    ctx.save();
    for (const mote of this.dust) {
      const x = (((mote.x + this.elapsed * mote.vx) % this.w) + this.w) % this.w;
      const y = (((mote.y + this.elapsed * mote.vy + Math.sin(this.elapsed * 0.8 + mote.phase) * 12) % this.h) + this.h) % this.h;
      const tw = 0.5 + 0.5 * Math.sin(this.elapsed * 1.7 + mote.phase);
      ctx.globalAlpha = mote.a * (0.45 + tw * 0.55) * (indoor ? 0.6 : 1);
      ctx.fillStyle = indoor ? 'rgba(220,236,255,1)' : 'rgba(255,226,170,1)';
      ctx.beginPath();
      ctx.arc(x, y, mote.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private buildDust(): void {
    this.dust = Array.from({ length: 70 }, () => ({
      x: Math.random() * this.w,
      y: Math.random() * this.h,
      vx: 4 + Math.random() * 10,
      vy: -2 - Math.random() * 6,
      r: 0.8 + Math.random() * 1.8,
      a: 0.25 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
    }));
  }

  private renderHospital(): void {
    const area = this.area();
    if (!isLayeredIndoorArea(area)) return;
    const def = INDOORS[area];
    const lobby = area === 'hospital';
    const ward = area === 'ward';
    const apartment = area === 'apartment';
    const migration = area === 'migration';
    const ctx = this.ctx;
    const scale = this.indoorScale;
    const toScreen = (p: Vec): Vec => ({ x: (p.x - this.indoorCamX) * scale,
      y: (p.y - this.indoorCamY) * scale });
    ctx.save();
    ctx.translate(-this.indoorCamX * scale, -this.indoorCamY * scale);
    ctx.scale(scale, scale);
    ctx.clip(this.indoorBaseClips[area]);
    const base = this.backgrounds[def.area];
    if (base?.complete && base.naturalWidth) ctx.drawImage(base, 0, 0, def.width, def.height);
    ctx.restore();

    const drawables: Array<{ depth: number; draw: () => void }> = [];
    const layers = migration ? MIGRATION_LAYERS : apartment ? APARTMENT_LAYERS : ward ? WARD_LAYERS : HOSPITAL_LAYERS;
    for (const layer of layers) {
      if (layer.requiresAccess && !caseAccess(layer.requiresAccess)) continue;
      const img = this.hospitalImages[layer.src];
      if (!img?.complete || !img.naturalWidth) continue;
      const slices = layer.sortLine ? 12 : 1;
      const sortLine = layer.sortLine;
      for (let i = 0; i < slices; i++) {
        const sliceX = layer.rect.x + layer.rect.w * i / slices;
        const sliceW = layer.rect.w / slices;
        let depth = layer.anchor.y;
        if (sortLine) {
          const midX = sliceX + sliceW / 2;
          const [left, corner, right] = sortLine;
          const [start, end] = midX < corner.x ? [left, corner] : [corner, right];
          const t = Math.max(0, Math.min(1, (midX - start.x) / (end.x - start.x)));
          depth = start.y + (end.y - start.y) * t;
        }
        drawables.push({ depth, draw: () => {
          ctx.save();
          const p = toScreen({ x: layer.rect.x, y: layer.rect.y });
          if (slices > 1) {
            const clip = toScreen({ x: sliceX, y: layer.rect.y });
            ctx.beginPath();
            ctx.rect(clip.x - 0.25, p.y, sliceW * scale + 0.5, layer.rect.h * scale);
            ctx.clip();
          }
          ctx.drawImage(img, p.x, p.y, layer.rect.w * scale, layer.rect.h * scale);
          ctx.restore();
        } });
      }
    }
    if (apartment) {
      const phone = toScreen(APARTMENT_PHONE);
      drawables.push({ depth: 493, draw: () => this.drawApartmentPhone(phone, scale) });
    }
    for (const id of def.npcs) {
      const npc = NPC_BY_ID[id];
      const point = this.layeredNpcPoint(id);
      if (!point) continue;
      const art = this.layeredProjection.project(point);
      const p = toScreen(art);
      const active = this.nearest?.id === npc.id || this.hospitalHover?.id === npc.id;
      drawables.push({ depth: art.y, draw: () => this.drawHospitalCharacter(this.npcImage(npc.sprite),
        p, 145 * scale, active, false) });
    }
    const player = getCase().indoor;
    const playerDepth = this.layeredProjection.project(player).y;
    drawables.push({ depth: playerDepth, draw: () => this.drawHospitalCharacter(this.playerImg(),
      toScreen(this.layeredFeet(player)), 145 * scale, true, true) });
    drawables.sort((a, b) => a.depth - b.depth);
    for (const drawable of drawables) drawable.draw();

    for (const target of this.hospitalTargets()) {
      const active = this.nearest?.id === target.id || this.hospitalHover?.id === target.id;
      const p = toScreen(target.marker);
      const locked = target.type === 'truth' && !truthRoomUnlocked();
      if (target.type !== 'npc') {
        ctx.save();
        ctx.fillStyle = locked ? '#a9b2a7' : '#e5d4a4';
        ctx.strokeStyle = 'rgba(44,54,57,0.8)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        const r = active ? 4 : 2.5;
        ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x + r, p.y);
        ctx.lineTo(p.x, p.y + r); ctx.lineTo(p.x - r, p.y);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      if (!active && !ward) continue;
      const label = target.label + (locked ? ' · 未解锁' : '');
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '600 12px "Microsoft YaHei", sans-serif';
      const textWidth = ctx.measureText(label).width + 20;
      const x = Math.max(textWidth / 2 + 6, Math.min(this.w - textWidth / 2 - 6, p.x));
      const y = Math.max(105, p.y - 20);
      ctx.fillStyle = 'rgba(40,49,52,0.95)';
      ctx.beginPath(); ctx.roundRect(x - textWidth / 2, y - 15, textWidth, 25, 6); ctx.fill();
      ctx.fillStyle = '#e9e1ce';
      ctx.fillText(label, x, y + 2);
      ctx.restore();
    }
    if (this.marker?.indoor && this.elapsed - this.marker.born < 1.4) {
      const p = toScreen(this.layeredFeet(this.marker));
      ctx.save();
      ctx.strokeStyle = '#d5c69e'; ctx.lineWidth = 1.5;
      ctx.globalAlpha = 1 - (this.elapsed - this.marker.born) / 1.4;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 13, 7, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if (!lobby) return;
    for (const [text, art] of [['病房', { x: 541, y: 170 }], ['正门 / EXIT', { x: 475, y: 655 }],
      ['F-13', { x: 1328, y: 151 }]] as Array<[string, Vec]>) {
      const p = toScreen(art);
      ctx.save(); ctx.textAlign = 'center';
      ctx.font = `${Math.max(9, 16 * scale)}px "Microsoft YaHei", sans-serif`;
      const width = ctx.measureText(text).width + 10;
      ctx.fillStyle = 'rgba(47,59,60,0.9)';
      ctx.fillRect(p.x - width / 2, p.y - 11, width, 17);
      ctx.fillStyle = '#d8d5bd'; ctx.fillText(text, p.x, p.y + 2); ctx.restore();
    }
  }

  private drawApartmentPhone(screen: Vec, scale: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(screen.x, screen.y);
    ctx.scale(scale, scale);
    ctx.transform(1, 0.48, -0.68, 0.57, 0, 0);
    ctx.beginPath();
    ctx.roundRect(-16, -10, 32, 20, 3);
    ctx.fillStyle = '#20262f';
    ctx.fill();
    ctx.strokeStyle = '#8a8c90';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#425064';
    ctx.fillRect(-13, -7, 25, 14);
    ctx.restore();
  }

  private drawHospitalCharacter(img: HTMLImageElement, p: Vec, height: number, active: boolean, player: boolean): void {
    const animated = player && this.playerWalk.ready;
    if (!animated && (!img.complete || !img.naturalWidth)) return;
    const ctx = this.ctx;
    const width = height * (img.naturalWidth ? img.naturalWidth / img.naturalHeight : 0.67);
    ctx.save();
    ctx.fillStyle = 'rgba(28,35,37,0.4)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, width * 0.43, width * 0.15, 0, 0, Math.PI * 2); ctx.fill();
    if (active) {
      ctx.strokeStyle = player ? 'rgba(215,212,180,0.7)' : 'rgba(229,210,165,0.95)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, width * 0.48, width * 0.18, 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (animated) {
      this.playerWalk.draw(ctx, p.x, p.y, height);
    } else {
      ctx.translate(p.x, p.y);
      if (player && this.facing < 0) ctx.scale(-1, 1);
      const bob = player && this.moving ? Math.sin(this.elapsed * (this.sprinting ? 16 : 11)) * 1.3 : 0;
      ctx.drawImage(img, -width / 2, -height + bob, width, height);
    }
    ctx.restore();
  }

  private hospitalMiniLayout(W: number, H: number): { scale: number; x: number; y: number } {
    const area = this.area();
    const { width, height } = INDOORS[isLayeredIndoorArea(area) ? area : 'hospital'];
    const scale = Math.min((W - 12) / width, (H - 24) / height);
    return { scale, x: (W - width * scale) / 2, y: (H - 18 - height * scale) / 2 };
  }

  private miniStreetLayout(W: number, H: number): { s: number; offX: number; offZ: number } {
    const pad = 10;
    const spanX = MINIMAP_STREET.x2 - MINIMAP_STREET.x1;
    const spanZ = MINIMAP_STREET.z2 - MINIMAP_STREET.z1;
    const s = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanZ);
    return { s, offX: (W - spanX * s) / 2, offZ: (H - spanZ * s) / 2 };
  }

  private miniIndoorLayout(area: Exclude<AreaId, 'street'>, W: number, H: number): { s: number; offX: number; offY: number } {
    const def = INDOORS[area];
    const pad = 8;
    const s = Math.min((W - pad * 2) / def.width, (H - pad * 2) / def.height);
    return { s, offX: (W - def.width * s) / 2, offY: (H - def.height * s) / 2 };
  }

  private renderHospitalMini(W: number, H: number): void {
    const ctx = this.mctx;
    const layout = this.hospitalMiniLayout(W, H);
    const at = (p: Vec): Vec => {
      const art = this.layeredProjection.project(p);
      return { x: layout.x + art.x * layout.scale, y: layout.y + art.y * layout.scale };
    };
    const polygon = (points: Vec[], color: string, stroke?: string) => {
      ctx.fillStyle = color; ctx.beginPath();
      points.forEach((point, i) => { const p = at(point); if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
      ctx.closePath(); ctx.fill();
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
    };
    polygon(this.hospitalMap.walk, 'rgba(206,214,255,0.10)', 'rgba(206,214,255,0.55)');
    for (const obstacle of this.hospitalMap.obstacles) polygon(obstacle, 'rgba(206,214,255,0.18)', 'rgba(206,214,255,0.5)');
    if (this.navPath.length) {
      ctx.strokeStyle = '#e4e8ff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); const start = at(getCase().indoor); ctx.moveTo(start.x, start.y);
      for (const point of this.navPath) { const p = at(point); ctx.lineTo(p.x, p.y); }
      ctx.stroke();
    }
    for (const target of this.hospitalTargets()) {
      const p = at(target.point);
      ctx.fillStyle = target.type === 'npc' ? '#c7cfff' : target.type === 'exit' ? '#ffffff' : '#df9dce';
      ctx.beginPath(); ctx.arc(p.x, p.y, target.type === 'exit' || target.type === 'truth' ? 4.5 : 3.5, 0, Math.PI * 2); ctx.fill();
      if ((target.type === 'exit' || target.type === 'truth') && W >= 210) {
        ctx.fillStyle = '#f0f3ff'; ctx.font = '600 11px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center';
        const label = target.type === 'truth' ? 'F-13' : target.id !== 'street' ? '医院大厅'
        : this.area() === 'apartment' ? '入户门' : this.area() === 'migration' ? '入口' : '正门';
      ctx.fillText(label, p.x, p.y - 9);
      }
    }
    const player = at(getCase().indoor);
    ctx.fillStyle = 'rgba(206,214,255,0.28)'; ctx.beginPath(); ctx.arc(player.x, player.y, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#c7cfff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(player.x, player.y, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  private hospitalMiniClick(x: number, y: number, W: number, H: number): void {
    const layout = this.hospitalMiniLayout(W, H);
    const hits = this.hospitalTargets().filter((target) => {
      const art = this.layeredProjection.project(target.point);
      return Math.hypot(layout.x + art.x * layout.scale - x, layout.y + art.y * layout.scale - y) < 12;
    }).sort((a, b) => {
      const distance = (t: HospitalTarget) => {
        const art = this.layeredProjection.project(t.point);
        return Math.hypot(layout.x + art.x * layout.scale - x, layout.y + art.y * layout.scale - y);
      };
      return distance(a) - distance(b);
    });
    if (hits.length) this.navigateHospitalTarget(hits[0]);
    else {
      const point = this.layeredProjection.unproject({ x: (x - layout.x) / layout.scale, y: (y - layout.y) / layout.scale });
      if (pointInPolygon(point, this.hospitalMap.walk)) this.navigateHospitalGround(point);
    }
  }

  private renderIndoor(): void {
    const c = getCase();
    if (isLayeredIndoorArea(c.area)) {
      this.renderHospital();
      return;
    }
    const area = c.area as Exclude<AreaId, 'street'>;
    const def = INDOORS[area];
    if (!def) return;
    const ctx = this.ctx;
    const scale = this.indoorScale;
    const bg = this.backgrounds[area];

    ctx.fillStyle = '#04090d';
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.save();
    ctx.translate(-this.indoorCamX * scale, -this.indoorCamY * scale);
    ctx.scale(scale, scale);
    if (bg && bg.complete && bg.naturalWidth) {
      ctx.drawImage(bg, 0, 0, def.width, def.height);
    } else {
      ctx.fillStyle = '#071018';
      ctx.fillRect(0, 0, def.width, def.height);
    }
    ctx.restore();

    const toScreen = (x: number, y: number): Vec => ({
      x: (x - this.indoorCamX) * scale,
      y: (y - this.indoorCamY) * scale,
    });

    for (const spot of EVIDENCE.filter((e) => e.area === area && spotInScene(e))) {
      const p = toScreen(spot.x, spot.y);
      this.drawIndoorSpot(spot, area, p.x, p.y, scale, false);
    }
    for (const r of this.ripples) {
      if (!r.indoor) continue;
      const p = toScreen(r.x, r.y);
      const t = (this.elapsed - r.born) / r.life;
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r.r * scale * (0.5 + t * 1.4), r.r * scale * 0.42 * (0.5 + t * 1.4), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (this.marker && this.marker.indoor) {
      const t = (this.elapsed - this.marker.born) / 1.4;
      if (t < 1) {
        const p = toScreen(this.marker.x, this.marker.y);
        ctx.save();
        ctx.globalAlpha = (1 - t) * 0.8;
        ctx.strokeStyle = 'rgba(150,230,255,0.8)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, (14 + t * 22) * scale, (14 + t * 22) * scale * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    const drawables: Array<{ y: number; draw: () => void }> = [];
    for (const npc of NPCS.filter((n) => n.area === area)) {
      const p = toScreen(npc.x, npc.y);
      const persp = 0.86 + (npc.y / def.height) * 0.24;
      const hPx = (npc.id === 'young' ? 126 : 156) * scale * persp;
      drawables.push({
        y: npc.y,
        draw: () => this.drawIndoorNpc(npc.sprite, p.x, p.y, hPx, npc.name, npc.color, this.nearest?.type === 'npc' && this.nearest.id === npc.id),
      });
    }
    const pp = toScreen(c.indoor.x, c.indoor.y);
    const pPersp = 0.86 + (c.indoor.y / def.height) * 0.24;
    const pH = 156 * scale * pPersp;
    drawables.push({ y: c.indoor.y, draw: () => this.drawIndoorPlayer(pp.x, pp.y, pH) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.draw();

    for (const spot of EVIDENCE.filter((e) => e.area === area && spotInScene(e))) {
      const p = toScreen(spot.x, spot.y);
      this.drawIndoorSpot(spot, area, p.x, p.y, scale, true);
    }

    const shade = ctx.createLinearGradient(0, 0, 0, this.h);
    shade.addColorStop(0, 'rgba(2,6,10,0.34)');
    shade.addColorStop(0.45, 'rgba(2,6,10,0)');
    shade.addColorStop(1, 'rgba(2,6,10,0.5)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, this.w, this.h);
    const edge = ctx.createRadialGradient(this.w / 2, this.h * 0.5, this.h * 0.2, this.w / 2, this.h * 0.5, this.h * 0.9);
    edge.addColorStop(0, 'rgba(0,0,0,0)');
    edge.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, this.w, this.h);
    this.drawDust(true);
  }

  private drawIndoorSpot(
    spot: (typeof EVIDENCE)[number],
    area: AreaId,
    x: number,
    y: number,
    scale: number,
    labelOnly: boolean,
  ): void {
    const ctx = this.ctx;
    if (x < -26 || x > this.w + 26 || y < -10 || y > this.h + 30) return;
    if (labelOnly) {
      if (spot.id === 'E_TRUTH' && area === 'hospital' && truthRoomUnlocked()) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,196,120,0.9)';
        ctx.font = `${Math.max(10, 11 * scale)}px "Microsoft YaHei", sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText('F-13', x + 12 * scale, y + 4 * scale);
        ctx.restore();
      }
      return;
    }
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 2.4 + spot.x * 0.01);
    const locked = Boolean(spot.requiresFlag && !getCase().flags[spot.requiresFlag]);
    const truthLocked = spot.truthRoom && !truthRoomUnlocked();
    const dim = locked || truthLocked;
    const rx = 30 * scale;
    const ry = rx * 0.4;
    ctx.save();
    ctx.globalAlpha = dim ? 0.45 : 1;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, rx * 1.2);
    grad.addColorStop(0, dim ? 'rgba(125,152,170,0.22)' : 'rgba(90,220,255,0.32)');
    grad.addColorStop(1, 'rgba(90,220,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(x, y, rx * (1 + pulse * 0.18), ry * (1 + pulse * 0.14), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = dim ? 'rgba(125,152,170,0.5)' : 'rgba(90,220,255,0.9)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(x, y, rx * 0.68, ry * 0.68, 0, 0, Math.PI * 2);
    ctx.stroke();
    const beam = ctx.createLinearGradient(0, y - 34 * scale, 0, y);
    beam.addColorStop(0, 'rgba(90,220,255,0)');
    beam.addColorStop(1, dim ? 'rgba(125,152,170,0.20)' : 'rgba(90,220,255,0.34)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(x - 2, y);
    ctx.lineTo(x + 2, y);
    ctx.lineTo(x + 6 * scale, y - 34 * scale);
    ctx.lineTo(x - 6 * scale, y - 34 * scale);
    ctx.closePath();
    ctx.fill();
    const lx = Math.max(70, Math.min(this.w - 70, x));
    const ly = Math.max(24, y - 46 * scale);
    ctx.textAlign = 'center';
    ctx.font = `600 ${Math.max(11, 12 * scale)}px "Microsoft YaHei", sans-serif`;
    const label = spot.name;
    const tw = ctx.measureText(label).width + 18;
    ctx.fillStyle = 'rgba(3,8,12,0.74)';
    ctx.beginPath();
    ctx.roundRect(lx - tw / 2, ly - 12, tw, 20, 7);
    ctx.fill();
    ctx.fillStyle = dim ? 'rgba(217,237,247,0.48)' : 'rgba(225,242,250,0.94)';
    ctx.fillText(label, lx, ly + 2);
    if (dim) {
      ctx.font = `${Math.max(9, 10 * scale)}px "Microsoft YaHei", sans-serif`;
      ctx.fillStyle = 'rgba(125,152,170,0.7)';
      ctx.fillText(truthLocked ? '未满足条件' : '未解锁', lx, ly + 14);
    }
    ctx.restore();
  }

  private drawIndoorNpc(
    sprite: string,
    x: number,
    y: number,
    hPx: number,
    name: string,
    color: string,
    active: boolean,
  ): void {
    const img = this.npcImage(sprite);
    const ctx = this.ctx;
    const ratio = img.naturalWidth ? img.naturalWidth / img.naturalHeight : 0.45;
    const wPx = hPx * ratio;
    const bob = Math.sin(this.elapsed * 1.4 + x * 0.02) * 1.2;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.34);
    ctx.beginPath();
    ctx.arc(0, 0, wPx * 0.46, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.46)';
    ctx.fill();
    ctx.restore();
    if (active) {
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 3);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.5 + pulse * 0.35;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(x, y, wPx * (0.55 + pulse * 0.08), wPx * 0.2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.shadowColor = `${color}66`;
    ctx.shadowBlur = 12;
    if (img.complete && img.naturalWidth) {
      ctx.drawImage(img, -wPx / 2, -hPx, wPx, hPx);
      ctx.shadowBlur = 0;
      ctx.drawImage(img, -wPx / 2, -hPx, wPx, hPx);
    } else {
      ctx.fillStyle = 'rgba(90,220,255,0.18)';
      ctx.fillRect(-wPx / 2, -hPx, wPx, hPx);
    }
    ctx.restore();
    if (x < -20 || x > this.w + 20) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `600 ${Math.max(11, hPx * 0.085)}px "Microsoft YaHei", sans-serif`;
    const tw = ctx.measureText(name).width + 16;
    const ly = y - hPx - 10;
    ctx.fillStyle = 'rgba(3,8,12,0.72)';
    ctx.beginPath();
    ctx.roundRect(x - tw / 2, ly - 12, tw, 20, 8);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(name, x, ly + 2);
    ctx.restore();
  }

  private drawIndoorPlayer(x: number, y: number, hPx: number): void {
    const ctx = this.ctx;
    const img = this.playerImg();
    const ratio = img.naturalWidth ? img.naturalWidth / img.naturalHeight : 0.45;
    const wPx = hPx * ratio;
    const bob = this.moving ? Math.sin(this.elapsed * (this.sprinting ? 17 : 12)) * (this.sprinting ? 2.6 : 1.8) : Math.sin(this.elapsed * 1.6) * 0.5;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.34);
    ctx.beginPath();
    ctx.arc(0, 0, wPx * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.fill();
    ctx.restore();
    const glow = ctx.createRadialGradient(x, y - hPx * 0.4, 2, x, y - hPx * 0.4, hPx * 0.7);
    glow.addColorStop(0, 'rgba(90,220,255,0.14)');
    glow.addColorStop(1, 'rgba(90,220,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(x, y - hPx * 0.3, hPx * 0.5, hPx * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    if (this.playerWalk.ready) {
      this.playerWalk.draw(ctx, x, y, hPx);
    } else if (img.complete && img.naturalWidth) {
      ctx.translate(x, y + bob);
      if (this.facing < 0) ctx.scale(-1, 1);
      ctx.shadowColor = 'rgba(90,220,255,0.4)';
      ctx.shadowBlur = 14;
      ctx.drawImage(img, -wPx / 2, -hPx, wPx, hPx);
      ctx.shadowBlur = 0;
      ctx.drawImage(img, -wPx / 2, -hPx, wPx, hPx);
    }
    ctx.restore();
  }

  private npcImage(src: string): HTMLImageElement {
    if (!this.npcCache[src]) {
      const img = new Image();
      img.src = src;
      this.npcCache[src] = img;
    }
    return this.npcCache[src];
  }

  private indoorToWorld(sx: number, sy: number): Vec {
    const p = { x: sx / this.indoorScale + this.indoorCamX, y: sy / this.indoorScale + this.indoorCamY };
    return isLayeredIndoorArea(this.area()) ? this.layeredProjection.unproject(p) : p;
  }

  private renderMini(): void {
    const ctx = this.mctx;
    const W = this.mini.width / this.dpr;
    const H = this.mini.height / this.dpr;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const area = this.area();
    if (isLayeredIndoorArea(area)) {
      this.renderHospitalMini(W, H);
      return;
    }
    const compact = W < 210;
    if (area === 'street') {
      const { s, offX, offZ } = this.miniStreetLayout(W, H);
      const px = (x: number) => offX + (x - MINIMAP_STREET.x1) * s;
      const pz = (z: number) => offZ + (z - MINIMAP_STREET.z1) * s;
      ctx.strokeStyle = 'rgba(206,214,255,0.10)';
      ctx.lineWidth = 6;
      for (const road of ROADS) {
        ctx.strokeRect(px(road.x), pz(road.z), road.w * s, road.d * s);
      }
      for (const node of STREET_NODES) {
        const unlocked = node.decor ? true : nodeUnlocked(node.id);
        const x = px(node.x);
        const z = pz(node.z);
        const w = node.w * s;
        const d = node.d * s;
        ctx.fillStyle = unlocked ? 'rgba(206,214,255,0.14)' : 'rgba(24,28,52,0.62)';
        ctx.strokeStyle = unlocked ? 'rgba(206,214,255,0.7)' : 'rgba(226,232,255,0.22)';
        ctx.lineWidth = 1;
        ctx.fillRect(x - w / 2, z - d / 2, w, d);
        ctx.strokeRect(x - w / 2, z - d / 2, w, d);
        if (unlocked) {
          if (!compact) {
            if (!node.decor) {
              ctx.fillStyle = 'rgba(240,244,255,0.9)';
              ctx.font = '10px "Microsoft YaHei", sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText(node.name.slice(0, 6), x, z + 3);
            }
            if (!node.area && node.evidence && evidenceCollected(node.evidence)) {
              ctx.fillStyle = 'rgba(178,214,196,0.92)';
              ctx.fillText('✓', x + w / 2 - 5, z - d / 2 + 9);
            }
          } else {
            ctx.fillStyle = 'rgba(206,214,255,0.95)';
            ctx.beginPath();
            ctx.arc(x, z, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.fillStyle = 'rgba(226,232,255,0.5)';
          ctx.font = '10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('?', x, z + 3);
        }
      }
      const c = getCase();
      const pp = { x: px(c.street.x), z: pz(c.street.z) };
      ctx.save();
      ctx.translate(pp.x, pp.z);
      ctx.rotate(-c.street.yaw);
      ctx.fillStyle = 'rgba(206,214,255,0.22)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-14, -18);
      ctx.lineTo(14, -18);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(pp.x, pp.z, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(226,232,255,0.8)';
      ctx.font = '9px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('黄昏城区', W - 6, H - 5);
    } else {
      const def = INDOORS[area];
      const { s, offX, offY } = this.miniIndoorLayout(area, W, H);
      const px = (x: number) => offX + x * s;
      const pz = (y: number) => offY + y * s;
      ctx.strokeStyle = 'rgba(206,214,255,0.5)';
      ctx.strokeRect(px(def.walk.x1), pz(def.walk.y1), (def.walk.x2 - def.walk.x1) * s, (def.walk.y2 - def.walk.y1) * s);
      for (const spot of EVIDENCE.filter((e) => e.area === area && spotInScene(e))) {
        const locked = Boolean(spot.requiresFlag && !getCase().flags[spot.requiresFlag]);
        ctx.fillStyle = locked ? 'rgba(226,232,255,0.35)' : 'rgba(206,214,255,0.9)';
        ctx.beginPath();
        ctx.arc(px(spot.x), pz(spot.y), 2, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const npc of NPCS.filter((n) => n.area === area)) {
        ctx.fillStyle = npc.color;
        ctx.beginPath();
        ctx.arc(px(npc.x), pz(npc.y), 2.6, 0, Math.PI * 2);
        ctx.fill();
        if (!compact) {
          ctx.fillStyle = 'rgba(240,244,255,0.85)';
          ctx.font = '9px "Microsoft YaHei", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(npc.name, px(npc.x), pz(npc.y) - 5);
        }
      }
      const c = getCase();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px(c.indoor.x), pz(c.indoor.y), 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(226,232,255,0.8)';
      ctx.font = '9px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(def.name, W - 6, H - 5);
    }
  }

  private onMiniClick(x: number, y: number, W: number, H: number): void {
    if (this.isPaused()) return;
    const area = this.area();
    if (isLayeredIndoorArea(area)) {
      this.hospitalMiniClick(x, y, W, H);
      return;
    }
    if (area === 'street') {
      const { s, offX, offZ } = this.miniStreetLayout(W, H);
      let best: { id: NodeId; dist: number } | null = null;
      for (const node of STREET_NODES) {
        const nx = offX + (node.x - MINIMAP_STREET.x1) * s;
        const nz = offZ + (node.z - MINIMAP_STREET.z1) * s;
        const d = Math.hypot(nx - x, nz - y);
        if (d < 16 && (!best || d < best.dist)) best = { id: node.id, dist: d };
      }
      if (best) this.navigateNode(best.id);
      return;
    }
    const def = INDOORS[area];
    const { s, offX, offY } = this.miniIndoorLayout(area, W, H);
    let best: { target: InteractTarget; dist: number } | null = null;
    for (const npc of NPCS.filter((n) => n.area === area)) {
      const d = Math.hypot(offX + npc.x * s - x, offY + npc.y * s - y);
      if (d < 14 && (!best || d < best.dist)) best = { target: { type: 'npc', id: npc.id }, dist: d };
    }
    for (const spot of EVIDENCE.filter((e) => e.area === area && spotInScene(e))) {
      const d = Math.hypot(offX + spot.x * s - x, offY + spot.y * s - y);
      if (d < 12 && (!best || d < best.dist)) {
        best = { target: { type: spot.id === 'E_TRUTH' ? 'truth' : 'evidence', id: spot.id }, dist: d };
      }
    }
    if (best) {
      this.navigateIndoor(best.target.type as 'npc' | 'evidence' | 'truth', best.target.id);
    }
  }

  private blocked(nx: number, nz: number): boolean {
    for (const node of STREET_NODES) {
      if (node.id === 'crossing') continue;
      if (
        Math.abs(nx - node.x) < node.w / 2 + PLAYER_RADIUS + 8 &&
        Math.abs(nz - node.z) < node.d / 2 + PLAYER_RADIUS + 8
      ) {
        return true;
      }
    }
    return nx < STREET_BOUNDS.x1 + 20 || nx > STREET_BOUNDS.x2 - 20 || nz < STREET_BOUNDS.z1 + 20 || nz > STREET_BOUNDS.z2 - 20;
  }

  private findPath(sx: number, sz: number, tx: number, tz: number): Vec[] {
    const cell = 40;
    const x1 = STREET_BOUNDS.x1;
    const z1 = STREET_BOUNDS.z1;
    const cols = Math.ceil((STREET_BOUNDS.x2 - x1) / cell);
    const rows = Math.ceil((STREET_BOUNDS.z2 - z1) / cell);
    const idx = (cx: number, cz: number) => cz * cols + cx;
    const toCell = (x: number, z: number) => ({
      cx: Math.max(0, Math.min(cols - 1, Math.floor((x - x1) / cell))),
      cz: Math.max(0, Math.min(rows - 1, Math.floor((z - z1) / cell))),
    });
    const center = (cx: number, cz: number) => ({ x: x1 + cx * cell + cell / 2, y: z1 + cz * cell + cell / 2 });
    const start = toCell(sx, sz);
    let goal = toCell(tx, tz);
    const isBlocked = (cx: number, cz: number) => {
      const p = center(cx, cz);
      return this.blocked(p.x, p.y);
    };
    if (isBlocked(goal.cx, goal.cz)) {
      let found = false;
      for (let r = 1; r < 8 && !found; r += 1) {
        for (let dx = -r; dx <= r && !found; dx += 1) {
          for (let dz = -r; dz <= r && !found; dz += 1) {
            const cx = goal.cx + dx;
            const cz = goal.cz + dz;
            if (cx >= 0 && cz >= 0 && cx < cols && cz < rows && !isBlocked(cx, cz)) {
              goal = { cx, cz };
              found = true;
            }
          }
        }
      }
    }
    const total = cols * rows;
    const gScore = new Float32Array(total).fill(Infinity);
    const fScore = new Float32Array(total).fill(Infinity);
    const came = new Int32Array(total).fill(-1);
    const open: number[] = [idx(start.cx, start.cz)];
    const startId = idx(start.cx, start.cz);
    gScore[startId] = 0;
    const goalId = idx(goal.cx, goal.cz);
    const hfn = (cx: number, cz: number) => Math.hypot(cx - goal.cx, cz - goal.cz);
    fScore[startId] = hfn(start.cx, start.cz);
    let guard = 0;
    while (open.length && guard < 6000) {
      guard += 1;
      open.sort((a, b) => fScore[a] - fScore[b]);
      const current = open.shift() as number;
      if (current === goalId) break;
      const cx = current % cols;
      const cz = Math.floor(current / cols);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          if (!dx && !dz) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (nx < 0 || nz < 0 || nx >= cols || nz >= rows) continue;
          if (isBlocked(nx, nz)) continue;
          if (dx && dz && (isBlocked(cx + dx, cz) || isBlocked(cx, cz + dz))) continue;
          const nid = idx(nx, nz);
          const tentative = gScore[current] + (dx && dz ? 1.414 : 1);
          if (tentative < gScore[nid]) {
            came[nid] = current;
            gScore[nid] = tentative;
            fScore[nid] = tentative + hfn(nx, nz);
            if (!open.includes(nid)) open.push(nid);
          }
        }
      }
    }
    const cells: Vec[] = [];
    let cur = goalId;
    let fail = false;
    while (cur !== startId) {
      const cx = cur % cols;
      const cz = Math.floor(cur / cols);
      cells.push(center(cx, cz));
      const prev = came[cur];
      if (prev < 0) {
        fail = true;
        break;
      }
      cur = prev;
    }
    cells.reverse();
    if (fail || !cells.length) return [{ x: tx, y: tz }];
    cells.push({ x: tx, y: tz });
    const smoothed: Vec[] = [];
    let i = 0;
    while (i < cells.length) {
      smoothed.push(cells[i]);
      if (i === cells.length - 1) break;
      let j = cells.length - 1;
      for (; j > i + 1; j -= 1) {
        if (this.lineFree(cells[i], cells[j])) break;
      }
      i = j;
    }
    const last = smoothed[smoothed.length - 1];
    if (!last || Math.hypot(last.x - tx, last.y - tz) > 1) smoothed.push({ x: tx, y: tz });
    return smoothed;
  }

  private lineFree(a: Vec, b: Vec): boolean {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 30);
    for (let i = 1; i < steps; i += 1) {
      const t = i / steps;
      if (this.blocked(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false;
    }
    return true;
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    if (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }
}

export function nodeHint(id: NodeId): string {
  const node = STREET_NODE_BY_ID[id];
  if (!node || node.decor) return '';
  if (nodeUnlocked(id)) return node.sub;
  return '档案未解锁';
}
