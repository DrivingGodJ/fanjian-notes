import {test,expect,type Page} from '@playwright/test';
import type {Reading} from '../../src/types';

async function setup(page:Page,failAt:string[]=[]){
 await page.addInitScript(stages=>{
  localStorage.setItem('fanjian-onboarding-dismissed','1');
  const Real=window.Worker,events:string[]=[];
  Object.assign(window,{events});
  window.Worker=class extends Real{
   constructor(url:string|URL,options?:WorkerOptions){
    super(url,options);
    const worker=String(url).split('/').pop()!.split('.worker')[0];
    events.push(worker);
    if(stages.includes(worker)){
     // Only inject the reported initialization error. All recovery inference,
     // including the smaller detector and CTC decoder, runs the real models.
     Object.defineProperty(this,'postMessage',{value:()=>queueMicrotask(()=>{
      this.dispatchEvent(new MessageEvent('message',{data:{error:'no available backend found. ERR: [wasm] RangeError: Out of memory'}}));
     })});
    }
   }
  };
 },failAt);
 await page.goto('./');
}
const workers=(page:Page)=>page.evaluate(()=>(window as unknown as {events:string[]}).events);

async function submit(page:Page,turns:number,vertical:boolean){
 const data=await page.evaluate(async({turns,vertical})=>{
  const phrase='這是一個美麗的世界';
  await document.fonts.load('400 56px "Source Han Serif"',phrase);
  const c=document.createElement('canvas'),w=vertical?850:1050,h=vertical?1050:520;
  c.width=turns%2?h:w;c.height=turns%2?w:h;
  const g=c.getContext('2d')!;
  g.fillStyle='#fffaf0';g.fillRect(0,0,c.width,c.height);
  g.translate(c.width/2,c.height/2);g.rotate(turns*Math.PI/2);g.translate(-w/2,-h/2);
  g.fillStyle='#191618';g.font='56px "Source Han Serif",serif';g.textAlign='center';g.textBaseline='middle';
  for(let n=0;n<(vertical?6:3);n++)Array.from(phrase).forEach((ch,i)=>{
   g.fillText(ch,vertical?120+120*n:201+81*i,vertical?145+95*i:110+150*n);
  });
  return c.toDataURL('image/png').split(',')[1];
 },{turns,vertical});
 await page.getByTestId('file-upload').setInputFiles({name:'sample-'+turns+'.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});
}
async function saved(page:Page){
 await expect(page.getByTestId('reading-svg')).toBeVisible({timeout:150000});
 const save=page.getByRole('button',{name:'保存阅读记录'});
 await save.click();
 await expect(save).toContainText('已保存');
 return page.evaluate(async()=>{
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
   const r=indexedDB.open('fanjian-notes',1);
   r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
  const rows=await new Promise<Reading[]>((resolve,reject)=>{
   const r=db.transaction('readings').objectStore('readings').getAll();
   r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
  db.close();
  const {lines,annotations,width,height,originalWidth,originalHeight,appliedTurns,reducedMemory,preprocess}=rows.sort((a,b)=>b.updatedAt-a.updatedAt)[0];
  return {lines,annotations,width,height,originalWidth,originalHeight,appliedTurns,reducedMemory,preprocess};
 });
}

test('iPhone WASM initialization error retries with sequential real models and remains usable',{tag:'@webkit'},async({page})=>{
 await setup(page,['page']);
 await submit(page,0,false);
 const reading=await saved(page);
 const trace=await workers(page);
 expect(trace.filter(x=>['page','compact','recognition'].includes(x))).toEqual(['page','compact','recognition']);
 expect(reading.reducedMemory).toBe(true);
 expect(reading.lines.map(l=>l.text)).toContain('這是一個美麗的世界');
 expect(new Set(reading.annotations.filter(a=>a.visible).map(a=>a.simplified))).toEqual(new Set(['这','个','丽']));
 await page.getByRole('button',{name:'返回首页'}).click();
 await submit(page,3,true);
 const second=await saved(page);
 expect(second.appliedTurns).toBe(1);
 expect(second.lines.some(l=>l.direction==='vertical'&&l.text==='這是一個美麗的世界')).toBe(true);
 expect((await workers(page)).filter(x=>x==='page')).toHaveLength(1);
});

test('late WASM error preserves the transcript and does not show speculative positions',async({page})=>{
 await setup(page,['recognition']);
 await submit(page,0,false);
 const reading=await saved(page);
 expect(reading.reducedMemory).toBe(true);
 expect(reading.lines.some(l=>l.text==='這是一個美麗的世界')).toBe(true);
 expect(reading.annotations.length).toBeGreaterThan(0);
 expect(reading.annotations.every(a=>!a.visible||(a.method==='projection'&&a.positionConfidence>=.45))).toBe(true);
 expect(await workers(page)).not.toContain('compact');
});

test('a second allocation failure stops after one retry and offers recovery',async({page})=>{
 await setup(page,['page','compact']);
 await submit(page,0,false);
 await expect(page.getByRole('alert')).toContainText('无需清除离线模型',{timeout:150000});
 await expect(page.getByRole('button',{name:'重新尝试'})).toBeVisible();
 expect((await workers(page)).filter(x=>x==='compact')).toHaveLength(1);
 await page.getByRole('button',{name:'返回首页'}).click();
 await expect(page.getByRole('button',{name:'查看全部'})).toBeVisible();
});

test('upright and sideways pages preserve the same glyphs, manual rotation uses the original',{tag:'@webkit'},async({page})=>{
 test.setTimeout(300000);
 await setup(page);
 for(const turn of [0,1,3]){
  await submit(page,turn,true);
  const r=await saved(page);
  expect(r.reducedMemory).toBe(false);
  expect(r.appliedTurns).toBe((4-turn)%4);
  expect(r.lines.filter(l=>l.direction==='vertical'&&l.text==='這是一個美麗的世界').length).toBeGreaterThanOrEqual(5);
  expect(r.height).toBeGreaterThan(r.width);
  const visible=r.annotations.filter(a=>a.visible);
  expect(visible.length).toBeGreaterThanOrEqual(15);
  for(const a of visible){
   const row=['這','個','麗'].indexOf(a.original);
   expect(row).toBeGreaterThanOrEqual(0);
   expect(a.simplified).toBe('这个丽'[row]);
   expect(Math.abs(a.center.y/r.height-(145+[0,3,5][row]*95)/1050)).toBeLessThan(.035);
  }
  if(turn!==3)await page.getByRole('button',{name:'返回首页'}).click();
 }
 const before=await workers(page);
 await page.getByRole('button',{name:'调整识别'}).click();
 await page.getByRole('button',{name:'向左旋转 90 度'}).click();
 await expect(page.getByText('原图方向',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'向右旋转 90 度'}).click();
 await page.getByLabel('自动矫正',{exact:true}).uncheck();
 await page.getByLabel('图片增强',{exact:true}).uncheck();
 await page.getByRole('button',{name:'重新识别',exact:true}).click();
 const manual=await saved(page);
 expect([manual.originalWidth,manual.originalHeight,manual.width,manual.height]).toEqual([1050,850,850,1050]);
 expect(manual.preprocess).toEqual({correct:false,enhance:false,rotation:1});
 expect(manual.lines.some(l=>l.text==='這是一個美麗的世界')).toBe(true);
 expect((await workers(page)).slice(before.length)).not.toContain('orientation');
});
