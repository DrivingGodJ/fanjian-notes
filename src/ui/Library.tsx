import {useState} from 'react';
import {Bookmark, ChevronRight, Trash2} from 'lucide-react';
import {useBlobUrl} from './hooks';
import {Sheet} from './Sheet';
import type {Reading} from '../types';

function EmptyBook(){
  return <svg className="empty-book" viewBox="0 0 108 70" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    <path fill="currentColor" opacity=".09" stroke="none" d="M4 57Q54 50 104 57Q60 71 4 57"/>
    <path d="M54 29Q35 18 11 25L8 56Q31 51 54 59Q76 51 100 56L97 25Q74 18 54 29Z" fill="var(--soft)"/>
    <path d="M54 56Q37 46 14 51L17 18Q36 13 54 25Q70 14 91 18L94 51Q72 46 54 56Z" fill="var(--surface)"/>
    <path d="M54 25V56M24 26Q35 25 46 31M23 33Q35 32 46 38M23 40Q35 39 46 45M62 31Q72 25 84 26M62 38Q72 32 84 33M62 45Q72 39 84 40" opacity=".5"/>
    <path d="M72 19L73 38L77 34L81 36L80 18Z" fill="var(--seal)" stroke="var(--seal)"/>
    <path d="M55 14V6M44 14L40 8M65 13L69 7"/>
  </svg>;
}

function ReadingCard({reading:r, onOpen, onDelete}: {
  reading:Reading; onOpen:()=>void; onDelete?:()=>void;
}){
  const url = useBlobUrl(r.image);
  const count = r.annotations.filter(a=>a.visible&&!a.deleted).length;
  return <article className="reading-card">
    <button className="reading-thumbnail" onClick={onOpen}>
      <img src={url} alt="" loading="lazy" decoding="async"/>
      <span className="reading-info">
        <strong>{r.name}</strong>
        <small>{new Date(r.updatedAt).toLocaleDateString('zh-CN')}<i/> {count} 处简体</small>
      </span>
      {!onDelete && <ChevronRight size={18}/>}
    </button>
    {onDelete && <button aria-label={`删除 ${r.name}`} className="icon-button" onClick={onDelete}><Trash2 size={18}/></button>}
  </article>;
}

export function Library({readings, onOpen, onAll, onDelete}: {
  readings:Reading[]; onOpen:(r:Reading)=>void; onAll?:()=>void; onDelete:(id:string)=>Promise<void>;
}){
  const [target,setTarget] = useState<Reading>();
  const [deleting,setDeleting] = useState(false);
  const list = onAll ? readings.slice(0,4) : readings;
  return <section className="recent-section">
    {onAll && <div className="section-heading">
      <h2><Bookmark size={19}/>保存的书页{readings.length>0 && <span>{readings.length}</span>}</h2>
      <button onClick={onAll}>查看全部<ChevronRight size={16}/></button>
    </div>}
    {list.length ? <div className="reading-grid">{list.map(r=>
      <ReadingCard key={r.id} reading={r} onOpen={()=>onOpen(r)} onDelete={onAll?undefined:()=>setTarget(r)}/>)}
    </div> : <div className="empty-records">
      <EmptyBook/>
      <strong>还没有保存的书页</strong>
      <p>阅读时轻点「保存」，下次就能接着读。</p>
    </div>}
    {target && <Sheet title="删除这页书？" onClose={()=>setTarget(undefined)} busy={deleting}
      footer={<div className="row-actions">
        <button className="secondary" disabled={deleting} onClick={()=>setTarget(undefined)}>取消</button>
        <button className="primary danger" disabled={deleting} onClick={async()=>{
          setDeleting(true);
          try {await onDelete(target.id);} finally {setDeleting(false);setTarget(undefined);}
        }}>确认删除</button>
      </div>}>
      <p className="file-name">{target.name}</p>
      <p className="muted">删除后无法恢复，不影响相册里的原照片。</p>
    </Sheet>}
  </section>;
}
