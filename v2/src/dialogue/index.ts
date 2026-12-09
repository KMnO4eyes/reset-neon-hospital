import {dmaElement as el,dmaTitle,dmaIcon,dmaChoices,dmaDialogue,dmaHUD} from '../dma-ui';
import './scene.css';
export interface AssetOptions {
 src:string; alt?:string; fit?:'contain'|'cover'; position?:string;
 /** Coordinates in the fixed 1670×941 design canvas. */
 offsetX?:number; offsetY?:number; scale?:number; fade?:boolean;
}
export type ImageAsset=string|AssetOptions;
export interface DialogueChoice {id?:string;text:string;disabled?:boolean;}
export interface DialogueData {
 title:string;subtitle:string;speaker:string;text:string;
 speakerSide:'left'|'right';
 choices:readonly (string|DialogueChoice)[];
 left:ImageAsset|null;right:ImageAsset|null;background:ImageAsset|null;
}
export interface DialogueCallbacks {
 onChoice?:(index:number,id?:string)=>void;
 onContinue?:()=>void;
 onAssetError?:(slot:'left'|'right'|'background',src:string)=>void;
 advanceOnTextClick?:boolean;
}
export type HospitalOptions=DialogueCallbacks & Partial<DialogueData>;
export function mountDialogue(host:HTMLElement, initial:Partial<DialogueData>={}, callbacks:DialogueCallbacks={}, layout:'full'|'scene'='full'){
const container=el('div','dma-hospital-host');host.append(container);
const stage=el('div','dma-root dma-hospital');stage.setAttribute('aria-label','角色对话界面');container.append(stage);
if(layout==='scene'){
 container.classList.add('dma-hospital-host--scene');
 stage.classList.add('dma-hospital--scene');
}
const background=el('img','dma-dialogue-background');background.alt='';background.hidden=true;stage.append(background);
const left=el('img','dma-dialogue-portrait dma-dialogue-left');left.alt='';left.hidden=true;
const right=el('img','dma-dialogue-portrait dma-dialogue-right');right.alt='';right.hidden=true;stage.append(left,right);
const rings=el('div','dma-hospital-orbit');rings.setAttribute('aria-hidden','true');stage.append(rings);
const header=el('header','dma-hospital-header');header.append(dmaIcon('hospital'),dmaTitle('','',true));stage.append(header);
let choices:HTMLElement=el('div','dma-choices dma-hospital-choices');stage.append(choices);
const dialogue=dmaDialogue('','');dialogue.classList.add('dma-hospital-dialogue');dialogue.setAttribute('aria-label','对话内容区域');
const frame=document.createElementNS('http://www.w3.org/2000/svg','svg');frame.setAttribute('viewBox','0 0 1570 155');frame.setAttribute('preserveAspectRatio','none');frame.classList.add('dma-hospital-frame');frame.setAttribute('aria-hidden','true');frame.innerHTML='<path d="M54 2 H1534 L1568 44 L1504 153 H26 L2 122 Z" fill="rgba(112,115,178,.23)" stroke="#e0dcff" stroke-width="1.6"/>';
dialogue.prepend(frame);const name=el('span','dma-dialogue-name');dialogue.querySelector('.dma-badge')!.append(name,el('i','dma-hospital-stripes'));
const line=dialogue.querySelector('p')!;line.classList.add('dma-dialogue-text');line.setAttribute('aria-live','polite');
const next=el('button','dma-hospital-next');next.type='button';next.setAttribute('aria-label','继续对话');next.addEventListener('click',()=>{choices.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed','false'));delete stage.dataset.selection;callbacks.onContinue?.();});dialogue.append(next);stage.append(dialogue);
if(callbacks.advanceOnTextClick)dialogue.addEventListener('click',e=>{if(!e.composedPath().includes(next))next.click();});
const hud=dmaHUD([{key:'Tab',label:'切换选项'},{key:'Enter',label:'确认'}]);hud.classList.add('dma-hospital-hud');stage.append(hud);
const trim=el('div','dma-hospital-trim');trim.setAttribute('aria-hidden','true');trim.append(el('i','dma-hospital-stripes'));stage.append(trim);
function fit(){const {width,height}=container.getBoundingClientRect();stage.style.setProperty('--dma-scene-scale',String(Math.min(width/1670,height/941)));}
const observer=layout==='full'?new ResizeObserver(fit):null;
if(observer){observer.observe(container);fit();}
let state: DialogueData = {title:'',subtitle:'',speaker:'',speakerSide:'right',text:'',choices:[],left:null,right:null,background:null,...initial};
let destroyed=false;
function image(img:HTMLImageElement, value:ImageAsset|null, portrait=false){
 const asset=typeof value==='string'?{src:value}:value;
 img.hidden=!asset?.src;img.onerror=null;img.style.opacity='1';
 if(!asset?.src){img.removeAttribute('src');return;}
 img.alt=asset.alt??'';img.style.objectFit=asset.fit??(portrait?'contain':'cover');
 img.style.objectPosition=asset.position??(portrait?'center bottom':'center');
 img.style.transform=`translate(${asset.offsetX??0}px,${asset.offsetY??0}px) scale(${asset.scale??1})`;
 img.style.setProperty('--dma-portrait-mask',asset.fade===false?'none':'linear-gradient(#000 0 73%,transparent 89%)');
 img.onerror=()=>{img.style.opacity='0';callbacks.onAssetError?.(img===left?'left':img===right?'right':'background',asset.src);};
 if(img.getAttribute('src')!==asset.src)img.src=asset.src;
}
function renderChoices(){
 const focusIndex=Array.from(choices.querySelectorAll('button')).indexOf(document.activeElement as HTMLButtonElement);
 const nextChoices=dmaChoices(state.choices.map(c=>typeof c==='string'?c:c.text),index=>{
  if(destroyed)return;
  stage.dataset.selection=String(index);
  const choice=state.choices[index];callbacks.onChoice?.(index,typeof choice==='string'?undefined:choice.id);
 });nextChoices.classList.add('dma-hospital-choices');nextChoices.setAttribute('aria-label','对话选项');
 nextChoices.querySelectorAll('button').forEach((button,index)=>{
  const choice=state.choices[index];button.disabled=typeof choice!=='string'&&!!choice.disabled;
  button.append(el('i','dma-hospital-stripes'));button.querySelector('.dma-label')!.setAttribute('title',typeof choice==='string'?choice:choice.text);
 });
 choices.replaceWith(nextChoices);choices=nextChoices;delete stage.dataset.selection;
 if(focusIndex>=0){const targets=choices.querySelectorAll('button');(targets[Math.min(focusIndex,targets.length-1)]??next).focus();}
}
function update(patch:Partial<DialogueData>){
 if(destroyed)return;
 state={...state,...patch};
 if('title' in patch||'subtitle' in patch){const title=dmaTitle(state.title,state.subtitle,true);header.querySelector('.dma-title')!.replaceWith(title);title.title=state.title;}
 if('speaker' in patch){name.textContent=state.speaker;name.title=state.speaker;}
 if('speakerSide' in patch)stage.dataset.speaker=state.speakerSide;
 if('text' in patch){line.textContent=state.text;line.scrollTop=0;}
 if('choices' in patch)renderChoices();
 if('left' in patch)image(left,state.left,true);
 if('right' in patch)image(right,state.right,true);
 if('background' in patch)image(background,state.background);
}
update(state);
return {element:stage,update,destroy(){if(destroyed)return;destroyed=true;observer?.disconnect();left.onerror=right.onerror=background.onerror=null;container.remove();}};
}
/** Compatibility name for existing mountHospital(host, callbacks) integration. */
export function mountHospital(host:HTMLElement, options:DialogueCallbacks & Partial<DialogueData>={}){
 const {onChoice,onContinue,onAssetError,advanceOnTextClick,...data}=options;
 return mountDialogue(host,data,{onChoice,onContinue,onAssetError,advanceOnTextClick});
}
