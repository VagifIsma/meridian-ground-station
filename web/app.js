import {initScene} from './scene.js'
const $=id=>document.getElementById(id)
const channelNames=['Primary','Backup']
let scene=()=>{},prior,offline=false
function utc(){return new Date().toISOString().slice(11,19)}
function log(text){
 const item=document.createElement('div'),time=document.createElement('time')
 time.textContent=utc();item.append(time,text)
 $('events').prepend(item)
 if($('events').children.length>60)$('events').lastChild.remove()
}
try{scene=initScene($('space'))}catch(error){
 log('WebGL unavailable. Numerical telemetry is still active.')
 $('space').textContent='3D requires WebGL 2'
 console.error(error)
}
for(const [i,name] of channelNames.entries()){
 const row=document.createElement('div')
 row.className='channel'
 row.innerHTML='<i></i><div><strong>'+name+'</strong><small></small><div class="info"></div></div><button hidden></button>'
 row.lastChild.dataset.cmd=name.toLowerCase()
 $('channels').append(row)
}
const charts=[['Altitude',4,'km',1000,'#5de8cb'],['Vertical speed',5,'m/s',1,'#80afff'],['Signal strength',8,'dBm',1,'#ffb877']]
for(const [title] of charts){
 const box=document.createElement('section')
 box.className='chart'
 box.innerHTML='<div class="line"><h2>'+title+'</h2><b></b></div><canvas aria-label="'+title+' over mission time"></canvas>'
 $('charts').append(box)
}
function graph(box,samples,[,key,unit,scale,color]){
 const canvas=box.lastChild,w=canvas.clientWidth,h=canvas.clientHeight
 const ctx=canvas.getContext('2d')
 canvas.width=w*2;canvas.height=h*2;ctx.scale(2,2)
 const values=samples.map(r=>r[key]/scale)
 const label=box.querySelector('b')
 label.textContent=values.at(-1).toFixed(key===4?2:1)+' '+unit;label.style.color=color
 const min=Math.min(...values),max=Math.max(...values),margin=Math.max((max-min)*.09,.1)
 const low=min-margin,high=max+margin
 const start=samples[0][1],end=samples.at(-1)[1]
 const x=t=>46+(w-52)*(t-start)/Math.max(end-start,.1)
 const y=v=>9+(h-39)*(high-v)/(high-low)
 ctx.font='11px Consolas, monospace';ctx.fillStyle='#98adc5'
 for(let i=0;i<4;i++){
  const n=low+(high-low)*i/3
  ctx.strokeStyle='#25364d';ctx.beginPath();ctx.moveTo(46,y(n));ctx.lineTo(w-5,y(n));ctx.stroke()
  ctx.fillText(n.toFixed(Math.abs(n)>99?0:1),0,y(n)+4)
 }
 ctx.fillText(start.toFixed(1)+'s',46,h-8)
 ctx.textAlign='right';ctx.fillText(end.toFixed(1)+'s',w-5,h-8)
 ctx.lineWidth=2;ctx.strokeStyle=color;ctx.beginPath()
 samples.forEach((s,i)=>{
  if(i===0||samples[i-1][0]+1!==s[0])ctx.moveTo(x(s[1]),y(values[i]))
  else ctx.lineTo(x(s[1]),y(values[i]))
 })
 ctx.stroke();ctx.beginPath();ctx.fillStyle=color;ctx.arc(x(end),y(values.at(-1)),3,0,Math.PI*2);ctx.fill()
}
function render(s){
 const r=s.samples.at(-1),active=s.active,connected=active>=0
 $('mode').textContent=s.sim?'SIMULATION':'UDP INPUT'
 $('controls').hidden=!s.sim
 $('missions').hidden=!s.sim
 for(const el of $('missions').children)el.classList.toggle('selected',el.dataset.cmd===(s.satellite?'satellite':'rocket'))
 $('mission').textContent=s.sim?(s.satellite?'Aurora 02':'Kestrel 01'):'External payload'
 $('source').textContent=s.sim?(s.satellite?'SATELLITE PASS':'SUBORBITAL FLIGHT'):'LOCAL RECEIVER'
 for(const el of document.querySelectorAll('#controls .group [data-cmd]'))el.classList.toggle('selected',+el.dataset.cmd===s.speed)
 if(s.epoch!==prior?.epoch)log(s.sim?'Simulation started · two local UDP streams':'Listening on UDP 46101 and 46102')
 if(active!==prior?.active)log(connected?channelNames[active]+' selected':'No fresh packets · display frozen')
 $('signal').textContent=connected?channelNames[active].toUpperCase()+' ACTIVE':'NO LINK'
 $('signal').className=connected?'':'bad'
 $('warning').hidden=connected
 $('warning').textContent=r?'SIGNAL LOST · LAST KNOWN VALUES':'WAITING FOR UDP PACKETS'
 s.links.forEach((l,i)=>{
  const row=$('channels').children[i],button=row.lastChild
  row.firstChild.className=l.up?'up':''
  row.querySelector('small').textContent=l.muted?'MUTED':l.up?(active===i?'ACTIVE':'STANDBY'):'OFFLINE'
  row.querySelector('.info').textContent=(l.up?l.rssi.toFixed(0)+' dBm · ':'' )+l.count+' rx · '+(l.age<0?'—':l.age+' ms')
  button.hidden=!s.sim;button.textContent=l.muted?'Restore':'Drop'
  button.setAttribute('aria-label',button.textContent+' '+channelNames[i])
  if(prior&&prior.links[i].up!==l.up)log(channelNames[i]+(l.up?' signal restored':' timed out'))
 })
 $('switches').textContent=s.switches+' switches'
 $('missing').textContent=s.missed+' skipped'
 $('rejected').textContent=s.links.reduce((a,b)=>a+b.invalid,0)+' rejected'
 if(r){
  const [,t,east,north,alt,v,bat,temp]=r
   const tenths=Math.round(t*10)
  $('clock').textContent='T+ '+String(Math.floor(tenths/600)).padStart(2,'0')+':'+((tenths%600)/10).toFixed(1).padStart(4,'0')
  $('alt').textContent=(alt/1000).toFixed(2)
  $('vel').textContent=v.toFixed(1)
  $('bat').textContent=bat.toFixed(1)
  $('temp').textContent=temp.toFixed(1)
  $('pos').textContent='E '+(east/1000).toFixed(2)+' km   /   N '+(north/1000).toFixed(2)+' km'
  $('phase').textContent=s.satellite&&!s.sim?'SATELLITE':s.satellite?(t<90?'APPROACH':t<100?'OVERHEAD':'DEPARTURE'):s.sim?(t>=180?'LANDED':t<36?'POWERED ASCENT':t<89?'COAST':t<91?'APOGEE':'DESCENT'):(v>1?'ASCENT':v< -1?'DESCENT':'LEVEL')
  charts.forEach((c,i)=>graph($('charts').children[i],s.samples.slice(-300),c))
 }
 scene(s)
 prior=s
}
async function poll(){
 try{
  const res=await fetch(!prior||offline?'/history':'/api',{signal:AbortSignal.timeout(2200)})
  if(!res.ok)throw Error('Station unavailable')
  const s=await res.json()
  if(offline)log('Station reconnected')
  offline=false;render(s)
 }catch(e){
  if(!offline){log('Console disconnected');console.error(e)}
  offline=true;$('warning').hidden=false;$('warning').textContent='STATION OFFLINE · DATA STALE'
  $('signal').textContent='OFFLINE';$('signal').className='bad'
 }
 setTimeout(poll,190)
}
document.addEventListener('click',async e=>{
 const cmd=e.target.dataset.cmd
 if(!cmd||!prior?.sim)return
 try{
  const res=await fetch('/sim/'+cmd,{method:'POST',headers:{'X-Meridian':'console'}})
  if(!res.ok)throw Error()
 }catch{log('Simulator command unavailable')}
})
setInterval(()=>$('utc').textContent=utc()+' UTC',500)
poll()
