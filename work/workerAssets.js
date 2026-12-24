import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {dressWorker,hunterHead,hunterMantle} from './northwear.js'
import {makeWorkerSkins} from './workerSkin.js'
import carpenter from './models/carpenter-portrait.glb'
import artisan from './models/artisan-portrait.glb'
import carpenterLite from './models/carpenter-lite.glb'
import artisanLite from './models/artisan-lite.glb'

// The simplified meshes reuse their high resolution counterparts' UVs and PBR textures.
export function createWorkers(root){
 const skins=makeWorkerSkins(root)
 const loader=new GLTFLoader()
 document.body.dataset.actors='loading'
 skins.ready=Promise.all([carpenter,artisan,carpenterLite,artisanLite].map(async (bytes,index)=>{
   const buffer=bytes.byteLength===bytes.buffer.byteLength?bytes.buffer:bytes.slice().buffer
   const asset=await loader.parseAsync(buffer,'')
   const mesh=asset.scene.getObjectByProperty('isMesh',true)
   if(!mesh?.geometry.attributes.uv||!mesh.geometry.attributes.normal||index<2&&!mesh.material.map)throw Error('工匠模型缺少纹理或法线')
   const bindPose=mesh.geometry
   mesh.geometry=dressWorker(bindPose,index%2===1,index<2)
   bindPose.dispose()
   return mesh
 })).then(models=>{
   skins.hunters=models.slice(0,2).map(hunterHead)
   skins.mantle=hunterMantle(models[1])
   skins.bind(models)
   document.body.dataset.actors='ready'
   return true
 }).catch(e=>{
   document.body.dataset.actors='fallback'
   console.error('工匠模型载入失败',e)
   return false
 })
 return skins
}

