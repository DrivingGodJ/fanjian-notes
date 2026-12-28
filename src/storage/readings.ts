import type { Reading } from '../types';
import {canvasBlob,releaseCanvas,resizedCanvas} from '../image-processing/images';

export type ShelfEntry=Pick<Reading,'id'|'name'|'updatedAt'>&{count:number;thumbnail?:Blob};
let dbPromise:Promise<IDBDatabase>|undefined;
function db(){return dbPromise??=new Promise<IDBDatabase>((resolve,reject)=>{
  const request=indexedDB.open('fanjian-notes',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('readings',{keyPath:'id'});
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>{dbPromise=undefined;reject(request.error);};
});}
async function transaction<T>(mode:IDBTransactionMode,run:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const database=await db();return new Promise((resolve,reject)=>{const tx=database.transaction('readings',mode),req=run(tx.objectStore('readings'));let result:T;
 req.onsuccess=()=>{result=req.result;};tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(tx.error??new Error('本地存储事务失败'));tx.onerror=()=>reject(req.error??tx.error);});
}
type StoredPhoto=Blob|{bytes:ArrayBuffer;type:string};
type StoredReading=Omit<Reading,'image'|'originalImage'>&{image:StoredPhoto;originalImage?:StoredPhoto;thumbnail?:StoredPhoto};
const pack=async(blob:Blob)=>({bytes:await blob.arrayBuffer(),type:blob.type});
const unpack=(image:StoredPhoto)=>image instanceof Blob?image:new Blob([image.bytes],{type:image.type});
let useBytes=false;

async function preview(blob:Blob){
 const canvas=await resizedCanvas(blob,240,48000);
 try{return await pack(await canvasBlob(canvas,'image/jpeg',.8));}
 finally{releaseCanvas(canvas);}
}

export async function saveReading(reading:Reading){
 // Preview generation is optional, even when the browser is under memory pressure.
 const thumbnail=await preview(reading.image).catch(()=>undefined);
 // Some WebKit data stores reject Blob writes even though IndexedDB itself works.
 if(!useBytes){
  try{return await transaction('readwrite',s=>s.put({...reading,thumbnail}));}
  catch(e){
   if(!(e instanceof DOMException)||!['UnknownError','DataCloneError'].includes(e.name))throw e;
  }
 }
 const image=await pack(reading.image);
 const originalImage=reading.originalImage===reading.image?image:
   reading.originalImage?await pack(reading.originalImage):undefined;
 const key=await transaction('readwrite',s=>s.put({...reading,image,originalImage,thumbnail}));
 useBytes=true;
 return key;
}

// Avoid getAll(): WebKit may materialize both photos and every character polygon
// for every saved page. Keep one cursor row at a time, retaining only shelf data.
export async function listReadings():Promise<ShelfEntry[]>{
 const database=await db();
 return new Promise((resolve,reject)=>{
  const rows:ShelfEntry[]=[];
  const tx=database.transaction('readings','readonly');
  const req=tx.objectStore('readings').openCursor();
  req.onsuccess=()=>{
   const cursor=req.result;
   if(!cursor)return;
   const {id,name,updatedAt,annotations,thumbnail}=cursor.value as StoredReading;
   rows.push({id,name,updatedAt,count:annotations.filter(a=>a.visible&&!a.deleted).length,
    thumbnail:thumbnail&&unpack(thumbnail)});
   cursor.continue();
  };
  tx.oncomplete=()=>resolve(rows.sort((a,b)=>b.updatedAt-a.updatedAt));
  tx.onabort=()=>reject(tx.error);
 });
}

export async function loadPreview(id:string){
 const row=await transaction<StoredReading|undefined>('readonly',s=>s.get(id));
 return row&&unpack(row.thumbnail??row.image);
}

export async function loadReading(id:string):Promise<Reading>{
 const row=await transaction<StoredReading|undefined>('readonly',s=>s.get(id));
 if(!row)throw new Error('找不到这页书。');
 const {thumbnail:_thumbnail,image,originalImage,...rest}=row;
 return {...rest,image:unpack(image),originalImage:originalImage&&unpack(originalImage)};
}
export const deleteReading=(id:string)=>transaction('readwrite',s=>s.delete(id));
