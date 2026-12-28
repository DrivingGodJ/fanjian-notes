import {readPixels,transformImage,turnImage} from './images';
import type {OcrLine,PreparedImage,Reading,PreprocessOptions,QuarterTurns,Annotation} from '../types';
import {estimateDeskew,straightPage,pixelSampler,type DeskewResult,type GrayImage} from './analysis';
import {CharacterAlignmentEngine,ALIGNMENT_VERSION} from '../alignment/CharacterAlignmentEngine';
import {canonicalizeQuad,inferDirection} from '../alignment/geometry';
import {locateRecognizedCharacters} from '../alignment/recognition';
import {detectImageDocumentQuad,rectifyPerspective} from './perspective';
import {enhanceDocumentImage} from './enhance';
import {sampleAnnotationsColors} from './colors';
import {rectifyImage} from './unwarp';
import {detectImageOrientation} from './orientation';

import {runWorker} from '../ocr/run-worker';
import {isMemoryError,noteMemoryPressure,underPressure} from '../ocr/memory';
export type {PreprocessOptions} from '../types';

async function grayImage(blob:Blob,maxSide:number,maxPixels:number):Promise<GrayImage>{
 const {data,width,height}=await readPixels(blob,maxSide,maxPixels);
 const gray=new Uint8Array(width*height);
 for(let i=0;i<gray.length;i++)gray[i]=Math.round(data[i*4]*.299+data[i*4+1]*.587+data[i*4+2]*.114);
 return {data:gray,width,height};
}
async function analyze<T>(operation:'deskew'|'page'|'align',image:GrayImage,target:{width:number;height:number},lines:OcrLine[],signal?:AbortSignal):Promise<T>{
 signal?.throwIfAborted();
 if(typeof Worker==='undefined'){
  if(operation==='align')return new CharacterAlignmentEngine().alignAll(lines,pixelSampler(image,target)) as T;
  const skew=estimateDeskew(image);
  return (operation==='page'?{...skew,flat:straightPage(image,skew)}:skew) as T;
 }
 return runWorker<T>(()=>new Worker(new URL('./analysis.worker.ts',import.meta.url),{type:'module'}),
  {operation,image,target:{width:target.width,height:target.height},lines},[image.data.buffer],signal,undefined,45000);
}
export async function detectImageSkew(blob:Blob,signal?:AbortSignal){const image=await grayImage(blob,850,650000);return analyze<DeskewResult>('deskew',image,image,[],signal);}

const yieldFrame=()=>new Promise<void>(r=>typeof requestAnimationFrame==='function'?requestAnimationFrame(()=>r()):setTimeout(r,0));

export async function autoPreprocessImage(
 original:PreparedImage,options:PreprocessOptions,signal:AbortSignal,
 status:(label:string,progress?:number)=>void
){
 let current=original;
 let turns:QuarterTurns=typeof options.rotation==='number'?options.rotation:0;
 const automatic=options.rotation===undefined||options.rotation==='auto';
 const skipOptional=(error:unknown)=>{
  signal.throwIfAborted();
  if(isMemoryError(error))noteMemoryPressure();
 };
 if(options.correct){
  status('正在检查书页和文字方向',.05);
  await yieldFrame();
  let skew:DeskewResult&{flat:boolean}={angle:0,confidence:0,direction:'horizontal',flat:false};
  try{
   const gray=await grayImage(original.blob,760,460000);
   skew=await analyze('page',gray,gray,[],signal);
   if(automatic)turns=(await detectImageOrientation(original,skew,signal)).turns;
  }catch(e){skipOptional(e);}
  signal.throwIfAborted();
  status(turns?'正在转正书页':'正在检查书页透视',.14);
  let flattened=false;
  if(!skew.flat&&!underPressure()){
   try{
    status('正在展平弯曲书页',.18);
    current=await rectifyImage(original,signal,s=>status(s,.20),turns);
    flattened=true;
   }catch(e){skipOptional(e);}
  }
  if(!flattened){
   signal.throwIfAborted();
   status('正在校准文字倾角',.22);
   if(!skew.flat&&!underPressure()){
    const oriented=await turnImage(original,turns);
    current=oriented;
    try{
     const quad=await detectImageDocumentQuad(oriented.blob);
     signal.throwIfAborted();
     if(quad.detected){
      current=await rectifyPerspective(oriented,quad.corners);
      skew={...await detectImageSkew(current.blob,signal),flat:false};
     }
    }catch(e){skipOptional(e);}
   }
   signal.throwIfAborted();
   const angle=skew.confidence>=.35&&Math.abs(skew.angle)>=.3?skew.angle:0;
   // Apply the quarter turn and fine angle in one draw whenever possible.
   if(angle||current===original){
    current=await transformImage(current,current===original?turns:0,{left:0,top:0,right:1,bottom:1},angle);
   }
  }
 }else if(turns){
  current=await turnImage(original,turns);
 }
 signal.throwIfAborted();
 let enhanced=false;
 if(options.enhance&&!underPressure()){
  status('正在均衡纸张阴影',.28);
  await yieldFrame();
  try{current=await enhanceDocumentImage(current);enhanced=true;}
  catch(e){skipOptional(e);if(!isMemoryError(e))throw e;}
 }
 signal.throwIfAborted();
 status('书页已准备好',.34);
 await yieldFrame();
 return {processed:current,turns,enhanced};
}

export async function alignImageCharacters(image:{blob:Blob;width:number;height:number},lines:OcrLine[],signal?:AbortSignal){
 return (await analyzeImageLines(image,lines,signal)).annotations;
}
export async function analyzeImageLines(image:{blob:Blob;width:number;height:number},lines:OcrLine[],
 signal?:AbortSignal,status?:(s:string)=>void,sequential=false){
 let located=lines,projection=false;
 if(!sequential){
  try{located=await locateRecognizedCharacters(image,lines,signal,status);}
  catch(e){
   signal?.throwIfAborted();
   if(!isMemoryError(e)&&!/no available backend|initializeWebAssembly|本地识别进程意外停止/i.test(String(e)))throw e;
   if(isMemoryError(e))noteMemoryPressure();
   projection=true;
   status?.('已保留识别结果，按字间留白定位');
  }
 }
 signal?.throwIfAborted();
 let annotations:Annotation[];
 if(projection){
  const gray=await grayImage(image.blob,1080,900000);
  annotations=await analyze('align',gray,image,located,signal);
  for(const a of annotations){
   if(a.method!=='projection'||a.positionConfidence<.45||a.ocrConfidence<.7){
    a.visible=false;a.needsReview=true;
   }
  }
 }else annotations=new CharacterAlignmentEngine().alignAll(located);
 try{annotations=await sampleAnnotationsColors(image.blob,image.width,image.height,annotations);}
 catch(e){if(!isMemoryError(e))throw e;noteMemoryPressure();}
 signal?.throwIfAborted();
 return {lines:located,annotations,projection};
}
export async function improveReading(reading:Reading,signal?:AbortSignal):Promise<Reading>{
 const lines=reading.lines.map(l=>{const manual=l.directionSource==='manual'||l.modified&&!l.directionSource,direction=manual?l.direction:inferDirection(l.polygon);return {...l,direction,polygon:canonicalizeQuad(l.polygon,direction)};});
 const result=await analyzeImageLines({blob:reading.image,width:reading.width,height:reading.height},lines,signal),fresh=result.annotations,old=new Map(reading.annotations.map(a=>[a.id,a]));
 if(result.projection)return reading;
 const annotations=fresh.map(a=>{const previous=old.get(a.id);if(!previous)return a;
  if(previous.method==='manual')return {...a,center:previous.center,sourcePolygon:previous.sourcePolygon,position:previous.position,offset:previous.offset,method:'manual' as const,positionConfidence:previous.positionConfidence,visible:previous.visible,deleted:previous.deleted,modified:true,needsReview:false};
  return {...a,visible:a.needsReview?false:previous.needsReview&&!previous.modified?true:previous.visible,deleted:previous.deleted,modified:previous.modified};
 });
 return {...reading,lines:result.lines,annotations,alignmentVersion:ALIGNMENT_VERSION,updatedAt:Date.now()};
}
