// @ts-nocheck  衛星モデル15機。three.js r170以降ではTexture.colorSpaceを使用する。T は THREE を渡す。
export function createSatelliteModels(T: any) {
const mat=(c,m,r,o)=>new T.MeshStandardMaterial(Object.assign({color:c,metalness:m,roughness:r},o||{}));
let s0=11;const r0=()=>(s0=s0*16807%2147483647)/2147483647;
const tex=(f,w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t};
const foil=tex((x,w,h)=>{const g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,'#e9bd58');g.addColorStop(.5,'#b78727');g.addColorStop(1,'#f3d07e');x.fillStyle=g;x.fillRect(0,0,w,h);for(let i=0;i<520;i++){x.strokeStyle=`rgba(${r0()<.5?'255,238,176':'84,50,8'},${.12+r0()*.3})`;x.lineWidth=1+r0()*2.2;x.beginPath();const a=r0()*w,b=r0()*h;x.moveTo(a,b);x.lineTo(a+(r0()-.5)*70,b+(r0()-.5)*70);x.stroke()}},256,256);
const paint=tex((x,w,h)=>{x.fillStyle='#eceff4';x.fillRect(0,0,w,h);x.strokeStyle='#b4bac7';x.lineWidth=2;for(let i=0;i<=w;i+=64){x.beginPath();x.moveTo(i,0);x.lineTo(i,h);x.moveTo(0,i);x.lineTo(w,i);x.stroke()}x.fillStyle='#8f96a6';for(let i=8;i<w;i+=32)for(let j=8;j<h;j+=64){x.beginPath();x.arc(i,j,1.6,0,6.3);x.fill()}},256,256);
const plate=tex((x,w,h)=>{x.fillStyle='#232832';x.fillRect(0,0,w,h);x.strokeStyle='#3a4150';x.lineWidth=2;for(let i=0;i<=w;i+=32){x.beginPath();x.moveTo(i,0);x.lineTo(i,h);x.moveTo(0,i);x.lineTo(w,i);x.stroke()}},128,128);
const cellT=tex((x,w,h)=>{x.fillStyle='#0a1535';x.fillRect(0,0,w,h);for(let i=0;i<4;i++)for(let j=0;j<8;j++){const X=i*64+2,Y=j*32+2,g=x.createLinearGradient(X,Y,X+60,Y+28);g.addColorStop(0,'#1d44a0');g.addColorStop(1,'#0e2a68');x.fillStyle=g;x.fillRect(X,Y,60,28);x.strokeStyle='rgba(205,220,250,.55)';x.lineWidth=1;x.beginPath();x.moveTo(X+20,Y);x.lineTo(X+20,Y+28);x.moveTo(X+40,Y);x.lineTo(X+40,Y+28);x.stroke();x.fillStyle='#31406a';x.fillRect(X,Y,4,4);x.fillRect(X+56,Y+24,4,4)}},256,256);
const M={gold:mat(0xffffff,.85,.38,{map:foil,bumpMap:foil,bumpScale:1.3}),white:mat(0xffffff,.2,.55,{map:paint,bumpMap:paint,bumpScale:.6}),dark:mat(0xffffff,.55,.5,{map:plate}),silver:mat(0xc9ced8,.95,.22),mirror:mat(0xffffff,1,.06)};
const cm=(w,d)=>{const t=cellT.clone();t.needsUpdate=true;t.repeat.set(w/.5,d/.5);return new T.MeshPhysicalMaterial({map:t,metalness:.55,roughness:.28,clearcoat:.7,clearcoatRoughness:.12})};
const mk=(g,m,p)=>{const o=new T.Mesh(g,m);if(p)o.position.set(p[0],p[1],p[2]);return o};
const bx=(w,h,d,m,p)=>mk(new T.BoxGeometry(w,h,d),m,p);
const cy=(a,b,h,m,p,ax)=>{const o=mk(new T.CylinderGeometry(a,b,h,32),m,p);if(ax=='x')o.rotation.z=1.5708;if(ax=='z')o.rotation.x=1.5708;return o};
const sp=(r,m,p)=>mk(new T.SphereGeometry(r,32,20),m,p);
const rod=(a,b,r,m)=>{const A=new T.Vector3(...a),B=new T.Vector3(...b),d=B.clone().sub(A),o=mk(new T.CylinderGeometry(r,r,d.length(),8),m);o.position.copy(A.clone().add(B).multiplyScalar(.5));o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.clone().normalize());return o};
const pn=(w,d,p)=>{const g=new T.Group(),n=Math.max(1,Math.round(w/.8)),c=mk(new T.PlaneGeometry(w,d),cm(w,d),[0,.001,0]);c.rotation.x=-1.5708;g.add(bx(w,.025,d,M.white,[0,-.015,0]),c,bx(w,.04,.03,M.silver,[0,0,d/2]),bx(w,.04,.03,M.silver,[0,0,-d/2]),bx(.03,.04,d,M.silver,[w/2,0,0]),bx(.03,.04,d,M.silver,[-w/2,0,0]));for(let k=1;k<n;k++)g.add(bx(.02,.045,d,M.dark,[-w/2+k*w/n,0,0]));g.position.set(p[0],p[1],p[2]);return g};
const wing=(s,len,d,x0)=>{x0=x0||.5;const g=new T.Group();g.add(cy(.035,.035,x0+.1,M.silver,[s*x0/2,0,0],'x'),bx(.18,.14,.22,M.dark,[s*.12,0,0]),cy(.07,.07,.12,M.silver,[s*.14,0,0],'z'),pn(len,d,[s*(x0+len/2),0,0]),bx(.06,.05,.12,M.silver,[s*(x0+.02),0,0]));return g};
const ds=(r,p,yaw)=>{const g=new T.Group(),o=mk(new T.SphereGeometry(r,40,12,0,6.2832,0,1),mat(0xf2f4f8,.35,.4,{side:T.DoubleSide,map:paint}),[0,0,r]);o.rotation.x=-1.5708;g.add(o,mk(new T.TorusGeometry(.841*r,.014+r*.01,8,56),M.silver,[0,0,.46*r]),cy(r*.12,r*.16,.1+r*.1,M.dark,[0,0,-.04],'z'),cy(.015,.015,r*.95,M.silver,[0,0,r*.48],'z'),cy(.015,.05,.1,M.dark,[0,0,r*.96],'z'));for(let k=0;k<3;k++){const a=k*2.094+.5;g.add(rod([Math.cos(a)*.841*r,Math.sin(a)*.841*r,.46*r],[0,0,r*.96],.008,M.silver))}g.position.set(p[0],p[1],p[2]);g.rotation.y=yaw||0;return g};
let gi=0;
const det=(g,b,seed)=>{let s=seed*977+3;const r=()=>(s=s*16807%2147483647)/2147483647,sz=b.getSize(new T.Vector3()),c=b.getCenter(new T.Vector3()),k=Math.max(.4,Math.min(1,Math.min(sz.x,sz.z)));
 for(let i=0;i<16;i++){const f=Math.floor(r()*4),u=(r()-.5)*.6,v=(r()-.5)*.6,t=Math.floor(r()*5);let d;
  if(t==0)d=cy(.05,.07,.12,M.dark);else if(t==1)d=cy(.03,.075,.12,M.silver);else if(t==2)d=bx(.2,.06,.14,M.white);else if(t==3)d=cy(.008,.008,.5,M.silver);else d=sp(.06,M.dark);
  d.scale.setScalar(k);const h=(t==3?.25:.08)*k;
  if(f==0)d.position.set(c.x+u*sz.x,b.max.y+h/2,c.z+v*sz.z);
  else if(f==1){d.position.set(c.x+u*sz.x,b.min.y-h/2,c.z+v*sz.z);d.rotation.x=3.1416}
  else if(f==2){d.position.set(c.x+u*sz.x,c.y+v*sz.y,b.max.z+h/2);d.rotation.x=1.5708}
  else{d.position.set(c.x+u*sz.x,c.y+v*sz.y,b.min.z-h/2);d.rotation.x=-1.5708}
  g.add(d)}};
const bc=(g,b)=>{const o=sp(.045,new T.MeshStandardMaterial({color:0x220000,emissive:0xff2a2a,emissiveIntensity:1}),[(b.min.x+b.max.x)/2,b.max.y+.05,b.min.z+.12]);o.userData.beacon=1;g.add(o)};
const G=(...a)=>{const g=new T.Group();g.add(...a);const b=new T.Box3().setFromObject(a[0]);det(g,b,++gi);bc(g,b);return g};
const S=[
['キューブサット','超小型衛星 3U','手のひらサイズの学生向け超小型衛星。はじめの一歩。',0,()=>G(bx(.42,.42,.85,M.gold),wing(-1,.9,.4,.3),wing(1,.9,.4,.3),cy(.01,.01,.6,M.silver,[0,.45,0]))],
['スプートニク型','史上初の人工衛星風','磨かれた球体と4本のアンテナ。原点へのオマージュ。',0,()=>{const g=new T.Group();g.add(sp(.5,M.mirror));for(let k=0;k<4;k++){const h=new T.Group();h.add(cy(.012,.012,2.2,M.silver,[0,0,-1.1],'z'));h.rotation.set(Math.sin(k*1.5708)*.18,Math.cos(k*1.5708)*.18,0);g.add(h)}return g}],
['気象衛星','静止気象観測','円筒の本体と観測用マスト、片翼のパドル。',1,()=>G(cy(.5,.5,1.1,M.white,[0,0,0]),cy(.52,.52,.12,M.gold,[0,.35,0]),cy(.04,.04,.9,M.silver,[0,.95,0]),sp(.16,M.dark,[0,1.45,0]),cy(.3,.3,.15,M.dark,[0,-.62,0]),wing(1,2.2,.8),wing(-1,.7,.5))],
['通信衛星','静止通信','大型パドル2枚とパラボラアンテナ2基。',1,()=>G(bx(.9,.9,1.1,M.white),wing(-1,2,.9),wing(1,2,.9),ds(.7,[.7,.1,.2],.4),ds(.4,[-.6,.2,.3],-.4))],
['測位衛星','GPS型','金色の本体と、地表を向く航法アンテナアレイ。',1,()=>{const g=G(bx(.8,.6,.8,M.gold),wing(-1,1.5,.8),wing(1,1.5,.8),bx(.7,.05,.7,M.dark,[0,-.35,0]));[-1,1].forEach(a=>[-1,1].forEach(b=>g.add(cy(.05,.05,.15,M.silver,[a*.2,-.45,b*.2]))));return g}],
['地球観測衛星','温室効果ガス観測','金色の断熱材の本体と、非対称の大型パドル。',2,()=>G(bx(1,.9,1.3,M.gold),bx(.5,.5,.5,M.dark,[0,-.55,.5]),wing(-1,2.8,1.1),wing(1,1,1.1),ds(.3,[0,.6,-.2]))],
['フラットパネル衛星','通信コンステレーション','薄い平板の本体と単翼。量産型のかたち。',2,()=>G(bx(1.8,.07,1,M.white),bx(1.4,.075,.7,M.dark),wing(1,2.6,1,.9),ds(.15,[0,.1,.3]))],
['太陽観測衛星','太陽望遠鏡','前面の遮光板と金色リングを備えた円筒型。',2,()=>G(cy(.5,.5,1.8,M.white,[0,0,0],'z'),cy(.55,.55,.14,M.gold,[0,0,.9],'z'),cy(.75,.75,.03,M.dark,[0,0,1.05],'z'),wing(-1,2,.8,.6),wing(1,2,.8,.6))],
['SAR衛星','合成開口レーダー','長い平面アンテナを上面に広げた観測衛星。',3,()=>G(bx(.8,.5,.8,M.white),bx(3.4,.06,.9,M.dark,[0,.55,0]),wing(-1,1.2,.6,.5),wing(1,1.2,.6,.5))],
['宇宙望遠鏡','可視光・赤外観測','長い鏡筒と金色の前縁、後部の観測機器。',3,()=>G(cy(.5,.5,2.3,M.white,[0,0,0],'z'),cy(.52,.52,.2,M.gold,[0,0,1.2],'z'),cy(.42,.42,.05,M.dark,[0,0,1.27],'z'),bx(.9,.9,.5,M.silver,[0,0,-1.3]),wing(-1,1.6,.8,.6),wing(1,1.6,.8,.6))],
['電波望遠鏡衛星','宇宙VLBI','巨大なパラボラで遠い電波源を捉える。',3,()=>G(bx(.6,.6,.6,M.white,[0,-.2,-.7]),ds(1.2,[0,.1,0]),wing(-1,.9,.5,.5),wing(1,.9,.5,.5))],
['惑星探査機','深宇宙探査','高利得アンテナと長いブームの探査機。',4,()=>G(cy(.5,.5,.6,M.white,[0,0,-.1],'z'),ds(.85,[0,0,.5]),cy(.04,.04,1.8,M.silver,[-.9,0,-.5],'x'),cy(.12,.12,.5,M.dark,[-1.5,0,-.5],'x'),cy(.015,.015,1.6,M.silver,[.8,.2,-.5],'x'))],
['軌道サービス衛星','デブリ除去・補給','2本のロボットアームを持つ作業衛星。',4,()=>{const g=G(bx(.9,.9,1,M.white),bx(.95,.4,1.05,M.gold,[0,-.3,0]),wing(-1,1.2,.7),wing(1,1.2,.7));[-1,1].forEach(s=>{const a=new T.Group();a.position.set(s*.55,0,.5);a.add(sp(.1,M.silver),cy(.05,.05,.9,M.white,[0,0,.45],'z'),sp(.08,M.silver,[0,0,.9]),cy(.04,.04,.7,M.white,[s*.2,.15,1.2],'z'),bx(.2,.05,.12,M.dark,[s*.2,.15,1.6]));g.add(a)});return g}],
['宇宙ステーション','モジュール式','トラスに4枚の大型パドルと居住モジュール。',5,()=>G(cy(.28,.28,1.8,M.white,[0,-.25,0],'z'),bx(4.2,.1,.1,M.silver),pn(1.1,1.4,[-1.9,0,0]),pn(1.1,1.4,[1.9,0,0]),pn(1.1,1.4,[-.7,0,0]),pn(1.1,1.4,[.7,0,0]),cy(.24,.24,1.1,M.silver,[0,-.25,0],'x'),sp(.3,M.gold,[0,-.25,.95]),bx(.05,.9,1.2,M.white,[0,.5,-.9]))],
['ソーラーセイル','光の帆','太陽光を受けて進む巨大な帆と4本のブーム。',5,()=>{const g=G(bx(.35,.35,.35,M.gold),mk(new T.PlaneGeometry(3.2,3.2),mat(0xfff0c8,1,.2,{side:T.DoubleSide,emissive:0x221a06}),[0,0,-.25]));[.785,-.785].forEach(a=>{const c=cy(.012,.012,4.5,M.silver,[0,0,-.24]);c.rotation.z=a;g.add(c)});return g}]
];

  return S as [string, string, string, number, () => any][];
}
