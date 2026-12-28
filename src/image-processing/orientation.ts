import type {PreparedImage} from '../types';
import {releaseCanvas,resizedCanvas} from './images';
import {appPath} from '../paths';
import {runWorker} from '../ocr/run-worker';
import type {DeskewResult} from './analysis';

export interface TileRect { x: number; y: number; size: number }

/**
 * Extract up to `maxTiles` square character-sized patches from the dominant text bands in `gray`.
 */
export function extractOrientationTiles(
 gray:Uint8Array,
 w:number,
 h:number,
 srcW:number,
 srcH:number,
 maxTiles=16
):TileRect[]{
 if(w<24||h<24||maxTiles<1||gray.length!==w*h)return [];
 const integ=new Uint32Array((w+1)*(h+1));
 const cx0=Math.floor(w*.2),cx1=Math.ceil(w*.8),cy0=Math.floor(h*.2),cy1=Math.ceil(h*.8);
 let cSum=0,cCount=0;
 for(let y=0;y<h;y++){
  let rs=0;
  for(let x=0;x<w;x++){
   const v=gray[y*w+x];rs+=v;
   integ[(y+1)*(w+1)+x+1]=integ[y*(w+1)+x+1]+rs;
   if(x>=cx0&&x<cx1&&y>=cy0&&y<cy1){cSum+=v;cCount++;}
  }
 }
 const lightPaper=(cCount?cSum/cCount:128)>118;
 const r=Math.max(8,Math.round(Math.min(w,h)/30));
 const x0=Math.floor(w*.14),x1=Math.ceil(w*.86),y0=Math.floor(h*.14),y1=Math.ceil(h*.86);
 const ink=new Uint8Array(w*h);
 const px=new Float32Array(w),py=new Float32Array(h);
 for(let y=y0;y<y1;y++){
  const a0=Math.max(0,y-r),a1=Math.min(h,y+r+1);
  for(let x=x0;x<x1;x++){
   const b0=Math.max(0,x-r),b1=Math.min(w,x+r+1);
   const loc=(integ[a1*(w+1)+b1]-integ[a0*(w+1)+b1]-integ[a1*(w+1)+b0]+integ[a0*(w+1)+b0])/((a1-a0)*(b1-b0));
   const v=gray[y*w+x];
   if(lightPaper?v<loc-18&&v<210:v>loc+18&&v>55){ink[y*w+x]=1;px[x]++;py[y]++;}
  }
 }
 const energy=(arr:Float32Array)=>{let s=0;for(let i=1;i<arr.length;i++){const df=arr[i]-arr[i-1];s+=arr[i]*arr[i]+df*df*4;}return s;};
 const vertical=energy(px)*w>energy(py)*h;
 const prof=vertical?px:py;
 const startA=vertical?x0:y0,endA=vertical?x1:y1;
 const startB=vertical?y0:x0,endB=vertical?y1:x1;
 let maxP=0;for(let i=startA;i<endA;i++)if(prof[i]>maxP)maxP=prof[i];
 const bands:[number,number][]=[];
 if(maxP>=6){
  for(let i=startA;i<endA;i++){
   if(prof[i]>maxP*.22){
    let j=i;while(j<endA&&prof[j]>maxP*.12)j++;
    if(j-i>=6&&j-i<=Math.min(w,h)*.22)bands.push([i,j]);
    i=j;
   }
  }
 }

 const tiles:TileRect[]=[];
 // Locate full glyphs inside each text band. A fixed pitch starting at the
 // page margin can bisect every character in a long column.
 for(const [b0,b1] of bands){
  const thick=b1-b0,along=new Uint16Array(endB-startB);
  for(let b=startB;b<endB;b++)for(let a=b0;a<b1;a++){
   along[b-startB]+=ink[vertical?b*w+a:a*w+b];
  }
  for(let i=0;i<along.length;){
   if(!along[i]){i++;continue;}
   let last=i;
   const gap=Math.max(1,Math.round(thick*.06));
   for(let j=i+1;j<along.length&&j<=last+gap+1;j++){
    if(along[j])last=j;
   }
   const span=last-i+1;
   if(span>=thick*.60&&span<=thick*1.43){
    const midA=(b0+b1)/2,midB=startB+(i+last+1)/2;
    const size=Math.min(srcW,srcH,Math.max(thick,span)*1.12*srcW/w);
    const x=Math.max(0,Math.min(srcW-size,(vertical?midA:midB)*srcW/w-size/2));
    const y=Math.max(0,Math.min(srcH-size,(vertical?midB:midA)*srcH/h-size/2));
    tiles.push({x,y,size});
   }
   i=last+1;
  }
 }

 // On a curved page no straight band may span the crop. Collect isolated
 // glyphs from connected ink, joining strokes across a single blank pixel.
 // This also avoids handing a patch containing several rows to the recognizer.
 if(tiles.length<3){
  const seen=new Uint8Array(ink.length),queue=new Int32Array(ink.length);
  const candidates:TileRect[]=[];
  for(let p=0;p<ink.length;p++){
   if(!ink[p]||seen[p])continue;
   let count=1,l=w,t=h,right=0,bottom=0;
   seen[p]=1;queue[0]=p;
   for(let k=0;k<count;k++){
    const index=queue[k],x=index%w,y=Math.floor(index/w);
    if(x<l)l=x;if(y<t)t=y;if(x>right)right=x;if(y>bottom)bottom=y;
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
     const next=index+dy*w+dx;
     if(!ink[next]||seen[next]||dx*dx+dy*dy>5)continue;
     seen[next]=1;queue[count++]=next;
    }
   }
   const a=right-l+1,b=bottom-t+1,side=Math.max(a,b);
   if(l<=x0||t<=y0||right>=x1-1||bottom>=y1-1||side<8||side>Math.min(w,h)*.18)continue;
   if(Math.min(a,b)<side*.76||count<a*b*.17||count>a*b*.9)continue;
   const size=side*1.13*srcW/w;
   const x=(l+right+1)*.5*srcW/w-size/2,y=(t+bottom+1)*.5*srcH/h-size/2;
   if(x>=0&&y>=0&&x+size<=srcW&&y+size<=srcH)candidates.push({x,y,size});
  }
  if(candidates.length>=3){
   const sizes=candidates.map(t=>t.size).sort((a,b)=>a-b);
   const median=sizes[Math.floor(sizes.length/2)];
   tiles.push(...candidates.filter(t=>t.size>=median*.78&&t.size<=median*1.3));
  }
 }

 // Fallback grid scan for strongly skewed pages where 1D projection smears out bands.
 if(tiles.length<3){
  const tile=Math.max(16,Math.round(Math.min(w,h)*.08));
  const stepGrid=Math.max(8,Math.round(tile*.85));
  for(let gy=y0;gy<=y1-tile;gy+=stepGrid){
   for(let gx=x0;gx<=x1-tile;gx+=stepGrid){
    let count=0;
    for(let yy=gy;yy<gy+tile;yy+=2)for(let xx=gx;xx<gx+tile;xx+=2)count+=ink[yy*w+xx];
    const ratio=count/Math.max(1,(tile/2)*(tile/2));
    if(ratio>.06&&ratio<.70){
     const size=tile/w*srcW;
     const x=Math.max(0,Math.min(srcW-size,gx/w*srcW));
     const y=Math.max(0,Math.min(srcH-size,gy/h*srcH));
     tiles.push({x,y,size});
    }
   }
  }
 }

 if(tiles.length<=maxTiles)return tiles;
 return Array.from({length:maxTiles},(_,i)=>tiles[Math.floor((i+.5)*tiles.length/maxTiles)]);
}

/**
 * Given CTC Han character scores for 0, 90, 180, 270 CW rotations of tile patches,
 * choose the rotation needed to make the image upright.
 * PP-OCRv5 fires strongly on upright orientation `r` and 90-CCW `(r+3)%4`, and stays near 0 on `(r+1)%4` and `(r+2)%4`.
 */
export function scoreOrientation(raw:readonly [number,number,number,number]):{
 turns:0|1|2|3;
 degrees:0|90|180|270;
 confidence:number;
}{
 const maxRaw=Math.max(...raw);
 if(!Number.isFinite(maxRaw)||maxRaw<1.2)return {turns:0,degrees:0,confidence:0};
 const cleaned=raw.map(v=>v>=.4?v:0);
 const L=cleaned.map(v=>Math.log1p(v));
 const scores=[0,0,0,0];
 let bestIdx=0,bestScore=-Infinity;
 for(let r=0;r<4;r++){
  const score=L[r]+L[(r+3)%4]+2.5*Math.min(L[r],L[(r+3)%4])-2*L[(r+1)%4]-2*L[(r+2)%4]+.05*L[r];
  scores[r]=score;
  if(score>bestScore){bestScore=score;bestIdx=r;}
 }
 if(bestIdx!==0&&(scores[bestIdx]<=scores[0]+.5||cleaned[bestIdx]<=0))bestIdx=0;
 return {turns:bestIdx as 0|1|2|3,degrees:(bestIdx*90) as 0|90|180|270,confidence:Math.min(1,maxRaw/6)};
}

export async function detectImageOrientation(image:PreparedImage,skew:DeskewResult,signal:AbortSignal){
 signal.throwIfAborted();
 const work=await resizedCanvas(image.blob,1152,1050000);
 const small=document.createElement('canvas'),strip=document.createElement('canvas');
 const strips:Uint8ClampedArray<ArrayBuffer>[]=[];
 const height=48;
 let width=0;
 try{
  signal.throwIfAborted();
  // Set the same sampling pitch after any quarter turn. Deskew only this
  // thumbnail and the sampled glyphs, never resample the whole photo here.
  const scale=Math.min(1,800/Math.max(work.width,work.height));
  const sw=small.width=Math.max(1,Math.round(work.width*scale));
  const sh=small.height=Math.max(1,Math.round(work.height*scale));
  const ctx=small.getContext('2d',{willReadFrequently:true})!;
  const angle=skew.confidence>=.35?skew.angle*Math.PI/180:0;
  ctx.translate(sw/2,sh/2);ctx.rotate(angle);
  ctx.drawImage(work,-sw/2,-sh/2,sw,sh);
  const sd=ctx.getImageData(0,0,sw,sh).data;
  const gray=new Uint8Array(sw*sh);
  for(let i=0;i<gray.length;i++)gray[i]=Math.round(sd[i*4]*.299+sd[i*4+1]*.587+sd[i*4+2]*.114);
  const tiles=extractOrientationTiles(gray,sw,sh,work.width,work.height,16);
  if(tiles.length<3)return {turns:0,degrees:0,confidence:0} as const;
  width=strip.width=tiles.length*height;strip.height=height;
  const g=strip.getContext('2d',{willReadFrequently:true})!;
  for(let turn=0;turn<4;turn++){
   g.fillStyle='#f8f5ec';g.fillRect(0,0,width,height);
   tiles.forEach((t,idx)=>{
    const left=idx*height+4;
    g.save();
    g.beginPath();g.rect(left,4,40,40);g.clip();
    g.translate(left+20,24);g.rotate(turn*Math.PI/2);
    g.scale(40/t.size,40/t.size);
    g.translate(work.width/2-t.x-t.size/2,work.height/2-t.y-t.size/2);
    g.rotate(angle);
    g.drawImage(work,-work.width/2,-work.height/2);
    g.restore();
   });
   strips.push(g.getImageData(0,0,width,height).data);
  }
 }finally{releaseCanvas(work);releaseCanvas(small);releaseCanvas(strip);}
 signal.throwIfAborted();
 const config=await fetch(appPath('ocr/rec-params.json'),{signal}).then(r=>r.json());
 const archive=await fetch(appPath('ocr/rec.tar'),{signal}).then(r=>r.arrayBuffer());
 const raw=await runWorker<[number,number,number,number]>(
  ()=>new Worker(new URL('./orientation.worker.ts',import.meta.url),{type:'module'}),
  {strips,width,height,archive,charDict:config.charDict,wasmPath:new URL(appPath('ocr/'),location.origin).href},
  [...strips.map(s=>s.buffer),archive],signal,undefined,30000
 );
 return scoreOrientation(raw);
}
