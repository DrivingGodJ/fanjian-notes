import type {OcrLine,Point,Quad} from '../types';
import {canonicalizeQuad,inferDirection} from '../alignment/geometry';

// Decode the probability plane of the pinned PP-OCRv5 mobile detector without
// a second WASM heap for OpenCV. Scratch storage is bounded by the plane size.
export function textRegions(
  scores:Float32Array,w:number,h:number,target:{width:number;height:number}
):OcrLine[]{
  if(w*h!==scores.length||w<=0||h<=0)throw new Error('文字检测图尺寸异常');
  const seen=new Uint8Array(w*h),queue=new Int32Array(w*h),lines:OcrLine[]=[];
  for(let start=0;start<scores.length&&lines.length<500;start++){
    if(seen[start]||scores[start]<.25)continue;
    queue[0]=start;seen[start]=1;
    let n=1,sx=0,sy=0,xx=0,xy=0,yy=0,sum=0;
    for(let i=0;i<n;i++){
      const p=queue[i],x=p%w,y=Math.floor(p/w);
      sx+=x;sy+=y;xx+=x*x;xy+=x*y;yy+=y*y;sum+=scores[p];
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const j=p+dy*w+dx;
        if(x+dx<0||x+dx>=w||j<0||j>=scores.length||seen[j]||scores[j]<.25)continue;
        seen[j]=1;queue[n++]=j;
      }
    }
    if(n<12||sum/n<.45)continue;
    // Principal axis of the ink, with nearly square characters kept upright.
    const a=xx-sx*sx/n,b=xy-sx*sy/n,d=yy-sy*sy/n;
    const angle=Math.hypot(a-d,2*b)<(a+d)*.45?0:Math.atan2(2*b,a-d)/2;
    const c=Math.cos(angle),s=Math.sin(angle);
    let l=Infinity,r=-Infinity,t=Infinity,bottom=-Infinity;
    for(let i=0;i<n;i++){
      const x=queue[i]%w+.5,y=Math.floor(queue[i]/w)+.5,u=x*c+y*s,v=y*c-x*s;
      l=Math.min(l,u);r=Math.max(r,u);t=Math.min(t,v);bottom=Math.max(bottom,v);
    }
    const width=r-l+1,height=bottom-t+1;
    if(Math.min(width,height)<3||n/(width*height)<.23)continue;
    const pad=.5+1.6*width*height/(2*(width+height));
    const point=(u:number,v:number):Point=>({
      x:Math.min(1,Math.max(0,(u*c-v*s)/w))*target.width,
      y:Math.min(1,Math.max(0,(u*s+v*c)/h))*target.height
    });
    const q:Quad=[point(l-pad,t-pad),point(r+pad,t-pad),point(r+pad,bottom+pad),point(l-pad,bottom+pad)];
    const direction=inferDirection(q);
    lines.push({id:'line-'+lines.length,text:'',confidence:0,polygon:canonicalizeQuad(q,direction),direction,directionSource:'auto'});
  }
  return lines;
}
