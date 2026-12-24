// Rebuild the same simulation as UE, without Node services or secrets.
import {build} from '../../../work/node_modules/esbuild/lib/main.js'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
const root = fileURLToPath(new URL('../../../UE5/Fjordkin/Bridge/',import.meta.url))
await build({
 entryPoints:[fileURLToPath(new URL('./device.mjs',import.meta.url))],
 outfile:fileURLToPath(new URL('../Assets/Resources/World.bytes',import.meta.url)),
 banner:{js:'globalThis.AbortController=class {signal={aborted:false};abort(){this.signal.aborted=true}};'},platform:'neutral',bundle:true,format:'iife',target:'es2022',minify:true,charset:'utf8',
 plugins:[{
  name:'pack-rules',
  setup(b){
   b.onLoad({filter:/(session|rules)\.mjs$/}, async ({path})=>{
    const source=(await readFile(path,'utf8')).replace("import {readFileSync} from 'node:fs'",'')
    const files=await Promise.all(['waterOath','examples'].map(async name=>[name,await readFile(root+name+'.json','utf8')]))
    let contents=source
    for(const [name,body] of files) contents=contents.replace("JSON.parse(readFileSync(new URL('./"+name+".json',import.meta.url)))",()=>body.trim())
    if(contents.includes('readFileSync('))throw Error('Unpacked file '+path)
    return {contents}
   })
  }
 }]
})

