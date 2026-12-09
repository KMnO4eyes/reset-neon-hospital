import {dmaElement as el,dmaTitle,dmaIcon} from '../dma-ui';
import './inventory.css';
export interface Clue { id:string; title:string; summary:string; description:string; location:string; date?:string; quantity:number; image?:string; imageAlt?:string; }
export interface InventoryData { title:string; subtitle:string; background?:string; clues:readonly Clue[]; selectedId?:string|null; emptyText?:string; selectionText?:string; listLabel?:string; closeLabel?:string; }
export interface InventoryEvents { onSelect?:(id:string)=>void; onClose?:()=>void; }
export interface InventoryHandle { element:HTMLElement; update:(patch:Partial<InventoryData>)=>void; destroy:()=>void; }
/** Mount inside the existing panel body. Host owns pause, subscriptions, Esc and close. */
export function mount(host:HTMLElement,initial:InventoryData,events:InventoryEvents={}):InventoryHandle {
 let data={...initial};let dead=false; const root=el('section','dma-root dma-inventory');root.setAttribute('aria-label',data.title);host.append(root);
 const title=el('header','dma-inventory-heading');const body=el('div','dma-inventory-body');const list=el('div','dma-clue-list');list.setAttribute('aria-label','线索列表');const detail=el('article','dma-clue-detail');detail.setAttribute('aria-live','polite');body.append(list,detail);root.append(title,body);
 function image(c:Clue){
  if(!c.image)return null;
  const wrap=el('div','dma-clue-art');
  const img=el('img','');
  img.alt=c.imageAlt??c.title;
  img.addEventListener('error',()=>wrap.remove(),{once:true});
  img.src=c.image;
  wrap.append(img);
  return wrap;
 }
 function render(){const focus=document.activeElement instanceof HTMLElement?document.activeElement.dataset.dmaClue:undefined;const scroll=list.scrollTop;
 list.setAttribute('aria-label',data.listLabel??'线索列表');root.setAttribute('aria-label',data.title);root.style.backgroundImage=data.background?'linear-gradient(#383e6355,#59618a55),url('+JSON.stringify(data.background)+')':'';
 title.replaceChildren(dmaTitle(data.title,data.subtitle,true));if(events.onClose){const close=el('button','dma-inventory-close',data.closeLabel??'关闭 ×');close.type='button';close.onclick=()=>{if(!dead)events.onClose?.();};title.append(close);}
 const selected=data.clues.find(c=>c.id===data.selectedId)??(data.selectedId===null?undefined:data.clues[0]);list.replaceChildren();
 for(const c of data.clues){
  const b=el('button','dma-clue-row');b.type='button';b.dataset.dmaClue=c.id;
  b.setAttribute('aria-pressed',String(c===selected));
  const text=el('span','dma-clue-copy');text.append(el('strong','',c.title),el('span','',c.summary));
  const meta=el('span','dma-clue-meta');meta.append(el('span','','⌖ '+c.location));
  if(c.date)meta.append(el('time','',c.date));
  if(c.quantity!==1)meta.append(el('small','','× '+c.quantity));
  const art=image(c);if(art)b.append(art);
  b.append(text,meta);
  b.onclick=()=>{
   if(dead||data.selectedId===c.id)return;
   data={...data,selectedId:c.id};
   for(const row of Array.from(list.querySelectorAll<HTMLButtonElement>('.dma-clue-row')))row.setAttribute('aria-pressed',String(row===b));
   renderDetail(c);events.onSelect?.(c.id);
  };
  list.append(b);
 }
 if(!data.clues.length)list.append(el('p','dma-clue-empty',data.emptyText??'暂无线索'));renderDetail(selected);
 list.scrollTop=scroll;if(focus)Array.from(list.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.dataset.dmaClue===focus)?.focus({preventScroll:true}); }
 function renderDetail(selected:Clue|undefined){
  detail.replaceChildren();detail.scrollTop=0;detail.hidden=data.clues.length===0;
  if(selected){
   const art=image(selected);
   if(art){art.classList.add('dma-clue-large');detail.append(art);}
   const h=el('h3','');h.append(dmaIcon('board'),document.createTextNode(selected.title));
   const metadata=[selected.location,selected.date,`× ${selected.quantity}`].filter(Boolean).join(' · ');
   detail.append(h,el('p','dma-clue-description',selected.description),el('small','dma-detail-meta',metadata));
  }else if(!detail.hidden){
   detail.append(el('p','dma-clue-empty',data.selectionText??'请选择一条线索'));
  }
 }
 render();return {element:root,update(patch){if(!dead){data={...data,...patch};render();}},destroy(){if(dead)return;dead=true;root.remove();}};
}
