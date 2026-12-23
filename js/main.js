'use strict';
(() => {
const $=(s,p=document)=>p.querySelector(s), $$=(s,p=document)=>Array.from(p.querySelectorAll(s));
const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
const mix=(a,b,t)=>a+(b-a)*t, smooth=t=>t*t*(3-2*t), ramp=(a,b,t)=>smooth(clamp((t-a)/(b-a)));
const morph=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const portrait=matchMedia('(max-width:1139px)');
const landscape=matchMedia('(min-width:468px) and (max-height:660px) and (orientation:landscape)');
const compact=()=>portrait.matches&&!landscape.matches;
const header=$('header'),bar=$('.bar'),menu=$('#menu'),stage=$('.stage'),rig=$('.rig'),model=$('#camera');
const hero=$('.hero'),design=$('.design'),heroImage=$('#heroRender'),topImage=$('#detailRender');
const view=$('#viewer'),policy=$('#privacy'),request=$('#request'),lightbox=$('#lightbox'),orbit=$('#orbit');
const specModel=$('#specModel'),specBackup=$('#specBackup'),cameraFrames=$('.cameraFrames');
let showingSpecs=false,specYaw=-28,specPitch=13;
const screens=$$('main > section, .sequence, footer');
const palettes=$$('[data-palette]');
const colors={burgundy:['Burgundy','#72313F'],black:['Carbon Black','#242628'],silver:['Titanium Silver','#B9BDC0'],green:['Forest Green','#35483F']};
let finish='burgundy',engine=null,modelLoading=null,engineFailed=false;
let yaw=-23,pitch=15,zoom=1,spin=false,spinAt=0,spinId,settle=0,angleHold=0;
let stageH=0,run=0,tick=0,navBounds=[],p=0;
const scene0=[-23,15,-4.5,166,-6,-20,-1];
// The last number offsets the silhouette within narrow portrait layouts.
const scene1=[29,48,8,239,0,-13,0,-.031];
const views=[scene1,[-58,13,-11,246,0,-16,0,.013],[142,14,10,228,0,-10,0,-.018]];
const angles=['dials','grip','finder'];
function prepareDetail(){
  if(!engineFailed)return;
  for(const image of [heroImage,specBackup,$('#backup')]){
    useImage(image,'img/x1-'+finish+'.webp');
    image.hidden=false;
  }
  const src='img/'+angles[detail]+'-'+finish+'.webp';
  if(topImage.getAttribute('src')!==src){
    topImage.onload=()=>{if(!view.open)updateFrame(true)};
    useImage(topImage,src);
  }
}
const captions=[
  'Set shutter speed, ISO and exposure compensation with three milled dials. Feel each click with your eye still at the finder.',
  'A contoured grip and a fine-grained finish give your fingers a steady hold. The magnesium alloy body weighs just 545 g without the lens.',
  'Preview exposure and color through a 5.76-million-dot OLED finder. Its corner position leaves your other eye free to follow the scene.'
];
let detail=0,pose=views[0],transition=0,activeDrag=false,resizeQueued=false;
let previousPose='',dragRender=0;
const designButtons=$$('.design .segments button');
function makeSwatches(){
  for(const palette of palettes){
    const list=document.createElement('div');
    list.className='swatches';list.role='group';list.setAttribute('aria-label','Body finish');
    for(const [key,[title,tone]] of Object.entries(colors)){
      const btn=document.createElement('button');
      btn.type='button';btn.className='swatch';btn.dataset.color=key;
      btn.setAttribute('aria-label',title);btn.title=title;btn.setAttribute('aria-pressed',String(finish===key));
      btn.style.setProperty('--color',tone);
      const label=document.createElement('span');
      label.className='colorLabel';label.setAttribute('aria-hidden','true');label.textContent=title;
      btn.append(label);
      btn.onclick=()=>selectFinish(key);
      list.append(btn);
    }
    palette.append(list);
  }
}
function useImage(img,src){
  if(img.getAttribute('src')!==src)img.src=src;
}
function selectFinish(key) {
  finish=key;
  const name=colors[key][0];
  for (const x of $$('.swatch'))x.setAttribute('aria-pressed',String(x.dataset.color===finish));
  model.setAttribute('aria-label',name+' NOXEL X1 with the 35 mm prime lens');
  prepareDetail();
  useImage($('#kit'),'img/front-'+key+'.webp');$('#kit').alt='NOXEL X1 in '+name;
  if(view.open)renderViewer();else if(showingSpecs)renderSpec();else updateFrame();
}
makeSwatches();

function startModel(){
  if(modelLoading)return modelLoading;
  // Load the mesh before the first paint of the product. Re-fetch it only
  // for context restoration, or if the initial request was interrupted.
  const meshReady=window.NoxelMesh?Promise.resolve():new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='models/x1.js';script.async=true;
    script.onload=resolve;script.onerror=reject;document.head.append(script);
  });
  modelLoading=meshReady.then(()=>window.createCamera(model)).then(value=>{
    engine=value;window.NoxelMesh=null;previousPose='';
    for(const image of [heroImage,specBackup,$('#backup')])image.hidden=true;
    topImage.style.opacity=0;
    model.hidden=false;
    if(view.open){$('#instructions').textContent='Drag to rotate';renderViewer()}else schedule();
    return value;
  }).catch(()=>{
    engineFailed=true;model.hidden=true;specBackup.style.opacity=1;prepareDetail();
    $('#instructions').textContent='3D unavailable · Studio views';
    $$('.tools button').forEach(btn=>btn.disabled=true);
    schedule();
  });
  return modelLoading;
}
// The first, moving and last frames share the same material and geometry.
startModel();
model.addEventListener('webglcontextlost',e=>{e.preventDefault();engine=null;engineFailed=true;model.hidden=true;specBackup.style.opacity=1;prepareDetail();$('#instructions').textContent='3D unavailable · Studio view';schedule()});
model.addEventListener('webglcontextrestored',()=>{modelLoading=null;engineFailed=false;model.hidden=false;startModel()});

function draw(state,quality=1,fixedWidth=0){
  if(!engine)return;
  const signature=finish+':'+state.map(x=>x.toFixed(3)).join(',')+':'+quality+':'+(fixedWidth||model.clientWidth);
  if(signature===previousPose)return;
  const padded=state.slice();padded[3]*=1.34;
  engine.draw(padded,finish,quality,fixedWidth);
  previousPose=signature;
}
function renderSpec(moving=false){
  if(!showingSpecs||view.open)return;
  if(engine){
    draw([specYaw,specPitch,-4.5,167,-4,-16,0],moving?(engine.gpu ? .94 : .76):1);
    model.style.opacity=1;
  }
  specBackup.style.opacity=engine?0:1;
}
function chooseSurface(inSpecs){
  if(view.open)return;
  if(inSpecs!==showingSpecs){
    showingSpecs=inSpecs;
    (inSpecs?specModel:cameraFrames).append(model);
    previousPose='';
  }
  if(inSpecs)renderSpec();
}
// Keep a single, monotonic arrival on the same rig as the scroll and drag.
const arrivalMode=document.documentElement.dataset.arrival;
const beat=arrivalMode==='short'?360:460;

let arrived=arrivalMode?0:1,arrivalAt=null,handoverAt=null,handoverFrom=0;
function entrance() {
  if(arrived===1)return;
  if(motion.matches||showingSpecs||view.open||p>.35){arrived=1;return}
  if(!engine&&!engineFailed)return;
  const now=performance.now();
  if(arrivalAt===null)arrivalAt=now;
  const x=clamp((now-arrivalAt)/beat);
  if(handoverAt===null&&(p>0||activeDrag)){
    handoverAt=now;handoverFrom=arrived;
  }
  arrived=handoverAt===null?smooth(x):mix(handoverFrom,1,ramp(0,145,now-handoverAt));
  if(arrived<1)schedule();
}
function updateFrame(fine=false) {
  if(view.open||showingSpecs)return;
  entrance();
  if(arrived===1 && document.documentElement.hasAttribute('data-arrival') && !title.classList.contains('ready')){
    title.classList.add('ready');
    setTimeout(()=>delete document.documentElement.dataset.arrival,beat*2);
  }
  const mobile=compact();
  let t=ramp(.045,.92,p);
  if(motion.matches)t=p<.46?0:1;
  const manual=Math.abs(yaw+23)>.01||Math.abs(pitch-15)>.01;
  const tilt=clamp((Math.abs((yaw+23)-360*Math.round((yaw+23)/360))+Math.abs(pitch-15))/28);
  const first=manual?[yaw,pitch,-4.5,166+17*tilt,-6+5*tilt,-20+4*tilt,-1]:scene0;
  // Follow the short arc even after a complete manual turn.
  const source=first.slice();
  source[0]-=14*(1-arrived);
  source[0]+=360*Math.round((pose[0]-first[0])/360);
  const state=morph(source,pose,t);
  const targetWidth=detailWidth;
  const r=rig.offsetWidth;
  const top=detailCenter;
  const left=mobile
    ? rig.parentNode.clientWidth*.5+targetWidth*pose[7]
    : design.offsetLeft+design.clientWidth*.262;
  cameraFrames.style.pointerEvents=p>.06?'none':'auto';
  const endScale=targetWidth/Math.max(r,1);
  rig.style.transform='translate(-50%,-50%) translate3d('+((left-rig.offsetLeft)*t)+'px,'+((top-rig.offsetTop)*t)+'px,0) scale('+mix(.92+.08*arrived,endScale,t)+')';
  cameraFrames.style.opacity=ramp(0,.64,arrived);
  $('.shadow').style.opacity=.58*(1-t)*arrived;
  if(!engine){
    if(engineFailed){
      const mixStill=topImage.complete&&topImage.naturalWidth?ramp(.25,.72,t):0;
      heroImage.style.opacity=1-mixStill;
      topImage.style.opacity=mixStill;
    }
    return;
  }
  // Allocate one WebGL buffer for the largest pose across the entire scroll.
  // A software renderer can lower the sample count in motion on slower devices.
  const resting=engine.gpu||fine||(arrived===1&&!transition&&!activeDrag&&(t<.022||t>.978));
  const fixedWidth=engine.gpu?Math.round(Math.max(r,targetWidth)*1.34):0;
  draw(state,resting?1:.75,fixedWidth);
  model.style.opacity=1;
  clearTimeout(settle);
  if(!resting&&arrived===1&&!activeDrag&&!transition){
    settle=setTimeout(()=>{if(!view.open&&!activeDrag&&!transition)updateFrame(true)},135);
  }
}
designButtons.forEach((btn,idx)=>btn.addEventListener('click',()=>{
  if(idx===detail)return;
  designButtons.forEach((item,i)=>item.setAttribute('aria-pressed',String(idx===i)));
  detail=idx;prepareDetail();
  const info=$('#designInfo');info.textContent=captions[idx];
  if(!motion.matches)info.animate([{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'translateY(0)'}],{duration:410,easing:'ease-out'});
  cancelAnimationFrame(transition);
  const start=performance.now(),from=pose.slice();
  const travel=now=>{
    const q=motion.matches?1:clamp((now-start)/760);
    pose=morph(from,views[idx],smooth(q));transition=q>=1?0:requestAnimationFrame(travel);updateFrame();
  };
  transition=requestAnimationFrame(travel);
}));
function setMenu(open){
  if(header.classList.contains('open')===open)return;
  header.classList.toggle('open',open);
  menu.setAttribute('aria-expanded',String(open));
  menu.setAttribute('aria-label',open?'Close menu':'Menu');
  $('main').inert=open;
  $('footer').inert=open;
  if(open)$('nav a[aria-current]')?.focus({preventScroll:true});
  else if(document.activeElement.closest('nav'))menu.focus({preventScroll:true});
}
menu.onclick=()=>setMenu(!header.classList.contains('open'));
document.addEventListener('click',e=>{if(!menu.contains(e.target))setMenu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&header.classList.contains('open')){setMenu(false);menu.focus()}});
const links=$$('nav a'),designLine=$('#designTitle .line>span');
const title=$('.heroTitle'),intro=$('.intro'),heroEnd=$$('.heroFinishes,.summary,.hero .view3d'),designCopy=$('.designCopy');
let detailWidth=0,detailCenter=0;
function measure(){
  stageH=stage.offsetHeight;run=$('.sequence').offsetHeight-stageH;
  const space=parseFloat(getComputedStyle(stage).getPropertyValue('--space'));
  const stacked=compact();
  const start=stacked ? header.offsetHeight+space : Math.max(space,header.offsetHeight+12);
  const width=stacked ? Math.min(innerWidth*1.36,Math.max(innerWidth>=768 ? innerWidth*.68 : 260,(stageH-start-space-designCopy.getBoundingClientRect().height-24)/.68)) :
    Math.min(design.clientWidth*.873,Math.max(280,(stageH-start-space)/.65),1350);
  const height=stacked ? width*.65+32+designCopy.getBoundingClientRect().height : Math.max(width*.65,designCopy.getBoundingClientRect().height);
  detailWidth=width;
  detailCenter=start+(stacked ? width*.325 : height/2);
  designCopy.style.top=(start+width*.65+32)+'px';
  design.style.height=(height+start+space)+'px';
  design.style.paddingBlock=start+'px '+space+'px';
  stage.style.setProperty('--extra',Math.max(0,design.getBoundingClientRect().height-stageH)+'px');
  $('.sequence').style.marginBottom=(design.getBoundingClientRect().height-stageH)+'px';
  navBounds=screens.map(el=>el.offsetTop);
  previousPose='';
}
function frame(){
  tick=0;
  const y=Math.max(0,scrollY);
  const navY=y+header.offsetHeight-1;
  const i=navBounds.reduce((ans,top,i)=>top<=navY?i:ans,0);
  const tab=i===0?(y<run*.48?0:1):[0,2,2,3,4,4][i];
  links.forEach((a,j)=>{if(tab===j){if(!a.hasAttribute('aria-current'))a.setAttribute('aria-current','location')}else a.removeAttribute('aria-current')});
  bar.classList.toggle('inverse',screens[i].classList.contains('dark'));
  header.classList.toggle('onWhite',screens[i].matches('.specs'));
  header.classList.toggle('floating',y>6);
  if(y>run*.35||view.open||motion.matches)arrived=1;
  chooseSurface(y+innerHeight>navBounds[4]-100);
  if(y>navBounds[1]+100){
    if(!hero.inert)hero.inert=true;
    if(!design.inert)design.inert=true;
  }else{
    p=clamp(y/run);
    const reduced=motion.matches;
    const progress=reduced?(p<.46?0:1):p;
    const loss=ramp(.01,.34,progress),arrival=ramp(.53,.87,progress);
    hero.style.opacity=1-loss;
    if(hero.inert!==(loss>.97))hero.inert=loss>.97;
    title.style.transform='translate3d(0,'+(-loss*24)+'%,0)';
    intro.style.translate=(-loss*26)+'px 0';
    for(const element of heroEnd)element.style.marginBottom=(loss*33)+'px';
    design.style.visibility=arrival>0?'visible':'hidden';
    if(design.inert!==(arrival<.36))design.inert=arrival<.36;
    design.style.opacity=arrival;
    designCopy.style.transform='translateY('+(1-arrival)*40+'px)';
    designLine.style.transform='translateY('+(1-ramp(.55,.82,progress))*117+'%)';
    $('#designInfo').style.opacity=ramp(.67,.88,progress);
    updateFrame();
  }
}
function schedule(){if(!tick)tick=requestAnimationFrame(frame)}
addEventListener('scroll',schedule,{passive:true});
function resize(){
  if(resizeQueued)return;
  resizeQueued=true;requestAnimationFrame(()=>{
    measure();schedule();resizeQueued=false;
    if(view.open)renderViewer();
    if(innerWidth>=1140)setMenu(false);
  });
}
addEventListener('resize',resize);motion.addEventListener('change',resize);
const observer=new ResizeObserver(resize);for(const el of [...screens,designCopy,stage])observer.observe(el);
const animator=new IntersectionObserver(events=>events.forEach(e=>{
  if(e.isIntersecting){e.target.classList.add('seen');animator.unobserve(e.target)}
}),{threshold:.08});
document.documentElement.dataset.motion='';
$$('.reveal').forEach(el=>animator.observe(el));
document.fonts.ready.then(resize);
for(const a of $$('a[href^="#"]:not(.openPolicy)'))a.addEventListener('click',e=>{
  const id=a.getAttribute('href'),el=$(id);if(!el)return;
  e.preventDefault();
  setMenu(false);
  const target=el.getBoundingClientRect().top+scrollY-(el.matches('main > section')?Math.max(0,header.offsetHeight+12-parseFloat(getComputedStyle(stage).getPropertyValue('--space'))):0);
  if(location.hash!==id){try{history.pushState(null,'',id)}catch{location.hash=id}}
  window.scrollTo({top:target,behavior:motion.matches?'instant':'smooth'});
});
measure();frame();
if(arrivalMode){
  const clearArrival=()=>delete document.documentElement.dataset.arrival;
  if(scrollY||motion.matches)clearArrival();

}

// One shared mesh and one drawing context, including the full-window viewer.
const viewport=$('.viewModel');
const bigger=$('#larger'),smaller=$('#smaller'),reset=$('#reset'),auto=$('#spin');
function renderViewer(interactive=false){
  if(!view.open)return;
  view.classList.toggle('closeup',zoom>1.13);
  viewport.style.scale=zoom;
  if(engine){
    const quality=interactive ? (engine.gpu ? .82 : .54) : (engine.gpu ? Math.min(zoom*1.05,1.19) : 1);
    draw([yaw,pitch,-4.5,187,-3,-18,0],quality);
  }
  $('#backup').style.opacity=engine?0:1;
  if(!engineFailed){bigger.disabled=zoom>=1.999;smaller.disabled=zoom<=.701;auto.disabled=reset.disabled=false}
  clearTimeout(angleHold);if(interactive&&!spin)angleHold=setTimeout(()=>renderViewer(),165);
}
function setSpin(flag){
  spin=flag;
  auto.setAttribute('aria-pressed',String(spin));
  auto.title=spin?'Pause rotation':'Auto-rotate';
  $('use',auto).setAttribute('href',spin?'#pause':'#rotate');
  cancelAnimationFrame(spinId);
  if(spin){
    spinAt=performance.now();
    const step=now=>{
      if(!spin||!view.open)return;
      yaw+=Math.min(64,now-spinAt)*.027;spinAt=now;
      renderViewer(true);spinId=requestAnimationFrame(step);
    };
    spinId=requestAnimationFrame(step);
  }
}
function changeZoom(amount,drag=false){zoom=clamp(amount,.7,2);renderViewer(drag)}
bigger.onclick=()=>changeZoom(zoom+.18);
smaller.onclick=()=>changeZoom(zoom-.18);
auto.onclick=()=>{setSpin(!spin);renderViewer()};
reset.onclick=()=>{setSpin(false);yaw=-23;pitch=15;changeZoom(1)};
function bindRotation(zone,full=false){
  const inSpec=zone===specModel;
  const pointers=new Map();
  let separation=0,baseZoom=1;
  const distance=()=>{const [a,b]=[...pointers.values()];return Math.hypot(a.x-b.x,a.y-b.y)};
  zone.addEventListener('pointerdown',e=>{
    if((e.pointerType==='mouse'&&e.button!==0)||(!full&&!inSpec&&p>.06))return;
    if(!engine)startModel();
    if(!full&&pointers.size)return;
    if(full)setSpin(false);
    zone.setPointerCapture(e.pointerId);
    zone.classList.add('dragging');activeDrag=true;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){separation=distance();baseZoom=zoom}
  });
  zone.addEventListener('pointermove',e=>{
    const pos=pointers.get(e.pointerId);if(!pos)return;
    const dx=e.clientX-pos.x,dy=e.clientY-pos.y;
    pos.x=e.clientX;pos.y=e.clientY;
    if(pointers.size===2&&full){changeZoom(baseZoom*distance()/Math.max(1,separation),true);return}
    const rate=240/Math.min(850,zone.clientWidth);
    if(inSpec){
      specYaw-=dx*rate;specPitch=clamp(specPitch+dy*rate,-83,83);
    }else{
      yaw-=dx*rate;pitch=clamp(pitch+dy*rate,-85,85);
    }
    if(!dragRender)dragRender=requestAnimationFrame(()=>{
      dragRender=0;
      if(full)renderViewer(true);else if(inSpec)renderSpec(true);else updateFrame();
    });
  });
  function done(e){
    if(!pointers.delete(e.pointerId)||pointers.size)return;
    cancelAnimationFrame(dragRender);dragRender=0;
    zone.classList.remove('dragging');activeDrag=false;
    if(full)renderViewer();else if(inSpec)renderSpec();else updateFrame(true);
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])zone.addEventListener(name,done);
}
bindRotation(cameraFrames);bindRotation(orbit,true);bindRotation(specModel);
specModel.addEventListener('keydown',e=>{
  const move={ArrowLeft:[14,0],ArrowRight:[-14,0],ArrowUp:[0,10],ArrowDown:[0,-10],Home:[0,0]}[e.key];
  if(!move)return;
  e.preventDefault();
  if(e.key==='Home'){specYaw=-28;specPitch=13}
  else{specYaw+=move[0];specPitch=clamp(specPitch+move[1],-83,83)}
  renderSpec();
});
orbit.addEventListener('wheel',e=>{e.preventDefault();changeZoom(zoom*Math.exp(-e.deltaY*.0015),true)},{passive:false});
view.addEventListener('keydown',e=>{
  const move={ArrowLeft:[12,0],ArrowRight:[-12,0],ArrowUp:[0,9],ArrowDown:[0,-9]}[e.key];
  if(move){e.preventDefault();setSpin(false);yaw+=move[0];pitch=clamp(pitch+move[1],-85,85);renderViewer()}
  if(e.key==='+'||e.key==='=')bigger.click();if(e.key==='-')smaller.click();
});
let heroPose;
$$('.view3d').forEach(btn=>btn.onclick=()=>{
  arrived=1;heroPose=[yaw,pitch];zoom=1;
  startModel();
  $('#instructions').textContent=engine?'Drag to rotate':engineFailed?'Studio view':'Loading model…';
  model.style.opacity='';viewport.append(model);
  view.showModal();previousPose='';renderViewer();
});
view.addEventListener('close',()=>{
  setSpin(false);[yaw,pitch]=heroPose;zoom=1;
  (showingSpecs?specModel:cameraFrames).append(model);previousPose='';measure();updateFrame();schedule();
});
$$('dialog').forEach(dialog=>{
  $$('.close',dialog).forEach(btn=>btn.onclick=()=>dialog.close());
  dialog.addEventListener('click',e=>{
    if(e.target===dialog&&dialog.classList.contains('sheet')){
      const b=dialog.getBoundingClientRect();
      if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();
    }
  });
});

// The iris projection sits behind the reflection on the front glass.
const iris=$('#iris'),ctx=iris.getContext('2d'),slider=$('#stop'),levels=[1.8,2.8,4,5.6,8,11,16,22];
let opening=1,irisRAF;
function aperture(radius) {
  ctx.clearRect(0,0,840,840);
  if(radius>.999)return;
  ctx.save();ctx.translate(420,420);ctx.rotate(radius*.5);
  ctx.beginPath();ctx.arc(0,0,418,0,Math.PI*2);
  const r=397*radius;
  for(let i=0;i<9;i++){
    const a=2*Math.PI*i/9;
    ctx[i?'lineTo':'moveTo'](r*Math.cos(a),r*Math.sin(a));
  }
  ctx.closePath();ctx.clip('evenodd');
  ctx.globalAlpha=Math.min(1,(1-radius)*3)*.83;
  ctx.fillStyle='#15191e';ctx.fillRect(-420,-420,840,840);
  for(let i=0;i<9;i++){
    const ang=Math.PI*2/9;
    const g=ctx.createLinearGradient(0,-440,80,r*.85);
    g.addColorStop(0,'#272b32');g.addColorStop(.7,'#3b424b');g.addColorStop(1,'#171a20');
    ctx.fillStyle=g;ctx.strokeStyle='#0b0e13';ctx.lineWidth=3;
    ctx.beginPath();ctx.moveTo(r,0);ctx.quadraticCurveTo(r+60,-245,r*.65+130,-535);
    ctx.lineTo(650,-475);ctx.lineTo(530,-70);ctx.quadraticCurveTo(130+r*.9,-102,r*Math.cos(ang),r*Math.sin(ang));
    ctx.closePath();ctx.fill();
    ctx.beginPath();ctx.moveTo(r,0);ctx.quadraticCurveTo(r+60,-245,r*.65+130,-535);ctx.stroke();ctx.rotate(ang)
  }
  ctx.restore();
}
const depthPhoto=$('.depthPhoto'),sceneImage=$('#scenery'),plate=$('#backgroundPlate');
// The outline uses native photo coordinates, translated from the 840 × 735
// region containing the hiker. A single matte is shared by all eight stops.
const hiker=new Path2D([
  'M68 742 C76 668 118 508 152 465 C166 446 223 421 254 408',
  'L251 401 Q255 379 265 356 Q265 332 286 325',
  'Q308 308 343 293 L339 273 Q324 279 319 253',
  'Q313 249 314 230 L314 197 Q314 181 319 164',
  'C320 106 358 63 414 57 Q422 56 430 58',
  'C481 66 515 101 518 160 Q524 176 524 195',
  'L524 236 Q524 245 518 253 Q512 278 499 273',
  'L496 291 Q544 308 566 325 Q584 325 601 334',
  'Q605 349 598 380 Q605 398 598 408',
  'C648 430 684 447 700 465 C731 514 778 647 789 742 Z'
].join(' '));
function paintDepth(){
  const w=sceneImage.naturalWidth,h=sceneImage.naturalHeight;
  if(!w||!h)return;
  const front=$('#subject'),back=document.createElement('canvas');
  front.width=back.width=w;front.height=back.height=h;
  const f=front.getContext('2d'),b=back.getContext('2d');
  f.setTransform(w/1536,0,0,h/1024,373*w/1536,289*h/1024);
  f.lineJoin='round';
  f.fill(hiker);f.lineWidth=4;f.stroke(hiker);
  const outline=f.getImageData(0,0,w,h).data;
  b.drawImage(sceneImage,0,0);
  // Only the geometric mask is read. The photograph can also be a local file.
  b.setTransform(-1,0,0,1,w,0);
  // Reflect the actual shoreline at each edge, so a wide blur cannot
  // sample the burgundy jacket or a bright fragment from another height.
  for(let y=Math.floor(h*.33);y<h;y++){
    const start=y*w,end=start+w;
    let l=start+Math.floor(w*.27),r=start+Math.ceil(w*.78);
    while(l<=r&&!outline[l*4+3])l++;
    if(l>r)continue;
    while(r>l&&!outline[r*4+3])r--;
    const left=l-start,right=r-start+1,mid=(left+right)>>1;
    const lw=mid-left,rw=right-mid;
    if(lw)b.drawImage(sceneImage,left-lw,y,lw,1,w-mid,y,lw,1);
    if(rw)b.drawImage(sceneImage,right,y,rw,1,w-right,y,rw,1);
  }
  const padx=Math.ceil(w*.066),pady=Math.ceil(h*.099);
  plate.width=w+2*padx;plate.height=h+2*pady;
  plate.style.width=(100*plate.width/w)+'%';plate.style.height=(100*plate.height/h)+'%';
  plate.style.left=(-100*padx/w)+'%';plate.style.top=(-100*pady/h)+'%';
  const c=plate.getContext('2d');
  c.translate(padx,pady);
  for(const x of [-1,0,1])for(const y of [-1,0,1]){
    c.save();c.translate(x===1?w*2:0,y===1?h*2:0);c.scale(x?-1:1,y?-1:1);
    c.drawImage(back,0,0);c.restore();
  }
  // Trim the rim and feather only the outer three source pixels. The
  // subject stays sharp and fully opaque throughout the aperture change.
  f.clearRect(-373,-289,1536,1024);f.fill(hiker);
  f.globalCompositeOperation='destination-out';
  for(const [width,alpha] of [[8,.06],[6,.25],[4,.55],[2.5,.88],[1,1]]){
    f.lineWidth=width;f.globalAlpha=alpha;f.stroke(hiker);
  }
  f.resetTransform();f.globalAlpha=1;f.globalCompositeOperation='source-in';
  f.drawImage(sceneImage,0,0);depthPhoto.classList.add('loaded');
}
if(sceneImage.complete)paintDepth();else sceneImage.addEventListener('load',paintDepth,{once:true});
const blurLevels=[.018,.0125,.0084,.0057,.0035,.002,.00085,0];
function showFocus(){
  const i=+slider.value;
  depthPhoto.style.setProperty('--blur',Math.round(blurLevels[i]*depthPhoto.clientWidth*100)/100+'px');
}
new ResizeObserver(showFocus).observe(depthPhoto);
slider.oninput=()=>{
  const index=+slider.value,f=levels[index],goal=1.8/f,from=opening,start=performance.now();
  showFocus();
  // Only the background is softened. The foreground never crossfades.
  const desc=index<2?['Soft background','the hiker stands out against a soft background']:index<4?['More context','the shoreline begins to emerge behind the hiker']:index<6?['Deeper focus','the trees and buildings on the far shore come into view']:['Deep focus','both the jacket and the distant rooftops show fine detail'];
  $('#focusResult').textContent=desc[0];
  $('#focusCopy').textContent='At f/'+f+', '+desc[1]+'.';
  slider.style.setProperty('--pos',(index/7*100)+'%');
  slider.setAttribute('aria-valuetext','f/'+f);$('#fnumber').textContent='f/'+f;
  cancelAnimationFrame(irisRAF);
  const change=t=>{
    const time=motion.matches?1:clamp((t-start)/320);
    opening=mix(from,goal,smooth(time));aperture(opening);
    if(time<1)irisRAF=requestAnimationFrame(change);
  };
  irisRAF=requestAnimationFrame(change);
};
slider.oninput();
// All four formats are windows on the same exposure. Keep the crop in source
// coordinates so the preview, the guide and the output sizes always agree.
const cropSlot=$('#cropSource'), cropBox=$('#cropViewport'), cropHost=$('.cropStage');
const formats=$$('#cropFormats button'), cropDialog=$('#cropDialog'), comparison=$$('.compare button');
const printArea=$('.printArea'), printPhoto=$('.printPhoto'), printImage=$('.printPhoto img');
const ratios=[1.5,1,.8,9/16],initialWidths=[.50,.414,.346,.265];
const stackedCrop=matchMedia('(max-width:1139px)');
let framing=0,focusX=.68,focusY=.548,cropWidth=initialWidths[0],adjust=null,original=false;
let limits=null,rect=null,cropMotion=0;
function layoutCrop(){
  const b=cropSlot.getBoundingClientRect(),h=cropHost.getBoundingClientRect();
  if(b.width<1||b.height<1)return;
  const small=stackedCrop.matches;
  const otherSide=$('.cropIntro').getBoundingClientRect().right;
  const startX=small?h.left+15:Math.max(b.left+b.width*.402,otherSide+26);
  limits={
    x0:Math.max(0,(startX-b.left)/b.width),
    y0:Math.max(0,(h.top+(small?15:header.offsetHeight+16)-b.top)/b.height),
    x1:Math.min(.983,(h.right-(small?22:27)-b.left)/b.width),
    y1:Math.min(.983,(h.bottom-(small?22:28)-b.top)/b.height),
    w:b.width,h:b.height
  };
  paintCrop(false);
  if(cropDialog.open)showPrint();
}
function paintCrop(animate){
  if(!limits)return;
  cancelAnimationFrame(cropMotion);
  cropBox.classList.toggle('instant',!animate);
  const k=1.5/ratios[framing], {x0,x1,y0,y1}=limits;
  const width=clamp(cropWidth,.12,Math.max(.12,Math.min(x1-x0,(y1-y0)/k))),height=k*width;
  const x=clamp(focusX-width*.5,x0,x1-width),y=clamp(focusY-height*.5,y0,y1-height);
  rect={x,y,width,height};
  const style=cropBox.style;
  style.left=x*100+'%';style.top=y*100+'%';style.width=width*100+'%';style.height=height*100+'%';
  const stats=cropStats(rect);
  $('#remaining').textContent=stats.mp;
  $('#dimensions').textContent=stats.px;
  cropBox.setAttribute('aria-description',stats.mp+', '+stats.px);
  if(!animate)cropMotion=requestAnimationFrame(()=>cropBox.classList.remove('instant'));
}
function cropStats(region){
  const w=Math.round(region.width*8192);
  const h=region.width===1?5464:Math.round(w/ratios[framing]);
  const dimensions=w+' × '+h+' px';
  const cm=Math.round(w*2.54/300)+' × '+Math.round(h*2.54/300)+' cm';
  return {mp:region.width===1?'45 MP':(w*h/1e6).toFixed(1)+' MP',px:dimensions,cm};
}
function selectFormat(i){
  framing=i;cropWidth=initialWidths[i];
  formats.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
  paintCrop(true);
}
formats.forEach((b,i)=>b.onclick=()=>selectFormat(i));
new ResizeObserver(layoutCrop).observe(cropHost);
stackedCrop.addEventListener('change',layoutCrop);
layoutCrop();
cropBox.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||!rect)return;
  const sizing=!!e.target.closest('.resizeGrip');
  // Use the unrounded coordinates. The displayed border is snapped to CSS pixels.
  adjust={id:e.pointerId,sizing,box:rect,px:e.clientX,py:e.clientY};
  cropBox.classList.add('grabbed');cropBox.classList.toggle('resizing',sizing);
  cropBox.setPointerCapture(e.pointerId);
};
cropBox.onpointermove=e=>{
  if(!adjust||adjust.id!==e.pointerId)return;
  const {box,sizing,px,py}=adjust,{w,h,x0,x1,y0,y1}=limits;
  const dx=(e.clientX-px)/w,dy=(e.clientY-py)/h;
  if(sizing){
    const k=1.5/ratios[framing],dw=Math.abs(dx)>Math.abs(dy/k)?dx:dy/k;
    const min=Math.min(.148,Math.max(.12,80/w));
    cropWidth=clamp(box.width+dw,min,Math.min(x1-box.x,(y1-box.y)/k));
    focusX=box.x+cropWidth/2;focusY=box.y+cropWidth*k/2;
  }else{
    cropWidth=box.width;
    focusX=clamp(box.x+dx,x0,x1-box.width)+box.width/2;
    focusY=clamp(box.y+dy,y0,y1-box.height)+box.height/2;
  }
  paintCrop(false);
};
function releaseCrop(){
  adjust=null;cropBox.classList.remove('grabbed','resizing');
}
cropBox.onlostpointercapture=releaseCrop;
cropBox.onpointercancel=releaseCrop;
cropBox.onkeydown=e=>{
  if(!rect)return;
  const delta=e.shiftKey ? .04 : .012;
  const offset={ArrowLeft:[-delta,0],ArrowRight:[delta,0],ArrowUp:[0,-delta],ArrowDown:[0,delta]}[e.key];
  if(offset){
    focusX=rect.x+rect.width/2+offset[0];focusY=rect.y+rect.height/2+offset[1];
  }else if(['=','+','-','_'].includes(e.key)){
    cropWidth=rect.width*(e.key==='-'||e.key==='_' ? .92 : 1.08);
  }else if(e.key==='Home'){focusX=.68;focusY=.548;cropWidth=initialWidths[framing]}
  else if(e.key==='Enter'){e.preventDefault();$('#seeCrop').click();return}
  else return;
  e.preventDefault();paintCrop(false);
};
function showPrint(){
  const area=original?{x:0,y:0,width:1,height:1}:rect;
  const ratio=1.5*area.width/area.height;
  const w=Math.min(printArea.clientWidth,printArea.clientHeight*ratio);
  printPhoto.style.width=w+'px';printPhoto.style.height=w/ratio+'px';
  printImage.style.width=(100/area.width)+'%';printImage.style.height=(100/area.height)+'%';
  printImage.style.left=(-100*area.x/area.width)+'%';printImage.style.top=(-100*area.y/area.height)+'%';
  const stats=cropStats(area);
  $('#printSize').textContent=[stats.mp,stats.px,stats.cm+' at 300 ppi'].join('   ·   ');
  comparison.forEach((b,i)=>b.setAttribute('aria-pressed',String(original===(i===0))));
}
$('#seeCrop').onclick=()=>{
  original=false;printImage.src=$('#powder').src;
  cropDialog.showModal();showPrint();
};
comparison.forEach((b,i)=>b.onclick=()=>{
  if(original===(i===0))return;
  original=i===0;showPrint();
  if(!motion.matches)printPhoto.animate([{opacity:.6},{opacity:1}],{duration:220});
});
new ResizeObserver(()=>{if(cropDialog.open)showPrint()}).observe(printArea);

// Each photograph is a blade of a shutter. Keep the chosen exposure
// open until the visitor chooses another one, including on a touch screen.
const shutters=$('.shutters'),blades=$$('.blade'),panels=$$('.openShot',shutters);
const note=$('.exposureNote'),clip=$('.film video'),play=$('.playFilm'),lightMedia=$('.lightImage');
const filmIndex=blades.indexOf(clip.closest('.blade')),strip=$('.thumbs');
const thumbnails=panels.map((panel,i)=>{
  const button=document.createElement('button'),thumb=new Image();
  const isFilm=i===filmIndex;
  button.type='button';
  button.setAttribute('aria-label',$('.bladeLabel',panel).textContent);
  button.setAttribute('aria-controls','shutters exposureNote');
  thumb.loading='lazy';thumb.alt='';
  thumb.src=isFilm?clip.poster:$('img',panel).src;
  button.append(thumb);
  if(isFilm){
    const symbol=$('svg',play).cloneNode(true);
    symbol.setAttribute('aria-hidden','true');button.append(symbol);
  }
  button.onclick=()=>{if(i!==selected)chooseShot(i)};
  strip.append(button);
  return button;
});
let selected=0,filmVisible=false,pausedByUser=false;
function videoStatus(){
  const name=clip.paused?'Play film':'Pause film';
  play.setAttribute('aria-label',name);play.title=name;
  $('use',play).setAttribute('href',clip.paused?'#play':'#pause');
}
function playMovie(){clip.play().catch(videoStatus)}
play.onclick=()=>{pausedByUser=!clip.paused;if(clip.paused)playMovie();else clip.pause()};
clip.onplay=clip.onpause=videoStatus;
function manageFilm(){
  const watching=lightbox.open?lightMedia.contains(clip):filmVisible&&selected===filmIndex;
  if(!watching||document.hidden||request.open||policy.open)clip.pause();
  else if(!motion.matches&&!pausedByUser)playMovie();
}
new IntersectionObserver(([entry])=>{
  filmVisible=entry.isIntersecting;manageFilm();
},{threshold:.12}).observe(shutters);
document.addEventListener('visibilitychange',manageFilm);
motion.addEventListener('change',()=>{if(motion.matches)clip.pause();else manageFilm()});
function describe(i,animate=true){
  const cap=$('figcaption',blades[i]);
  const topic=document.createElement('strong');
  topic.textContent=$('.bladeLabel',blades[i]).textContent;
  note.replaceChildren(topic,$('p',cap).cloneNode(true),$('span',cap).cloneNode(true));
  if(animate&&!motion.matches)note.animate([{opacity:0,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:410,easing:'ease-out'});
}
function chooseShot(i){
  selected=i;
  blades.forEach((el,k)=>{
    const active=k===i;
    el.classList.toggle('selected',active);
    thumbnails[k].setAttribute('aria-pressed',String(active));
    const label=$('.bladeLabel',el).textContent;
    panels[k].setAttribute('aria-expanded',String(active));
    panels[k].setAttribute('aria-label',active?'Enlarge '+label.toLowerCase():label);
  });
  play.hidden=i!==filmIndex;
  describe(i,shutters.classList.contains('unfold'));manageFilm();
}
function enlarge(i){
  const cap=$('figcaption',blades[i]);
  const label=$('.bladeLabel',blades[i]).textContent;
  const subject=document.createElement('strong');subject.textContent=label;
  $('#lightInfo').replaceChildren(subject,$('span',cap).cloneNode(true));
  if(i===filmIndex){lightMedia.append(clip,play)}
  else{
    const img=$('img',blades[i]).cloneNode(true);img.loading='eager';
    lightMedia.replaceChildren(img);
  }
  lightbox.setAttribute('aria-label',label);lightbox.showModal();manageFilm();
}
panels.forEach((button,i)=>{
  button.onclick=()=>i===selected?enlarge(i):chooseShot(i);
  if(i===filmIndex){
    const icon=$('.bladeIcon',button),symbol=$('svg',play).cloneNode(true);
    symbol.classList.add('previewPlay');icon.append(symbol);
  }
});
for(const buttons of [panels,thumbnails]){
  buttons.forEach((button,i)=>{
    button.onkeydown=e=>{
      const n=buttons.length,step=buttons===thumbnails?3:1;
      const next={ArrowRight:(i+1)%n,ArrowLeft:(i+n-1)%n,ArrowDown:(i+step)%n,ArrowUp:(i+n-step)%n,Home:0,End:n-1}[e.key];
      if(next===undefined)return;
      e.preventDefault();chooseShot(next);buttons[next].focus({preventScroll:true});
    };
  });
}
lightbox.addEventListener('close',()=>{
  if(lightMedia.contains(clip)){
    panels[filmIndex].prepend(clip);panels[filmIndex].after(play);
  }
  lightMedia.replaceChildren();manageFilm();
});
chooseShot(0);
const shutterReveal=new IntersectionObserver(entries=>{
  if(!entries.some(e=>e.isIntersecting))return;
  shutters.classList.add('unfold');shutterReveal.disconnect();
},{threshold:.11});
shutterReveal.observe(shutters);

// Keep the native disclosure semantics. Reverse from the current height
// if the user taps twice while a panel is still in motion.
$$('.data details').forEach(panel=>{
  const heading=$('summary',panel),body=heading.nextElementSibling;
  let open=panel.open,animation=null;
  heading.onclick=e=>{
    e.preventDefault();
    const start=panel.offsetHeight;
    if(animation)animation.cancel();
    open=!open;
    panel.open=true;
    panel.classList.toggle('closing',!open);
    const target=open?panel.offsetHeight:heading.offsetHeight+1+parseFloat(getComputedStyle(panel).borderBottomWidth);
    const finish=()=>{
      panel.open=open;panel.classList.remove('closing');body.style.opacity='';
      animation=null;
    };
    if(motion.matches||!panel.animate){finish();return}
    animation=panel.animate([{height:start+'px'},{height:target+'px'}],
      {duration:open?490:385,easing:'cubic-bezier(.22,.68,.23,1)'});
    if(open)body.animate([{opacity:.04},{opacity:1}],{duration:360,easing:'ease-out'});
    body.style.opacity=open?'1':'0';
    animation.onfinish=finish;
  };
});

// The order stays in this dialog, including the confirmation.
const money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
let quantity=1;
const price=2499,form=$('#orderForm'),phone=form.elements.phone;
function showQuantity(n){
  quantity=clamp(n,1,3);
  for(const b of $$('[data-step]'))b.disabled=quantity+(+b.dataset.step)<1||quantity+(+b.dataset.step)>3;
  for(const out of $$('.count'))out.value=quantity;
  for(const out of $$('.total'))out.value=money.format(quantity*price);
}
$$('[data-step]').forEach(b=>b.onclick=()=>showQuantity(quantity+(+b.dataset.step)));
showQuantity(1);
$$('.openPolicy').forEach(a=>a.onclick=e=>{
  e.preventDefault();policy.showModal();policy.scrollTop=0;manageFilm();
});
$('#checkout').onclick=()=>{
  setMenu(false);showQuantity(1);
  request.setAttribute('aria-labelledby','requestTitle');
  form.reset();phone.setCustomValidity('');$('#requestBody').hidden=false;$('#thanks').hidden=true;
  request.showModal();$('#requestBody').scrollTop=0;manageFilm();
};
phone.oninput=()=>{phone.setCustomValidity('')};
form.addEventListener('submit',e=>{
  e.preventDefault();
  const value=phone.value.trim(),digits=value.replace(/\D/g,'');
  if(!/^\+?[0-9() .-]+$/.test(value)||digits.length<7||digits.length>15){
    phone.setCustomValidity('Enter a phone number with 7 to 15 digits.');phone.reportValidity();return;
  }
  $('#summaryText').textContent=quantity+' × NOXEL X1 · '+colors[finish][0]+' · 35 mm kit';
  $('#summaryTotal').textContent='Total '+money.format(price*quantity);
  form.reset();$('#requestBody').hidden=true;$('#thanks').hidden=false;
  request.setAttribute('aria-labelledby','summaryTitle');request.scrollTop=0;
  $('#thanks button').focus();
});
request.addEventListener('close',()=>{form.reset();manageFilm()});
policy.addEventListener('close',manageFilm);
})();
