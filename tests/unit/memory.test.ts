import {describe,expect,it,vi} from 'vitest';
import {isAppleMobile,isMemoryError} from '../../src/ocr/memory';
import {textRegions} from '../../src/ocr/compact-detector';
import {fitSize,quarterTurn} from '../../src/image-processing/images';
import {runWorker} from '../../src/ocr/run-worker';

describe('mobile OCR memory limits',()=>{
 it('includes iPhones and desktop-mode iPads without penalizing Macs',()=>{
  expect(isAppleMobile({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17)',maxTouchPoints:5})).toBe(true);
  expect(isAppleMobile({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X)',maxTouchPoints:5})).toBe(true);
  expect(isAppleMobile({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X)',maxTouchPoints:0})).toBe(false);
  expect(isAppleMobile({userAgent:'Android',maxTouchPoints:5})).toBe(false);
 });
 it('identifies the Safari WASM failure without masking network or model errors',()=>{
  expect(isMemoryError(new Error('no available backend found. ERR: [wasm] RangeError: Out of memory'))).toBe(true);
  expect(isMemoryError('Array buffer allocation failed')).toBe(true);
  expect(isMemoryError('no available backend found. Failed to fetch')).toBe(false);
  expect(isMemoryError('模型下载失败')).toBe(false);
 });
 it('caps both axes and area symmetrically, without upscaling',()=>{
  const {width,height}=fitSize(4032,3024,2048,3000000);
  expect(width*height).toBeLessThanOrEqual(3000000);
  expect(fitSize(3024,4032,2048,3000000)).toEqual({height:width,width:height});
  expect(fitSize(3000,600,2048,3000000).width).toBe(2048);
  expect(fitSize(100,600,2048,3000000)).toEqual({width:100,height:600});
 });
 it('uses exact pixel matrices for both quarter turns',()=>{
  const setTransform=vi.fn(),ctx={setTransform} as unknown as CanvasRenderingContext2D;
  quarterTurn(ctx,1,957,1233);
  expect(setTransform).toHaveBeenLastCalledWith(0,1,-1,0,1233,0);
  quarterTurn(ctx,3,957,1233);
  expect(setTransform).toHaveBeenLastCalledWith(0,-1,1,0,0,957);
 });
 it('releases the worker on cancellation, dispatch failure and out of memory',async()=>{
  const terminate=vi.fn(),postMessage=vi.fn(),worker={terminate,postMessage} as unknown as Worker;
  const controller=new AbortController();
  const first=runWorker(()=>worker,{},[],controller.signal);
  controller.abort();
  await expect(first).rejects.toMatchObject({name:'AbortError'});
  postMessage.mockImplementationOnce(()=>{throw new Error('transfer failed');});
  await expect(runWorker(()=>worker,{},[])).rejects.toThrow('transfer failed');
  const last=runWorker(()=>worker,{},[]);
  worker.onmessage!.call(worker,{data:{error:'Out of memory'}} as MessageEvent);
  await expect(last).rejects.toThrow('Out of memory');
  expect(terminate).toHaveBeenCalledTimes(3);
  const create=vi.fn(()=>worker);
  await expect(runWorker(create,{},[],controller.signal)).rejects.toMatchObject({name:'AbortError'});
  expect(create).not.toHaveBeenCalled();
 });
});

describe('low-memory text detector',()=>{
 it('filters noise and maps both text directions back to the input pixel grid',()=>{
  const scores=new Float32Array(100*80);
  for(let y=10;y<15;y++)scores.fill(.9,y*100+15,y*100+65);
  for(let y=21;y<69;y++)scores.fill(.9,y*100+80,y*100+86);
  scores[0]=1;
  for(let y=48;y<54;y++)scores.fill(.3,y*100+12,y*100+40);
  const result=textRegions(scores,100,80,{width:2000,height:800});
  expect(result.map(l=>l.direction)).toEqual(['horizontal','vertical']);
  const centers=result.map(l=>l.polygon.reduce((p,q)=>({x:p.x+q.x/4,y:p.y+q.y/4}),{x:0,y:0}));
  expect(centers[0].x).toBeCloseTo(800);
  expect(centers[0].y).toBeCloseTo(125);
  expect(centers[1].x).toBeCloseTo(1660);
  expect(centers[1].y).toBeCloseTo(450);
  expect(result.every(l=>l.confidence===0&&l.text==='')).toBe(true);
 });
 it('rejects malformed score maps',()=>{
  expect(()=>textRegions(new Float32Array(2),2,2,{width:10,height:10})).toThrow('尺寸异常');
 });
});
