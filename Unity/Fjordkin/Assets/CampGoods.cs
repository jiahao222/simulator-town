using System.Collections.Generic;
using UnityEngine;

namespace Fjordkin {
public sealed partial class Hearth {
    // The production patches and stores share one coordinate source with the
    // pathfinder. Finite, grabbable expedition supplies remain separate.
    readonly List<Mesh> harvestMeshes=new List<Mesh>();
    readonly List<Transform> patches=new List<Transform>();
    readonly List<Transform> piles=new List<Transform>();
    Material fruit,flint,cup;
    sealed class Brush {
        readonly List<Vector3> v=new List<Vector3>();
        readonly List<Color> c=new List<Color>();
        readonly List<int> t=new List<int>();
        public void Stem(Vector3 start,Vector3 end,float r,float tip,Color colour){
            var d=(end-start).normalized;
            var x=Vector3.Cross(d,Mathf.Abs(d.y)>.9f?Vector3.right:Vector3.up).normalized;
            var y=Vector3.Cross(d,x);
            int b=v.Count;
            for(int i=0;i<6;i++){
                float a=i*Mathf.PI/3;
                var side=x*Mathf.Cos(a)+y*Mathf.Sin(a);
                v.Add(start+r*side);c.Add(colour*.75f);
                v.Add(end+tip*side);c.Add(colour);
                int j=b+i*2,k=b+(i+1)%6*2;
                t.AddRange(new[]{j,k,k+1,j,k+1,j+1});
                if(i>=2)t.AddRange(new[]{b+1,j-1,j+1,b,j,j-2});
            }
        }
        public Mesh Food(string kind){
            // Small loads can be carried by hand, even before baskets exist.
            for(int i=0;i<9;i++){
                float a=i*2.4f;
                var dir=new Vector3(Mathf.Cos(a),0,Mathf.Sin(a));
                var mid=dir*(.022f+.012f*i)+Vector3.up*(.04f+.015f*(i%3));
                if(kind=="oat"){
                    var stem=new Vector3(.085f*Mathf.Sin(a),.11f,.43f+.05f*Mathf.Cos(i));
                    Stem(mid-stem*.49f,mid+stem*.46f,.012f,.008f,new Color(.58f,.46f,.19f));
                    Stem(mid+stem*.46f,mid+stem*.76f,.029f,.009f,new Color(.79f,.62f,.27f));
                }else if(kind=="meat"){
                    if(i>=3)break;
                    var c=new Color(.41f,.13f,.087f);
                    Stem(mid+Vector3.back*.17f,mid,.042f,.095f,c);
                    Stem(mid,mid+Vector3.forward*.15f,.095f,.045f,c*1.31f);
                    Stem(mid+Vector3.forward*.12f,mid+Vector3.forward*.25f,.018f,.028f,new Color(.76f,.68f,.53f));
                }else{
                    bool legume=kind=="pea";
                    var c=legume?new Color(.32f,.468f,.098f):new Color(.48f,.044f,.06f);
                    var reach=(legume?dir*2.8f:Vector3.up)*.046f;
                    Stem(mid-reach,mid,.022f,.052f,c);Stem(mid,mid+reach,.052f,.021f,c*1.2f);
                }
            }
            var m=new Mesh{name=kind};
            m.SetVertices(v);m.SetColors(c);m.SetTriangles(t,0);m.RecalculateNormals();m.RecalculateBounds();
            m.UploadMeshData(true);return m;
        }
        public Mesh Crops(){
            for(int i=0;i<48;i++){
                float a=i*2.4f;
                var p=new Vector3((i%8-3.5f)*.193f+.046f*Mathf.Cos(a),0,(i/8-2.5f)*.21f+.037f*Mathf.Sin(a));
                var tip=p+new Vector3(.064f*Mathf.Sin(a),.51f+.16f*Mathf.Sin(a*3),.062f*Mathf.Cos(a));
                var grain=Color.Lerp(new Color(.49f,.52f,.17f),new Color(.82f,.61f,.21f),.5f+.5f*Mathf.Cos(a));
                Stem(p,tip,.014f,.008f,new Color(.33f,.43f,.11f));
                Stem(tip,tip+Vector3.up*.14f,.031f,.015f,grain);
                for(int j=0;j<2;j++){
                    var mid=Vector3.Lerp(p,tip,.3f+.2f*j);
                    Stem(mid,mid+new Vector3(.1f*Mathf.Sin(j+a),.18f,.12f*Mathf.Cos(a)),.021f,.003f,new Color(.28f,.4f,.08f));
                }
            }
            var m=new Mesh{name="Seed beds"};
            m.SetVertices(v);m.SetColors(c);m.SetTriangles(t,0);m.RecalculateNormals();m.RecalculateBounds();m.UploadMeshData(true);return m;
        }
        public Mesh Make(bool berries){
            var bark=new Color(.27f,.13f,.05f);
            for(int i=0;i<(berries?13:11);i++){
                float a=i*2.4f;
                var axis=new Vector3(Mathf.Cos(a),0,Mathf.Sin(a));
                var b=axis*(.06f+.033f*i);
                if(!berries){
                    var d=Quaternion.Euler(0,21*Mathf.Sin(a),0)*new Vector3(.42f+Mathf.Sin(i)*.12f,.019f,.14f);
                    b=b*.78f+Vector3.up*(.071f+.013f*i);
                    Stem(b-d,b+d,.036f,.019f,bark*(.7f+.046f*i));
                    Stem(b,b+d*.44f+axis*.23f+Vector3.up*.089f,.021f,.007f,bark);
                    continue;
                }
                var top=axis*(.20f+.035f*i)+Vector3.up*(.52f+.14f*Mathf.Sin(3.2f*a)-i*.011f);
                Stem(b*.56f,top,.024f,.008f,bark);
                for(int n=1;n<=8;n++){
                    var origin=Vector3.Lerp(b*.56f,top,.33f+n*.079f);
                    var end=origin+new Vector3(.14f*Mathf.Cos(2.39f*n+a),.052f+.041f*Mathf.Sin(a*n),.14f*Mathf.Sin(2.39f*n+a));
                    var green=Color.Lerp(new Color(.065f,.138f,.041f),new Color(.24f,.354f,.058f),.5f+.5f*Mathf.Cos(a+n));
                    var mid=(origin+end)*.5f;
                    Stem(origin,mid,.012f,.048f,green);
                    Stem(mid,end,.048f,.002f,green*1.13f);
                    if(n>=6&&i%3!=1){
                        var red=new Color(.62f,.042f,.065f);
                        mid-=.053f*Vector3.up;
                        Stem(mid-.044f*Vector3.up,mid,.019f,.046f,red);
                        Stem(mid,mid+.037f*Vector3.up,.046f,.019f,red*1.15f);
                    }
                }
            }
            var m=new Mesh{name=berries?"Wild berries":"Deadfall"};
            m.SetVertices(v);m.SetColors(c);m.SetTriangles(t,0);m.RecalculateNormals();m.RecalculateBounds();
            m.UploadMeshData(true);return m;
        }
    }
    readonly Dictionary<string,Mesh> parcels=new Dictionary<string,Mesh>();
    Transform FoodParcel(string key,Vector3 pos,float scale,Transform parent){
        if(!parcels.TryGetValue(key,out var mesh))parcels[key]=mesh=new Brush().Food(key);
        var root=Node(key,parent);
        root.gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
        root.gameObject.AddComponent<MeshRenderer>().sharedMaterial=wood;
        root.localPosition=pos;root.localScale=Vector3.one*scale;
        return root;
    }
    Transform plot;
    Mesh grainMesh;
    void UpdateGoods(Frame f){
        if(f.stores==null||f.stores.Length!=2)return;
        int index=0;
        foreach(var store in f.stores){
            bool berries=store.id=="food";
            int slot=berries?0:1;
            if(harvestMeshes.Count<=slot)harvestMeshes.Add(new Brush().Make(berries));
            foreach(var spot in store.patches){
                if(index>=patches.Count){
                    var plant=Node(berries?"Thicket":"Twigs",Island);
                    plant.gameObject.AddComponent<MeshFilter>().sharedMesh=harvestMeshes[slot];
                    var r=plant.gameObject.AddComponent<MeshRenderer>();r.sharedMaterial=wood;
                    r.shadowCastingMode=UnityEngine.Rendering.ShadowCastingMode.Off;
                    r.receiveShadows=false;
                    plant.localScale=Vector3.one*(.93f+.11f*Mathf.Sin(index*4.4f));
                    patches.Add(plant);
                }
                var p=spot.At();
                var bush=patches[index++];
                bool present=store.remaining>(index-slot*6-1)*(berries?1.3f:7f);
                if(bush.gameObject.activeSelf!=present)bush.gameObject.SetActive(present);
                if((bush.localPosition-p).sqrMagnitude>.00001f){
                    bush.localPosition=p.magnitude>11?Atlas.Ground(p):p;
                    bush.localRotation=Atlas.Upright(p)*Quaternion.Euler(0,137*index,0);
                }
            }
            if(berries){
                if(!plot){
                    plot=Node("Cultivation",Island);grainMesh=new Brush().Crops();
                    plot.gameObject.AddComponent<MeshFilter>().sharedMesh=grainMesh;
                    plot.gameObject.AddComponent<MeshRenderer>().sharedMaterial=wood;
                    plot.localPosition=store.patches[0].At()+new Vector3(-.96f,0,.6f);
                }
                plot.gameObject.SetActive(store.planted>0||store.ripe>0);
                plot.localScale=new Vector3(Mathf.Clamp(.5f+store.planted*.064f,.63f,1.9f),store.ripe>0?1:.49f,1);
            }
            for(int n=0;n<5;n++){
                int k=slot*5+n;
                if(k>=piles.Count){
                    var pos=store.At(.035f)+new Vector3(berries?.19f:-.19f,0,.32f*(n%3-1));
                    if(n>=3)pos+=new Vector3(berries?.30f:-.27f,0,.15f);
                    if(!berries)pos+=Vector3.up*(.146f+.048f*n);
                    piles.Add(berries&&f.hands.climate.primal?FoodParcel("pea",pos,1.38f,Island):Model(berries?"basket":"bundle",pos,berries?.59f:.95f,berries?n*79:90+9*Mathf.Sin(n)));
                }
                if(berries&&f.hands.climate.primal){
                    string kind=store.lastFood??"berry";
                    if(!parcels.TryGetValue(kind,out var food))parcels[kind]=food=new Brush().Food(kind);
                    if(piles[k].name!=kind){
                        piles[k].GetComponent<MeshFilter>().sharedMesh=food;
                        piles[k].name=kind;
                    }
                }
                bool visible=store.amount>(n==0?.04f:n*(berries?1.5f:2f));
                if(visible!=piles[k].gameObject.activeSelf)piles[k].gameObject.SetActive(visible);
            }
        }
    }
    void ReleaseGoods(){
        foreach(var mesh in parcels.Values)Object.Destroy(mesh);
        if(grainMesh)Object.Destroy(grainMesh);
        foreach(var mesh in harvestMeshes)Object.Destroy(mesh);
        if(fruit)Object.Destroy(fruit);
        if(flint)Object.Destroy(flint);
        if(cup)Object.Destroy(cup);
    }
    // Only the giver owns the visible object. Its trajectory bridges both
    // pairs of hands during the shared beat. No quantity is mutated here.
    static Vector3 Palms(Walker w)=>(w.hand.position+w.left.position)*.5f;
    void GuideGrip(Chain arm,Transform grip,Vector3 point,float amount){
        // The baked wrists already reach the partner. Only correct small
        // differences in stature and stance, never pull arms across a turn.
        var correction=Island.TransformPoint(point)-grip.position;
        arm.Reach(arm.end.position+Vector3.ClampMagnitude(correction,.09f*Table.localScale.x),amount,true);
    }
    Vector3 HandOver(Walker giver,Walker receiver){
        float u=giver.anim[giver.current].normalizedTime;
        // One contact marker for both actors. Each reach starts and ends
        // independently. Do not drag a second character to the first.
        var a=giver.root.localPosition;var b=receiver.root.localPosition;
        var axis=b-a;axis.y=0;
        float distance=axis.magnitude;
        float fit=1-Ease(.08f,.32f,Mathf.Abs(distance-1.21f));
        if(fit<=0)return Vector3.Lerp(Palms(giver),Palms(receiver),Ease(.4f,.6f,u));
        axis.Normalize();
        var right=Vector3.Cross(Vector3.up,axis);
        var mid=(a+b)*.5f;
        var send=mid+Vector3.up*1.11f-axis*.012f;
        var take=mid+Vector3.up*1.06f+axis*.012f;
        float weight=fit*Ease(.26f,.45f,u)*(1-Ease(.56f,.77f,u));
        GuideGrip(giver.body.right,giver.hand,send+right*.12f,weight);
        GuideGrip(giver.body.left,giver.left,send-right*.12f,weight);
        GuideGrip(receiver.body.right,receiver.hand,take-right*.08f,weight);
        GuideGrip(receiver.body.left,receiver.left,take+right*.08f,weight);
        return Vector3.Lerp(Palms(giver),Palms(receiver),Ease(.4f,.6f,u));
    }
    void PlaceTransfers(){
        foreach(var p in state.people){
            var w=actors[p.id];
            bool offering=w.current=="Offer"&&p.atom=="give";
            bool food=offering||w.current=="Eat"||w.current=="Drink"||
                w.current=="Examine"&&p.material=="food";
            if(food){
                if(!fruit)fruit=Ink(new Color(.53f,.036f,.057f),0);
                if(!cup)cup=Ink(new Color(.45f,.25f,.115f),0);
                if(!w.morsel)w.morsel=Shape(PrimitiveType.Sphere,w.root,fruit,Vector3.zero,Vector3.one*.105f);
                var item=w.morsel;
                bool water=p.material=="water";
                if(item.GetComponent<Renderer>().sharedMaterial!=(water?cup:fruit))
                    item.GetComponent<Renderer>().sharedMaterial=water?cup:fruit;
                // Reveal the vessel as both hands come together, then tuck
                // it away with the recipient's lowering hands. Shared phase
                // remains stable under pause, fast-forward and frame skips.
                float u=offering?Mathf.Clamp01(w.anim[w.current].normalizedTime):0;
                float visible=offering?Ease(.012f,.155f,u)*(1-Ease(.84f,.99f,u)):1;
                item.localScale=(water?new Vector3(.18f,.136f,.18f):new Vector3(.103f,.087f,.101f))*visible;
                var origin=water||offering?Palms(w):w.hand.position;
                if(offering&&!string.IsNullOrEmpty(p.partner)&&actors.TryGetValue(p.partner,out var peer)&&peer.current=="Receive"){
                    origin=HandOver(w,peer);
                }
                item.position=origin+Table.up*((.035f-.085f*(1-visible))*Table.localScale.x);
            }
            if(w.morsel&&w.morsel.gameObject.activeSelf!=food)w.morsel.gameObject.SetActive(food);
            bool strike=w.current=="Strike";
            if(strike&&!w.stone){
                if(!flint)flint=Ink(new Color(.22f,.211f,.19f),0);
                w.stone=Shape(PrimitiveType.Sphere,w.root,flint,Vector3.zero,new Vector3(.119f,.14f,.17f));
            }
            if(strike)w.stone.position=w.hand.position;
            if(w.stone&&w.stone.gameObject.activeSelf!=strike)w.stone.gameObject.SetActive(strike);
        }
    }
}
}
