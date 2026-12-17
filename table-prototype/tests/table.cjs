const {chromium}=require("playwright"),assert=require("node:assert/strict");
const path=require("node:path");
(async()=>{const browser=await chromium.launch({args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"],...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});try{
 for(const mobile of [false,true]){
 const name=mobile?"mobile":"pc";
 const page=await browser.newPage({viewport:mobile?{width:393,height:852}:{width:1280,height:820},isMobile:mobile,hasTouch:mobile});
 page.on("pageerror",e=>console.log(name,"ERROR",e.message));
 await page.goto("http://127.0.0.1:5180/");await page.waitForFunction(()=>window.prototypeQA && document.querySelector('#scene').style.width);await page.waitForTimeout(300);
 const coords=await page.evaluate(async()=>{
 const q=window.prototypeQA;const map=await import("/src/shared/map.ts");const scene=q.scene;
 const c=scene.app.canvas.getBoundingClientRect(),convert=p=>({x:c.x+p.x*c.width/scene.app.screen.width,y:c.y+p.y*c.height/scene.app.screen.height});
 const pt=(x,y,z=0)=>convert(q.toScreen(x*32,y*32,z));
 const chair=pt(6.5,9.5,38);chair.x+=13*c.width/scene.app.screen.width;chair.y+=6.5*c.height/scene.app.screen.height;
 // Test the tabletop center and an opaque point that projects onto a different floor tile.
 const top=pt(8,8.5,29),edge=pt(7.2,9.7,29);
 const from=scene.getPosition(q.me);let prev=from;window.samples=[];
 scene.app.ticker.add(()=>{const p=scene.getPosition(q.me);window.samples.push({x:p.x,y:p.y,moving:p.moving,clear:map.walkable(p.x,p.y),segment:map.segmentWalkable(prev.x,prev.y,p.x,p.y)});prev=p;});
 window.inspectSeat=()=>{const a=scene.avatars.get(q.me);const layers=[...scene.spriteOwner].filter(([,o])=>o.it.id===q.table.id).sort(([s],[t])=>t.zIndex-s.zIndex); const [front,own]=layers[0]; const frame=a.sprite.texture.frame;const src=a.sprite.texture.source.resource;const ac=src.getContext("2d");const fc=own.canvas.getContext("2d");const aa=ac.getImageData(frame.x,frame.y,frame.width,frame.height);const fa=fc.getImageData(0,0,own.canvas.width,own.canvas.height);let upper=0,lower=0,upperVisible=0,lowerVisible=0;for(let y=0;y<frame.height;y++) for(let x=0;x<frame.width;x++){if(aa.data[(y*frame.width+x)*4+3]<128)continue;const wx=a.sprite.x+(x+.5-frame.width/2)*a.sprite.scale.x;const wy=a.sprite.y+(y+.5-frame.height)*a.sprite.scale.y;const fx=Math.floor((wx-front.x)/front.scale.x),fy=Math.floor((wy-front.y)/front.scale.y);const opaque=fx>=0&&fy>=0&&fx<fa.width&&fy<fa.height&&fa.data[(fy*fa.width+fx)*4+3]>128;if(y>=frame.height*.62){if(opaque)lower++;else lowerVisible++;}else{if(opaque)upper++;else upperVisible++;}}return {upper,lower,upperVisible,lowerVisible,avatarZ:a.sprite.zIndex,frontZ:front.zIndex,layerCount:layers.length,seatedFrame:frame.x/frame.width};
 };
 return {chair,top,edge,exit:pt(5.5,10.5),from,seatGoal:q.center(6,9),exitGoal:q.center(5,10)};
 });
 const tap=async p=>mobile?page.touchscreen.tap(p.x,p.y):page.mouse.click(p.x,p.y);
 const pos=()=>page.evaluate(()=>window.prototypeQA.scene.getPosition(window.prototypeQA.me));
 const arrived=async goal=>page.waitForFunction(goal=>{const q=window.prototypeQA,p=q.scene.getPosition(q.me);return !p.moving&&Math.hypot(p.x-goal.x,p.y-goal.y)<1},goal,{timeout:20000});
 // Top clicks must not move or sit.
 for(const p of [coords.top,coords.edge]){await tap(p);await page.waitForTimeout(400);assert.deepEqual(await pos(),coords.from);assert.equal(await page.evaluate(()=>window.prototypeQA.seatEvents()),0);}
 await tap(coords.chair);await arrived(coords.seatGoal);
 const seat=await page.evaluate(()=>window.inspectSeat());console.log(name,"seated",seat);assert(seat.layerCount===2&&seat.avatarZ<seat.frontZ&&seat.lower>0&&seat.upperVisible>seat.upper&&seat.seatedFrame===3);
 await page.screenshot({path:path.resolve(__dirname,"table-"+name+"-seat.png")});
 await tap(coords.top);await page.waitForTimeout(300);await arrived(coords.seatGoal);assert.equal(await page.evaluate(()=>window.prototypeQA.seatEvents()),1);
 await tap(coords.exit);await arrived(coords.exitGoal);
 await page.waitForFunction(()=>document.querySelector("#state").textContent==="서 있는 중");
 const samples=await page.evaluate(()=>window.samples);assert(samples.length>30&&samples.some(p=>p.moving)&&samples.every(p=>p.clear&&p.segment));console.log(name,"collision clear",samples.length,"samples; top ignored; seated then standing");
 await page.screenshot({path:path.resolve(__dirname,"table-"+name+"-standing.png")});
 await page.close();
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
