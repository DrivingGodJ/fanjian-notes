import type {PreparedImage} from '../types';
import {readPixels,canvasBlob,releaseCanvas} from './images';
import {getUnwarpModel} from './unwarp-model';
import {appPath} from '../paths';
import {runWorker} from '../ocr/run-worker';
import {smallBudget} from '../ocr/memory';

export async function rectifyImage(image:PreparedImage,signal:AbortSignal,status:(s:string)=>void,turns=0):Promise<PreparedImage>{
  const limited=smallBudget();
  // Rotate in the very same draw that prepares UVDoc. No intermediate JPEG.
  const {width,height,data:rgba}=await readPixels(image.blob,limited?1440:1800,limited?1500000:2400000,turns);
  signal.throwIfAborted();
  const model=await getUnwarpModel(signal,status);
  const result=await runWorker<{rgba:Uint8ClampedArray<ArrayBuffer>;width:number;height:number}>(
    ()=>new Worker(new URL('./unwarp.worker.ts',import.meta.url),{type:'module'}),
    {rgba,width,height,model,wasmPath:new URL(appPath('ocr/'),location.origin).href},
    [rgba.buffer,model],signal,status
  );
  signal.throwIfAborted();
  const canvas=document.createElement('canvas');
  try{
    canvas.width=result.width;canvas.height=result.height;
    const ctx=canvas.getContext('2d');
    if(!ctx)throw new Error('此浏览器无法创建图像画布。');
    ctx.putImageData(new ImageData(result.rgba,result.width,result.height),0,0);
    const blob=await canvasBlob(canvas,'image/jpeg',.96);
    return {...image,blob,width:result.width,height:result.height};
  }finally{releaseCanvas(canvas);}
}
