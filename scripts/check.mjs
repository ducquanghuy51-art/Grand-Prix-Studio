import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
mkdirSync('screens',{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4173'],{stdio:'inherit'});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try {
 const url='http://127.0.0.1:4173/';
 for(let n=0;n<50;n++){try{await fetch(url);break}catch{await new Promise(r=>setTimeout(r,200))}}
 for(const [width,height] of [[1316,823],[800,360],[1440,900]]){
  const page=await browser.newPage({viewport:{width,height},hasTouch:width!==1440,serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
  page.on('requestfailed',r=>errors.push(r.url()));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
  await page.goto(url);
  page.setDefaultTimeout(90000);
  const start=page.locator('[data-start]');
  await start.waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:'screens/menu-'+width+'.png'});
  const launch = (await start.boundingBox());
  assert(launch && launch.y >= 0 && launch.y + launch.height <= height + 1, JSON.stringify(launch));
  await start.click();
  await page.waitForSelector('body[data-state=playing]');
  await page.screenshot({path:'screens/play-'+width+'.png'});
  assert(await page.evaluate(()=>!!document.querySelector('[data-testid=f1-webgl-canvas] canvas').getContext('webgl2')));
  if(width!==1440){
    await page.getByLabel('Gọi vào Pit',{exact:true}).click();
    await page.locator('.gp-pit button[title]').first().waitFor();
    await page.getByLabel('Gọi vào Pit',{exact:true}).click();
    const client=await page.context().newCDPSession(page);
    const points=[];
    for(const name of ['Rẽ trái','Chân ga','Phanh']){
      const box=await page.getByLabel(name,{exact:true}).boundingBox();
      assert(box && box.width>=44 && box.x>=0 && box.y+box.height<=height+1,JSON.stringify(box));
      points.push({x:box.x+box.width/2,y:box.y+box.height/2,id:points.length+1});
      await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
      assert.equal(await page.locator('[data-held]').count(),points.length);
    }
    await client.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
    await page.waitForSelector('[data-held]',{state:'detached'});
  }
  await page.getByLabel('Tạm dừng',{exact:true}).click();
  await page.waitForSelector('body[data-state=paused]');
  await page.screenshot({path:'screens/pause-'+width+'.png'});
  await page.getByText('TIẾP TỤC ĐUA',{exact:true}).click();
  await page.waitForSelector('body[data-state=playing]');
  if(width===1316){
    await page.evaluate(()=>{const gl=document.querySelector('[data-testid=f1-webgl-canvas] canvas').getContext('webgl2');const ext=gl.getExtension('WEBGL_lose_context');ext.loseContext();setTimeout(()=>ext.restoreContext(),700)});
    await page.waitForSelector('body[data-state=paused]');
    await page.waitForSelector('[role=alert]',{state:'detached'});
    await page.getByText('TIẾP TỤC ĐUA',{exact:true}).click();
    await page.screenshot({path:'screens/restored.png'});
  }
  assert.deepEqual(errors,[]);
  await page.close();
 }
} finally {await browser.close();server.kill()}
