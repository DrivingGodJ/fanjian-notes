import {useEffect,useLayoutEffect,useRef,type ReactNode} from 'react';
import {Minus,Plus,Scan} from 'lucide-react';
import type {Point,Reading,ViewTransform} from '../types';
import {distance,fitImage,zoomAt} from '../alignment/geometry';
import type {Label} from '../annotation/layout';
import {AnnotationLayer} from '../annotation/AnnotationLayer';
import {useBlobUrl} from './hooks';

type Size={width:number;height:number};
type Gesture={view:ViewTransform;mid:Point;distance:number};

export function Viewport({reading,labels,onView,focus,onToggleFocus,children}:{
  reading:Reading; labels:Label[]; onView:(v:ViewTransform)=>void;
  focus:boolean; onToggleFocus:()=>void; children:ReactNode;
}){
 const container=useRef<HTMLDivElement>(null);
 const url=useBlobUrl(reading.image);
 const {width,height,view}=reading;
 const bounds=useRef<Size|undefined>(undefined);
 const current=useRef(view);
 const pointers=useRef(new Map<number,Point>());
 const gesture=useRef<Gesture|null>(null);
 const tap=useRef<{point:Point;time:number}|undefined>(undefined);
 const pending=useRef<{point:Point;timer:number}|undefined>(undefined);
 const callbacks=useRef({onView,onToggleFocus});
 callbacks.current={onView,onToggleFocus};

 const fit=()=>fitImage(width,height,bounds.current!.width,bounds.current!.height);
 const update=(v:ViewTransform)=>{
   // Retain some of the page even after a long swipe so the reader cannot get lost.
   const {width:w,height:h}=bounds.current!;
   const x=Math.min(48,width*v.scale/2),y=Math.min(48,height*v.scale/2);
   current.current={...v,x:Math.max(x-width*v.scale,Math.min(w-x,v.x)),y:Math.max(y-height*v.scale,Math.min(h-y,v.y))};
   callbacks.current.onView(current.current);
 };
 const clamp=(scale:number)=>Math.min(fit().scale*15,Math.max(fit().scale*.5,scale));
 const zoom=(scale:number,anchor?:Point)=>{
  const {width:w,height:h}=bounds.current!;
  update(zoomAt(current.current,anchor??{x:w/2,y:h/2},clamp(scale)));
 };
 const restoreFit=()=>{if(bounds.current)update(fit());};
 const cancelTap=()=>{
   window.clearTimeout(pending.current?.timer);
   pending.current=undefined;
 };
 const finishTap=(p:Point)=>{
   if(pending.current&&distance(pending.current.point,p)<32){
    cancelTap();
    if(current.current.scale<=fit().scale*1.15)zoom(fit().scale*2.4,p);
    else update(fit());
    return;
   }
   cancelTap();
   pending.current={point:p,timer:window.setTimeout(()=>{
    pending.current=undefined;
    callbacks.current.onToggleFocus();
   },280)};
 };

 useLayoutEffect(()=>{
   const element=container.current!;
   const cancelOnControls=(e:PointerEvent)=>{if(!element.contains(e.target as Node))cancelTap();};
   const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&element.closest('.focus'))callbacks.current.onToggleFocus();};
   document.addEventListener('pointerdown',cancelOnControls);
   document.addEventListener('keydown',escape);
   const observer=new ResizeObserver(([entry])=>{
    const {width:w,height:h}=entry.contentRect;
    if(w<2||h<2)return;
    const old=bounds.current;
    bounds.current={width:w,height:h};
    if(!old){update(view.scale?view:fit());return;}
    if(old.width===w&&old.height===h)return;
    const v=current.current,prev=fitImage(width,height,old.width,old.height);
    if(Math.abs(v.scale-prev.scale)<.0001&&Math.hypot(v.x-prev.x,v.y-prev.y)<2)update(fit());
    else{
      const scaled=zoomAt(v,{x:old.width/2,y:old.height/2},clamp(v.scale));
      update({...scaled,x:scaled.x+(w-old.width)/2,y:scaled.y+(h-old.height)/2});
    }
   });
   observer.observe(element);
   return ()=>{
    observer.disconnect();cancelTap();
    document.removeEventListener('pointerdown',cancelOnControls);
    document.removeEventListener('keydown',escape);
   };
 },[width,height]);

 useEffect(()=>{
   const element=container.current!;
   const wheel=(e:WheelEvent)=>{
    if(!bounds.current)return;
    e.preventDefault();cancelTap();
    const rect=element.getBoundingClientRect();
    zoom(current.current.scale*Math.exp(-e.deltaY*.002),{x:e.clientX-rect.left,y:e.clientY-rect.top});
   };
   element.addEventListener('wheel',wheel,{passive:false});
   return ()=>element.removeEventListener('wheel',wheel);
 },[width,height]);

 const measure=()=>{
   const [a,b]=pointers.current.values();
   return a&&{mid:b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2}:a,distance:b?distance(a,b):0};
 };
 const base=()=>{
   const m=measure();
   gesture.current=m?{view:current.current,...m}:null;
 };
 const local=(e:React.PointerEvent)=>{
   const r=container.current!.getBoundingClientRect();
   return {x:e.clientX-r.left,y:e.clientY-r.top};
 };
 const end=(e:React.PointerEvent)=>{
   if(!pointers.current.delete(e.pointerId))return;
   const p=local(e);
   if(e.type==='pointerup'&&tap.current&&distance(p,tap.current.point)<8&&performance.now()-tap.current.time<450)finishTap(p);
   else cancelTap();
   tap.current=undefined;base();
 };

 return <>
  {!focus&&<header className="reader-header">
    {children}
    <div className="zoom-controls">
      <button aria-label="缩小" onClick={()=>zoom(view.scale/1.3)}><Minus size={18}/></button>
      <span>{Math.round(view.scale*100)}%</span>
      <button aria-label="放大" onClick={()=>zoom(view.scale*1.3)}><Plus size={18}/></button>
      {/* A browser can suppress the synthetic click just after a pinch. Fitting twice is idempotent. */}
      <button aria-label="适合屏幕" onClick={restoreFit} onPointerUp={e=>{
        if(e.pointerType==='touch'&&e.currentTarget.contains(document.elementFromPoint(e.clientX,e.clientY)))restoreFit();
      }}><Scan size={20}/></button>
    </div>
  </header>}
  <div className="viewport" ref={container} data-testid="viewport"
    onPointerDown={e=>{
      if(e.button!==0||!bounds.current)return;
      const p=local(e);
      pointers.current.set(e.pointerId,p);e.currentTarget.setPointerCapture(e.pointerId);
      if(pointers.current.size===1)tap.current={point:p,time:performance.now()};
      else{tap.current=undefined;cancelTap();}
      base();
    }}
    onPointerMove={e=>{
      const g=gesture.current;
      if(!pointers.current.has(e.pointerId)||!g)return;
      const p=local(e);
      if(tap.current&&distance(tap.current.point,p)<8)return;
      tap.current=undefined;cancelTap();
      pointers.current.set(e.pointerId,p);
      const {mid,distance:span}=measure();
      const v=g.distance>0?zoomAt(g.view,g.mid,clamp(g.view.scale*span/g.distance)):g.view;
      update({...v,x:v.x+mid.x-g.mid.x,y:v.y+mid.y-g.mid.y});
    }}
    onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
   <svg width="100%" height="100%" aria-label="原照片与简体替换" data-testid="reading-svg">
    <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`} data-testid="shared-transform">
     <image href={url} width={width} height={height}/>
     {reading.showAnnotations&&<AnnotationLayer labels={labels} style={reading.style}/>}
    </g>
   </svg>
   {!focus&&<span className="viewport-hint">轻点收起工具 · 双击放大 · 双指缩放</span>}
  </div>
 </>;
}
