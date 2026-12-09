import atlas from '../assets/soup/player-walk.webp';
import layout from '../assets/soup/player-walk.json';

const sector = (2 * Math.PI) / layout.directions;

export class PlayerWalk {
  private readonly image = new Image();
  private phase = 0;
  private direction = 0;
  private frame = 0;

  constructor() {
    this.image.src = atlas;
  }

  get ready(): boolean {
    return this.image.complete && this.image.naturalWidth === layout.width * (layout.frameCount + 1)
      && this.image.naturalHeight === layout.height * layout.directions;
  }

  advance(dx: number, dy: number, travelTime: number): void {
    const angle = Math.atan2(dx, dy);
    const offset = angle - this.direction * sector;
    const turn = Math.atan2(Math.sin(offset), Math.cos(offset));
    if (Math.abs(turn) > sector * 0.56) {
      this.direction = (Math.round(angle / sector) + layout.directions) % layout.directions;
    }
    this.phase = (this.phase + travelTime / layout.duration) % 1;
    this.frame = 1 + Math.floor(this.phase * layout.frameCount);
  }

  stand(): void {
    this.phase = 0;
    this.frame = 0;
  }

  draw(ctx: CanvasRenderingContext2D, x: number, y: number, height: number): void {
    const scale = height / layout.bodyHeight;
    ctx.drawImage(this.image,
      this.frame * layout.width, this.direction * layout.height, layout.width, layout.height,
      x - layout.anchorX * scale, y - layout.anchorY * scale, layout.width * scale, layout.height * scale);
  }
}
