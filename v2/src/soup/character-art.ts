import adminPortrait from '../assets/soup/bust-admin.webp';
import adminSprite from '../assets/soup/sprite-admin.webp';
import nursePortrait from '../assets/soup/bust-nurse.webp';
import nurseSprite from '../assets/soup/sprite-nurse.webp';
import doctorPortrait from '../assets/soup/bust-doctor.webp';
import doctorSprite from '../assets/soup/sprite-doctor.webp';
import shenPortrait from '../assets/soup/bust-shen.webp';
import shenSprite from '../assets/soup/sprite-shen.webp';
import chenPortrait from '../assets/soup/bust-chen.webp';
import chenSprite from '../assets/soup/sprite-chen.webp';
import xuPortrait from '../assets/soup/bust-xu.webp';
import xuSprite from '../assets/soup/sprite-xu.webp';

export const CHARACTER_ART = {
  admin: { portrait: adminPortrait, sprite: adminSprite },
  lin: { portrait: nursePortrait, sprite: nurseSprite },
  wei: { portrait: doctorPortrait, sprite: doctorSprite },
  shen: { portrait: shenPortrait, sprite: shenSprite },
  chen: { portrait: chenPortrait, sprite: chenSprite },
  ai: { portrait: xuPortrait, sprite: xuSprite },
} as const;
