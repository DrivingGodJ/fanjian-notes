import {expect,test,type Page} from '@playwright/test';

async function openStoredPage(page:Page){
  await page.goto('./');
  await page.evaluate(async()=>{
    const db=await new Promise<IDBDatabase>((resolve,reject)=>{
      const request=indexedDB.open('fanjian-notes',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('readings',{keyPath:'id'});
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
    const canvas=document.createElement('canvas');
    canvas.width=600;canvas.height=900;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#f6f7f2';ctx.fillRect(0,0,600,900);
    ctx.fillStyle='#000';ctx.font='48px serif';ctx.fillText('書',276,465);
    const image=await new Promise<Blob>(r=>canvas.toBlob(b=>r(b!)));
    const stored={bytes:await image.arrayBuffer(),type:image.type};
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction('readings','readwrite');
      tx.objectStore('readings').put({
        id:'mobile',name:'竖排书页'.repeat(8)+'.png',image:stored,width:600,height:900,
        createdAt:1,updatedAt:1,alignmentVersion:3,lines:[],
        annotations:[{id:'L1',lineId:'L',sourceIndex:0,original:'書',simplified:'书',visible:true,
          center:{x:300,y:450},charWidth:48,charHeight:48,angle:0,kind:'character'}],
        style:{size:1,color:'#000',opacity:1,background:true},showAnnotations:true,view:{x:0,y:0,scale:0}
      });
      tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);
    });
  });
  await page.reload();
  await page.getByRole('button',{name:'查看全部'}).tap();
  await page.locator('.reading-thumbnail').tap();
  await expect(page.getByTestId('annotation')).toBeVisible();
}

const noOverflow=async(page:Page)=>{
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
};

test('first install shows combined bytes, protects cached models and fits a short screen',{tag:'@webkit'},async({page})=>{
  await page.setViewportSize({width:320,height:568});
  await page.goto('./');
  await noOverflow(page);
  await page.getByRole('button',{name:'立即安装离线模型'}).tap();
  const dialog=page.getByRole('dialog',{name:'离线模型管理'});
  const progress=dialog.getByRole('progressbar');
  await expect(dialog.getByText('模型已就绪')).toBeVisible({timeout:90000});
  expect(await progress.evaluate(el=>(el as HTMLProgressElement).max)).toBeGreaterThan(97000000);
  expect(await progress.evaluate(el=>(el as HTMLProgressElement).position)).toBe(1);
  await expect(dialog.getByText('完成',{exact:true})).toBeInViewport();
  await dialog.getByText('清理模型缓存').tap();
  await page.getByText('取消',{exact:true}).tap();
  await expect(dialog.getByText('模型已就绪')).toBeVisible();
  await dialog.getByText('完成',{exact:true}).tap();
  await expect(page.getByText('拍照识别',{exact:true})).toBeInViewport();
  await expect(page.getByText('从相册导入',{exact:true})).toBeInViewport();
  await noOverflow(page);
});

test('touch focus, double tap, pinch, pan and rotation keep the same page and overlay',async({page})=>{
  await page.setViewportSize({width:320,height:568});
  await openStoredPage(page);
  const viewport=page.getByTestId('viewport'),tools=page.getByRole('navigation',{name:'阅读工具'});
  const scale=()=>page.getByTestId('shared-transform').evaluate(g=>(g as unknown as SVGGElement).getCTM()!.a);
  const fit=await scale();
  expect(fit).toBeGreaterThan(0);
  await noOverflow(page);
  for(const button of await tools.getByRole('button').all()){
    const box=await button.boundingBox();
    expect(Math.min(box!.width,box!.height)).toBeGreaterThanOrEqual(44);
  }
  await viewport.tap();
  await expect(tools).toBeHidden();
  await expect(viewport).toHaveCSS('height','568px');
  await viewport.tap();
  await expect(tools).toBeVisible();
  await page.touchscreen.tap(150,250);
  await page.touchscreen.tap(150,250);
  await expect.poll(scale).toBeGreaterThan(fit*2);
  await expect(tools).toBeVisible();
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:120,y:210,id:1},{x:200,y:210,id:2}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:85,y:210,id:1},{x:235,y:210,id:2}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect.poll(scale).toBeGreaterThan(fit*3);
  const before=await page.getByTestId('shared-transform').getAttribute('transform');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:120,y:220,id:1}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:150,y:235,id:1}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect(page.getByTestId('shared-transform')).not.toHaveAttribute('transform',before!);
  await cdp.detach();
  await page.setViewportSize({width:844,height:390});
  await expect(viewport).toHaveCSS('width','844px');
  await page.getByRole('button',{name:'适合屏幕'}).tap();
  await noOverflow(page);
  await expect(tools).toBeInViewport();
  const center=async()=>viewport.evaluate(node=>{
    const rect=node.getBoundingClientRect();
    const svg=node.querySelector('image')!.getBoundingClientRect();
    const annotation=node.querySelector('[data-testid="annotation"] rect')!.getBoundingClientRect();
    return [svg,annotation].map(r=>Math.hypot(r.x+r.width/2-rect.x-rect.width/2,r.y+r.height/2-rect.y-rect.height/2));
  });
  await expect.poll(async()=>Math.max(...await center())).toBeLessThan(.1);
  expect(await scale()).toBeLessThan(fit);
});

test('cancel re-recognition, return to the library and confirm a deletion',{tag:'@webkit'},async({page})=>{
  await openStoredPage(page);
  await page.getByRole('button',{name:'隐藏简体'}).tap();
  await page.getByRole('button',{name:'导出图片'}).tap();
  await expect(page.getByText('仅原文底图')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'调整识别'}).tap();
  await page.getByLabel('图片增强',{exact:true}).uncheck();
  await page.getByRole('button',{name:'重新识别'}).tap();
  await page.getByRole('button',{name:'取消识别'}).tap();
  await expect(page.getByRole('button',{name:'显示简体'})).toBeVisible();
  await expect(page.getByRole('button',{name:'保存阅读记录'})).toHaveText('保存');
  await page.getByRole('button',{name:'返回保存的书页'}).tap();
  await page.getByRole('button',{name:/^删除 /}).tap();
  await page.getByText('取消',{exact:true}).tap();
  await expect(page.locator('.reading-card')).toHaveCount(1);
  await page.getByRole('button',{name:/^删除 /}).tap();
  await page.getByText('确认删除').tap();
  await expect(page.locator('.reading-card')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('还没有保存的书页')).toBeVisible();
});
