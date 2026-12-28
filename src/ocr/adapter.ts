import type {OcrLine,PreparedImage} from '../types';
import {readPixels} from '../image-processing/images';
import {downloadModels} from './model-cache';
import {appPath} from '../paths';
import {runWorker} from './run-worker';
import {isMemoryError,noteMemoryPressure,smallBudget,underPressure} from './memory';
import {recognizeSequentially} from '../alignment/recognition';

export async function recognize(
  image:PreparedImage, signal:AbortSignal, status:(label:string,progress?:number)=>void
){
  status('检查本地模型资源',.05);
  await downloadModels((s,label)=>status(label,s.bytes/s.totalBytes*.4),signal);
  signal.throwIfAborted();
  if(!underPressure()){
    try{
      status('初始化本地识别引擎',.42);
      const limited=smallBudget();
      const pixels=await readPixels(image.blob,limited?1664:2000,limited?1850000:3200000);
      const {width,height,data:rgba}=pixels;
      const lines=await runWorker<OcrLine[]>(
        ()=>new Worker(new URL('./page.worker.ts',import.meta.url),{type:'module'}),
        {rgba,width,height,target:{width:image.width,height:image.height},
         assets:new URL(appPath('ocr/'),location.origin).href,limit:limited?960:1280},
        [rgba.buffer],signal,s=>status(s,.68)
      );
      signal.throwIfAborted();
      return {lines,sequential:false};
    }catch(error){
      signal.throwIfAborted();
      // A failed WASM initialization is sticky inside that runtime.
      // Never retry on the same instance or use a second copy on the main thread.
      if(isMemoryError(error))noteMemoryPressure();
      else if(!/no available backend|initializeWebAssembly|worker|importing a module|opencv|matFromArray|Script error/i.test(String(error)))throw error;
    }
  }
  status('使用省内存模式，分步识别文字',.48);
  const lines=await recognizeSequentially(image,signal,s=>status(s,.68));
  return {lines,sequential:true};
}
