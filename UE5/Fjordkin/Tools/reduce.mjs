// Usage from the UE folder. Point the second argument at the local Tripo source folder.
import {createRequire} from 'node:module'
import {resolve,join} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
const source=resolve(process.argv[2]||'../../work/tripo')
const need=createRequire(join(source,'package.json'))
const {NodeIO}=need('@gltf-transform/core')
const {ALL_EXTENSIONS}=need('@gltf-transform/extensions')
const {simplify,prune,dequantize,getBounds}=need('@gltf-transform/functions')
const {MeshoptSimplifier:opt}=need('meshoptimizer')
await opt.ready
const log={}
for(const [name,key] of [['Finn','carpenter'],['Eira','artisan']]){
 const dir=join('SourceArt',name)
 mkdirSync(dir,{recursive:true});mkdirSync('Intermediate/Geometry',{recursive:true})
 const io=new NodeIO().registerExtensions(ALL_EXTENSIONS)
 const doc=await io.read(join(source,key+'.glb'))
 const root=doc.getRoot(),mesh=root.listMeshes()[0],p=mesh.listPrimitives()[0],m=root.listMaterials()[0]
 const maps=[m.getBaseColorTexture(),m.getMetallicRoughnessTexture(),m.getNormalTexture()]
 const record=log[name]={source:key,original:p.getIndices().getCount()/3,maps:[],triangles:[]}
 for(const [i,tex] of maps.entries()){
  const file=['BaseColor','ORM','Normal'][i]+(tex.getMimeType()==='image/png'?'.png':'.jpg')
  writeFileSync(join(dir,file),tex.getImage());record.maps.push({file,size:tex.getSize()})
 }
 p.setAttribute('TANGENT',null);p.setMaterial(null);await doc.transform(prune())
 const simplifier={ready:opt.ready,simplify:(indices,v,n,goal,err,flags)=>{
  // Stretch the error metric around the eyes, lips and hands without deforming output.
  const metric=v.slice()
  for(let i=0;i<metric.length;i+=n){
   const y=v[i+1],x=v[i],z=v[i+2],height=Math.min(1,Math.max(0,(y-.789)/.069))
   const f=1+2.4*height*height*(3-2*height)
   metric[i]*=f;metric[i+1]=y+2.4*Math.max(0,y-.789);metric[i+2]*=f
   const palm=Math.min(1,Math.max(0,(Math.abs(x)-.322)/.06))
   metric[i]+=Math.sign(x)*1.4*Math.max(0,Math.abs(x)-.322)
   metric[i+1]+=(y-.766)*palm*1.22;metric[i+2]+=z*palm*1.22
  }
  return opt.simplify(indices,metric,n,goal,err,[...flags,'RegularizeLight'])
 }}
 for(const [index,count] of [92000,26000,6600].entries()){
  const current=mesh.listPrimitives()[0].getIndices().getCount()/3
  await doc.transform(simplify({simplifier,ratio:count/current,error:.025}),dequantize(),prune())
  const tri=mesh.listPrimitives()[0].getIndices().getCount()/3
  record.triangles.push(tri)
  await io.write('Intermediate/Geometry/'+name+'_'+index+'.glb',doc)
  console.log(name,index,tri,JSON.stringify(getBounds(root.listScenes()[0])))
 }
}
writeFileSync('SourceArt/origins.json',JSON.stringify(log,null,2))
