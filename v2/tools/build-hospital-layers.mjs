import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// Offline asset production only. No network, image generation, dependencies or game edits.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sharp = createRequire(path.join(root, 'package.json'))('sharp');
const art = path.join(root, 'art_src', 'hospital-layered-v1');
const out = path.join(root, 'src', 'assets', 'soup', 'hospital-layered-v1');
const W = 1792, H = 1024;
await fs.access(art);
await fs.access(out);
const clamp = v => Math.max(0, Math.min(1, v));
const polygon = points => `M${points.map(p => p.join(',')).join('L')}Z`;
const svg = (paths, holes = [], width = W, height = H) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g fill="white">${paths.map(d => `<path d="${d}"/>`).join('')}</g><g fill="black">${holes.map(d => `<path d="${d}"/>`).join('')}</g></svg>`;
async function savedMask(name, content, width = W, height = H) {
  const filename = path.join(art, name);
  try { await fs.writeFile(filename, content, { flag: 'wx' }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  // Render editable saved masks at 4x for antialiased source-coordinate alpha.
  return sharp(await fs.readFile(filename), { density: 288 }).resize(width, height).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}
function maskOpacity(mask, i) {
  return Math.round(mask.data[i * 4] * mask.data[i * 4 + 3] / 255);
}
const definitions = [
  {
    id: 'reception', anchor: [1000, 472],
    footprint: [[660,325],[1000,458],[1065,408],[728,277]],
    paths: [polygon([[655,263],[655,259],[680,244],[709,253],[764,275],[764,245],[766,240],[799,250],[809,247],[811,257],[848,271],[852,277],[854,301],[924,328],[966,345],[1061,355],[1070,362],[1070,412],[1005,470],[998,473],[660,333]]), polygon([[880,331],[883,323],[889,310],[894,306],[899,307],[910,313],[925,320],[923,327],[920,333],[914,342],[903,344],[891,337],[884,342],[876,339]]), polygon([[1000,337],[1041,350],[1010,386],[1004,388],[969,374],[967,368]]), polygon([[683,235],[738,199],[742,201],[687,239]]), polygon([[738,201],[743,202],[745,266],[741,265]])],
    holes: []
  },
  {
    id: 'waiting-seats', anchor: [300,608],
    footprint: [[258,563],[298,603],[483,478],[446,451]],
    paths: [polygon([[254,526],[258,514],[266,506],[276,501],[291,490],[302,483],[321,471],[327,466],[330,456],[335,450],[358,434],[365,437],[368,430],[371,424],[390,413],[399,414],[402,407],[408,402],[431,389],[438,389],[444,393],[451,410],[457,417],[478,426],[483,432],[485,441],[482,457],[477,466],[479,471],[484,474],[485,478],[482,481],[478,481],[465,474],[459,478],[444,489],[430,494],[421,501],[410,511],[390,522],[380,528],[362,540],[350,549],[333,560],[312,575],[303,580],[300,588],[302,595],[305,600],[302,607],[297,609],[291,606],[284,599],[277,590],[269,580],[263,572],[263,553],[257,545],[254,535]])],
    holes: [polygon([[275,574],[283,577],[294,600],[288,595],[281,585]]),polygon([[303,578],[312,573],[326,563],[319,573],[305,587]]),polygon([[336,554],[351,544],[368,534],[359,547],[343,555]]),polygon([[384,523],[399,514],[413,505],[409,514],[394,525]]),polygon([[432,493],[446,485],[460,476],[467,474],[474,476],[463,477],[452,485],[438,498]])]
  },
  {
    id: 'plant-left', anchor: [232,632],
    footprint: [[202,588],[217,577],[251,587],[259,609],[239,631],[211,624]],
    paths: [
      polygon([[165,421],[169,412],[174,407],[168,407],[177,399],[181,395],[176,395],[183,388],[191,385],[184,381],[194,382],[200,387],[201,378],[205,385],[211,382],[217,382],[211,389],[223,387],[231,390],[221,391],[219,397],[227,395],[240,397],[249,403],[237,400],[227,403],[233,407],[244,404],[251,407],[241,412],[251,414],[258,417],[255,423],[268,424],[278,429],[280,436],[269,430],[258,430],[262,437],[273,442],[279,448],[269,443],[259,440],[256,447],[267,449],[275,455],[268,454],[260,456],[271,462],[275,468],[262,462],[255,463],[265,470],[272,477],[261,473],[254,477],[267,482],[274,488],[265,486],[258,488],[266,494],[273,501],[260,497],[255,502],[267,508],[272,515],[261,511],[253,514],[260,521],[257,528],[250,522],[241,527],[248,535],[244,540],[236,531],[230,536],[223,532],[217,536],[211,531],[203,536],[204,526],[194,530],[199,520],[188,523],[178,529],[182,518],[191,512],[180,511],[183,505],[170,509],[177,498],[172,494],[179,483],[165,490],[170,480],[175,474],[168,476],[174,466],[166,466],[169,457],[178,453],[182,446],[175,449],[166,450],[171,442],[172,436],[164,442],[166,433],[173,425],[169,424]]),
      polygon([[203,510],[207,508],[215,552],[219,582],[216,585],[211,553]]),
      polygon([[218,512],[222,509],[224,548],[228,583],[224,585],[220,550]]),
      polygon([[231,512],[234,513],[233,552],[232,583],[229,585],[230,549]]),
      polygon([[246,505],[249,506],[241,545],[235,583],[232,581],[237,544]]),
      polygon([[202,582],[204,574],[211,569],[222,566],[236,566],[248,570],[258,577],[262,585],[260,606],[256,620],[250,627],[239,632],[224,632],[211,627],[207,620],[204,608]])
    ], holes: [], foliage: true
  },
  {
    id: 'vending-right', anchor: [1577,645],
    footprint: [[1506,606],[1576,643],[1611,619],[1545,587]],
    paths: [polygon([[1511,477],[1517,469],[1543,450],[1544,418],[1548,411],[1553,405],[1563,404],[1615,426],[1619,432],[1619,476],[1615,596],[1613,618],[1602,631],[1582,644],[1576,646],[1509,613],[1504,604]])], holes: []
  },
  {
    id: 'terminal', anchor: [1474,575],
    footprint: [[1439,559],[1474,574],[1496,552],[1465,539]],
    paths: [polygon([[1440,557],[1444,548],[1445,527],[1444,509],[1447,497],[1457,469],[1465,456],[1472,454],[1497,464],[1501,471],[1498,497],[1496,547],[1495,553],[1475,575],[1439,565]])], holes: []
  },
  {
    id: 'entrance-door', anchor: [568,891],
    footprint: [],
    collisionParts: [[[374,771],[390,767],[400,782],[383,787]],[[550,875],[570,870],[578,889],[560,896]]],
    paths: [polygon([[374,593],[384,590],[384,584],[400,575],[567,670],[573,675],[578,887],[568,897],[551,887],[543,883],[541,870],[492,844],[492,831],[437,800],[429,804],[384,782],[379,776]])],
    // Both glass panes and the open central doorway are alpha holes. No baked floor.
    holes: [polygon([[397,624],[420,637],[426,781],[408,773]]),polygon([[441,646],[490,672],[494,828],[445,799]]),polygon([[504,683],[537,701],[543,855],[505,835]])]
  }
];
const { data: source } = await sharp(path.join(art, 'source.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const generated = await sharp(path.join(art, 'base-generated.png')).resize(W,H).ensureAlpha().raw().toBuffer();
const corrected = await sharp(path.join(art, 'base-corrected-generated.png')).resize(W,H).ensureAlpha().raw().toBuffer();
const entrance = await sharp(path.join(art, 'entrance-generated.png')).resize(340,425).ensureAlpha().raw().toBuffer();
const metadata = {
  version: 'hospital-layered-v1', canvas: { width: W, height: H }, coordinateSpace: 'source-image-screen-pixels',
  source: 'source.png', baseSource: 'base-generated.png',
  base: { file: 'base.webp', rect: { x:0,y:0,w:W,h:H }, footAnchor: null, collisionPolygon: [] },
  notes: [
    'Source-canvas metadata for hospital-art.ts and hospital.ts.',
    'All rects and collision polygons use the unchanged 1792x1024 source canvas; sprite-local anchor equals footAnchor minus rect origin.',
    'Original source perimeter, highest cropped wall corner, doors and displays are retained at original coordinates; only cleanup patches are synthesized.',
    'Entrance threshold stays in base. Entrance sprite contains steel framing only; glass and the central opening are transparent.',
    'Use entrance collisionParts for posts only, never collide the entire doorway rect.',
    'Supplemental props have no baked floor shadows. Project these footprints separately from visual masks.',
    'The wall displays remain visible in the base; lock covers may be drawn separately without generating puzzle text.'
  ], layers: []
};
async function emit(id, rgba, width, height, position, anchor, footprint, extra = {}) {
  let minX=width,minY=height,maxX=-1,maxY=-1,opaque=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(rgba[(y*width+x)*4+3]>0){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);opaque++;}
  if(maxX<0)throw new Error(`Empty mask: ${id}`);
  const b={left:minX,top:minY,width:maxX-minX+1,height:maxY-minY+1};
  const file=`${id}.webp`;
  await sharp(rgba,{raw:{width,height,channels:4}}).extract(b).webp({lossless:true,alphaQuality:100,effort:6}).toFile(path.join(out,file));
  const rect={x:position[0]+minX,y:position[1]+minY,w:b.width,h:b.height};
  const entry={id,file,rect,footAnchor:{x:anchor[0],y:anchor[1]},localFootAnchor:{x:anchor[0]-rect.x,y:anchor[1]-rect.y},collisionPolygon:footprint.map(([x,y])=>({x,y})),...extra};
  metadata.layers.push(entry);
  console.log(JSON.stringify({id,rect,footAnchor:entry.footAnchor,alphaCoverage:Number((opaque/(b.width*b.height)).toFixed(4))}));
  return entry;
}
for(const d of definitions) {
  const mask=await savedMask(`${d.id}-mask.svg`,svg(d.paths,d.holes));
  const rgba=Buffer.from(source);
  for(let i=0;i<W*H;i++) {
    let a=maskOpacity(mask,i);
    if(d.foliage && Math.floor(i/W)<552) {
      const r=rgba[i*4],g=rgba[i*4+1],b=rgba[i*4+2],mean=(r+g+b)/3;
      const dark=clamp((53-mean)/7), neutral=clamp((68-mean)/14)*clamp((14-(b-r))/6);
      a=Math.round(a*Math.max(dark,neutral));
    }
    rgba[i*4+3]=a;
    if(!a)rgba.fill(0,i*4,i*4+3);
  }
  await emit(d.id,rgba,W,H,[0,0],d.anchor,d.footprint,{source:'source.png',mask:`${d.id}-mask.svg`,recommended:false,...(d.collisionParts?{collisionParts:d.collisionParts.map(p=>p.map(([x,y])=>({x,y})))}:{})});
}

// Replace only the interior floor and dirty furniture regions. Fixed architectural
// pixels outside this editable mask always come from source, never from a resized edit.
const floor = polygon([[141,614],[397,429],[503,345],[571,293],[672,227],[1071,388],[1098,438],[1124,397],[1189,293],[1265,323],[1391,373],[1471,425],[1544,456],[1617,485],[1612,694],[1550,767],[1444,709],[1370,872],[1231,806],[1025,979],[704,815],[576,887],[382,778]]);
const cleanup = [floor,
  polygon([[648,225],[735,217],[1077,344],[1077,428],[1008,480],[648,339]]),
  polygon([[680,234],[739,194],[750,197],[752,272],[703,253]]),
  'M1269,348A40,24 0 1 0 1349,348A40,24 0 1 0 1269,348Z',
  polygon([[151,375],[186,367],[244,375],[294,402],[296,532],[272,563],[270,630],[230,643],[194,630],[178,538],[156,518]]),
  polygon([[246,504],[433,378],[456,381],[492,426],[493,492],[299,618],[250,579]])
];
const baseMask=await savedMask('base-cleanup-mask.svg',svg(cleanup));
const clean=Buffer.from(source);
for(let i=0;i<W*H;i++) {
  const a=maskOpacity(baseMask,i)/255;
  for(let c=0;c<3;c++)clean[i*4+c]=Math.round(source[i*4+c]*(1-a)+generated[i*4+c]*a);
  clean[i*4+3]=255;
}
// The targeted right-hand correction is used only in a bounded furniture removal area.
const rightMask=await savedMask('base-right-cleanup-mask.svg',svg([polygon([[1465,470],[1520,425],[1524,382],[1564,382],[1623,414],[1623,502],[1616,686],[1593,740],[1530,752],[1467,688]])]));
const rightGray=Buffer.alloc(W*H);
for(let i=0;i<W*H;i++)rightGray[i]=maskOpacity(rightMask,i);
const rightFeather=await sharp(rightGray,{raw:{width:W,height:H,channels:1}}).blur(12).greyscale().raw().toBuffer();
if(rightFeather.length!==W*H)throw new Error('Cleanup feather must be single-channel');
for(let i=0;i<W*H;i++) {
  const a=rightFeather[i]/255;
  for(let c=0;c<3;c++)clean[i*4+c]=Math.round(clean[i*4+c]*(1-a)+corrected[i*4+c]*a);
}
// Local door erasure preserves the original outside doorstep silhouette and low wall.
const entryMask=await savedMask('base-entrance-cleanup-mask.svg',svg([polygon([[373,742],[575,850],[579,886],[568,898],[540,885],[490,854],[424,814],[380,787]])]));
for(let y=545;y<970;y++)for(let x=295;x<635;x++) {
  const i=y*W+x,j=(y-545)*340+x-295,a=maskOpacity(entryMask,i)/255*clamp((y-742)/38);
  for(let c=0;c<3;c++)clean[i*4+c]=Math.round(clean[i*4+c]*(1-a)+entrance[j*4+c]*a);
}
const protectedMask=await savedMask('base-protected-architecture-mask.svg',svg([
  polygon([[728,51],[1061,188],[1060,321],[730,184]]),
  polygon([[1464,237],[1595,283],[1583,436],[1557,457],[1473,421]]),
  polygon([[1262,141],[1401,191],[1395,365],[1263,309]])
], [...definitions.find(d=>d.id==='vending-right').paths,'M1269,348A40,24 0 1 0 1349,348A40,24 0 1 0 1269,348Z']));
for(let i=0;i<W*H;i++) {
  const a=maskOpacity(protectedMask,i)/255;
  for(let c=0;c<3;c++)clean[i*4+c]=Math.round(clean[i*4+c]*(1-a)+source[i*4+c]*a);
}
await sharp(clean,{raw:{width:W,height:H,channels:4}}).png().toFile(path.join(art,'base-production.png'));
await sharp(clean,{raw:{width:W,height:H,channels:4}}).webp({quality:85,effort:6}).toFile(path.join(out,'base.webp'));

// Color-key the saved sheet, including the background shadows. No generation on rerun.
const sheetInfo=await sharp(path.join(art,'props-generated.png')).ensureAlpha().raw().toBuffer({resolveWithObject:true});
const sw=sheetInfo.info.width,sh=sheetInfo.info.height,sheet=sheetInfo.data;
const keyed=Buffer.from(sheet);
for(let i=0;i<sw*sh;i++) {
  const r=sheet[i*4],g=sheet[i*4+1],b=sheet[i*4+2];
  // Pink/magenta background is chromatically distinct from blue-gray or beige props.
  const pink=clamp((r-g-25)/35)*clamp((b-g-4)/14);
  keyed[i*4+3]=Math.round(255*(1-pink));
  if(!keyed[i*4+3])keyed.fill(0,i*4,i*4+3);
}
const supplements=[
  {id:'extra-vending',crop:{left:192,top:229,width:249,height:485},size:[92,186],pos:[1340,376],anchor:[1385,562],foot:[[1344,530],[1383,560],[1425,532],[1384,512]],outline:[[200,300],[294,237],[430,309],[431,629],[416,644],[345,696],[331,701],[205,624],[201,606]],holes:[]},
  {id:'table',crop:{left:558,top:382,width:392,height:347},size:[128,113],pos:[479,527],anchor:[561,640],foot:[[483,598],[559,637],[604,602],[531,563]],outline:[[568,490],[699,392],[941,518],[941,605],[929,615],[911,606],[911,568],[821,635],[821,712],[807,720],[796,715],[796,632],[599,531],[599,574],[584,587],[571,580]],holes:[[[599,533],[795,634],[795,672],[599,572]],[[821,636],[911,570],[911,603],[821,670]]]},
  {id:'record',crop:{left:1014,top:440,width:400,height:305},size:[28,23],pos:[613,644],anchor:[627,667],foot:[],outline:[[1021,626],[1218,451],[1227,448],[1282,470],[1304,460],[1320,459],[1330,464],[1331,479],[1322,491],[1343,500],[1397,525],[1404,535],[1398,548],[1210,728],[1199,735],[1189,733],[1024,641]],holes:[[[1310,467],[1317,466],[1323,470],[1322,476],[1317,480],[1311,477]]]},
];
for(const d of supplements) {
  const mask=await savedMask(`${d.id}-sheet-mask.svg`,svg([polygon(d.outline)],d.holes.map(polygon),sw,sh),sw,sh);
  const rgba=Buffer.from(keyed);
  for(let i=0;i<sw*sh;i++)rgba[i*4+3]=Math.round(rgba[i*4+3]*maskOpacity(mask,i)/255);
  const cropped=await sharp(rgba,{raw:{width:sw,height:sh,channels:4}}).extract(d.crop).png().toBuffer();
  const trimmed=await sharp(cropped).trim({threshold:0,background:'#00000000'}).png().toBuffer();
  const resized=await sharp(trimmed).resize(d.size[0],d.size[1],{fit:'fill'}).ensureAlpha().raw().toBuffer();
  await emit(d.id,resized,d.size[0],d.size[1],d.pos,d.anchor,d.foot,{source:'props-generated.png',mask:`${d.id}-sheet-mask.svg`,recommended:true,sourceSheetCrop:d.crop,collectible:d.id==='record'});
}
metadata.retainedArchitecture = {
  rearDisplay: {rect:{x:729,y:52,w:334,h:269}},
  brainPanel: {rect:{x:1466,y:239,w:129,h:197}},
  entranceThreshold: {rect:{x:303,y:774,w:333,h:165},inBase:true},
  topCorner: {x:667,y:0,sourceClippingRetained:true}
};
await fs.writeFile(path.join(out,'metadata.json'),JSON.stringify(metadata,null,2)+'\n');
await fs.writeFile(path.join(art,'metadata-production.json'),JSON.stringify(metadata,null,2)+'\n');
// Human-review previews live only in art_src, never in runtime assets.
const composite=[];
for(const layer of [...metadata.layers].sort((a,b)=>a.footAnchor.y-b.footAnchor.y))composite.push({input:path.join(out,layer.file),left:layer.rect.x,top:layer.rect.y});
await sharp(path.join(out,'base.webp')).composite(composite).png().toFile(path.join(art,'preview-composite.png'));
const cellW=520,cellH=340,columns=3,rows=3;
const checker=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cellW*columns}" height="${cellH*rows}"><defs><pattern id="c" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="#bec9cf"/><path d="M0 0H12V12H0ZM12 12H24V24H12Z" fill="#8e9da6"/></pattern></defs><rect width="100%" height="100%" fill="url(#c)"/></svg>`);
const atlas=[];
for(let i=0;i<metadata.layers.length;i++) {
  const l=metadata.layers[i],scale=Math.min((cellW-30)/l.rect.w,(cellH-50)/l.rect.h,2);
  const iw=Math.round(l.rect.w*scale),ih=Math.round(l.rect.h*scale);
  atlas.push({input:await sharp(path.join(out,l.file)).resize(iw,ih).png().toBuffer(),left:(i%columns)*cellW+Math.floor((cellW-iw)/2),top:Math.floor(i/columns)*cellH+35});
  atlas.push({input:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="500" height="28"><text x="10" y="22" font-family="sans-serif" font-size="19" fill="#18222c">${l.id} (${l.rect.w} x ${l.rect.h})</text></svg>`),left:(i%columns)*cellW+5,top:Math.floor(i/columns)*cellH+3});
}
await sharp(checker).composite(atlas).png().toFile(path.join(art,'preview-alpha-atlas.png'));
console.log(`Built ${metadata.layers.length} layers and ${W}x${H} base. Sources and editable masks: ${art}`);
