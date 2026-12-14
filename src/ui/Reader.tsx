import {useMemo,useState} from 'react';
import {ArrowLeft,Bookmark,Check,Download,Eye,EyeOff,LoaderCircle,RotateCcw,SlidersHorizontal} from 'lucide-react';
import type {Reading,ViewTransform} from '../types';
import type {PreprocessOptions} from '../image-processing/analyze';
import {layoutAnnotations} from '../annotation/layout';
import {exportReading} from '../export/image';
import {Viewport} from './Viewport';
import {Sheet} from './Sheet';

type ReaderProps = {
 reading:Reading;
 saved:boolean;
 saving:boolean;
 fromLibrary:boolean;
 onToggleShow:()=>void;
 onViewChange:(v:ViewTransform)=>void;
 onBack:()=>void;
 onSave:()=>void;
 onReprocess:(options:PreprocessOptions)=>void;
 notify:(s:string)=>void;
};

export function Reader({reading,saved,saving,fromLibrary,onToggleShow,onViewChange,onBack,onSave,onReprocess,notify}:ReaderProps){
 const [panel,setPanel]=useState<'adjust'|'export'>();
 const [focus,setFocus]=useState(false);
 const close=()=>setPanel(undefined);
 const labels=useMemo(()=>layoutAnnotations(reading.annotations,reading.style,reading.width,reading.height,reading.lines)
   .filter(l=>!l.hidden),[reading.annotations,reading.style,reading.width,reading.height,reading.lines]);

 return <main className={focus?'reader focus':'reader'}>
  <Viewport key={reading.id} reading={reading} labels={labels} onView={onViewChange}
    focus={focus} onToggleFocus={()=>setFocus(value=>!value)}>
    <button className="icon-button" aria-label={fromLibrary?'返回保存的书页':'返回首页'} onClick={onBack}><ArrowLeft size={22}/></button>
    <div className="reader-title">
     <h2>{reading.name}</h2>
     <p>{labels.length?(reading.showAnnotations?`简体 · ${labels.length} 处`:'原文'):'无简体替换'}</p>
    </div>
  </Viewport>
  {!focus&&<nav className="reader-tools" aria-label="阅读工具">
   <button aria-label={reading.showAnnotations?'隐藏简体':'显示简体'} onClick={onToggleShow}>
    {reading.showAnnotations?<Eye size={22}/>:<EyeOff size={22}/>}
    {reading.showAnnotations?'看原文':'看简体'}
   </button>
   <button onClick={()=>setPanel('adjust')} aria-label="调整识别" aria-haspopup="dialog">
    <SlidersHorizontal size={21}/>调整
   </button>
   <button className={saved?'saved':''} aria-label="保存阅读记录" disabled={saving} onClick={onSave}>
    {saving?<LoaderCircle className="spin" size={21}/>:saved?<Check size={22}/>:<Bookmark size={21}/>}
    {saving?'保存中':saved?'已保存':'保存'}
   </button>
   <button className="export-button" aria-label="导出图片" aria-haspopup="dialog" onClick={()=>setPanel('export')}>
    <Download size={21}/>导出
   </button>
  </nav>}

  {panel==='adjust'&&<AdjustSheet reading={reading} onClose={close} onReprocess={onReprocess}/>}
  {panel==='export'&&<ExportSheet reading={reading} onClose={close} notify={notify}/>}
 </main>;
}

function AdjustSheet({reading,onClose,onReprocess}:Pick<ReaderProps,'reading'|'onReprocess'>&{onClose:()=>void}){
 const applied=reading.preprocess??{correct:true,enhance:true};
 const [correct,setCorrect]=useState(applied.correct);
 const [enhance,setEnhance]=useState(applied.enhance);
 const changed=correct!==applied.correct||enhance!==applied.enhance;
 return <Sheet title="调整识别" onClose={onClose} footer={
   <button type="button" className="primary" disabled={!changed} onClick={()=>onReprocess({correct,enhance})}>
    <RotateCcw size={18}/>重新识别
   </button>}>
  <label className="check-field">
   <span>自动矫正<small>校准文字方向，展平倾斜或弯曲的书页</small></span>
   <input type="checkbox" aria-label="自动矫正" checked={correct} onChange={e=>setCorrect(e.target.checked)}/>
  </label>
  <label className="check-field">
   <span>图片增强<small>减轻阴影，让笔画更清晰</small></span>
   <input type="checkbox" aria-label="图片增强" checked={enhance} onChange={e=>setEnhance(e.target.checked)}/>
  </label>
  <p className="fine-print">更改选项后重新识别，已保存的书页不会被覆盖。</p>
 </Sheet>;
}

function ExportSheet({reading,notify,onClose}:Pick<ReaderProps,'reading'|'notify'>&{onClose:()=>void}){
 const [exporting,setExporting]=useState<string>();
 const [error,setError]=useState('');
 async function download(type:'image/png'|'image/jpeg'){
  setError('');setExporting(type);
  try{
   await exportReading(reading,type);
   notify('图片已生成，正在下载');
   onClose();
  }catch(e){setError((e as Error).message);}
  finally{setExporting(undefined);}
 }
 return <Sheet title="导出图片" onClose={onClose} busy={!!exporting}>
  <div className="export-details">
   <span>{reading.showAnnotations?'含简体替换':'仅原文底图'}</span>
   <span>{reading.width} × {reading.height} 像素</span>
  </div>
  <p className="muted">导出整张照片，不受当前缩放影响。</p>
  {(['image/png','image/jpeg'] as const).map(type=>
    <button key={type} className="secondary export-option" disabled={!!exporting} onClick={()=>download(type)}>
      {type==='image/png'?'PNG · 清晰无损':'JPEG · 更小文件'}
      {exporting===type?<LoaderCircle className="spin" size={20}/>:<Download size={20}/>}
    </button>)}
  {error&&<p role="alert" className="error">{error}</p>}
  <p className="fine-print">iPhone 可在浏览器下载项中打开图片，轻点「分享」保存到相册。</p>
 </Sheet>;
}
