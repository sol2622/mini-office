import type {Furniture} from '../../shared/map';
import {TILE} from '../../shared/map';
import {toScreen,VIEW_W,VIEW_H} from '../iso';
import type {FurnitureArt} from '../art';
import manifest from '../../shared/testMapData.json';
export type Layer={id:string;x:number;y:number;w:number;h:number;z:number;order:number;source?:boolean;tile?:number[];solid?:boolean;seat?:boolean;facing?:Furniture['facing'];sit?:number[];sz?:number;front?:boolean;block?:boolean};
export const scale=.625;
export const specs=new Map<string,Layer>();
export const layers=manifest as unknown as Layer[];
for (const layer of layers) if (!layer.source) specs.set(layer.id, layer);
const images=new Map<string,HTMLImageElement>();
export const avatars=new Map<string,HTMLCanvasElement>();
const pendingAvatars=new Map<string,Promise<void>>();
export function loadTestAvatar(name:string):Promise<void>{
 if(avatars.has(name))return Promise.resolve();
 const pending=pendingAvatars.get(name);if(pending)return pending;
 const work=(async()=>{
   const im=new Image();im.src=`/test/characters/${name}.png`;await im.decode();
   const c=document.createElement('canvas');c.width=448;c.height=576;c.getContext('2d')!.drawImage(im,0,0);
   avatars.set(name,c);
 })().finally(()=>pendingAvatars.delete(name));
 pendingAvatars.set(name,work);return work;
}
export async function loadReferenceArt(){
 const paths=await fetch('/test/art-index.json').then(r=>{if(!r.ok)throw new Error('테스트 에셋 목록을 불러올 수 없어요');return r.json() as Promise<string[]>});
 const parts=await Promise.all(paths.map(path=>fetch('/test/'+path).then(r=>{if(!r.ok)throw new Error('테스트 에셋을 불러올 수 없어요');return r.json() as Promise<Record<string,string>>})));
 const assets=Object.assign({},...parts) as Record<string,string>;
 await Promise.all([...specs.keys()].filter(name=>!!assets[name]).map(async name=>{
 const im=new Image();im.src=assets[name];await im.decode();images.set(name,im);
 }));
}
export function referenceBackground(){
 const c=document.createElement('canvas');c.width=VIEW_W*2;c.height=VIEW_H*2;
 const ctx=c.getContext('2d')!;ctx.fillStyle='#fff4f6';ctx.fillRect(0,0,c.width,c.height);return c;
}
export function referenceFurniture(it:Furniture):FurnitureArt|null{
 const s=specs.get(it.id);if(!s)return null;
 const image=images.get(it.id);if(!image)return null;
 const c=document.createElement('canvas');c.width=Math.ceil(s.w*scale*2);c.height=Math.ceil(s.h*scale*2);
 c.getContext('2d')!.drawImage(image,0,0,s.w*scale*2,s.h*scale*2);
 const p=toScreen(it.x*TILE,it.y*TILE),bias=s.z-(it.x+it.y+(it.w+it.h)/2)*TILE;
 const art={canvas:c,anchorX:p.x-s.x*scale,anchorY:p.y-s.y*scale,depthBias:bias};
 if(!s.front)return art;
 const blank=document.createElement('canvas');blank.width=c.width;blank.height=c.height;
 return {...art,canvas:blank,front:c,frontBias:bias};
}
