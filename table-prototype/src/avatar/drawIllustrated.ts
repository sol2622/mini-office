// Original chibi sprite sheet: 4 directions, idle, two walking poses, seated.
import { SKIN_TONES, type AvatarConfig } from "../shared/avatar";
import { DIR_ROWS, FRAME_W, FRAME_H, SIT_FRAME, shade } from "./draw";

export const ILLUSTRATION_RES = 4;
export const ILLUSTRATION_W = FRAME_W * ILLUSTRATION_RES;
export const ILLUSTRATION_H = FRAME_H * ILLUSTRATION_RES;

export function buildIllustratedSheet(a: AvatarConfig): HTMLCanvasElement {
  const sheet = document.createElement("canvas");
  sheet.width = ILLUSTRATION_W * (SIT_FRAME + 1);
  sheet.height = ILLUSTRATION_H * DIR_ROWS.length;
  const c = sheet.getContext("2d")!;
  const outline = "#65463e";
  const skin = SKIN_TONES[a.skin];
  const gradient = (y: number, h: number, col: string) => {
    const g = c.createLinearGradient(0,y,0,y+h);
    g.addColorStop(0, shade(col,.25)); g.addColorStop(1,shade(col,-.12));
    return g;
  };
  const ellipse = (x:number,y:number,rx:number,ry:number,fill:string|CanvasGradient,line=outline) => {
    c.beginPath(); c.ellipse(x,y,rx,ry,0,0,Math.PI*2); c.fillStyle=fill; c.fill();
    if(line){c.strokeStyle=line;c.lineWidth=.48;c.stroke();}
  };
  const rounded = (x:number,y:number,w:number,h:number,r:number,fill:string|CanvasGradient) => {
    c.beginPath(); c.roundRect(x,y,w,h,r); c.fillStyle=fill;c.fill();c.strokeStyle=outline;c.lineWidth=.48;c.stroke();
  };
  for(const [row,dir] of DIR_ROWS.entries()) for(let f=0;f<=SIT_FRAME;f++){
    c.save();
    c.translate(f*ILLUSTRATION_W,row*ILLUSTRATION_H);
    c.scale(ILLUSTRATION_RES,ILLUSTRATION_RES);
    const seated=f===SIT_FRAME, back=dir==="up"||dir==="left";
    const turn=dir==="left"||dir==="down"?-1:1;
    const shift=seated?4:0;
    const headY=9.5+shift, torsoY=17+shift;
    const l=f===1?1.5:0,r=f===2?1.5:0;
    // Feet and legs are drawn first, so the table can occlude the lower body.
    for(const [x,lift] of [[8,l],[12.5,r]]){
      rounded(x,seated?24:24-lift,3.8,seated?4.8:5.8,1.4,gradient(24,6,a.bottomColor));
      rounded(x-.6,seated?28:28.8-lift,4.8,2.4,1.1,gradient(28,3,a.shoeColor));
    }
    rounded(6.7,torsoY,10.6,seated?6.8:9,2.8,gradient(torsoY,9,a.topColor));
    for(const x of [5.4,16.3]){
      rounded(x,torsoY+.5,2.8,5.2,1.2,gradient(torsoY,5,a.topColor));
      ellipse(x+1.4,torsoY+5.8,1.3,1.4,skin);
    }
    if(!back){
      c.strokeStyle="#fff1df";c.lineWidth=.65;c.beginPath();
      c.moveTo(10,torsoY+.7);c.lineTo(12,torsoY+2);c.lineTo(14,torsoY+.7);c.stroke();
    }
    // Silhouette, ears, and soft highlight on the hair cap.
    ellipse(12,headY-1,9.2,8.8,gradient(headY-9,18,a.hairColor));
    if(back){
      ellipse(12,headY+1,8.6,7.6,gradient(headY-6,15,a.hairColor));
      ellipse(12+turn*7.6,headY+3,1.2,1.5,skin);
    }else{
      const cx=12+turn*.8;
      ellipse(cx-7.3,headY+2,1.6,2,skin);
      ellipse(cx+7.3,headY+2,1.6,2,skin);
      ellipse(cx,headY+1.1,7.8,7.1,gradient(headY-6,14,skin));
      c.beginPath();c.moveTo(3.6,headY-1.1);
      c.bezierCurveTo(2.3,headY-11,20.4,headY-11,20.7,headY-1.3);
      c.quadraticCurveTo(17.5,headY-2,16.7,headY-4.3);
      c.quadraticCurveTo(14.8,headY-.8,12,headY-2.8);
      c.quadraticCurveTo(9.1,headY-.2,7.8,headY-2.9);
      c.quadraticCurveTo(5.6,headY+.2,3.6,headY-1.1);
      c.fillStyle=gradient(headY-9,9,a.hairColor);c.fill();c.strokeStyle=outline;c.lineWidth=.45;c.stroke();
      for(const x of [cx-3,cx+3]){
        ellipse(x,headY+1.0,1.32,1.72,"#51342e","");
        ellipse(x-.35,headY+.45,.42,.5,"#fffaf0","");
      }
      ellipse(cx-5,headY+3.7,1.3,.63,"rgba(235,131,135,.48)","");
      ellipse(cx+5,headY+3.7,1.3,.63,"rgba(235,131,135,.48)","");
      c.strokeStyle="#a66b61";c.lineWidth=.45;c.beginPath();c.arc(cx,headY+3.8,1.02,.15,Math.PI-.15);c.stroke();
    }
    c.strokeStyle=shade(a.hairColor,.38);c.lineWidth=.7;c.lineCap="round";
    c.beginPath();c.moveTo(6.8,headY-5.9);c.quadraticCurveTo(10.4,headY-8,15.4,headY-6.6);c.stroke();
    c.restore();
  }
  return sheet;
}
