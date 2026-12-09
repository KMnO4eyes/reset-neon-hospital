import {dmaElement as el,dmaTitle,dmaNavigation,dmaButton,dmaPanel} from '../dma-ui/index';
import './screen.css';
export type InterrogationAction = 'board' | 'inventory' | 'settings' | 'lobby' | 'back';
export interface DialogueCharacter { name: string; role?: string; portrait?: string | null; }
export interface DialogueOption { id: string; text: string; reply?: string; tone?: 'yes' | 'no' | 'pending'; disabled?: boolean; }
export interface DialogueData {
  left: DialogueCharacter;
  right: DialogueCharacter;
  background?: string | null;
  options: readonly DialogueOption[];
}
export interface InterrogationOptions {
  data?: DialogueData;
  onAction?: (action: InterrogationAction) => void;
  onSelect?: (id: string, index: number) => void;
}
export interface DialogueView { update(data: DialogueData): void; destroy(): void; }
/** Mount in the game's panel layer; the caller owns game state and pause/resume. */
export function mountInterrogation(host: HTMLElement, options: InterrogationOptions = {}): DialogueView {
const shell=el('div','dma-log-host');host.append(shell);
const root=el('main','dma-root dma-log-screen');root.tabIndex=-1;shell.append(root);
const previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
function action(name:InterrogationAction, fallback:string){if(options.onAction)options.onAction(name);else report(fallback);}

const stage=el('div','dma-log-stage');root.append(stage);
function fit(){const scale=Math.min(shell.clientWidth/1670,shell.clientHeight/942);stage.style.transform=`translate(-50%,-50%) scale(${scale})`;}const resizeObserver=new ResizeObserver(fit);resizeObserver.observe(shell);fit();
const status=el('output','dma-log-feedback');status.setAttribute('aria-live','polite');stage.append(status);let timer=0;function report(s:string){status.textContent=s;status.classList.add('dma-log-visible');clearTimeout(timer);timer=window.setTimeout(()=>status.classList.remove('dma-log-visible'),2200);}
const back=dmaButton({label:'返回场景',icon:'back',onClick:()=>action('back','当前为询问记录独立预览')});back.classList.add('dma-log-back');stage.append(back);
const tab=dmaButton({label:'对话问询',selected:true,onClick:()=>report('正在查看对话问询')});tab.classList.add('dma-log-tab');tab.querySelector('.dma-label')!.prepend(el('span','dma-log-chat','♧'));stage.append(tab);
const book=el('section','dma-log-book');book.setAttribute('aria-label','询问记录册');stage.append(book);
const left=dmaPanel(),right=dmaPanel();left.classList.add('dma-log-page','dma-log-left');right.classList.add('dma-log-page','dma-log-right');book.append(left,right);
const lh=el('header','dma-log-pagehead');const leftName=el('strong',''),count=el('small','');lh.append(el('span','dma-log-chat','▤'),leftName,count);left.append(lh);
const rh=el('header','dma-log-pagehead');const rightName=el('span','');rh.append(el('span','dma-log-person','♙'),rightName);right.append(rh);
function makePortrait(side:'left'|'right') {
  const frame=el('div',`dma-log-portrait dma-log-portrait-${side}`);
  const image=el('img','dma-log-character');image.decoding='async';frame.append(image);stage.append(frame);
  return {frame,image};
}
const leftPortrait=makePortrait('left'),rightPortrait=makePortrait('right');
const qlist=el('div','dma-log-list'),alist=el('div','dma-log-list');left.append(qlist);right.append(alist);
let data:DialogueData={left:{name:''},right:{name:''},options:[]};
let pageIndex=0;
let selectedId:string|null=null;
const pageButtons:HTMLButtonElement[]=[];
function renderRows(){
  qlist.replaceChildren();alist.replaceChildren();
  count.textContent=`共 ${data.options.length} 条`;
  const lastPage=Math.max(0,Math.ceil(data.options.length/6)-1);
  pageButtons.forEach((button,index)=>{
    button.hidden=lastPage===0;
    button.disabled=pageIndex===(index===0?0:lastPage);
  });
  data.options.slice(pageIndex*6,pageIndex*6+6).forEach((item,offset)=>{
    const index=pageIndex*6+offset,tone=item.tone??'pending';
    const symbol=tone==='yes'?'✓':tone==='no'?'×':'···';
    const a=el('button',`dma-log-row dma-log-${tone}`);a.type='button';a.disabled=!!item.disabled;
    a.setAttribute('aria-label',item.text);a.setAttribute('aria-pressed',String(item.id===selectedId));
    a.append(el('span','dma-log-mark','?'),el('span','dma-log-copy',item.text),el('span','dma-log-result',symbol));
    const b=el('div',`dma-log-row dma-log-answer dma-log-${tone}`);
    b.append(el('span','dma-log-mark',symbol),el('span','dma-log-copy',item.reply??''));
    if(item.id===selectedId){a.classList.add('dma-log-highlight');b.classList.add('dma-log-highlight');}
    a.addEventListener('click',()=>{selectedId=item.id;root.querySelectorAll('.dma-log-highlight').forEach(n=>n.classList.remove('dma-log-highlight'));qlist.querySelectorAll('button').forEach(n=>n.setAttribute('aria-pressed','false'));a.setAttribute('aria-pressed','true');a.classList.add('dma-log-highlight');b.classList.add('dma-log-highlight');options.onSelect?.(item.id,index);});
    qlist.append(a);alist.append(b);
  });
}
function turnPage(delta:number){const last=Math.max(0,Math.ceil(data.options.length/6)-1);const next=Math.max(0,Math.min(last,pageIndex+delta));if(next===pageIndex)return;pageIndex=next;renderRows();report(`第 ${pageIndex+1} / ${last+1} 页`);}
function setPortrait(target:ReturnType<typeof makePortrait>, character:DialogueCharacter){
  target.frame.hidden=!character.portrait;target.image.alt=character.name;
  if(character.portrait)target.image.src=character.portrait;else target.image.removeAttribute('src');
}
function update(next:DialogueData){
  if(destroyed)return;
  data={...next,left:{...next.left},right:{...next.right},options:next.options.map(item=>({...item}))};
  pageIndex=Math.min(pageIndex,Math.max(0,Math.ceil(data.options.length/6)-1));
  if(!data.options.some(item=>item.id===selectedId))selectedId=null;
  leftName.textContent=data.left.name;rightName.textContent=data.right.name+(data.right.role?`（${data.right.role}）`:'');
  setPortrait(leftPortrait,data.left);setPortrait(rightPortrait,data.right);
  renderRows();
}
for(let i=0;i<5;i++){const ring=el('div','dma-log-ring');ring.style.top=`${98+i*104}px`;book.append(ring);}
for(const [page,label,symbol] of [[left,'上一页','❮'],[right,'下一页','❯']] as const){const button=dmaButton({label:symbol,onClick:()=>turnPage(page===left?-1:1)});button.classList.add('dma-log-pagebutton');button.setAttribute('aria-label',label);pageButtons.push(button);page.append(button);}
root.addEventListener('keydown',e=>{if(['Escape','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();e.stopPropagation();if(e.key==='Escape')action('back','当前为询问记录独立预览');else turnPage(e.key==='ArrowLeft'?-1:1);}});

for(const icon of stage.querySelectorAll('.dma-log-chat'))icon.innerHTML='<svg viewBox="0 0 28 28" aria-hidden="true"><path d="M4 3h21v17H13l-7 6v-6H4z"/><circle cx="9" cy="11" r=".6"/><circle cx="15" cy="11" r=".6"/><circle cx="21" cy="11" r=".6"/></svg>';

root.focus({preventScroll:true});
let destroyed=false;
update(options.data??data);
return {update,destroy(){if(destroyed)return;destroyed=true;clearTimeout(timer);resizeObserver.disconnect();shell.remove();if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});}};
}
