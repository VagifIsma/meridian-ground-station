import * as T from './vendor/three.js'

const V = (x,y,z)=>new T.Vector3(x,y,z)
const position = r=>V(r[2]/1000,r[4]/1000,-r[3]/1000)
const up=V(0,1,0)
function backdrop(){
 const c=document.createElement('canvas')
 c.width=2048;c.height=1100
 const g=c.getContext('2d')
 let seed=905
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 function gradient(y,end,colors){
  const grad=g.createLinearGradient(0,y,0,end)
  colors.forEach(([n,color])=>grad.addColorStop(n,color))
  return grad
 }
 g.fillStyle=gradient(0,1100,[[0,'#03081b'],[.46,'#102b52'],[.68,'#3b86bf'],[.76,'#ffb888'],[1,'#0f233e']])
 g.fillRect(0,0,2048,1100)
 for(let i=0;i<950;i++){
  const y=rand()*720
  g.fillStyle='rgba(194,228,255,'+rand()*(1-y/730)+')'
  g.beginPath();g.arc(rand()*2048,y,rand()*2.2,0,Math.PI*2);g.fill()
 }
 const light=g.createRadialGradient(1700,710,0,1700,710,480)
 light.addColorStop(0,'#ffe7b0');light.addColorStop(.24,'#ffae778c');light.addColorStop(1,'#ff906000')
 g.fillStyle=light;g.fillRect(0,0,2048,1100)
 g.translate(1024,866);g.rotate(-0.115)
 const horizon=x=>x*x/11000-120
 for(let j=0;j<4;j++){
  g.beginPath()
  for(let x=-1200;x<=1200;x+=3)g.lineTo(x,horizon(x)+j*36+(j?12*Math.sin(x/90)+rand()*12:0))
  g.lineTo(1200,700);g.lineTo(-1200,700);g.closePath()
  g.fillStyle=['#a6d9fc','#699abf','#386c99','#20476f'][j]
  g.shadowColor='#7ee1ff';g.shadowBlur=j?0:30;g.fill()
 }
 g.shadowBlur=0
 for(let i=0;i<6200;i++){
  const x=rand()*2300-1150,y=horizon(x)+45+rand()*450
  g.fillStyle='rgba(211,240,255,'+rand()*.28+')'
  g.beginPath();g.ellipse(x,y,rand()*88,rand()*6,0,0,Math.PI*2);g.fill()
 }
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace
 return tex
}

function vehicle(){
 const group=new T.Group()
 function part(geometry,color,y){
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color,roughness:.43,metalness:.28,side:T.DoubleSide}))
  mesh.position.y=y;group.add(mesh);return mesh
 }
 const cylinder=(a,b,h,y,c)=>part(new T.CylinderGeometry(a,b,h,48),c,y)
 const white=0xeaf0f6,blue=0x142942,accent=0x17c9bf
 cylinder(.33,.33,3.8,0,white)
 cylinder(.33,.36,.33,-1.92,blue)
 cylinder(.17,.28,.34,-2.16,0x596573)
 const profile=[]
 for(let i=0;i<=24;i++)profile.push(new T.Vector2(.33*(1-(i/24)**1.85),1.9+i/24*1.22))
 part(new T.LatheGeometry(profile,48),white,0)
 for(const [y,h,color] of [[1.82,.15,blue],[1.68,.09,accent],[.94,.04,blue],[-1.42,.25,blue],[-1.14,.12,accent]])cylinder(.334,.334,h,y,color)
 for(let i=0;i<4;i++){
  const shape=new T.Shape()
  shape.moveTo(.27,-.67);shape.lineTo(.79,-1.75);shape.lineTo(.79,-2.09);shape.lineTo(.27,-1.94);shape.closePath()
  const fin=part(new T.ExtrudeGeometry(shape,{depth:.045,bevelEnabled:false}),i%2?accent:blue,0)
  fin.rotation.y=i*Math.PI/2+.24
  const tube=cylinder(.022,.022,2.4,-.3,0x92adbc)
  tube.position.x=.33*Math.cos(i*Math.PI/2);tube.position.z=.33*Math.sin(i*Math.PI/2)
 }
 const plume=new T.Group();group.add(plume)
 for(const [radius,height,color,opacity] of [[.25,2.5,0x3fc6ff,.34],[.17,1.7,0xb5faff,.86],[.1,1.1,0xffffff,1]]){
  const cone=new T.Mesh(new T.ConeGeometry(radius,height,24),new T.MeshBasicMaterial({color,transparent:true,opacity,blending:T.AdditiveBlending,depthWrite:false}))
  cone.rotation.x=Math.PI;cone.position.y=-height/2;plume.add(cone)
 }
 plume.position.y=-2.32
 return {group,plume}
}

function spacecraft(){
 const sat=new T.Group()
 function panel(w,h,depth,x,y,z,color){
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,depth),new T.MeshStandardMaterial({color,metalness:.3,roughness:.43}))
  mesh.position.set(x,y,z);sat.add(mesh)
 }
 panel(1.38,1.56,1.35,0,0,0,0xdb9940)
 panel(1.46,.21,1.42,0,.76,0,0xc3d3de)
 panel(1.46,.21,1.42,0,-.76,0,0xc3d3de)
 panel(3,.13,.14,0,0,0,0x899eb4)
 for(const sign of [-1,1]){
  panel(3.12,1.64,.1,sign*2.57,0,0,0x9caec9)
  for(let i=0;i<8;i++)for(let j=0;j<4;j++)
   panel(.357,.374,.134,sign*(1.24+.38*i),-.585+.39*j,0,(i+j)%3===0?0x2858aa:0x183670)
 }
 for(const [r,h,z,c] of [[.49,.22,.73,0x212939],[.38,.26,.83,0x8096a6],[.3,.27,.87,0x124367]]){
  const lens=new T.Mesh(new T.CylinderGeometry(r,r,h,32),new T.MeshStandardMaterial({color:c}))
  lens.rotation.x=Math.PI/2;lens.position.z=z;sat.add(lens)
 }
 for(const sign of [-1,1])panel(.038,1,.038,.51*sign,1.28,0,0xf5c380)
 return sat
}

export function initScene(host){
 const renderer=new T.WebGLRenderer({antialias:true})
 renderer.setPixelRatio(Math.min(1.6,devicePixelRatio))
 host.append(renderer.domElement)
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(42,1,.05,1500)
 const sky=backdrop(), {group,plume}=vehicle()
 const sat=spacecraft();scene.add(sat)
 const sun=new T.DirectionalLight(0xffebda,3.5)
 sun.position.set(6,7,5)
 scene.add(group,sun,new T.HemisphereLight(0xedf8ff,0x6291d9,2.1))
 const terrain=new T.Group();scene.add(terrain)
 const plane=new T.PlaneGeometry(125,96,110,85)
 plane.rotateX(-Math.PI/2)
 const pos=plane.attributes.position
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),z=pos.getZ(i)
  pos.setY(i,-.18-Math.abs(Math.sin(x*.13)+Math.cos(z*.27)+.4*Math.cos(x*z*.013))*1.6)
 }
 plane.computeVertexNormals()
 terrain.add(new T.Mesh(plane,new T.MeshStandardMaterial({color:0x142b43,flatShading:true})))
 const grid=new T.GridHelper(100,20,0x3a6587,0x28455d)
 terrain.add(grid)
 const trail=new T.Line(new T.BufferGeometry(),new T.LineBasicMaterial({color:0x5fffe1}))
 const drop=new T.Line(new T.BufferGeometry(),new T.LineDashedMaterial({color:0x9cbde2,dashSize:.45,gapSize:.45}))
 terrain.add(trail,drop)

 const path=[],bounds=new T.Box3()
 let satellite=false,epoch,seq,wide=false,yaw=.44,pitch=.18,zoom=1,drag,live=false
 let center=V(0,0,0),radius=10,running=false,engine=false
 const aim=new T.Quaternion(),direction=V(0,1,0)
 function resize(){
  camera.aspect=host.clientWidth/host.clientHeight
  camera.updateProjectionMatrix();renderer.setSize(host.clientWidth,host.clientHeight,false)
 }
 new ResizeObserver(resize).observe(host);resize()
 function mode(v){
  wide=v;zoom=1;yaw=v?.34:.44;pitch=v?.33:.18
  document.getElementById('follow').classList.toggle('selected',!v)
  document.getElementById('orbit').classList.toggle('selected',v)
 }
 document.getElementById('follow').onclick=()=>mode(false)
 document.getElementById('orbit').onclick=()=>mode(true)
 const canvas=renderer.domElement
 canvas.onpointerdown=e=>{drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)}
 canvas.onpointermove=e=>{
  if(!drag)return
  yaw-=(e.clientX-drag[0])*.009;pitch=T.MathUtils.clamp(pitch+(e.clientY-drag[1])*.007,wide ? .05 : -1.35,1.35)
  drag=[e.clientX,e.clientY]
 }
 canvas.onlostpointercapture=()=>drag=null
 canvas.onwheel=e=>{e.preventDefault();zoom=T.MathUtils.clamp(zoom*Math.exp(e.deltaY*.001),.55,3)}
 function update(data){
  satellite=data.satellite
  running=data.active!==-1
  live=!data.sim
  if(data.epoch!==epoch){
   epoch=data.epoch;seq=-1;path.length=0;bounds.makeEmpty();bounds.expandByPoint(V(0,0,0))
  }
  for(const s of data.samples){
   if(s[0]<=seq)continue
   const point=position(s),prev=path.at(-1)
   if(prev&&prev.distanceToSquared(point)>1e-10)direction.subVectors(point,prev).normalize()
   else if(!prev)direction.set(0,1,0)
   path.push(point);bounds.expandByPoint(point);seq=s[0]
  }
  if(!path.length){trail.visible=false;drop.visible=false;return}
  trail.visible=true;drop.visible=true
  if(path.length>18000)path.splice(0,path.length-18000)
  const p=path.at(-1)
  engine=data.sim&&data.samples.at(-1)[1]<36
  aim.setFromUnitVectors(up,direction)
  bounds.getCenter(center)
  radius=Math.max(9,bounds.getSize(new T.Vector3()).length()*1.53)

  for(const [obj,points] of [[trail,path],[drop,[p,V(p.x,0,p.z)]]]){
   obj.geometry.dispose();obj.geometry=new T.BufferGeometry().setFromPoints(points)
  }
  drop.computeLineDistances()
 }
 let last=0
 function animate(t){
  requestAnimationFrame(animate)
  if(t-last<32)return
  last=t
  terrain.visible=wide
  group.visible=!satellite&&path.length>0
  sat.visible=satellite&&path.length>0

  const model=satellite?sat:group
  model.position.copy(wide&&path.length?path.at(-1):V(0,0,0))
  model.scale.setScalar(wide?radius*.014:1)
  sat.rotation.set(.16,.18,-.21)

  grid.scale.setScalar(Math.max(1,radius/42))
  terrain.children[0].scale.copy(grid.scale)
  camera.far=Math.max(1500,radius*10)
  camera.updateProjectionMatrix()
  scene.background=wide?new T.Color(0x091426):sky
  group.quaternion.slerp(aim,.18)
  plume.visible=running&&engine&&!live
  plume.scale.y=.8+.1*Math.sin(t*.035)
  const offset=V(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
  const target=wide?center:V(0,0,0)
  camera.position.copy(offset).multiplyScalar((wide?radius:satellite?9.6:10.7)*zoom/Math.min(1,camera.aspect)).add(target)
  camera.lookAt(target)
  renderer.render(scene,camera)
 }
 requestAnimationFrame(animate)
 return update
}
