import type { Reading } from '../types';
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
type StoredReading=Omit<Reading,'image'|'originalImage'>&{image:StoredPhoto;originalImage?:StoredPhoto};
const pack=async(blob:Blob)=>({bytes:await blob.arrayBuffer(),type:blob.type});
const unpack=(image:StoredPhoto)=>image instanceof Blob?image:new Blob([image.bytes],{type:image.type});
let useBytes=false;

export async function saveReading(reading:Reading){
 // Some WebKit data stores reject Blob writes even though IndexedDB itself works.
 if(!useBytes){
  try{return await transaction('readwrite',s=>s.put(reading));}
  catch(e){
   if(!(e instanceof DOMException)||!['UnknownError','DataCloneError'].includes(e.name))throw e;
  }
 }
 const image=await pack(reading.image);
 const originalImage=reading.originalImage===reading.image?image:
   reading.originalImage?await pack(reading.originalImage):undefined;
 const key=await transaction('readwrite',s=>s.put({...reading,image,originalImage}));
 useBytes=true;
 return key;
}

export async function listReadings():Promise<Reading[]>{
 const rows=await transaction<StoredReading[]>('readonly',s=>s.getAll());
 return rows.map(r=>({...r,image:unpack(r.image),originalImage:r.originalImage&&unpack(r.originalImage)}))
   .sort((a,b)=>b.updatedAt-a.updatedAt);
}
export const deleteReading=(id:string)=>transaction('readwrite',s=>s.delete(id));
