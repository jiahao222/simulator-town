import assert from 'node:assert/strict';
import fs from 'node:fs';

const N={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16};
function load(f){
  const b=fs.readFileSync(f),d=new DataView(b.buffer,b.byteOffset,b.byteLength),len=b.length;
  assert.equal(d.getUint32(0,true),0x46546c67); assert.equal(d.getUint32(4,true),2); assert.equal(d.getUint32(8,true),len);
  let o=12,j,bin;
  while(o<len){const n=d.getUint32(o,true),t=d.getUint32(o+4,true),c=b.subarray(o+8,o+8+n); if(t===0x4e4f534a)j=JSON.parse(new TextDecoder().decode(c)); else if(t===0x004e4942)bin=c; o+=8+n;}
  assert.ok(j&&bin); return {g:j,bin};
}
function floats(g,b){
  const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
  for(const [i,a] of g.accessors.entries()){ if(a.componentType!==5126)continue;
    assert.ok(a.bufferView!==undefined,`accessor ${i} lacks bufferView`);
    const bv=g.bufferViews[a.bufferView],k=N[a.type],s=bv.byteStride??k*4,base=(bv.byteOffset??0)+(a.byteOffset??0);
    for(let e=0;e<a.count;e++)for(let c=0;c<k;c++){const v=d.getFloat32(base+e*s+c*4,true); assert.ok(Number.isFinite(v),`accessor ${i} has ${v}`);}
  }
}
for(const [name,tris] of [['lion',81990],['shrine',58998],['carpenter',19000],['artisan',18994],['carpenter-portrait',44000],['artisan-portrait',44000]]){
  const {g,bin}=load(`models/${name}.glb`); assert.equal(g.asset.version,'2.0'); assert.equal(g.meshes.length,1);
  const p=g.meshes[0].primitives[0]; assert.ok(p); const ia=g.accessors[p.indices],m=g.materials[p.material]; assert.ok(ia&&m);
  assert.equal(ia.count,tris*3); assert.ok(m.pbrMetallicRoughness?.baseColorTexture&&m.normalTexture&&m.pbrMetallicRoughness?.metallicRoughnessTexture);
  assert.equal(g.images.length,3); assert.equal(g.textures.length,3); g.images.forEach(im=>assert.ok(im.bufferView!==undefined&&!im.uri));
  floats(g,bin); console.log(`PASS ${name} ${ia.count/3}`);
}
