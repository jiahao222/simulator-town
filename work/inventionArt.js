// A single continuous contour turns inward at the lip. No stored image is
// needed to draw a new design, and the profile always remains hollow.
export function buildInvention({Parts,g,mat},d,full,mode,stage=8){
 const palette={
  wood:['#986442','#513322','#cc9561',mat.M_WOOD],
  bark:['#c3a079','#704331','#e4c69d',mat.M_PAINT],
  reed:['#b09155','#645132','#dcc590',mat.M_STRAW],
  hide:['#89543a','#492f23','#c89162',mat.M_LEATHER]
 }
 if(d.parts){
  const m=new Parts(),pi=Math.PI
  const count=Math.ceil(d.parts.length*stage/8)
  for(const [form,material,slot] of d.parts.slice(0,count)){
   const [base,deep,light,surface]=palette[material],h=1+slot*2.65
   const box=(x,y,z,w,l,b,r=0,tint=base)=>m.mat(surface).put(g.rect,tint,x,y,z,w,l,b,0,0,r)
   if(form==='shaft'){
    const w=material==='wood'?.78:.62
    m.mat(surface).rings(base,[[0,w,w,0,deep],[1,w+.04,w+.04,0,light],[14,w*.89,w*.89,0,base],[16,.32,.32,0,light]],full?10:6,.035,pi,0,surface,3)
   }else if(form==='tooth'){
    for(const s of [-1,1]){
     box(1.72*s,h+.18,0,3.8,.68,.72,s*.18)
     box(3.55*s,h+1.08,0,.52,1.65,.57,.2*s,light)
    }
   }else if(form==='blade'){
    for(let j=0;j<5;j++)box(1.62,h-.96+j*.48,0,5.7-Math.abs(j-2)*.65,.56,.66,.06,j===0?light:base)
   }else if(form==='loop'){
    for(let i=0;i<16;i++){
     const r=pi*i/8
     box(2.25+2.25*Math.cos(r),h+2.25*Math.sin(r),0,.49,1.08,.66,r,i%4===0?deep:base)
    }
   }else for(let j=-2;j<=2;j++){
    const y=h+j*.39
    m.mat(surface).rings(base,[[y,1,1,0,deep],[y+.12,1.12,1.12,0,j%2?light:base],[y+.39,1,1,0,base]],full?12:6,0,pi,0,surface,0)
   }
  }
  return m
 }
 const [base,deep,light,surface]=palette[d.material]
 const [a,b,c,h]=d.profile,outer=[],inner=[],m=new Parts()
 const n=full?16:8,seg=full?22:12,pi=Math.PI
 const built=stage/8,top=h*built
 const radius=u=>.5*(b+((u<.5?a:c)-b)*Math.pow(Math.abs(2*u-1),1.45))
 const row=(y,r,tint)=>[y,r,r,0,tint]
 for(let i=0;i<=n*built;i++){
  const u=i/n,r=radius(u)
  outer.push(row(u*h,r,i===0?deep:base))
  inner.unshift(row(.6+u*(h-.6),r-.38,deep))
 }
 const lip=stage<8?base:d.seal==='resin'?deep:light
 m.mat(surface).rings(base,[...outer,row(top+.22,radius(built)+.1,lip),row(top+.35,radius(built)-.24,lip),...inner],seg,
  d.material==='hide'?.035:.009,pi,0,surface,3)
 function band(u,thickness,color){
  if(u>=built)return
  const y=h*u,r=radius(u)+.03,dy=thickness/2
  m.mat(mat.M_STRAW).rings(color,[row(y-dy,radius(u-dy/h)+.03,color),row(y,r+.09,color),
    row(y+dy,radius(u+dy/h)+.03,color)],seg,0,pi,0,mat.M_STRAW,0)
 }
 if(d.material==='reed'||d.material==='bark'){
  const bands=d.material==='reed'?(full?10:6):3
  for(let i=1;i<=bands;i++)band(i/(bands+1),.32,i%2?deep:light)
 }
 if(full&&(d.material==='hide'||d.seal==='stitch')){
  for(const sign of [-1,1])for(let i=1;i<12*built;i++){
   const r=radius(i/12),v=sign*1.12
   m.mat(mat.M_STRAW).put(g.rect,light,Math.sin(v)*(r+.08),h*i/12,Math.cos(v)*(r+.08),.38,.16,.17,0,v,.4)
  }
 }
 if(d.material==='wood'){band(.15,.45,deep);band(.84,.4,deep)}
 if(stage<8)return m
 if(d.seal==='resin')band(.94,.36,deep)
 if(d.handle==='loop'){
  const r=c/2+.16,rise=Math.max(2,r*.95),parts=full?14:8
  for(let j=0;j<parts;j++){
   const v=pi*(j+.5)/parts
   const dx=-r*Math.sin(v),dy=rise*Math.cos(v)
   m.mat(mat.M_WOOD).put(g.rect,deep,r*Math.cos(v),h+rise*Math.sin(v),0,.47,
    Math.hypot(dx,dy)*pi/parts+.14,.48,0,0,-Math.atan2(dx,dy))
  }
 }else if(d.handle==='strap'){
  for(const sign of [-1,1])for(let i=1;i<=7;i++){
   const u=.43+i*.07,r=radius(u)+.15
   m.mat(mat.M_LEATHER).put(g.rect,deep,sign*r,h*u,0,.33,h*.087,.94,0,0,
     -sign*Math.atan2(radius(u+.035)-radius(u-.035),h*.07))
  }
 }
 if(mode==='work')band(.56,.46,light)
 return m
}
