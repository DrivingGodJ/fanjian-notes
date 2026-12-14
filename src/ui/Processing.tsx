import {Check, ScanText, ShieldCheck, TriangleAlert} from 'lucide-react';
import {useBlobUrl} from './hooks';

export function Processing({image,progress,step,error,retry,cancel,returnToReader}:{
  image:Blob; progress:number; step:string; error:string; retry:()=>void; cancel:()=>void; returnToReader:boolean;
}){
  const url=useBlobUrl(image);
  const stage=progress<.34?0:progress<.78?1:2;
  return <section className="processing">
    <div className="scan-preview">
      <img src={url} alt="待识别的照片"/>
      {!error && <span/>}
    </div>
    <h1>{error?<><TriangleAlert/>识别未完成</>:<><ScanText/>正在识别书页</>}</h1>
    {error?<p role="alert" className="error">{error}</p>:<>
      <p aria-live="polite" role="status">{step}</p>
      <progress max="1" aria-label="识别进度" value={progress}/>
      <ol className="steps">{['处理照片','识别繁体','匹配简体'].map((s,i)=>
        <li key={s} aria-current={stage===i?'step':undefined} className={i<stage?'done':''}>
          <span>{i<stage?<Check size={13}/>:i+1}</span>{s}
        </li>)}</ol>
    </>}
    <div className="row-actions">
      <button className="secondary" onClick={cancel}>{error?(returnToReader?'返回阅读':'返回首页'):'取消识别'}</button>
      {error&&<button className="primary" onClick={retry}>重新尝试</button>}
    </div>
    <small><ShieldCheck size={16}/>照片和文字只在本机处理</small>
  </section>;
}
