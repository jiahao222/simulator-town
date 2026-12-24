// Small, offline feature model. A low match is a weak hint, never a veto.
export function features(line){
 const rows={}
 for(const word of line.slice(0,220).match(/[\u3400-\u9fff]+/g)||[]){
  for(let i=0;i<word.length;i++)for(let j=1;j<=2&&i+j<=word.length;j++){
   const k=word.slice(i,i+j)
   rows[k]=(rows[k]||0)+1
  }
 }
 return rows
}
export function infer(model,text){
 const scores=new Array(model.keys.length).fill(0)
 let norm=0
 for(const [k,n] of Object.entries(features(text))){
  const row=model.v[k]
  if(!row)continue
  const w=(1+Math.log(n))*row[0]
  norm+=w*w
  for(let i=1;i<row.length;i+=2)scores[row[i]]+=row[i+1]*w
 }
 return Object.fromEntries(model.keys.map((k,i)=>[k,norm?scores[i]/Math.sqrt(norm):0]))
}
