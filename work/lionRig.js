import * as T from 'three'
const {sin,cos,abs,min,max,atan2,acos,hypot,PI}=Math
const smooth=T.MathUtils.smoothstep,clamp=T.MathUtils.clamp
const TAU=2*PI,V=T.Vector3
const aim=(dy,dz)=>atan2(-dz,-dy)

// Bind space is measured on the Tripo mesh. +Z points from the tail towards the nose.
// The exact same rig is sampled by the GLB exporter and by the running simulation.
export function makeLionRig(){
 const joints=[],indices={},rest=[]
 function bone(name,parent,x,y,z){
  const b=new T.Bone()
  indices[name]=joints.length
  b.name=name;b.userData.index=joints.length
  b.position.set(x,y,z);rest.push(b.position.clone())
  if(parent){b.position.sub(rest[parent.userData.index]);parent.add(b)}
  joints.push(b)
  return b
 }
 const root=bone('Root',null,0,0,0)
 const body=bone('Pelvis',root,0,.276,-.09),chest=bone('Spine',body,0,.31,.004)
 const neck=bone('Neck',chest,0,.345,.129),head=bone('Head',neck,0,.36,.251)
 const jaw=bone('Jaw',head,0,.311,.374)
 const tail1=bone('TailBase',body,0,.34,-.218)
 const tail2=bone('TailMid',tail1,0,.33,-.365)
 const tail3=bone('TailBend',tail2,0,.382,-.466)
 const tail4=bone('TailTip',tail3,0,.518,-.436)
 const legs=[]
 for(let i=0;i<4;i++){
  const front=i<2,side=i%2?1:-1,id=(front?'Fore':'Hind')+(side>0?'L':'R'),parent=front?chest:body
  const up=bone(id+'Upper',parent,side*(front?.125:.116),front?.303:.313,front?.178:-.157)
  const low=bone(id+'Lower',up,side*.14,front?.153:.213,front?.127:-.09)
  const heel=front?null:bone(id+'Hock',low,side*.134,.125,-.228)
  const paw=bone(id+'Paw',heel||low,side*.139,.053,front?.221:-.217)
  const [hip,knee,ankle,sole]=[up,low,heel||paw,paw].map(b=>rest[b.userData.index])
  const a1=aim(knee.y-hip.y,knee.z-hip.z),a2=aim(ankle.y-knee.y,ankle.z-knee.z)
  const l1=hypot(knee.y-hip.y,knee.z-hip.z),l2=hypot(ankle.y-knee.y,ankle.z-knee.z)
  legs.push({front,side,parent,up,low,heel,paw,sole,a1,a2,l1,l2})
 }
 root.updateMatrixWorld(true)
 const inverse=joints.map(b=>b.matrixWorld.clone().invert())
 const tmp=new V(),tmp2=new V(),hipWorld=new V(),mat=new T.Matrix4(),chestMatrix=new T.Matrix4()
 const euler=new T.Euler()
 function applyPose(p){
  const {time:t,phase,walk,roar,wind,leap,flight,impact,hit,rage,fall}=p
  const stride=walk*(1-fall),step=sin(phase),breath=sin(t*PI)
  const shock=sin(PI*smooth(1-impact,0,.62)),twist=sin(t*14)*roar
  const rear=roar*.245+hit*.174, pitch=.16*wind+leap*(flight-.5)*.81+.16*shock-rear+.064*stride*cos(2*phase)
  const bob=.016*stride*(.35-.65*cos(phase*2))+.006*breath
  // Pelvis rolls with the diagonal gait. A low crouch drives into the ballistic jump.
  root.position.set(.007*step*stride,.225*leap,.024*impact-.037*wind-.061*hit)
  root.rotation.set(0,0,.033*step*stride+.064*hit)
  body.position.set(.014*step*stride-.103*fall,.276+bob-.057*wind-.054*shock+.02*rear-.104*fall,-.09-.029*wind-.018*hit)
  body.rotation.set(pitch*.56+.05*fall,.048*step*stride+.055*hit,-1.34*fall+.037*step*stride)
  chest.rotation.set(pitch*.44+.084*fall,-.096*step*stride-.107*hit,.033*twist-.05*step*stride)
  neck.rotation.set(-.26*roar+.177*wind+.093*shock-.078*hit+.12*fall+.055*stride*sin(phase*2+.32),
    .092*sin(PI*t*.5)+.058*twist-.12*hit,.09*hit+.036*step*stride)
  head.rotation.set(-.273*roar+.053*breath+.137*shock-.111*hit+.076*wind+.1*fall-.098*leap,
    .048*sin(t*PI)+.061*twist-.19*hit,.051*twist-.16*hit-.09*fall)
  jaw.rotation.x=.025+.024*breath+.274*roar+.064*stride+.102*leap+.075*hit
  tail1.rotation.set(.078*sin(PI*t)+.145*roar-.236*wind+.132*leap-.25*fall,
   .42*sin(PI*t+.3)+.14*step*stride,.12*cos(PI*t))
  tail2.rotation.set(.24*sin(PI*t-.85)+.25*leap-.26*shock,.34*sin(PI*t-.97),.17*sin(PI*t-.55))
  tail3.rotation.set(.26*sin(PI*t-1.6)+.18*wind-.25*leap,.22*sin(PI*t-1.82),.43*cos(PI*t-.73))
  tail4.rotation.set(.27*sin(PI*t-2.37)-.21*wind,.17*sin(PI*t-2.5),.31*cos(PI*t-1.55))
  // Solve the elbows and stifles analytically. In stance, each foot travels backwards
  // at body speed. In swing, the ankle clears the ground and the toes curl, then plant.
  body.updateMatrix();chest.updateMatrix()
  chestMatrix.multiplyMatrices(body.matrix,chest.matrix)
  for(const leg of legs){
   const {front,side,up,low,heel,paw,sole,a1,a2,l1,l2}=leg
   const frame=front?chestMatrix:body.matrix
   const q=(phase/TAU+(side*(front?1:-1)>0?0:.5)+(front?0:.073))%1
   const k=clamp((q-.57)/.43,0,1), swing=sin(PI*k)**2*stride
   const forward=(q<.57?.5-q/.57:smooth(k,0,1)-.5)*.57*(p.rush?.265:.191)*stride
   const extra=front?(.073*roar+.054*hit+.079*leap):.009*wind+.08*leap
   const reach=front?.141*leap*(1.16-flight)-.074*roar-.038*hit:-.094*leap*(1.12-flight)
   const toeAngle=.34*sin(2*PI*k)*swing+(front?.34:-.25)*leap+.33*roar*(front?1:0)
   const hockAngle=.32*swing-.37*leap+.34*wind+.37*shock
   hipWorld.copy(up.position).applyMatrix4(frame)
   tmp.copy(sole)
   tmp.y+=swing*(front?.064:.051)+extra
   tmp.z+=forward+reach+.026*shock
   if(heel){
    tmp.y+=.072*cos(hockAngle)+.011*sin(hockAngle)
    tmp.z+=.072*sin(hockAngle)-.011*cos(hockAngle)
   }
   tmp.sub(hipWorld)
   mat.copy(frame).invert()
   const d=clamp(hypot(tmp.y,tmp.z),abs(l1-l2)+.0001,l1+l2-.0001)
   tmp2.copy(tmp).transformDirection(mat)
   const dir=aim(tmp2.y,tmp2.z),sign=front?1:-1
   const upper=dir+sign*acos(clamp((d*d+l1*l1-l2*l2)/(2*d*l1),-1,1))
   const bend=-sign*acos(clamp((d*d-l1*l1-l2*l2)/(2*l1*l2),-1,1))
   const upperRot=upper-a1, lowerRot=bend-(a2-a1)
   const parentPitch=euler.setFromRotationMatrix(frame,'XYZ').x
   const pull=front?-.18*roar-.099*hit:0
   up.rotation.set(clamp(upperRot+pull,-1.22,1.22)*(1-fall)+(front?.72:-.80)*fall,0,
    side*(.094*swing+.13*wind+.105*shock+.14*leap+.13*roar)+fall*.08)
   low.rotation.x=clamp(lowerRot,-1.43,1.43)*(1-fall)+(front?-1.21:1.04)*fall
   const ankle=up.rotation.x+low.rotation.x+parentPitch
   if(heel)heel.rotation.x=clamp(hockAngle-ankle,-1.3,1.3)*(1-fall)-.71*fall
   paw.rotation.x=clamp(toeAngle-(heel?hockAngle:ankle),-1.24,1.24)*(1-fall)+.4*fall
  }
  return p
 }
 return {root,joints,indices,rest,inverse,applyPose}
}

export function paintWeights(p,rig){
 const j=rig.indices
 const joints=new Uint16Array(4*p.count),weights=new Float32Array(4*p.count)
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),ax=abs(x),w=[]
  const add=(name,weight)=>{if(weight>1e-6)w.push([j[name],weight])}
  const tail=smooth(-z,.223,.326)*smooth(y,.225,.314)
  const base=(1-tail),fore=z>.004
  const paw=fore?'Fore':'Hind',side=x>0?'L':'R'
  const limb=base*smooth(ax,.022,.079)*(1-smooth(y,fore?.181:.201,fore?.318:.35))*
    (fore?1-smooth(z,.23,.337)*smooth(y,.135,.222):1-smooth(z,-.127,-.024)*smooth(y,.111,.213))
  const s=paw+side
  const foot=1-smooth(y,.029,.089),upper=smooth(y,fore?.107:.155,fore?.215:.257)
  const hock=fore?0:1-smooth(y,.089,.169)
  add(s+'Paw',limb*foot)
  add(s+'Hock',limb*(1-foot)*hock)
  add(s+'Lower',limb*(1-foot)*(1-hock)*(1-upper))
  add(s+'Upper',limb*(1-foot)*(1-hock)*upper)
  const t1=smooth(-z,.30,.404),t2=smooth(y,.341,.435),t3=smooth(y,.478,.571)
  add('TailBase',tail*(1-t1)*(1-t2))
  add('TailMid',tail*t1*(1-t2))
  add('TailBend',tail*t2*(1-t3))
  add('TailTip',tail*t3)
  const torso=base-limb,spine=smooth(z,-.126,.074)
  const n=smooth(z,.039,.249)*smooth(y,.16,.323)
  const head=smooth(z,.14,.302)
  const jaw=smooth(z,.358,.438)*(1-smooth(y,.282,.312))*(1-smooth(ax,.061,.099))
  add('Pelvis',torso*(1-spine)*(1-n))
  add('Spine',torso*spine*(1-n))
  add('Neck',torso*n*(1-head))
  add('Head',torso*n*head*(1-jaw))
  add('Jaw',torso*n*head*jaw)
  w.sort((a,b)=>b[1]-a[1])
  const used=min(4,w.length)
  let sum=0
  for(let n=0;n<used;n++)sum+=w[n][1]
  for(let n=0;n<used;n++){joints[i*4+n]=w[n][0];weights[i*4+n]=w[n][1]/sum}
 }
 return {joints,weights}
}

