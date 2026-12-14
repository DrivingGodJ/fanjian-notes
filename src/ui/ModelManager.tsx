import {useEffect,useRef,useState} from 'react';
import {Activity,ArrowDownToLine,Check,ChevronDown,ChevronUp,LoaderCircle,ShieldCheck,Trash2,WifiOff} from 'lucide-react';
import {cacheStatus,clearModels,downloadModels,getSourceMode,runModelDiagnostics,setSourceMode,type CacheStatus,type DiagnosticReport,type SourceMode} from '../ocr/model-cache';
import {cancelOcr} from '../ocr/adapter';
import {getUnwarpModel,unwarpModelReady,UNWARP_ASSET_BYTES} from '../image-processing/unwarp-model';

import {Sheet} from './Sheet';

export function ModelManager({onClose,autoStart=false}:{onClose:()=>void;autoStart?:boolean}){
 const [status,setStatus]=useState<CacheStatus>(),[unwarpReady,setUnwarpReady]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(autoStart),[label,setLabel]=useState(''),[persistent,setPersistent]=useState(false),[appReady,setAppReady]=useState(false);
 const [sourceMode,updateSourceMode]=useState<SourceMode>(()=>getSourceMode());
 const [showTroubleshoot,setShowTroubleshoot]=useState(false);
 const [diag,setDiag]=useState<DiagnosticReport|null>(null),[diagnosing,setDiagnosing]=useState(false),[logs,setLogs]=useState<string[]>([]);
 const [confirm,setConfirm]=useState<'clear'|'retry'>();
 const [unwarpBytes,setUnwarpBytes]=useState(0);
 const abort=useRef<AbortController>(null);
 const refresh=()=>Promise.all([cacheStatus().then(setStatus),unwarpModelReady().then(setUnwarpReady)]).catch(e=>setError(e.message));
 useEffect(()=>{let disposed=false;
  // Defer until the active mount so a StrictMode remount cannot start two downloads.
  if(autoStart)void Promise.resolve().then(()=>{if(!disposed)void download();});
  else void refresh();
  navigator.storage?.persisted?.().then(setPersistent);if(!import.meta.env.DEV)navigator.serviceWorker?.ready.then(()=>{if(!disposed)setAppReady(true);});return()=>{disposed=true;abort.current?.abort();};},[]);

 const appendLog=(entry:string)=>setLogs(prev=>[...prev.slice(-3),entry]);

 const download=async(overrideMode?:SourceMode)=>{
  const mode=overrideMode??sourceMode;
  setError('');setLogs([]);setBusy(true);setUnwarpBytes(0);
  setLabel('正在检查已下载的资源');
  const controller=new AbortController();
  abort.current=controller;
  try{
   await refresh();
   controller.signal.throwIfAborted();
   await downloadModels((s,l)=>{setStatus(s);setLabel(l);},controller.signal,{mode,onLog:appendLog});
   if(!(await unwarpModelReady())){
    await getUnwarpModel(controller.signal,setLabel,setUnwarpBytes);
   }
  }catch(e){
   if((e as Error).name!=='AbortError'){
    setError((e as Error).message);
    setShowTroubleshoot(true);
   }
  }finally{await refresh();setUnwarpBytes(0);setBusy(false);}
 };

 const diagnose=async()=>{
  setDiagnosing(true);
  try{setDiag(await runModelDiagnostics());}
  finally{setDiagnosing(false);}
 };

 const changeMode=(next:SourceMode)=>{updateSourceMode(next);setSourceMode(next);};
 const allReady=!!status?.ready&&unwarpReady;

 const total=(status?.totalBytes??0)+UNWARP_ASSET_BYTES;
 const received=(status?.bytes??0)+(unwarpReady?UNWARP_ASSET_BYTES:unwarpBytes);
 const mb=(value:number)=>(value/1048576).toFixed(1);
 const clear=async()=>{
  setConfirm(undefined);setBusy(true);
  try{
   cancelOcr();await clearModels();setUnwarpReady(false);setStatus(undefined);
   await refresh();
   if(confirm==='retry')await download();
  }catch{setError('清理失败，请稍后重试。');}
  finally{setBusy(false);}
 };

 const actions=confirm?<div className="row-actions">
   <button className="secondary" onClick={()=>setConfirm(undefined)}>取消</button>
   <button className="primary danger" onClick={clear}>{confirm==='retry'?'清理并下载':'确认清理'}</button>
 </div>:<div className="row-actions">
   {busy?<button className="secondary" onClick={()=>abort.current?.abort()}>取消下载</button>:<>
    {allReady&&<button className="secondary" onClick={()=>download()}>检查并补全缓存</button>}
    <button className="primary" onClick={allReady?onClose:()=>download()}>
      {allReady?<Check size={18}/>:<ArrowDownToLine size={18}/>}{allReady?'完成':'下载离线资源'}
    </button>
   </>}
 </div>;

 return <Sheet title={confirm?'清理模型缓存？':'离线模型管理'} onClose={confirm?()=>setConfirm(undefined):onClose}
   closeLabel="关闭模型管理" busy={busy} footer={actions}>
  {confirm?<p className="muted">已保存的书页不受影响。{confirm==='retry'?'将重新下载约 97 MB 的模型。':'下次识别前需要联网重新下载模型。'}</p>:<>
   <p className="muted">首次下载约 97 MB。缓存模型和应用文件后，即使没有网络也能阅读。</p>
   <div className="model-item">
    <span className="model-icon">識</span>
    <div><strong>繁体识别</strong><small>PP-OCRv5 Mobile · 67.2 MB</small></div>
    {status?.ready?<Check aria-label="已缓存"/>:<ArrowDownToLine/>}
   </div>
   <div className="model-item">
    <span className="model-icon">平</span>
    <div><strong>书页展平与透视矫正</strong><small>UVDoc · 30.2 MB</small></div>
    {unwarpReady?<Check aria-label="已缓存"/>:<ArrowDownToLine/>}
   </div>
   <div className="model-progress">
    <div><span role="status">{busy?<><LoaderCircle size={15} className="spin"/>{status?.ready?'正在准备展平模型':'正在准备识别模型'}</>:allReady?'模型已就绪':'待下载'}</span>
     <strong>{status?`${mb(received)} / ${mb(total)} MB`:'检查中…'}</strong></div>
    <progress aria-label="离线模型总进度" max={total} value={allReady?total:Math.min(received,total-1)}/>
    {busy&&<small>{label}</small>}
   </div>
   {error&&<p role="alert" className="error">{error}</p>}
   <ul className="cache-checks">
    <li><span>{appReady?<Check size={17}/>:<WifiOff size={17}/>}应用离线文件</span>{appReady?'已就绪':import.meta.env.DEV?'开发模式':'准备中…'}</li>
    <li><span><ShieldCheck size={17}/>保留本地缓存</span><button disabled={persistent} onClick={async()=>{
      try{const granted=await navigator.storage?.persist?.();setPersistent(!!granted);
       if(!granted)setError('浏览器未允许长期保留，当前缓存仍可使用。');
      }catch{setError('此浏览器无法申请长期保留。');}
    }}>{persistent?'已获准':'申请保留'}</button></li>
   </ul>
   <p className="fine-print">系统可能因空间不足清理缓存，出行前请检查离线状态。</p>
    <button type="button" className="troubleshoot-toggle" aria-expanded={showTroubleshoot} onClick={()=>setShowTroubleshoot(!showTroubleshoot)}>
  <span>下载线路与网络诊断</span>
  {showTroubleshoot?<ChevronUp size={15}/>:<ChevronDown size={15}/>}
 </button>
 {showTroubleshoot&&<div className="troubleshoot-box">
  <label className="source-label">下载线路
   <select aria-label="模型下载线路" className="source-select" disabled={busy} value={sourceMode} onChange={e=>changeMode(e.target.value as SourceMode)}>
    <option value="auto">自动换源（本站优先）</option>
    <option value="mirror-first">优先加速镜像</option>
    <option value="origin-only">仅使用本站直连</option>
   </select>
  </label>
  <div className="troubleshoot-actions">
   <button type="button" className="secondary small" disabled={diagnosing||busy} onClick={diagnose}><Activity size={14}/>{diagnosing?'诊断中…':'一键网络诊断'}</button>
   <button type="button" className="secondary small" disabled={busy} onClick={()=>setConfirm('retry')}>清理缓存并重试</button>
  </div>
  {diag&&<div className="diag-report">
   <p className="diag-summary">{diag.summary}</p>
   <ul className="diag-list">
    {diag.checks.map(c=><li key={c.id} className="diag-row"><span>{c.label}</span><b className={c.ok?'diag-ok':'diag-fail'}>{c.detail}</b></li>)}
    {diag.storage&&<li className="diag-row"><span>手机可用存储配额</span><b className={diag.storage.low?'diag-fail':'diag-ok'}>{diag.storage.freeMb} MB 可用</b></li>}
   </ul>
   {diag.recommendedMode==='mirror-first'&&sourceMode!=='mirror-first'&&<button type="button" className="primary small full" disabled={busy} onClick={()=>{changeMode('mirror-first');void download('mirror-first');}}>切换到加速镜像并重试</button>}
  </div>}
  {logs.length>0&&<div className="download-logs" aria-live="polite">{logs.map((line,i)=><div key={i}>{line}</div>)}</div>}
 </div>}


   <details>
     <summary>添加到手机主屏幕</summary>
     <p className="muted">iPhone 在 Safari 中轻点「分享」后选择「添加到主屏幕」。Android 可在浏览器菜单中选择「安装应用」。</p>
   </details>
   {(status?.cached||unwarpReady)?<button className="clear-models" disabled={busy} onClick={()=>setConfirm('clear')}><Trash2 size={16}/>清理模型缓存</button>:null}
  </>}
 </Sheet>;
}
