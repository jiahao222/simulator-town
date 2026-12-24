// Build a self-contained, offline reader with a reproducible sample volume.
import {readFileSync,writeFileSync} from 'node:fs'
const dir=new URL('../../../outputs/',import.meta.url)
const read=s=>JSON.parse(readFileSync(new URL('Fjordkin-'+s+'.json',dir),'utf8'))
const sample=read('Life-Sample'),language=read('Language')
if(sample.seed!==language.seed)throw Error('different worlds')
const entries=sample.annals
for(const row of language.annals){
 if(entries[row.year-1]?.fact!==row.fact)throw Error('year mismatch')
 entries[row.year-1]=row
}
const demo={seed:sample.seed,annals:entries,lives:sample.lives,
 stories:language.stories.map(a=>({...a,beats:a.beats.filter(x=>x.line)}))}
const data=JSON.stringify(demo).replaceAll('<','\\u003c')
const html=readFileSync(new URL('./annals-reader.html',import.meta.url),'utf8').replace('/*DATA*/null',()=>data)
writeFileSync(new URL('Fjordkin-Annals.html',dir),html)
console.log('Sample volume',entries.length,'years',language.stories.flatMap(a=>a.beats.filter(x=>x.line)).length,'spoken lines')
