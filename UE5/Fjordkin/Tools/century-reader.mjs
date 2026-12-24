// Offline companion to a specific, verified run. Keep source data untouched.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const out=new URL('../../../outputs/',import.meta.url)
const read=tag=>JSON.parse(readFileSync(new URL('Fjordkin-Century'+tag+'.json',out)))
const main=read('-Primal'),local=read('-Primal-Local'),silent=read('-Primal-Silent')
for(const d of [main,local,silent]){
 assert(d.seed===71&&d.annals.length===100&&d.verifiedReplay)
 assert.equal(d.daily.length,400)
}
assert.equal(main.discoveries.find(d=>d.op==='sow'&&d.id==='oat').day,25)
assert.equal(main.final.people,35)
const data={
 curves:[main,local,silent].map(d=>d.annals.map(a=>a.population)),
 years:main.annals.map(({year,stage,population,text,food})=>({
  year,stage,population,text,food:{opening:food.opening,closing:food.closing,harvest:food.harvest,consumed:food.consumed,looted:food.looted,energy:food.energy},
  land:{meat:food.land.meat,crop:food.land.crop,wild:food.land.wild,hunts:food.land.hunts,kills:food.land.kills,sown:food.land.sown},
  days:main.daily.slice((year-1)*4,year*4),
  residents:main.lives.people.flatMap(p=>{
   const r=p.years.find(q=>q.year===year)
   if(!r?.body)return []
   const b=r.body
   return [[p.name,r.age,b.day,b.kg,b.steps,b.energyIn,b.energyOut,b.hunting,b.fatigue,r.reflection?.feeling||'']]
  })
 }))
}
const page=readFileSync(new URL('century-reader.html',import.meta.url),'utf8')
writeFileSync(new URL('Fjordkin-Century-Primal.html',out),page.replace('/*ARCHIVE*/',()=>JSON.stringify(data).replaceAll('<','\\u003c')))
console.log('Reader compiled, records',data.years.flatMap(x=>x.residents).length)
