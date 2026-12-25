// Local /test Worker smoke, plus the supplied map/character asset invariants.
import WebSocket from 'ws';
import { readFileSync, readdirSync } from 'node:fs';

const office=JSON.parse(readFileSync('src/shared/studioOffice.json'));
const art=JSON.parse(readFileSync('src/shared/testMapData.json'));
const variants=JSON.parse(readFileSync('src/shared/studioCharacters.json')).variants;
const images=JSON.parse(readFileSync('public/test/studio-art.json'));
const assert=(truth,label)=>{if(!truth)throw Error(label)};
assert(office.furniture.length===118,'118 furniture entries');
assert(art.length===118,'118 rendered layers');
assert(office.blocked.flat().filter(x=>!x).length===151,'151 walkable tiles');
assert(office.furniture.filter(x=>x.seat).length===25,'25 seat tiles');
assert(variants.length===96 && new Set(variants.map(x=>x.id)).size===96,'96 distinct characters');
assert(variants.every(x=>readdirSync('public/test/characters').includes(x.id+'.png')),'all sprites exist');
assert(art.filter(x=>!x.id.startsWith('seat-')).every(x=>images[x.id]),'all art images exist');
assert(office.furniture.find(x=>x.interactive==='coffee')?.x===2,'coffee coordinates');
const start=office.spawns[0].map(v=>Math.floor(v/32));
const open=[start],seen=new Set();
while(open.length){
 const [x,y]=open.shift(),key=`${x},${y}`;
 if(seen.has(key) || office.blocked[y]?.[x]!==0)continue;
 seen.add(key);
 for(const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0]])open.push([x+dx,y+dy]);
}
assert(office.furniture.filter(x=>x.seat).every(x=>seen.has(`${x.x},${x.y}`)),'all 25 seats reachable');
assert(seen.has('2,3'),'coffee approach reachable');
for(const path of ['test/art-index.json','test/studio-art.json','test/characters/f-h2-c2-s2.png']){
 const response=await fetch(`http://127.0.0.1:5173/${path}`);
 assert(response.ok,`asset HTTP ${path}`);
}

const avatar={skin:0,hair:'short',hairColor:'#473526',eyes:'dot',top:'tshirt',topColor:'#aabbcc',bottom:'pants',bottomColor:'#123456',shoes:'sneakers',shoeColor:'#abcdef',accessory:'none',studioId:'f-h2-c2-s2'};
async function join(name,id){
 const ws=new WebSocket('ws://127.0.0.1:8787/test/ws',{headers:{Origin:'http://127.0.0.1:5173'}});
 const messages=[]; const waiters=[];
 ws.on('message',buffer=>{const msg=JSON.parse(String(buffer));messages.push(msg);for(const waiter of [...waiters])if(waiter.type===msg.t){waiters.splice(waiters.indexOf(waiter),1);waiter.resolve(msg)}});
 const wait=(type,timeout=10000)=>{const existing=messages.find(m=>m.t===type);if(existing)return Promise.resolve(existing);return new Promise((resolve,reject)=>{const entry={type,resolve};waiters.push(entry);setTimeout(()=>{const n=waiters.indexOf(entry);if(n>=0){waiters.splice(n,1);reject(Error('timeout '+type))}},timeout)})};
 await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject)});
 ws.send(JSON.stringify({t:'join',name,avatar:{...avatar,studioId:id}}));
 const welcome=await wait('welcome');
 return {ws,wait,messages,welcome};
}
let a,b;
try{
 a=await join('스튜디오가','f-h2-c2-s2');
 b=await join('스튜디오나','m-h1-c1-s1');
 assert(a.welcome.layouts.office.length===118,'test room sends matching layout');
 assert(a.welcome.users[0].avatar.studioId==='f-h2-c2-s2','server preserves selected character');
 assert(b.welcome.users.some(u=>u.avatar.studioId==='f-h2-c2-s2'),'second member sees variant');
 a.ws.send(JSON.stringify({t:'chat',text:'연결 확인'}));
 assert((await b.wait('chat')).msg.text==='연결 확인','chat broadcast');
 a.ws.send(JSON.stringify({t:'timer',phase:'focus',ms:60000}));
 assert((await b.wait('timer')).id===a.welcome.you,'timer broadcast');
 a.ws.send(JSON.stringify({t:'hold',item:'americano'}));
 assert((await b.wait('hold')).id===a.welcome.you,'coffee held sync');
 console.log('PASS /test Worker: 118 layers, 151 walkable, 25 reachable seats, 96 characters, HTTP assets, two joins, chat, timer, held item');
}finally{a?.ws.close();b?.ws.close()}
