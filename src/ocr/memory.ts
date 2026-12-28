// iPad with a desktop user agent still runs with a mobile memory budget.
export function isAppleMobile(device: Pick<Navigator, 'userAgent'|'maxTouchPoints'> = navigator) {
  return /iPhone|iPad|iPod/i.test(device.userAgent)
    || (/Macintosh/i.test(device.userAgent) && device.maxTouchPoints > 1);
}

export function isMemoryError(error:unknown) {
  const message=error instanceof Error ? error.message : String(error);
  return /out of memory|memory access out of bounds|cannot (?:enlarge|grow) memory|(?:allocation|allocating [\d,]+ bytes) failed|failed to allocate|bad_alloc|array buffer allocation|unable to grow|wasm memory|canvas area exceeds|无法创建(?:图像|输出)画布|图片生成失败/i.test(message);
}

export const memoryAdvice='浏览器可用内存不足。请关闭其他标签页再试，或将照片裁成半页后导入。无需清除离线模型。';

// Remember an exhausted backend for the lifetime of this page only. A reload can try full detail again.
let exhausted=false;
export function noteMemoryPressure(){exhausted=true;}
export function underPressure(){return exhausted;}
export function smallBudget(){return exhausted || isAppleMobile();}

export function photoBudget(){
  if(exhausted)return {side:1536,pixels:1600000};
  if(isAppleMobile())return {side:2048,pixels:3000000};
  return {side:2600,pixels:6000000};
}
