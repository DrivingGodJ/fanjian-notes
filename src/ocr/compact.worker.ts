/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm';
import {tarModel} from '../alignment/ctc';
import {textRegions} from './compact-detector';

declare const self:DedicatedWorkerGlobalScope;
type Input={rgba:Uint8ClampedArray;width:number;height:number;target:{width:number;height:number};archive:ArrayBuffer;wasmPath:string};

self.onmessage=async({data}:MessageEvent<Input>)=>{
  const {rgba,width,height,target,archive,wasmPath}=data;
  try{
    ort.env.wasm.wasmPaths=wasmPath;
    ort.env.wasm.numThreads=1;
    ort.env.wasm.proxy=false;
    const session=await ort.InferenceSession.create(tarModel(new Uint8Array(archive)),{
      executionProviders:['wasm'],enableCpuMemArena:false,enableMemPattern:false
    });
    try{
      const w=Math.max(32,Math.round(width/32)*32),h=Math.max(32,Math.round(height/32)*32);
      const size=w*h,chw=new Float32Array(3*size);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const p=4*(Math.floor((y+.5)*height/h)*width+Math.floor((x+.5)*width/w)),i=y*w+x;
        chw[i]=(rgba[p+2]/255-.485)/.229;
        chw[size+i]=(rgba[p+1]/255-.456)/.224;
        chw[2*size+i]=(rgba[p]/255-.406)/.225;
      }
      const input=new ort.Tensor('float32',chw,[1,3,h,w]);
      const outputs=await session.run({[session.inputNames[0]]:input});
      const map=outputs[session.outputNames[0]];
      const lines=textRegions(map.data as Float32Array,map.dims.at(-1)!,map.dims.at(-2)!,target);
      self.postMessage({result:lines});
    }finally{await session.release();}
  }catch(error){self.postMessage({error:error instanceof Error?error.message:String(error)});}
};
