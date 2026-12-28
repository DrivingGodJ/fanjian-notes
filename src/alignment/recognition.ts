import type {OcrLine,PreparedImage} from '../types';
import {readPixels} from '../image-processing/images';
import {appPath} from '../paths';
import {downloadModels} from '../ocr/model-cache';
import {runWorker} from '../ocr/run-worker';
import {smallBudget,underPressure} from '../ocr/memory';

type Page=Pick<PreparedImage,'blob'|'width'|'height'>;
const runtime=()=>new URL(appPath('ocr/'),location.origin).href;

async function readAsset(name:string,signal?:AbortSignal){
  const response=await fetch(appPath('ocr/'+name),{signal});
  if(!response.ok)throw new Error('无法读取本地识别模型，请检查离线资源。');
  return response;
}

// Emergency path: the detector finishes and is terminated before the recognizer
// is even loaded. Obtain text and token positions together from the latter.
export async function recognizeSequentially(image:Page,signal:AbortSignal,status:(s:string)=>void){
  const target={width:image.width,height:image.height};
  const {width,height,data:rgba}=await readPixels(image.blob,736,450000);
  const archive=await (await readAsset('det.tar',signal)).arrayBuffer();
  const boxes=await runWorker<OcrLine[]>(
    ()=>new Worker(new URL('../ocr/compact.worker.ts',import.meta.url),{type:'module'}),
    {rgba,width,height,target,archive,wasmPath:runtime()},[rgba.buffer,archive],signal
  );
  return locateRecognizedCharacters(image,boxes,signal,status,true);
}

export async function locateRecognizedCharacters(
  image:Page,lines:OcrLine[],signal?:AbortSignal,status?:(s:string)=>void,readText=false
):Promise<OcrLine[]>{
  if(!lines.length)return [];
  signal?.throwIfAborted();
  if(!readText)await downloadModels((_,s)=>status?.(s),signal);
  const limited=smallBudget();
  const {width,height,data:rgba}=await readPixels(image.blob,
    underPressure()?1408:limited?1664:2000,underPressure()?1400000:limited?1850000:3200000);
  signal?.throwIfAborted();
  const config=await (await readAsset('rec-params.json',signal)).json();
  const archive=await (await readAsset('rec.tar',signal)).arrayBuffer();
  const target={width:image.width,height:image.height};
  return runWorker<OcrLine[]>(
    ()=>new Worker(new URL('./recognition.worker.ts',import.meta.url),{type:'module'}),
    {rgba,width,height,target,lines:lines.map(l=>({...l,text:l.text.normalize('NFC')})),
     archive,config,wasmPath:runtime(),readText,limited},[rgba.buffer,archive],signal,status
  );
}
