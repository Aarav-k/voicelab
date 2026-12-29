const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
(async()=>{
 const server=spawn('python',['-m','http.server','8971','--bind','127.0.0.1'],{stdio:'ignore'});
 let browser;
 try {
  await new Promise(r=>setTimeout(r,400));
  browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1280,height:900}});let errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:8971');
  await page.getByRole('button',{name:'Try test tones'}).click();
  await page.waitForFunction(()=>document.getElementById('stateA').textContent==='Ready'&&document.getElementById('stateB').textContent==='Ready');
  assert((await page.locator('#keymetrics').innerText()).includes('150.0 Hz'));
  assert((await page.locator('#keymetrics').innerText()).includes('190.0 Hz'));
  await page.getByRole('button',{name:'Suggest matching settings'}).click();
  assert(Number(await page.locator('#pitch').inputValue())<-3);
  await page.getByRole('button',{name:'Render preview'}).click();
  await page.waitForFunction(()=>!document.getElementById('download').disabled);
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Save WAV'}).click()]);
  assert.equal(download.suggestedFilename(),'voicelab-tuned.wav');
  await page.getByRole('button',{name:'Analyze preview as B'}).click();
  await page.waitForFunction(()=>document.getElementById('stateB').textContent==='Ready');
  let metric=await page.locator('#keymetrics').innerText();console.log(metric);
  assert(!errors.length,errors.join('\n'));
  await page.screenshot({path:'qa-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:'qa-mobile.png',fullPage:true});
  const sizes=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert(sizes[0]<=sizes[1]+1,sizes);
  console.log('Desktop and mobile UI, compare, processing and download passed');
 } finally {if(browser)await browser.close();server.kill()}
})().catch(e=>{console.error(e);process.exit(1)})
