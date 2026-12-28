/// <reference lib="webworker" />
import {PaddleOCR, type OcrResult} from '@paddleocr/paddleocr-js';
import cv from '@techstark/opencv-js';
import {normalizeResult} from './normalize';

declare const self:DedicatedWorkerGlobalScope;
type Input={
  rgba:Uint8ClampedArray; width:number; height:number;
  target:{width:number;height:number}; assets:string; limit:number;
};

// Run the browser SDK *inside* our worker. Passing an RGBA Mat avoids both
// OffscreenCanvas and a second OpenCV runtime in the window.
self.onmessage=async({data}:MessageEvent<Input>)=>{
  const {rgba,width,height,target,assets,limit}=data;
  try{
    const engine=await PaddleOCR.create({
      lang:'chinese_cht',ocrVersion:'PP-OCRv5',unsupportedBehavior:'error',worker:false,
      textDetectionModelName:'PP-OCRv5_mobile_det', textRecognitionModelName:'PP-OCRv5_mobile_rec',
      textDetectionModelAsset:{url:new URL('det.tar',assets).href},
      textRecognitionModelAsset:{url:new URL('rec.tar',assets).href},
      ortOptions:{backend:'wasm',wasmPaths:assets,numThreads:1,simd:true,proxy:false},
      textRecognitionBatchSize:1,textDetectionBatchSize:1
    });
    let result:OcrResult;
    try{
      const input=cv.matFromArray(height,width,cv.CV_8UC4,rgba);
      try{
        self.postMessage({status:'识别图片中的繁体文字'});
        [result]=await engine.predict(input,{
          textDetLimitSideLen:limit,textDetLimitType:'max',textDetThresh:.25,
          textDetBoxThresh:.45,textDetUnclipRatio:1.6,textRecScoreThresh:.25
        });
      }finally{input.delete();}
    }finally{await engine.dispose();}
    if(!result)throw new Error('没有返回识别结果，请重试。');
    self.postMessage({result:normalizeResult(result,target)});
  }catch(e){self.postMessage({error:e instanceof Error?e.message:String(e)});}
};
