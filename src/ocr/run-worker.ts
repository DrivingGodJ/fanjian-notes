type ResponseMessage<T>={result:T}|{error:string}|{status:string};

/** One inference job owns exactly one worker, including on transfer errors and abort. */
export function runWorker<T>(
  create:()=>Worker, payload:object, transfer:Transferable[],
  signal?:AbortSignal, status?:(message:string)=>void, timeout=150000
):Promise<T>{
  return new Promise((resolve,reject)=>{
    signal?.throwIfAborted();
    const worker=create();
    const cleanup=()=>{
      worker.terminate();
      clearTimeout(timer);
      signal?.removeEventListener('abort',abort);
    };
    const fail=(error:unknown)=>{cleanup();reject(error);};
    const abort=()=>fail(new DOMException('已取消','AbortError'));
    const timer=setTimeout(()=>fail(new Error('处理超时，请裁剪文字区域后重试。')),timeout);
    signal?.addEventListener('abort',abort,{once:true});
    worker.onerror=e=>fail(new Error(e.message||'本地识别进程意外停止'));
    worker.onmessageerror=()=>fail(new Error('无法读取本地识别结果'));
    worker.onmessage=({data}:MessageEvent<ResponseMessage<T>>)=>{
      if('status' in data){status?.(data.status);return;}
      if('error' in data){fail(new Error(data.error));return;}
      cleanup();
      resolve(data.result);
    };
    try{worker.postMessage(payload,transfer);}catch(error){fail(error);}
  });
}
