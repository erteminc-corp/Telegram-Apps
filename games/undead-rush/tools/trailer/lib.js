// in page
(()=>{
const g=(x,z)=>G.ground(x,z), R=()=>Math.random();
let seed=1; Math.random=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
Object.assign(G.Q,{max:0,far:215,lod:36,parts:420,full:42,aa:4,drops:2600}); G.U.uFar.value=215; G.fx.limit=900; G.weather.most(2600); G.post.samples=4;
G.scene.traverse(o=>{const p=o.geometry&&o.geometry.parameters;if(p&&p.width===.9&&p.height===.9)o.layers.set(5)});window.LOG=[]; window.FR=0; const sp=G.sound.play.bind(G.sound); G.sound.play=(c,o={})=>{LOG.push([FR,c,{...o},G.car.pos.x,G.car.pos.z])};
const sky=(k)=>{G.weather.set(k,1e9);for(let i=0;i<12;i++)G.weather.update(1,false)};
const Z=(x,z,k=0,o={})=>{const a=G.horde.make(x,z,k);a.age=5;a.st='hunt';a.yaw=Math.atan2(G.car.pos.x-x,G.car.pos.z-z);a.spd=1.2;Object.assign(a,o);return a};
const crowd=(x,z,n,w,l,kinds=[0,0,0,1],o={})=>{for(let i=0;i<n;i++)Z(x+(R()-.5)*w,z+(R()-.5)*l,kinds[i%kinds.length],o)};
const park=(id,x,z,yaw,o={})=>{const c=G.loose2.filter(c=>c.id===id&&!c.used)[0]; if(!c){console.log('no',id);return} c.used=1; Object.assign(c,{x,z,yaw,c:Math.cos(yaw),s:Math.sin(yaw),vx:0,vz:0,w:0,y:g(x,z),pitch:0,roll:0,burn:false,awake:false,...o});return c};
const start=(s,id,x,z,yaw,v,k='clear',arm='mini')=>{seed=s;restore();window.FOV=0;G.free();G.have[arm]=6;G.wield(arm);G.choose(id);G.begin();G.jobs.clear();G.job.clear();G.horde.list=[];G.news.roofT=G.news.bigT=1e9;G.blaze.length=0;G.fx.bits.length=0;G.keys.clear();sky(k);G.car.place(x,z,yaw);for(const c of G.loose2)c.used=0;
 for(let i=0;i<20;i++)G.tickFast(1/60); G.car.v.set(Math.sin(yaw)*v,0,Math.cos(yaw)*v);};
const rd=G.gl.render; G.tickFast=(dt)=>{G.gl.render=()=>{};G.tick(dt);G.gl.render=rd};
const keys=(...k)=>{G.keys.clear();k.forEach(q=>G.keys.add(q))};
// keep the car on a line: x = f(z) or z = f(x)
const steer=(yaw,lx,lz)=>{const C=G.car,dx=lx-C.pos.x,dz=lz-C.pos.z;const side=dx*Math.cos(yaw)-dz*Math.sin(yaw);const want=yaw+Math.max(-.35,Math.min(.35,side*.12));let e=want-C.yaw;e=Math.atan2(Math.sin(e),Math.cos(e));G.keys.delete('left');G.keys.delete('right');if(e>.03)G.keys.add('left');else if(e<-.03)G.keys.add('right')};
const cam=(ex,ey,ez,ax,ay,az,sh=0)=>{const r=()=>(R()-.5)*sh;G.free(ex+r(),ey+r(),ez+r(),ax,ay,az)};
// camera in the car's frame: right, up, forward
const rel=(u,h,f,tu=0,th=.6,tf=0,sh=0)=>{const C=G.car,y=C.yaw,s=Math.sin(y),c=Math.cos(y),b=C.pos.y-C.cy;const ex=C.pos.x-c*u+s*f,ez=C.pos.z+s*u+c*f;cam(ex,Math.max(b+h,g(ex,ez)+.35),ez,C.pos.x-c*tu+s*tf,b+th,C.pos.z+s*tu+c*tf,sh)};
const heal=()=>{G.car.hp=G.car.S.hp};
const MA=[[-20,-192],[-13,-130],[-14,-86],[-5,-40],[0,0],[-3,50],[-8,95],[-14,140],[-18,191]];
const lane=z=>{for(let i=0;i<MA.length-1;i++){const[a,b]=MA[i],[c,d]=MA[i+1];if(z<=d)return a+(c-a)*Math.max(0,(z-b)/(d-b))}return -18};
const clear=(x,z,r)=>{for(const c of G.loose2)if(Math.hypot(c.x-x,c.z-z)<r&&!c.used){c.x=5000+Math.random()*900;c.z=5000+Math.random()*900;c.burn=false}};
const upm=G.cam.updateProjectionMatrix.bind(G.cam);G.cam.updateProjectionMatrix=()=>{if(window.FOV)G.cam.fov=window.FOV;upm()};
const home=G.loose2.map(c=>({...c,tint:c.tint.clone()}));const restore=()=>G.loose2.forEach((c,i)=>{for(const k in home[i])if(!['m','id'].includes(k))c[k]=home[i][k];c.tint=new c.tint.constructor().copy(home[i].tint)});
const leap=(a,t=.7)=>{const c=G.car,dx=c.pos.x-a.x,dz=c.pos.z-a.z;a.st='leap';a.t=0;a.vx=dx/t+c.v.x;a.vz=dz/t+c.v.z;a.vy=(c.pos.y-c.cy+c.S.roof+.3-a.y)/t+7*t;a.yaw=Math.atan2(dx,dz)};
window.T={lane,clear,leap,g,R,sky,Z,crowd,park,start,keys,steer,cam,rel,heal}; window.S={};
})();
