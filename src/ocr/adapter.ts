import type { PaddleOCRCreateOptions } from '@paddleocr/paddleocr-js';
import type { OcrLine, PreparedImage } from '../types';
import { normalizeResult } from './normalize';
import { resizedCanvas } from '../image-processing/images';
import { downloadModels } from './model-cache';
import {appPath} from '../paths';
type OcrInstance=Awaited<ReturnType<typeof import('@paddleocr/paddleocr-js')['PaddleOCR']['create']>>;
let instance:OcrInstance|undefined,worker:Worker|undefined;
// Some WebKit builds expose ImageBitmap but lack a 2D canvas in workers.
let direct=typeof OffscreenCanvas!=='function';
const options:PaddleOCRCreateOptions={
  lang:'chinese_cht',ocrVersion:'PP-OCRv5',initialize:false,unsupportedBehavior:'error',
  textDetectionModelName:'PP-OCRv5_mobile_det',textRecognitionModelName:'PP-OCRv5_mobile_rec',
  textDetectionModelAsset:{url:new URL(appPath('ocr/det.tar'),location.origin).href},
  textRecognitionModelAsset:{url:new URL(appPath('ocr/rec.tar'),location.origin).href},
  worker:{createWorker:()=>{worker=new Worker(appPath('ocr/worker.js'),{type:'module'});return worker;}},
  ortOptions:{backend:'wasm',wasmPaths:new URL(appPath('ocr/'),location.origin).href,numThreads:1,simd:true},
  textRecognitionBatchSize:1,textDetectionBatchSize:1
};
export function cancelOcr(){
 if(worker)worker.terminate();
 else if(instance)void instance.dispose().catch(()=>{});
 worker=undefined;instance=undefined;
}
function abortable<T>(promise:Promise<T>,signal:AbortSignal):Promise<T>{
  return new Promise((resolve,reject)=>{
    const abort=()=>{cancelOcr();reject(new DOMException('已取消','AbortError'));};
    if(signal.aborted){abort();return;}
    const timer=setTimeout(()=>{cancelOcr();reject(new Error('识别耗时过长。请裁剪文字区域或换一张较小、清晰的照片后重试。'));},150000);
    signal.addEventListener('abort',abort,{once:true});
    promise.then(resolve,reject).finally(()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);});
    signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  });
}
export async function recognize(image:PreparedImage,signal:AbortSignal,status:(label:string,progress?:number)=>void):Promise<OcrLine[]> {
  try{
    status('检查本地模型资源',.05);
    await downloadModels((s,label)=>status(label,s.bytes/s.totalBytes*.45),signal);
    signal.throwIfAborted();
    const {PaddleOCR}=await import('@paddleocr/paddleocr-js');
    const infer=async()=>{
      signal.throwIfAborted();
      if(!instance){
        status('初始化本地识别引擎（首次可能需要较长时间）',.4);
        instance=await PaddleOCR.create(direct?{...options,worker:false}:options);
      }
      await abortable(instance.initialize(),signal);
      status(direct?'正在本机兼容模式下识别，请稍候':'识别图片中的繁体文字',.7);
      const canvas=await resizedCanvas(image.blob,2000,3200000);
      try{
        signal.throwIfAborted();
        const [result]=await abortable(instance.predict(canvas,{textDetLimitSideLen:1280,textDetLimitType:'max',textDetThresh:.25,textDetBoxThresh:.45,textDetUnclipRatio:1.6,textRecScoreThresh:.25}),signal);
        if(!result)throw new Error('没有返回识别结果，请重试。');
        status('整理识别结果',.98);
        return normalizeResult(result,image);
      }finally{canvas.width=1;canvas.height=1;}
    };
    try{return await infer();}
    catch(error){
      signal.throwIfAborted();
      if(direct||!(error instanceof Error)||!/OffscreenCanvas|2D canvas context in the OCR worker/i.test(error.message))throw error;
      cancelOcr();direct=true;
      return await infer();
    }
  }catch(error){if(!(error instanceof DOMException&&error.name==='AbortError'))cancelOcr();if(error instanceof TypeError&&/fetch|network/i.test(error.message))throw new Error('本地资源读取失败。请联网打开离线模型管理，检查并补全缓存后重试。');throw error;}
}
