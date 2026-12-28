import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowDownToLine,ArrowLeft,Camera as CameraIcon,Check,ChevronRight,HardDrive,ImagePlus,LoaderCircle,Plus,RefreshCw,ShieldCheck,X} from 'lucide-react';
import {registerSW} from 'virtual:pwa-register';
import type {PreparedImage,Reading} from './types';
import {DEFAULT_STYLE} from './types';
import {prepareImage} from './image-processing/images';
import {ALIGNMENT_VERSION} from './alignment/CharacterAlignmentEngine';
import {analyzeImageLines,autoPreprocessImage,improveReading,type PreprocessOptions} from './image-processing/analyze';
import {isAppleMobile,isMemoryError,memoryAdvice,noteMemoryPressure,underPressure} from './ocr/memory';
import {recognize} from './ocr/adapter';
import {listReadings,loadReading,saveReading,deleteReading,type ShelfEntry} from './storage/readings';
import {cacheStatus} from './ocr/model-cache';
import {unwarpModelReady} from './image-processing/unwarp-model';
import {Camera} from './camera/Camera';
import {Reader} from './ui/Reader';
import {ModelManager} from './ui/ModelManager';
import {Library} from './ui/Library';
import {Processing} from './ui/Processing';

type Screen='home'|'processing'|'reader'|'history';
const ONBOARDING_KEY='fanjian-onboarding-dismissed';
const isMobileDevice=()=>isAppleMobile()||/Android/i.test(navigator.userAgent);

function App(){
 const [screen,setScreen]=useState<Screen>('home'),[camera,setCamera]=useState(false),[models,setModels]=useState(false),[onboarding,setOnboarding]=useState(false);
 const [prepared,setPrepared]=useState<PreparedImage>(),[pendingOptions,setPendingOptions]=useState<PreprocessOptions>({correct:true,enhance:true});
 const scrollBeforeReading=useRef(0);
 const [fromLibrary,setFromLibrary]=useState(false);
 const [autoStart,setAutoStart]=useState(false);
 const [checkingModels,setCheckingModels]=useState(true);
 const [saving,setSaving]=useState(false);
 const [reading,setReading]=useState<Reading>(),[saved,setSaved]=useState(false);
 const latestReading=useRef(reading);latestReading.current=reading;
 const [recent,setRecent]=useState<ShelfEntry[]>([]),[toast,setToast]=useState(''),[error,setError]=useState(''),[step,setStep]=useState(''),[progress,setProgress]=useState(0),[importing,setImporting]=useState(false),[modelReady,setModelReady]=useState(false),[offline,setOffline]=useState(!navigator.onLine),[update,setUpdate]=useState<(()=>void)>(),[checkingUpdate,setCheckingUpdate]=useState(false),[forceRefreshReady,setForceRefreshReady]=useState(false);
 const upload=useRef<HTMLInputElement>(null),capture=useRef<HTMLInputElement>(null),controller=useRef<AbortController>(null),taskId=useRef(0),swRegRef=useRef<ServiceWorkerRegistration|null>(null),forceTimerRef=useRef<ReturnType<typeof setTimeout>|null>(null);
 const notify=(message:string)=>setToast(message);
 const refresh=()=>listReadings().then(setRecent).catch(()=>notify('此浏览器的本地记录不可用，仍可识别与导出。'));
 const refreshModelStatus=()=>Promise.all([cacheStatus(),unwarpModelReady()]).then(([s,u])=>{const ready=s.ready&&u;setModelReady(ready);return ready;}).catch(()=>{setModelReady(false);return false;}).finally(()=>setCheckingModels(false));

 useEffect(()=>{
  let active=true;
  refresh();
  refreshModelStatus().then(ready=>{
   let dismissed=false;
   try{dismissed=!!localStorage.getItem(ONBOARDING_KEY);}catch{}
   if(active&&!ready&&!dismissed)setOnboarding(true);
  });
  const apply=registerSW({
   onRegisteredSW(_swUrl,registration){swRegRef.current=registration??null;},
   onNeedRefresh(){setUpdate(()=>()=>apply(true));}
  });
  const online=()=>setOffline(!navigator.onLine);
  const onVisible=()=>{if(document.visibilityState==='visible')swRegRef.current?.update().catch(()=>{});};
  window.addEventListener('online',online);window.addEventListener('offline',online);document.addEventListener('visibilitychange',onVisible);
  return()=>{active=false;controller.current?.abort();if(forceTimerRef.current)clearTimeout(forceTimerRef.current);window.removeEventListener('online',online);window.removeEventListener('offline',online);document.removeEventListener('visibilitychange',onVisible);};
 },[]);

 const checkForUpdate=async()=>{
  if(!navigator.onLine){notify('当前处于离线状态，联网后可检查更新');return;}
  if(update){notify('正在更新到最新版本…');update();return;}
  if(forceRefreshReady){
   notify('正在强制刷新页面（保留离线模型）…');
   try{
    // Other Pages apps may share this origin. Only refresh our own service worker.
    const scope=new URL(import.meta.env.BASE_URL,location.origin).href;
    const registration=await navigator.serviceWorker?.getRegistration(scope);
    if(registration?.scope===scope){
     await registration.unregister();
     if('caches' in globalThis){
      const keys=await caches.keys();
      await Promise.all(keys.filter(k=>k.startsWith('workbox-precache-')&&k.endsWith('-'+scope)).map(k=>caches.delete(k)));
     }
    }
   }catch{}
   location.reload();
   return;
  }
  setCheckingUpdate(true);
  try{
   const activateAndReload=(worker:ServiceWorker)=>{
    navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});
    worker.postMessage({type:'SKIP_WAITING'});
   };
   const reg=swRegRef.current??(await navigator.serviceWorker?.getRegistration?.());
   if(reg){
    await reg.update();
    if(reg.waiting){notify('发现新版本，正在更新…');activateAndReload(reg.waiting);return;}
    if(reg.installing){
     notify('发现新版本，正在下载…');
     const worker=reg.installing;
     await new Promise<void>(resolve=>{
      const timer=setTimeout(resolve,15000);
      const onChange=()=>{if(worker.state==='installed'||worker.state==='redundant'){clearTimeout(timer);worker.removeEventListener('statechange',onChange);resolve();}};
      worker.addEventListener('statechange',onChange);
     });
     if(reg.waiting){activateAndReload(reg.waiting);return;}
     if(worker.state==='installing'){notify('新版本仍在下载，请稍候');return;}
     if(worker.state==='redundant'){notify('更新未完成，请稍后重试');return;}
    }
   }
   setForceRefreshReady(true);
   if(forceTimerRef.current)clearTimeout(forceTimerRef.current);
   forceTimerRef.current=setTimeout(()=>setForceRefreshReady(false),10000);
   notify('当前已是最新版本。再次轻点可强制刷新');
  }catch{
   setForceRefreshReady(true);
   if(forceTimerRef.current)clearTimeout(forceTimerRef.current);
   forceTimerRef.current=setTimeout(()=>setForceRefreshReady(false),10000);
   notify('检查更新未响应。再次轻点可强制刷新');
  }finally{setCheckingUpdate(false);}
 };

 useEffect(()=>{if(!toast)return;const id=setTimeout(()=>setToast(''),4500);return()=>clearTimeout(id);},[toast]);

 const runPipeline=async(original:PreparedImage,options:PreprocessOptions)=>{
  controller.current?.abort();
  const id=++taskId.current,abort=new AbortController();controller.current=abort;
  setPrepared(original);setPendingOptions(options);setToast('');setStep('正在准备照片…');setScreen('processing');setError('');setProgress(0);
  try{
   const {processed,turns,enhanced}=await autoPreprocessImage(original,options,abort.signal,(s,p)=>{if(taskId.current===id){setStep(s);if(p!==undefined)setProgress(last=>Math.max(last,p));}});
   abort.signal.throwIfAborted();
   const {lines,sequential}=await recognize(processed,abort.signal,(s,p)=>{if(taskId.current===id){setStep(s);if(p!==undefined)setProgress(last=>Math.max(last,.34+p*.44));}});
   abort.signal.throwIfAborted();
   if(taskId.current===id){setStep('逐字定位与采样纸张底色');setProgress(.78);}
   const result=await analyzeImageLines(processed,lines,abort.signal,s=>{
    if(taskId.current!==id)return;
    setStep(s);
    const m=/(\d+)\s*\/\s*(\d+)/.exec(s);
    if(m)setProgress(Math.min(.96,.78+(Number(m[1])/Math.max(1,Number(m[2])))*.18));
   },sequential);
   if(taskId.current===id)setProgress(.98);
   const now=Date.now();
   const r:Reading={
    id:crypto.randomUUID(),name:original.name,createdAt:now,updatedAt:now,
    image:processed.blob,width:processed.width,height:processed.height,
    originalImage:original.blob,originalWidth:original.width,originalHeight:original.height,
    preprocess:{...options,enhance:enhanced},appliedTurns:turns,
    reducedMemory:sequential||result.projection||underPressure(),
    lines:result.lines,annotations:result.annotations,
    style:{...DEFAULT_STYLE},view:{x:0,y:0,scale:0},showAnnotations:true,
    alignmentVersion:ALIGNMENT_VERSION
   };
   abort.signal.throwIfAborted();if(taskId.current!==id)return;
   setPrepared(undefined);setReading(r);setSaved(false);setScreen('reader');void refreshModelStatus();
   if(!lines.length)notify('未找到清晰文字。可在「调整」中旋转书页后重新识别。');
   else if(result.projection)notify('已保留识别结果，部分简体位置按字间留白估算。');
   else if(sequential)notify('已用省内存模式完成识别');
   else if(!result.annotations.length)notify('已识别原文，未发现需要转换的繁体字。');
  }catch(e){
   if((e as Error).name!=='AbortError'&&taskId.current===id){
    if(isMemoryError(e))noteMemoryPressure();
    setError(isMemoryError(e)?memoryAdvice:/no available backend|initializeWebAssembly/i.test(String(e))
     ?'本地识别引擎启动失败。请重新打开页面后再试，离线模型会保留。'
     :(e as Error).message||'识别失败，请重试。');
    setStep('暂时没能读懂这张照片');
   }
  }
 };

 const importFile=async(file?:File)=>{
  if(!file)return;
  // Keep the current page available until its successor has actually opened.
  const nextPage=screen==='reader';
  if(!nextPage){
   scrollBeforeReading.current=window.scrollY;
   setFromLibrary(screen==='history');
   setReading(undefined);
  }
  controller.current?.abort();
  const id=++taskId.current;
  setCamera(false);setImporting(true);setToast('');setError('');
  try{
   const img=await prepareImage(file);
   if(taskId.current!==id)return;
   void runPipeline(img,{correct:true,enhance:true});
  }catch(e){
   if(taskId.current!==id)return;
   const message=(e as Error).message;
   if(nextPage)notify(message);else setError(message);
  }
  finally{setImporting(false);if(upload.current)upload.current.value='';if(capture.current)capture.current.value='';}
 };

 const save=async(r=reading)=>{
  if(!r||saving)return;
  setSaving(true);
  try{
   const next={...r,updatedAt:Date.now()};
   await saveReading(next);
   if(latestReading.current===r)setSaved(true);
   notify('已保存到本机');
   await refresh();
  }catch{notify('保存失败，可能空间不足。请先导出图片。');}finally{setSaving(false);}
 };

 const navigate=(destination:'home'|'history')=>{
  taskId.current++;controller.current?.abort();
  setReading(undefined);setPrepared(undefined);setToast('');setScreen(destination);setError('');refresh();
 };
 const goHome=()=>{scrollBeforeReading.current=0;navigate('home');};
 const openLibrary=()=>{scrollBeforeReading.current=0;navigate('history');};
 const back=()=>navigate(fromLibrary?'history':'home');
 const cancel=()=>{
  if(!reading){back();return;}
  taskId.current++;controller.current?.abort();
  setPrepared(undefined);setError('');setScreen('reader');
 };

 const optimize=async(r:Reading)=>{
  controller.current?.abort();const id=++taskId.current,abort=new AbortController();controller.current=abort;
  try{
   const updated=await improveReading(r,abort.signal),current=latestReading.current;
   if(id!==taskId.current||current?.id!==r.id)return;
   const merged={...updated,view:current.view,style:current.style,showAnnotations:current.showAnnotations};
   setReading(merged);await saveReading(merged);await refresh();
  }catch{}
 };

 const openReading=async(entry:ShelfEntry)=>{
  const id=++taskId.current;
  controller.current?.abort();
  let r:Reading;
  try{r=await loadReading(entry.id);}
  catch{if(id===taskId.current)notify('无法打开这页书，请刷新后再试。');return;}
  if(taskId.current!==id)return;
  scrollBeforeReading.current=window.scrollY;
  setFromLibrary(screen==='history');setReading(r);setToast('');setSaved(true);setScreen('reader');
  if((r.alignmentVersion??0)<ALIGNMENT_VERSION)void optimize(r);
 };

 const dismissOnboarding=()=>{
  setOnboarding(false);
  try{localStorage.setItem(ONBOARDING_KEY,'1');}catch{}
 };

 const closeModels=()=>{
  setAutoStart(false);setModels(false);dismissOnboarding();void refreshModelStatus();
 };
 const library=screen==='history';
 const browsing=screen==='home'||library;
 const takePhoto=()=>{
  if(importing||saving||camera)return;
  setToast('');
  // iOS requires the native capture input to open inside the tap handler.
  if(isMobileDevice())capture.current?.click();
  else setCamera(true);
 };
 const importPhoto=()=>upload.current?.click();
 const openModels=()=>setModels(true);
 const modelLabel=checkingModels?'检查模型…':modelReady?'离线模型已就绪':'准备离线模型';
 const updateLabel=checkingUpdate?'检查中…':update?'更新到最新版本':forceRefreshReady?'强制刷新':'检查更新';
 useLayoutEffect(()=>{window.scrollTo(0,browsing?scrollBeforeReading.current:0);},[screen,browsing]);

 return <div className={screen==='reader'?'app reading-mode':'app'}>
  <input ref={upload} data-testid="file-upload" hidden type="file" accept="image/*" onChange={e=>importFile(e.target.files?.[0])}/>
  <input ref={capture} hidden type="file" accept="image/*" capture="environment" onChange={e=>importFile(e.target.files?.[0])}/>
  {browsing&&<>
   <header className="site-header">
    <div className="site-header-inner">
     {library&&<button type="button" className="icon-button mobile-header" aria-label="返回首页" onClick={goHome}><ArrowLeft/></button>}
     <button className="brand" onClick={goHome}><span className="brand-mark" aria-hidden="true">閱</span>繁简旁注</button>
     <nav aria-label="主要导航">
      <button aria-current={!library?'page':undefined} onClick={goHome}>开始阅读</button>
      <button aria-current={library?'page':undefined} onClick={openLibrary}>保存的书页</button>
     </nav>
     <div className="header-tools">
      <button className={update?'icon-button update-ready':'icon-button'} aria-label={updateLabel} title={updateLabel} disabled={checkingUpdate} onClick={checkForUpdate}>
       <RefreshCw size={19} className={checkingUpdate?'spin':''}/><span>{updateLabel}</span>
      </button>
      <button className="model-link" aria-label="离线模型管理" onClick={openModels}>
       <HardDrive size={18}/><span>离线模型</span>{modelReady&&<Check size={15}/>}
      </button>
     </div>
    </div>
   </header>
   <main className="main-content">
    {library?<div className="history-heading">
     <button type="button" className="back-home" onClick={goHome}><ArrowLeft size={17}/>返回首页</button>
     <div className="section-heading">
      <h1>保存的书页</h1>
      {modelReady?<button disabled={importing} onClick={importPhoto}><Plus size={18}/>导入新照片</button>
        :<button onClick={openModels}><ArrowDownToLine size={18}/>{modelLabel}</button>}
     </div>
     <p className="muted">共 {recent.length} 页 · 仅保存在此设备的浏览器中</p>
    </div>:<section className="hero">
     <div className="hero-art" aria-hidden="true"/>
     <div className="hero-copy">
      <h1>展卷见繁，<br/>落目成简<span>。</span></h1>
      <p>拍下繁体书页，原位读简体</p>
     </div>
     <div className="hero-actions">
      {checkingModels?<button disabled className="primary"><LoaderCircle className="spin" size={20}/>正在检查离线模型</button>:modelReady?<>
       <button className="primary" disabled={importing||saving} onClick={takePhoto}><CameraIcon size={22}/>拍照识别</button>
       <button className="secondary" disabled={importing} onClick={importPhoto}><ImagePlus size={21}/>{importing?'正在读取…':'从相册导入'}</button>
      </>:onboarding?<dialog className="welcome" open aria-label="首次使用模型安装引导">
       <h2>准备离线阅读</h2>
       <p>下载约 97 MB 的模型，即可离线识别繁体和展平书页。</p>
       <div className="row-actions">
        <button className="primary" onClick={()=>{setAutoStart(true);openModels();}}><ArrowDownToLine size={20}/>立即安装离线模型</button>
        <button className="defer" onClick={dismissOnboarding}>稍后再说</button>
       </div>
      </dialog>:<button className="primary" onClick={openModels}><ArrowDownToLine size={20}/>准备离线模型</button>}
     </div>
     <div className="privacy"><ShieldCheck size={16}/>{offline?'当前离线':'本地识别'} · 照片和文字不上传</div>
    </section>}
    {error&&<div role="alert" className="error global-error">{error}<button className="icon-button" aria-label="关闭提示" onClick={()=>setError('')}><X size={18}/></button></div>}
    <Library readings={recent} onOpen={openReading} onAll={library?undefined:openLibrary} onDelete={async id=>{
      try{await deleteReading(id);await refresh();notify('已删除这页书');}
      catch{notify('删除失败，请重试');}
    }}/>
    <footer className="page-footer">
      <button onClick={openModels}><span className={modelReady?'status-dot ready':'status-dot'}/>{modelLabel}<ChevronRight size={15}/></button>
    </footer>
   </main>
  </>}
  {screen==='processing'&&prepared&&<Processing image={prepared.blob} progress={progress} step={step} error={error}
    returnToReader={!!reading} cancel={cancel} retry={()=>runPipeline(prepared,pendingOptions)}/>}
  {screen==='reader'&&reading&&<Reader reading={reading} saved={saved} saving={saving} fromLibrary={fromLibrary}
    importing={importing} onTakeNext={takePhoto}
    onToggleShow={()=>{setSaved(false);setReading(r=>r&&({...r,showAnnotations:!r.showAnnotations}));}}
    onViewChange={view=>{
     if(reading.view.scale&&(view.x!==reading.view.x||view.y!==reading.view.y||view.scale!==reading.view.scale))setSaved(false);
     setReading(r=>r&&({...r,view}));
    }} onBack={back} onSave={()=>save()}
    onReprocess={opts=>{
     const orig:PreparedImage={blob:reading.originalImage??reading.image,width:reading.originalWidth??reading.width,height:reading.originalHeight??reading.height,name:reading.name};
     void runPipeline(orig,opts);
    }} notify={notify}/>}
  {camera&&<Camera onCapture={importFile} onClose={()=>setCamera(false)} onFallback={()=>{setCamera(false);capture.current?.click();}}/>}
  {models&&<ModelManager onClose={closeModels} autoStart={autoStart}/>}
  {toast&&<div role="status" className="toast">{toast}<button className="icon-button" aria-label="关闭通知" onClick={()=>setToast('')}><X size={17}/></button></div>}
  {update&&browsing&&!camera&&!models&&<div className="update-banner">新版本已就绪<button onClick={()=>update()}>更新</button><button className="icon-button" aria-label="稍后更新" onClick={()=>setUpdate(undefined)}><X size={18}/></button></div>}
 </div>;
}
export default App;
