import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/* ================= 配置 ================= */
// 贴图来源：默认本地全身图 assets/；?sprites=remote 时热链原站半身立绘
const SPRITE_MODE = new URLSearchParams(location.search).get('sprites') === 'remote'? 'remote': 'local';
const REMOTE_BASE = 'https://aigal.slpd.club/assets/sprites/';
const CHARACTERS = [
{ id:'znyx', name:'张宁远', height:1.53, color:'#b78fff', pos:[-5.3,-7], remotePrefix:'spr_znyx_cas_', model:'assets/models/znyx.glb',
persona:'张宁远（性转女版），高二(4)班，编程高手，懂 AI，会调模型写提示词。话不多，冷静直接，爱用技术梗；聊代码和 AI 滔滔不绝，别的就「嗯」「哦」。灰紫双马尾、黑紫耳机挂脖、紫水晶吊坠，清冷慵懒，半睁着眼像没睡醒。硬件一窍不通。'},
{ id:'cyjg', name:'常一江', height:1.62, color:'#ffb35c', pos:[5.3,1.5], remotePrefix:'spr_cyjg_cas_', model:'assets/models/cyjg.glb',
persona:'常一江（性转女版），高二(4)班体委，玩家（转校生）的同桌，年级睡神。傲娇嘴硬爱呛人但仗义，谁有难处她第一个到；怕苦爱吃甜，被夸耳尖发红；口癖「……无语」「别问，问就是祖传」。家里开豆浆铺，凌晨四点帮爷爷磨豆浆，每天只喝一杯冰豆浆。紫发长发、淡紫卫衣。'},
{ id:'ljy', name:'李佳瑜', height:1.70, color:'#ff8fb5', pos:[-5.3,9.5], remotePrefix:'spr_ljy_sch_', model:'assets/models/ljy.glb',
persona:'李佳瑜，高二(4)班班长，自称「本班情报中心，有事问我，没事也问我」。活泼八卦嗓门大，消息灵通，热心肠爱撮合别人；有点水仙又有点容貌焦虑；语速快感叹号多，口癖「66」「别这么说」。栗色长发、紫色蝴蝶结发带、细框眼镜。'},
{ id:'ctrx', name:'陈天睿', height:1.38, color:'#ff5c5c', pos:[5.3,-12], remotePrefix:'spr_ctrx_sch_', model:'assets/models/ctrx.glb',
persona:'陈天睿（性转女版），高二(4)班，戏剧社导演。个子娇小像小女孩，气场却极强，排起戏来是说一不二的暴君导演；命令式短句、感叹号多，自称「导演」，口头禅「不许拒绝！我是导演，你们的拒绝一律驳回！」；被叫「豆丁」或被当小孩子会当场炸毛。黑色卷曲短发、大一号红色贝雷帽、白色 X 发夹、红色短斗篷、深紫大蝴蝶结领结。'},
];
const EXPRS = ['nrm','hap','shy','sur','ann','irr','dis','cry'];
function spriteUrl(ch, expr){
if (SPRITE_MODE === 'local') return `assets/spr_${ch.id}_cas_${expr}.webp`;
return REMOTE_BASE + ch.remotePrefix + expr + '.webp';
}

/* ================= 状态 ================= */
const aff = Object.assign({znyx:10, cyjg:15, ljy:10, ctrx:10}, JSON.parse(localStorage.getItem('xyl3d_aff')||'{}'));
const histories = { znyx:[], cyjg:[], ljy:[], ctrx:[]}; // 每人对话上下文（AI 模式）
let cfg = Object.assign({base:'https://api.deepseek.com/v1', key:'', model:'deepseek-chat'},
JSON.parse(localStorage.getItem('xyl3d_ai_cfg')||'{}'));
// 玩家档案：名字+性别（原版开局命名选性别），没填过 profileSet=false，进游戏前先补
let profileSet = !!localStorage.getItem('xyl3d_player');
let profile = Object.assign({name:'转校生', gender:'m'},
JSON.parse(localStorage.getItem('xyl3d_player')||'{}'));
if (profile.gender!=='f') profile.gender='m';
if (!String(profile.name||'').trim()) profile.name='转校生';
// 偏好：灵敏度/画质/AI 语音
const prefs = Object.assign({sens:1, quality:'high', charMode:'model', timeOfDay:'dusk', weather:'clear', joyOn:true, nameOn:true, voiceOn:true, sfxOn:true, sfxVol:0.7, textLang:'zh', voiceLang:'zh', ttsProvider:'bailian',
ttsBase:'https://dashscope.aliyuncs.com', ttsKey:'', ttsModel:'cosyvoice-v3.5-flash',
voices:{znyx:'',cyjg:'',ljy:'',ctrx:''}}, JSON.parse(localStorage.getItem('xyl3d_prefs')||'{}'));
prefs.voices = Object.assign({znyx:'',cyjg:'',ljy:'',ctrx:''}, prefs.voices||{});
const LANGS={zh:{name:'中文',hint:'zh',boost:'Chinese'},ja:{name:'日语',hint:'ja',boost:'Japanese'},
en:{name:'英语',hint:'en',boost:'English'},ko:{name:'韩语',hint:'ko',boost:'Korean'}};
function langOf(c){ return LANGS[c]?c:'zh'; }
function savePrefs(){ localStorage.setItem('xyl3d_prefs',JSON.stringify(prefs)); }
// 对话朗读/请求前现读最新保存的语音配置，设置改完立即生效，不吃旧缓存
function reloadPrefs(){ try{ const saved=JSON.parse(localStorage.getItem('xyl3d_prefs')||'null');
if (saved){ Object.assign(prefs,saved); prefs.voices=Object.assign({znyx:'',cyjg:'',ljy:'',ctrx:''},saved.voices||{}); } }catch(e){} }
// 把设置表单里的语音字段同步进 prefs 并保存（改动即生效，不用等点保存）
function syncVoicePrefsFromForm(){
const g=id=>document.getElementById(id);
if (!g('cfgVoiceLang')) return;
prefs.voiceOn=g('cfgVoiceOn').value==='on';
prefs.ttsProvider=g('cfgTtsProvider').value;
prefs.voiceLang=langOf(g('cfgVoiceLang').value);
if (g('cfgTextLang')) prefs.textLang=langOf(g('cfgTextLang').value);
prefs.ttsBase=g('cfgTtsBase').value.trim()||'https://dashscope.aliyuncs.com';
prefs.ttsKey=cleanApiKey(g('cfgTtsKey').value);
prefs.ttsModel=g('cfgTtsModel').value.trim()||(prefs.ttsProvider==='openai'?'tts-1':'cosyvoice-v3.5-flash');
prefs.voices={ znyx:g('cfgVoiceZnyx').value.trim(), cyjg:g('cfgVoiceCyjg').value.trim(), ljy:g('cfgVoiceLjy').value.trim(), ctrx:g('cfgVoiceCtrx').value.trim() };
voiceWarned={}; savePrefs();
}
// 自动存档恢复：对话上下文 / 剧情记录 / 位置视角
try{ const h=JSON.parse(localStorage.getItem('xyl3d_hist')||'null');
if (h) for (const k in histories) if (Array.isArray(h[k])) histories[k]=h[k].slice(-30); }catch(e){}
let logEntries=[]; try{ logEntries=JSON.parse(localStorage.getItem('xyl3d_log')||'[]')||[]; }catch(e){}
const savedPos=(()=>{ try{return JSON.parse(localStorage.getItem('xyl3d_pos')||'null')}catch(e){return null} })();
function saveState(){
try{
localStorage.setItem('xyl3d_hist',JSON.stringify(histories));
localStorage.setItem('xyl3d_log',JSON.stringify(logEntries.slice(-300)));
if (typeof player!=='undefined') localStorage.setItem('xyl3d_pos',
JSON.stringify({x:player.pos.x,z:player.pos.z,yaw:player.yaw,pitch:player.pitch}));
}catch(e){}
}
function pushLog(who,text){
logEntries.push({who,text,t:Date.now()});
if (logEntries.length>300) logEntries=logEntries.slice(-300);
}
let started = false, talkingTo = null, busy = false;

/* ================= 场景 ================= */
const renderer = new THREE.WebGLRenderer({antialias:true});
const IS_TOUCH = matchMedia('(pointer:coarse)').matches;
renderer.setPixelRatio(Math.min(devicePixelRatio, IS_TOUCH?1.6:2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('scene').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xa8749c, 50, 140);
const camera = new THREE.PerspectiveCamera(66, innerWidth/innerHeight, 0.1, 300);

// 天空（渐变穹顶，颜色随昼夜切换，见 applyEnv）
let skyMat, sunDisc, sunGlow;
{
skyMat = new THREE.ShaderMaterial({
side: THREE.BackSide, depthWrite:false, fog:false,
uniforms:{ uTop:{value:new THREE.Color(0.16,0.14,0.38)},
uMid:{value:new THREE.Color(0.55,0.32,0.55)}, uLow:{value:new THREE.Color(1.0,0.55,0.35)} },
vertexShader:'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
fragmentShader:`varying vec3 vP; uniform vec3 uTop,uMid,uLow;
void main(){
float h = normalize(vP).y;
vec3 c = h>0.25? mix(uMid,uTop,smoothstep(0.25,0.75,h)): mix(uLow,uMid,smoothstep(-0.05,0.25,h));
gl_FragColor=vec4(c,1.0);
}`
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(220,24,16), skyMat));
// 落日（夜晚变月亮、白天升高变太阳，位置颜色由 applyEnv 调）
sunDisc = new THREE.Mesh(new THREE.CircleGeometry(9,32),
new THREE.MeshBasicMaterial({color:0xffc98a, fog:false, transparent:true, opacity:.95}));
sunDisc.position.set(-38,13,-150); sunDisc.lookAt(0,2,0); scene.add(sunDisc);
sunGlow = new THREE.Mesh(new THREE.CircleGeometry(20,32),
new THREE.MeshBasicMaterial({color:0xff9a5c, fog:false, transparent:true, opacity:.28}));
sunGlow.position.set(-38,13,-152); sunGlow.lookAt(0,2,0); scene.add(sunGlow);
}
const hemiLight = new THREE.HemisphereLight(0xdcc2ff, 0x6a4a5e, 1.45);
scene.add(hemiLight);
const sunLight = new THREE.DirectionalLight(0xffc08a, 2.1);
sunLight.position.set(-25,26,-40); sunLight.castShadow = true;
// 阴影贴图：桌面 2048 / 手机 1024（画质档在 applyQuality 里再调）；相机收紧并跟随玩家（见 tick），
// 范围小了每像素覆盖的地面才细，影子边缘不锯齿。黄昏太阳低=长影，白天高=短影，夜晚月光影。
sunLight.shadow.mapSize.set(IS_TOUCH?1024:2048, IS_TOUCH?1024:2048);
sunLight.shadow.camera.left=-24; sunLight.shadow.camera.right=24;
sunLight.shadow.camera.top=28; sunLight.shadow.camera.bottom=-28;
sunLight.shadow.camera.near=1; sunLight.shadow.camera.far=130;
sunLight.shadow.bias=-0.0004; sunLight.shadow.normalBias=0.03;
scene.add(sunLight); scene.add(sunLight.target);
let sunOffset=[-25,26,-40]; // applyEnv 按时段改，tick 里光源=玩家位置+偏移，影子始终罩住玩家周边

/* ---- 地面：马路 / 人行道 / 斑马线 ---- */
function canvasTex(w,h,draw,rx=1,ry=1){
const c=document.createElement('canvas'); c.width=w; c.height=h;
draw(c.getContext('2d'),w,h);
const t=new THREE.CanvasTexture(c);
t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rx,ry);
t.anisotropy=8; t.colorSpace=THREE.SRGBColorSpace;
return t;
}
{
const roadTex = canvasTex(256,256,(g,w,h)=>{
g.fillStyle='#575263'; g.fillRect(0,0,w,h);
for(let i=0;i<2600;i++){ g.fillStyle=`rgba(${140+Math.random()*60},${135+Math.random()*50},${160+Math.random()*50},${Math.random()*.14})`;
g.fillRect(Math.random()*w,Math.random()*h,2,2);}
g.fillStyle='rgba(255,220,130,.85)'; g.fillRect(w/2-3,18,6,96); // 中央虚线
},1,26);
const road = new THREE.Mesh(new THREE.PlaneGeometry(8,90),
new THREE.MeshStandardMaterial({map:roadTex, roughness:.95}));
road.rotation.x=-Math.PI/2; road.receiveShadow=true; scene.add(road);

const walkTex = canvasTex(256,256,(g,w,h)=>{
g.fillStyle='#ab9fb4'; g.fillRect(0,0,w,h);
g.strokeStyle='rgba(60,50,75,.55)'; g.lineWidth=3;
for(let i=0;i<=4;i++){ g.beginPath();g.moveTo(i*64,0);g.lineTo(i*64,h);g.stroke();
g.beginPath();g.moveTo(0,i*64);g.lineTo(w,i*64);g.stroke();}
for(let i=0;i<1500;i++){ g.fillStyle=`rgba(50,42,66,${Math.random()*.16})`;
g.fillRect(Math.random()*w,Math.random()*h,2,2);}
},1.6,44);
for (const s of [-1,1]){
const walk = new THREE.Mesh(new THREE.BoxGeometry(3.4,0.14,90),
new THREE.MeshStandardMaterial({map:walkTex, roughness:.95}));
walk.position.set(s*5.7,0.07,0); walk.receiveShadow=true; scene.add(walk);
// 路缘石黄黑条
const curbTex = canvasTex(128,16,(g,w,h)=>{ for(let i=0;i<8;i++){ g.fillStyle=i%2?'#2c2c34':'#e8b93c'; g.fillRect(i*16,0,16,h);}},40,1);
const curb = new THREE.Mesh(new THREE.BoxGeometry(0.24,0.15,90),
new THREE.MeshStandardMaterial({map:curbTex}));
curb.position.set(s*4.05,0.075,0); curb.receiveShadow=true; scene.add(curb);
}
// 斑马线
const zebra = new THREE.Group();
for(let i=0;i<7;i++){
const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.72,3.1),
new THREE.MeshStandardMaterial({color:0xf2ead8, roughness:.9}));
stripe.rotation.x=-Math.PI/2; stripe.position.set(-3.3+i*1.1,0.012,5.2);
stripe.receiveShadow=true; zebra.add(stripe);
}
scene.add(zebra);
}

/* ---- 建筑 ---- */
const SHOPS = ['常家豆浆铺','学院路书店','便利店','面包房','文具店','奶茶店','眼镜店','花店','面馆','照相馆'];
const shopSpots=[]; // {name,x,z} 供进店互动
function buildingTexture(base, litRatio){
return canvasTex(256,512,(g,w,h)=>{
g.fillStyle=base; g.fillRect(0,0,w,h);
for(let i=0;i<900;i++){ g.fillStyle=`rgba(0,0,0,${Math.random()*.08})`;
g.fillRect(Math.random()*w,Math.random()*h,3,3);}
const cols=5, rows=11;
for(let r=0;r<rows;r++) for(let c=0;c<cols;c++){
const x=18+c*46, y=22+r*44;
const lit = Math.random()<litRatio;
g.fillStyle = lit? (Math.random()<.7?'#ffe3a3':'#d8ecff'): '#4c4468';
g.fillRect(x,y,30,28);
g.fillStyle='rgba(255,255,255,.14)'; g.fillRect(x,y,30,5);
g.strokeStyle='rgba(0,0,0,.35)'; g.strokeRect(x,y,30,28);
}
});
}
{
const palette = ['#8a6f8c','#96787a','#7c779c','#8f7686','#7f6c88','#8c7084','#767091','#9a7f78'];
let shopIdx = 0;
for (const side of [-1,1]){
let z = -42;
while (z < 42){
const depth = 7+Math.random()*5, height = 9+Math.random()*13, width = 6;
const tex = buildingTexture(palette[(Math.random()*palette.length)|0],.42);
const sideMat = new THREE.MeshStandardMaterial({map:tex, roughness:.92});
const roofMat = new THREE.MeshStandardMaterial({color:0x3a3049, roughness:1});
const b = new THREE.Mesh(new THREE.BoxGeometry(width,height,depth),
[sideMat,sideMat,roofMat,roofMat,sideMat,sideMat]);
b.position.set(side*(7.4+width/2), height/2, z+depth/2);
b.castShadow = false; b.receiveShadow = true; scene.add(b); // 建筑投影会罩住整条街，只接收
// 一层店铺招牌
if (Math.random()<.85){
const name = SHOPS[shopIdx++ % SHOPS.length];
const signTex = canvasTex(512,96,(g,w,h)=>{
const hues=['#8a3b5e','#31556e','#6e4a2f','#3f6e4a','#5b3a7d','#7d3a3a'];
g.fillStyle=hues[(Math.random()*hues.length)|0]; g.fillRect(0,0,w,h);
g.strokeStyle='rgba(255,230,180,.8)'; g.lineWidth=4; g.strokeRect(6,6,w-12,h-12);
g.fillStyle='#ffeec9'; g.font='bold 52px "PingFang SC","Microsoft YaHei",sans-serif';
g.textAlign='center'; g.textBaseline='middle'; g.fillText(name,w/2,h/2+2);
});
const sign = new THREE.Mesh(new THREE.PlaneGeometry(depth*.86,1.05),
new THREE.MeshBasicMaterial({map:signTex}));
sign.position.set(side*7.36, 3.1, z+depth/2); shopSpots.push({name,x:side*6.55,z:z+depth/2});
sign.rotation.y = side<0? Math.PI/2: -Math.PI/2;
scene.add(sign);
// 店面玻璃（暖光）
const glassTex = canvasTex(256,128,(g,w,h)=>{
const gr=g.createLinearGradient(0,0,0,h);
gr.addColorStop(0,'#e8a86b'); gr.addColorStop(1,'#9a5f46');
g.fillStyle=gr; g.fillRect(0,0,w,h);
g.fillStyle='rgba(70,40,50,.55)';
for(let i=0;i<5;i++) g.fillRect(14+i*50,58+((i*37)%26),30,70);
g.fillStyle='rgba(255,240,200,.5)'; g.fillRect(0,10,w,16);
g.strokeStyle='rgba(40,26,40,.9)'; g.lineWidth=7;
g.strokeRect(0,0,w,h);
for(let i=1;i<4;i++){ g.beginPath(); g.moveTo(i*w/4,0); g.lineTo(i*w/4,h); g.stroke(); }
});
const glass = new THREE.Mesh(new THREE.PlaneGeometry(depth*.8,2.3),
new THREE.MeshBasicMaterial({map:glassTex}));
glass.position.set(side*7.38, 1.3, z+depth/2);
glass.rotation.y = side<0? Math.PI/2: -Math.PI/2;
scene.add(glass);
}
z += depth + 0.4;
}
}
// 远景楼群剪影
for (let i=0;i<26;i++){
const h = 14+Math.random()*26;
const m = new THREE.Mesh(new THREE.BoxGeometry(8+Math.random()*8,h,8),
new THREE.MeshBasicMaterial({map:buildingTexture('#5d4a78',.5)}));
const ang = (i/26)*Math.PI*2;
m.position.set(Math.sin(ang)*(78+Math.random()*25), h/2, Math.cos(ang)*(78+Math.random()*25));
scene.add(m);
}
}

/* ---- 路灯与行道树 ---- */
const lampGlowTex = canvasTex(128,128,(g)=>{
const gr=g.createRadialGradient(64,64,2,64,64,62);
gr.addColorStop(0,'rgba(255,214,150,.95)'); gr.addColorStop(.35,'rgba(255,180,100,.4)');
gr.addColorStop(1,'rgba(255,160,80,0)');
g.fillStyle=gr; g.fillRect(0,0,128,128);
});
const lampBulbs=[], lampGlows=[], lampLights=[], lampSpots=[], treeGroups=[];
{
const poleMat = new THREE.MeshStandardMaterial({color:0x2e2a3a, roughness:.6, metalness:.5});
for (let z=-36; z<=36; z+=12) for (const s of [-1,1]){
const g = new THREE.Group();
const pole = new THREE.Mesh(new THREE.CylinderGeometry(.06,.08,4.6,8), poleMat);
pole.position.y=2.3; pole.castShadow=true; g.add(pole);
const arm = new THREE.Mesh(new THREE.CylinderGeometry(.045,.045,1.5,8), poleMat);
arm.rotation.z = s*Math.PI/2.25; arm.position.set(-s*.62,4.62,0); arm.castShadow=true; g.add(arm);
const bulb = new THREE.Mesh(new THREE.SphereGeometry(.17,14,12),
new THREE.MeshBasicMaterial({color:0xffe2ae}));
bulb.position.set(-s*1.28,4.78,0); g.add(bulb); lampBulbs.push(bulb);
const glow = new THREE.Sprite(new THREE.SpriteMaterial({map:lampGlowTex, transparent:true, depthWrite:false}));
glow.scale.set(1.9,1.9,1); glow.position.copy(bulb.position); g.add(glow); lampGlows.push(glow);
g.position.set(s*6.7,0.14,z + (s>0?6:0));
scene.add(g); lampSpots.push({x:s*6.7,z:z+(s>0?6:0),bulb,glow,on:true});
}
const trunkMat = new THREE.MeshStandardMaterial({color:0x4a3828, roughness:1});
const leafMats = [0x4e6e4a,0x5d7a4c,0x6e7a45,0x7a6a45].map(c=>
new THREE.MeshStandardMaterial({color:c, roughness:1, flatShading:true}));
// 树位写死在两盏路灯正中间（路灯:左 z=-36..36/12,右错6），与路灯/豆浆铺桌椅/售货机全错开，防穿模
const TREE_SPOTS={ '-1':[-30,-18,-6,6,18,30], '1':[-24,-12,12,24] }; // 右侧 z=0 是豆浆铺门口不种
for (const s of [-1,1]) for (const z of TREE_SPOTS[String(s)]){
const g=new THREE.Group();
const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.10,.17,3.0,7),trunkMat);
trunk.position.y=1.5; trunk.castShadow=true; g.add(trunk); // 树干伸进树冠，杜绝悬空分离
for(let i=0;i<4;i++){
const blob=new THREE.Mesh(new THREE.IcosahedronGeometry(1.08-Math.random()*.22,1),
leafMats[(Math.random()*leafMats.length)|0]);
blob.position.set((Math.random()-.5)*.7, 2.55+Math.random()*.55, (Math.random()-.5)*.7); // 冠底压到树干上段并互相重叠
blob.castShadow=true; g.add(blob);
}
g.position.set(s*6.7,0.14,z); g.userData={x:s*6.7,z,shake:0};
scene.add(g); treeGroups.push(g);
}
}

/* ================= 昼夜与天气 ================= */
// 夜晚路灯真光源（沿街 4 盏点光源，够照亮路面又不拖性能）
for (const [lx,lz] of [[-5.4,-27],[5.4,-9],[-5.4,9],[5.4,27]]){
const pl=new THREE.PointLight(0xffb36b,0,17,1.6); pl.position.set(lx,4.6,lz);
scene.add(pl); lampLights.push(pl);
}
// 雨雪粒子（Points 循环下落，范围覆盖整条街道）
function makePrecip(count,size,color,opacity){
const pos=new Float32Array(count*3);
for (let i=0;i<count;i++){ pos[i*3]=(Math.random()-.5)*20; pos[i*3+1]=Math.random()*15; pos[i*3+2]=(Math.random()-.5)*84; }
const geo=new THREE.BufferGeometry();
geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
const pts=new THREE.Points(geo,new THREE.PointsMaterial({size,color,transparent:true,opacity,depthWrite:false}));
pts.visible=false; pts.frustumCulled=false; scene.add(pts);
return pts;
}
const rainPts=makePrecip(1600,0.04,0xa9c6ff,0.5);
const snowPts=makePrecip(1000,0.09,0xffffff,0.9);
// 豆浆铺蒸汽：桌上碗/摊位位置白色软粒子上升消散（Sprite 逐个调透明度/大小）
const steamTex=canvasTex(128,128,(g)=>{
const gr=g.createRadialGradient(64,64,4,64,64,62);
gr.addColorStop(0,'rgba(255,255,255,.85)'); gr.addColorStop(.55,'rgba(255,255,255,.35)');
gr.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle=gr; g.fillRect(0,0,128,128);
});
const steamSprites=[];
{
const spots=[[6.65,1.02,-5.4],[6.65,1.02,2.7],[7.0,1.25,0.5]]; // 两组桌子 + 店面蒸笼摊位
for (let i=0;i<42;i++){
const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:steamTex,transparent:true,opacity:0,depthWrite:false}));
const base=spots[i%spots.length];
sp.userData={base,phase:Math.random(),speed:0.14+Math.random()*0.12,
  drift:(Math.random()-.5)*0.35,sway:Math.random()*Math.PI*2};
scene.add(sp); steamSprites.push(sp);
}
}
// 樱花飘落：行道树一带粉色花瓣 Points 缓落横飘
const sakuraSpeed=new Float32Array(360).map(()=>0.35+Math.random()*0.5);
const sakuraPts=(()=>{
const count=360,pos=new Float32Array(count*3);
for (let i=0;i<count;i++){ const side=Math.random()<0.5?-1:1;
pos[i*3]=side*(3.5+Math.random()*4.5); pos[i*3+1]=Math.random()*7; pos[i*3+2]=(Math.random()-.5)*80; }
const geo=new THREE.BufferGeometry();
geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
const pts=new THREE.Points(geo,new THREE.PointsMaterial({size:0.16,map:steamTex,color:0xff9ec4,transparent:true,opacity:0.9,depthWrite:false}));
pts.frustumCulled=false; scene.add(pts); return pts;
})();
function updateParticles(dt,t){
// 蒸汽：每颗按相位循环上升、变大、淡出，带横向飘移
for (const sp of steamSprites){
const u=sp.userData; u.phase=(u.phase+dt*u.speed)%1;
const k=u.phase;
sp.position.set(u.base[0]+u.drift*k+Math.sin(t*1.7+u.sway)*0.08*k,
  u.base[1]+k*1.5, u.base[2]+Math.cos(t*1.3+u.sway)*0.08*k);
const sc=0.24+k*0.72; sp.scale.set(sc,sc,1);
sp.material.opacity=Math.sin(k*Math.PI)*0.3;
}
// 樱花：缓落+左右摇摆，落到地面回树冠高度（雨雪天藏起，免得和降水打架）
sakuraPts.visible=prefs.weather==='clear';
if (sakuraPts.visible){
const a=sakuraPts.geometry.attributes.position;
for (let i=0;i<a.count;i++){ let y=a.getY(i)-dt*sakuraSpeed[i]; if(y<0.15){y=6.5+Math.random()*1.5;sakuraSpeed[i]=0.35+Math.random()*0.5;}
a.setY(i,y); a.setX(i,a.getX(i)+Math.sin(t*(1.1+(i%7)*0.23)+i*1.7)*dt*(0.25+(i%5)*0.12)); }
a.needsUpdate=true;
}
}
const charObjs = {}; // 提前声明：applyEnv 首次调用时就要遍历（此时为空，人物建好后填充）
// 模型提亮：立绘是无光照材质（MeshBasicMaterial）永远全亮，模型是标准材质，
// 黄昏太阳在背后时正面只吃半球光，看着比立绘暗一截。修法三件套：
// ① emissiveMap=贴图本身轻微自发光（像立绘一样保底亮度）② color 乘 >1 提亮
// ③ 每人一盏跟随补光打正面（位置在 tick 里按朝向更新）。按时段分档，夜晚不过曝。
const MODEL_BRIGHT = {
colorMul:1.18, roughnessMax:0.85,
emissive:{ dusk:0.42, day:0.28, night:0.36 },
fill:{ dusk:5.5, day:2.5, night:4.5 }, // 补光强度（距离 7、衰减 2，贴身约 1.6m 处打正面）
fillColor:0xffe6d0,
};
const modelMats=[];   // 已加载模型的材质（applyEnv 统一调 emissiveIntensity）
const modelFills=[];  // {light,o} 每人补光
function applyModelBright(){
const tod=ENV_PRESETS[prefs.timeOfDay]?prefs.timeOfDay:'dusk';
for (const m of modelMats) m.emissiveIntensity=MODEL_BRIGHT.emissive[tod];
for (const f of modelFills) f.light.intensity=MODEL_BRIGHT.fill[tod];
}
const ENV_PRESETS={
dusk:{ top:[0.16,0.14,0.38], mid:[0.55,0.32,0.55], low:[1.0,0.55,0.35],
fog:0xa8749c, fogNear:50, fogFar:140, hemiSky:0xdcc2ff, hemiGround:0x6a4a5e, hemiInt:1.45,
sun:0xffc08a, sunInt:2.1, sunPos:[-25,26,-40], disc:0xffc98a, discOp:.95, discPos:[-38,13,-150],
glow:0xff9a5c, glowOp:.28, lamp:0.55 },
day:{ top:[0.22,0.48,0.88], mid:[0.52,0.72,0.94], low:[0.84,0.90,0.96],
fog:0xbcd3e8, fogNear:60, fogFar:170, hemiSky:0xeaf4ff, hemiGround:0x8a7a6a, hemiInt:1.65,
sun:0xfff2d8, sunInt:2.7, sunPos:[20,42,-25], disc:0xfff6da, discOp:.95, discPos:[45,72,-140],
glow:0xfff0c0, glowOp:.18, lamp:0 },
night:{ top:[0.015,0.025,0.09], mid:[0.05,0.07,0.20], low:[0.13,0.10,0.26],
fog:0x14142a, fogNear:34, fogFar:115, hemiSky:0x8fa3ff, hemiGround:0x2a2438, hemiInt:0.55,
sun:0xafc4ff, sunInt:0.5, sunPos:[18,34,-30], disc:0xe8eeff, discOp:.92, discPos:[42,58,-145],
glow:0x9db4ff, glowOp:.16, lamp:1 },
};
function applyEnv(){
const tod=ENV_PRESETS[prefs.timeOfDay]?prefs.timeOfDay:'dusk';
const p=ENV_PRESETS[tod];
const wet=prefs.weather==='rain'||prefs.weather==='snow';
skyMat.uniforms.uTop.value.setRGB(...p.top);
skyMat.uniforms.uMid.value.setRGB(...p.mid);
skyMat.uniforms.uLow.value.setRGB(...p.low);
scene.fog.color.setHex(p.fog);
scene.fog.near=wet?Math.min(p.fogNear,26):p.fogNear;
scene.fog.far=wet?Math.min(p.fogFar,85):p.fogFar;
hemiLight.color.setHex(p.hemiSky); hemiLight.groundColor.setHex(p.hemiGround);
hemiLight.intensity=p.hemiInt*(wet?0.82:1);
sunLight.color.setHex(p.sun); sunLight.intensity=p.sunInt*(wet?0.55:1);
sunOffset=p.sunPos; // 实际位置在 tick 里 = 玩家 + 偏移（阴影相机跟随）
applyModelBright();
// 脚下接触影：真实投影之外再垫一层柔边椭圆保接触感；黄昏影子长、朝太阳反方向偏
const blobCfg={ dusk:{sx:1.5,sz:.62,ox:.34,oz:.52,op:.30},
day:{sx:1.05,sz:.58,ox:.12,oz:.18,op:.26}, night:{sx:1.25,sz:.6,ox:.2,oz:.3,op:.36} }[tod];
for (const id in charObjs){ const bs=charObjs[id].blobShadow; if(!bs) continue;
bs.scale.set(blobCfg.sx,blobCfg.sz,1); bs.position.x=blobCfg.ox; bs.position.z=blobCfg.oz;
bs.material.opacity=blobCfg.op; }
sunDisc.material.color.setHex(p.disc); sunDisc.material.opacity=wet?p.discOp*0.35:p.discOp;
sunDisc.position.set(...p.discPos); sunDisc.lookAt(0,2,0);
sunDisc.scale.setScalar(tod==='night'?0.55:1);
sunGlow.material.color.setHex(p.glow); sunGlow.material.opacity=wet?p.glowOp*0.4:p.glowOp;
sunGlow.position.set(p.discPos[0],p.discPos[1],p.discPos[2]-2); sunGlow.lookAt(0,2,0);
sunGlow.scale.setScalar(tod==='night'?0.6:1);
// 路灯：白天熄、黄昏微亮、夜晚全亮（雨雪天再亮一点）
const lampAmt=Math.min(1,p.lamp+(wet?0.25:0));
for (const b of lampBulbs) b.material.color.setHex(lampAmt>0.05?0xffe2ae:0x9a94a8);
for (const g of lampGlows){ g.material.opacity=lampAmt*0.95; const s=1.2+lampAmt*1.5; g.scale.set(s,s,1); }
for (const pl of lampLights) pl.intensity=lampAmt*26;
if (window.__vendingGlow){ window.__vendingGlow.material.opacity=lampAmt*0.5;
window.__vendingLight.intensity=lampAmt*9; }
rainPts.visible=prefs.weather==='rain';
snowPts.visible=prefs.weather==='snow';
}
applyEnv();
function updatePrecip(dt,t){
if (rainPts.visible){
const a=rainPts.geometry.attributes.position;
for (let i=0;i<a.count;i++){ let y=a.getY(i)-dt*(8.5+(i%9)); if(y<0)y=13+Math.random()*4;
a.setY(i,y); a.setX(i,a.getX(i)+dt*1.1>10?-10:a.getX(i)+dt*1.1); }
a.needsUpdate=true;
}
if (snowPts.visible){
const a=snowPts.geometry.attributes.position;
for (let i=0;i<a.count;i++){ let y=a.getY(i)-dt*(0.9+(i%7)*0.14); if(y<0)y=13+Math.random()*4;
a.setY(i,y); a.setX(i,a.getX(i)+Math.sin(t*(0.9+(i%5)*0.3)+i)*dt*(0.2+(i%4)*0.12)); }
a.needsUpdate=true;
}
}

/* ================= 人物 billboard ================= */
const blobShadowTex = canvasTex(128,128,(g)=>{
const gr=g.createRadialGradient(64,64,4,64,64,62);
gr.addColorStop(0,'rgba(0,0,0,.85)'); gr.addColorStop(.55,'rgba(0,0,0,.45)');
gr.addColorStop(1,'rgba(0,0,0,0)'); g.fillStyle=gr; g.fillRect(0,0,128,128);
});
const texLoader = new THREE.TextureLoader();
texLoader.setCrossOrigin('anonymous');
for (const ch of CHARACTERS){
const group = new THREE.Group();
group.position.set(ch.pos[0], 0.14, ch.pos[1]);
// 脚下接触影（柔边径向渐变，真实投影之外保脚底接触感；时段拉长见 applyEnv）
const shadow = new THREE.Mesh(new THREE.CircleGeometry(.62,24),
new THREE.MeshBasicMaterial({map:blobShadowTex, transparent:true, opacity:.2, depthWrite:false}));
shadow.rotation.x=-Math.PI/2; shadow.position.y=0.015; shadow.scale.set(1.5,.62,1);
shadow.position.x=.34; shadow.position.z=.52;
group.add(shadow);
// 立绘面片
const full = SPRITE_MODE==='local';
const H = (full?1.68:1.35)*(ch.height/1.62), W = full?H*768/1152:H*880/800; // 立绘按身高比例：张1.53<常1.62<李1.70
const mat = new THREE.MeshBasicMaterial({transparent:true, alphaTest:.08, side:THREE.DoubleSide});
const plane = new THREE.Mesh(new THREE.PlaneGeometry(W,H), mat);
plane.position.y = H/2 + (full?0:0.02);
plane.userData.charId = ch.id;
group.add(plane);
scene.add(group);
// 名字牌
const plate = document.createElement('div');
plate.className='nameplate';
plate.innerHTML=`<span class="nm" style="color:${ch.color}">${ch.name}</span><br><span class="tip">按 E 对话</span>`;
document.body.appendChild(plate);
const bubble=document.createElement('div');
bubble.className='emobubble';
document.body.appendChild(bubble);
const facePlane=new THREE.Mesh(new THREE.PlaneGeometry(ch.height*0.195,ch.height*0.146),
new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide}));
facePlane.visible=false; facePlane.renderOrder=3; group.add(facePlane);
charObjs[ch.id] = { ch, group, plane, mat, plate, bubble, facePlane, blobShadow:shadow, expr:'nrm', emoExpr:'nrm', texCache:{}, baseY:plane.position.y};
setExpr(ch.id,'nrm');
}
function setExpr(id, expr){
const o = charObjs[id]; if(!o ||!EXPRS.includes(expr)) return;
o.expr = expr; o.emoExpr = expr;
// 模型模式表情三件套：情绪姿态（tick 里叠骨骼）+ 头顶气泡 + 对话框立绘头像
if (o.bubble){
clearTimeout(o.bubbleTimer);
const sym=(prefs.charMode!=='sprite' && o.model)? EMO_BUBBLE[expr] : null;
if (sym && talkingTo===id){ o.bubble.textContent=sym;
o.bubble.classList.remove('on'); void o.bubble.offsetWidth; o.bubble.classList.add('on');
// 气泡按时消失：惊讶短暂显示后清（姿势一并收回），其余表情几秒后清；换句/对话结束也会清
o.bubbleUntil=performance.now()+(EMO_BUBBLE_MS[expr]||3200); // tick 里按截止时间摘，帧驱动不靠定时器
o.bubbleExpr=expr;
}
else o.bubble.classList.remove('on');
}
if (talkingTo===id) updateDlgAvatar(o.ch, expr);
if (o.texCache[expr]){ o.mat.map=o.texCache[expr]; o.mat.needsUpdate=true; return;}
texLoader.load(spriteUrl(o.ch,expr), t=>{
t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=8;
o.texCache[expr]=t;
if (o.expr===expr){ o.mat.map=t; o.mat.needsUpdate=true;}
}, undefined, ()=>{ /* 加载失败保持旧图 */});
// 预加载其余表情
for (const e of EXPRS) if(!o.texCache[e])
texLoader.load(spriteUrl(o.ch,e), t=>{ t.colorSpace=THREE.SRGBColorSpace; o.texCache[e]=t;});
}


/* 对话框立绘头像：只在模型模式显示（立绘模式街上已能看见表情，不重复；
   无模型的常一江同理）。全身图 CSS 裁上半身，表情随 expr 换图，预加载防闪。 */
const dlgAvatarEl=document.getElementById('dlgAvatar');
const dlgAvatarImg=dlgAvatarEl.querySelector('img');
function updateDlgAvatar(ch, expr){
const o=ch&&charObjs[ch.id];
if (!ch || !o || !o.model || prefs.charMode==='sprite'){ dlgAvatarEl.style.display='none'; return; }
dlgAvatarEl.className = (SPRITE_MODE==='remote'||ch.id==='ctrx')? 'remote':''; // ctrx头像是旧半身图，缩放档同remote免裁脸
const url=spriteUrl(ch, EXPRS.includes(expr)?expr:'nrm');
if (dlgAvatarImg.dataset.url!==url){ dlgAvatarImg.dataset.url=url; dlgAvatarImg.src=url;
dlgAvatarEl.classList.remove('pop'); void dlgAvatarEl.offsetWidth; dlgAvatarEl.classList.add('pop'); }
dlgAvatarEl.style.display='block';
}
/* 模型面部表情：四人 GLB 都没有 morph targets/shape keys，
   用 Canvas 画的眼眉嘴表情面片贴在脸前，随模型朝向+头部看向一起动；
   肤色小贴片盖住原眼嘴，动漫线条读作表情。平常表情不显示。 */
const FACE_TEX={};
function faceTex(expr){
if (FACE_TEX[expr]) return FACE_TEX[expr];
const tex=canvasTex(256,192,(g)=>{
g.clearRect(0,0,256,192);
const skin='rgba(255,228,205,.9)';
const line='#3a2430'; g.lineCap='round'; g.lineJoin='round';
// 眼部/嘴部肤色贴片（盖原五官）
g.fillStyle=skin;
g.beginPath(); g.ellipse(128,82,70,35,0,0,Math.PI*2); g.fill();
g.beginPath(); g.ellipse(128,140,27,19,0,0,Math.PI*2); g.fill();
const eye=(x,y,rx,ry)=>{ g.fillStyle='#fff'; g.beginPath(); g.ellipse(x,y,rx,ry,0,0,Math.PI*2); g.fill();
  g.strokeStyle=line; g.lineWidth=5; g.stroke(); };
const pupil=(x,y,r)=>{ g.fillStyle='#4a2c50'; g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill();
  g.fillStyle='#fff'; g.beginPath(); g.arc(x-r*.35,y-r*.35,r*.32,0,Math.PI*2); g.fill(); };
const arc=(x,y,r,a0,a1,w)=>{ g.strokeStyle=line; g.lineWidth=w||6; g.beginPath(); g.arc(x,y,r,a0,a1); g.stroke(); };
const brow=(x1,y1,x2,y2)=>{ g.strokeStyle=line; g.lineWidth=6; g.beginPath(); g.moveTo(x1,y1); g.lineTo(x2,y2); g.stroke(); };
const blush=(a)=>{ g.fillStyle=`rgba(255,130,160,${a})`;
  for(const x of [52,204]){ g.beginPath(); g.ellipse(x,118,26,12,0,0,Math.PI*2); g.fill(); } };
const mouthSmile=(open)=>{ if(open){ g.fillStyle='#8a3b4a'; g.beginPath();
    g.ellipse(128,146,17,13,0,0,Math.PI); g.fill(); g.strokeStyle=line; g.lineWidth=4; g.stroke(); }
  else arc(128,138,16,0.15*Math.PI,0.85*Math.PI,5); };
if (expr==='hap'){ arc(82,88,20,Math.PI*1.08,Math.PI*1.92,7); arc(174,88,20,Math.PI*1.08,Math.PI*1.92,7);
  brow(62,52,100,46); brow(156,46,194,52); mouthSmile(true); blush(.5); }
else if (expr==='shy'){ arc(82,84,19,Math.PI*0.08,Math.PI*0.92,6); arc(174,84,19,Math.PI*0.08,Math.PI*0.92,6);
  brow(64,58,98,50); brow(158,50,192,58); arc(128,150,9,Math.PI*1.15,Math.PI*1.85,5); blush(.85); }
else if (expr==='sur'){ eye(82,82,21,26); eye(174,82,21,26); pupil(82,84,8); pupil(174,84,8);
  brow(60,42,102,38); brow(154,38,196,42);
  g.strokeStyle=line; g.lineWidth=5; g.beginPath(); g.ellipse(128,146,11,14,0,0,Math.PI*2); g.stroke(); blush(.3); }
else if (expr==='ann'){ brow(60,48,104,68); brow(196,48,152,68);
  arc(82,90,18,Math.PI*1.05,Math.PI*1.75,7); arc(174,90,18,Math.PI*1.25,Math.PI*1.95,7);
  arc(128,156,15,Math.PI*1.18,Math.PI*1.82,6); blush(.45);
  g.strokeStyle='#e04050'; g.lineWidth=7;
  for(const [x,y] of [[216,34],[232,22],[206,52]]){ g.beginPath(); g.moveTo(x-10,y); g.lineTo(x+10,y); g.stroke();
    g.beginPath(); g.moveTo(x,y-10); g.lineTo(x,y+10); g.stroke(); } }
else if (expr==='irr'){ eye(82,86,20,13); eye(174,86,20,13); pupil(88,88,7); pupil(180,88,7);
  brow(62,56,102,62); brow(154,62,194,56);
  g.strokeStyle=line; g.lineWidth=5; g.beginPath(); g.moveTo(112,148); g.lineTo(144,144); g.stroke();
  g.fillStyle='rgba(120,190,255,.9)'; g.beginPath(); g.ellipse(222,66,9,14,0.3,0,Math.PI*2); g.fill(); }
else if (expr==='dis'){ eye(82,84,20,15); eye(174,84,20,15); pupil(68,86,7); pupil(160,86,7);
  brow(62,54,102,60); brow(154,60,194,54);
  g.strokeStyle=line; g.lineWidth=5; g.beginPath(); g.moveTo(110,150); g.lineTo(146,142); g.stroke(); }
else if (expr==='cry'){ arc(82,80,19,Math.PI*0.1,Math.PI*0.9,7); arc(174,80,19,Math.PI*0.1,Math.PI*0.9,7);
  brow(62,52,100,62); brow(156,62,194,52);
  g.strokeStyle=line; g.lineWidth=5; g.beginPath();
  for(let i=0;i<=4;i++){ const x=108+i*10,y=148+(i%2?6:-2); i?g.lineTo(x,y):g.moveTo(x,y); } g.stroke();
  g.fillStyle='rgba(110,185,255,.85)';
  for(const x of [66,190]){ g.beginPath(); g.ellipse(x,118,11,30,0,0,Math.PI*2); g.fill(); }
  blush(.5); }
});
FACE_TEX[expr]=tex; return tex;
}
function preloadAvatar(ch){ for (const e of EXPRS){ const i=new Image(); i.src=spriteUrl(ch,e); } }
applyEnv(); // 人物已建好，按存档时段刷接触影/提亮（首次调用时 charObjs 还空）
/* 喂香肠：肉粉色胶囊（圆柱两头半圆）递到嘴边，嚼几下再收回 */
const sausage=new THREE.Mesh(new THREE.CapsuleGeometry(0.035,0.16,6,14),
new THREE.MeshStandardMaterial({color:0xe58a7a,roughness:0.55}));
sausage.castShadow=true; sausage.visible=false; scene.add(sausage);
let feedState=null; // {id,t0}
/* ================= 3D 模型角色（有 model 的角色用真模型，立绘作加载前/失败兜底） ================= */
const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);
// 动画微调（可爱小女生风）：速度参数（1=原速）
// 待机放慢=轻微呼吸小幅晃；走路略快=小碎步轻快；跑步略快=活泼；说话手势略慢更自然
const MODEL_ANIM_SPEED = { idle:0.8, talk:0.95, walk:1.2, run:1.15, jump:1 };
// 脚尖外旋修正：Meshy 走/跑动画内八严重，给脚骨加外旋偏移（度），脚尖朝前微外八
// 待机/说话原动画脚尖本就朝前微外八，只需小修正；走/跑内八重，用大修正
const FOOT_OUT_DEG = { idle:-5, talk:-5, walk:16, run:16, jump:6 };
// 待机/说话可爱内八站姿（与走跑修正分开）：大腿内旋+微内收、小腿内旋、脚尖微内八
// 膝盖微微内扣靠大腿绕竖轴内旋（朝向）+ 绕朝向轴内收（膝盖靠拢）两件套；
// 走/跑/跳为 0，保持脚尖朝前。数值是满档角度，legInCur 平滑过渡不跳变。
const LEG_IN = { idle:1, talk:1, walk:0, run:0, jump:0 };
const LEG_IN_DEG = { thighY:7, shinY:3, thighAdd:2.5 }; // 脚尖总内八≈大腿7+小腿3+脚5=15°
// 可爱小女生跑姿：双臂微微外张+肘微屈+手腕放松，随步频左右小幅外摆（度，可调）
// upper=上臂外展，fore=前臂外摆，elbow=肘部前屈，hand=手腕外松，sway=随周期摆动幅度
const ARM_OUT = {
idle:{ upper:-4, fore:-2, elbow:2, hand:0, sway:0.3 }, // 原动画手臂外张，负值内收贴身垂放，手心朝大腿
walk:{ upper:-1, fore:0, elbow:3, hand:0, sway:1 },    // 贴近身体前后摆，不外张
run:{ upper:8, fore:4, elbow:8, hand:2, sway:3 },      // 小女生跑姿，只微微外摆别过头
talk:{ upper:-3, fore:-1, elbow:0, hand:0, sway:0 },   // 说话手势自然，胳膊收贴不外张
jump:{ upper:12, fore:6, elbow:6, hand:3, sway:0 },    // 跳起双臂张开，可爱轻盈
};
/* 表情情绪姿态（照三人全身立绘各表情姿势复刻，骨骼偏移能做到几分做几分）
   角度均为世界轴偏移（度）：headP 头前倾+/后仰-，headY 头左转+/右转-，headR 头右倾+/左倾-
   spineP 上身前倾，raise 手臂前抬，out 手臂外展（负=内收），bend 肘前屈，yaw 前臂内收横过身体
   raise/out/bend/yaw 为双臂同值，raiseL 等单侧键覆盖；bounce 开心小跳，shake 哭肩抖，
   tap 脚尖点地，wave 摆手，sway 害羞轻晃。只在对话且模型模式时叠加，平滑过渡。 */
const EMO_POSE={
nrm:{},
// 开心：张宁远/李佳瑜双手合胸前倾、膝并拢；常一江胜利手势+叉腰（单侧覆盖）
hap:{headP:6,spineP:7,raise:47,out:-8,bend:85,yaw:27,bounce:1},
// 害羞：低头、双手身前捏裙摆/攥下摆、缩肩、膝内扣
shy:{headP:21,headY:9,spineP:9,raise:19,out:-9,bend:32,yaw:24,sway:1},
// 惊讶：后仰、双手抬到胸前/耳机边
sur:{headP:-11,spineP:-8,raise:54,out:5,bend:90,yaw:12},
// 生气：张宁远/李佳瑜抱臂；常一江叉腰前倾（单侧覆盖）
ann:{headP:5,headY:-7,headR:5,spineP:4,raise:31,out:-13,bend:102,yaw:40},
// 烦躁：张宁远托腮斜瞥+另一臂抱臂；李佳瑜扶额/推眼镜；常一江抓后脑勺（单侧覆盖）
irr:{headP:7,headY:-11,headR:7,spineP:3,raiseL:27,outL:-11,bendL:96,yawL:36,
     raiseR:36,outR:-4,bendR:120,yawR:15},
// 嫌弃：张宁远/常一江摆手、下巴微抬斜睥；李佳瑜推眼镜+抱臂（单侧覆盖）
dis:{headP:-7,headY:-13,headR:6,spineP:-2,raiseL:8,outL:-4,bendL:16,yawL:6,
     raiseR:50,outR:19,bendR:44,yawR:0,wave:1},
// 哭：低头、肩抖；张宁远攥裙摆，常一江/李佳瑜抹泪（单侧覆盖）
cry:{headP:25,spineP:11,raise:17,out:-7,bend:24,yaw:18,shake:1},
};
const EMO_POSE_CHAR={
znyx:{ ann:{tap:1} }, // 生气抱臂+脚尖点地
cyjg:{
 hap:{headR:6,spineP:4,raiseL:-7,outL:27,bendL:58,yawL:8,   // 左手叉腰
      raiseR:58,outR:6,bendR:34,yawR:0},                    // 右手胜利手势前伸
 ann:{headP:7,headY:0,headR:0,spineP:9,raise:-9,out:31,bend:64,yaw:7}, // 双手叉腰前倾
 irr:{headP:9,headY:11,headR:-6,raiseL:7,outL:-3,bendL:20,yawL:4,     // 左手插兜
      raiseR:24,outR:56,bendR:132,yawR:0},                            // 右手抓后脑勺
 dis:{raiseL:7,outL:-3,bendL:20,yawL:4},                              // 左手插兜，右手摆手
 cry:{raiseL:10,outL:-5,bendL:16,yawL:6,raiseR:42,outR:2,bendR:126,yawR:13}, // 右臂抹泪
},
ctrx:{
 hap:{headP:2,spineP:3,bounce:1.6}, // 开心：原地小跳（导演拍板通过），双手合胸前倾照通用
 shy:{headP:24,headY:12,spineP:11,sway:1.4}, // 害羞：低头捏裙摆，晃得更明显
 ann:{headP:6,headY:0,headR:0,spineP:10,raiseL:-9,outL:31,bendL:64,yawL:7, // 左手叉腰
      raiseR:52,outR:8,bendR:18,yawR:0,tap:1}, // 右手叉腰指人+脚尖点地（导演训话）
 irr:{headP:4,headY:-13,headR:9,raiseL:-9,outL:31,bendL:64,yawL:7, // 左手叉腰
      raiseR:44,outR:16,bendR:30,yawR:0,wave:1}, // 右手不耐烦摆手赶人
 dis:{headP:-9,headY:-15,headR:7,raiseL:-9,outL:31,bendL:64,yawL:7}, // 叉腰抬下巴斜睥，右手摆手照通用
 cry:{headP:27,spineP:12,shake:1.3}, // 哭：低头攥裙摆，肩抖更明显
},
ljy:{
 irr:{headP:11}, // 扶额叹气，头更低
 dis:{headP:-2,headY:-11,headR:8,raiseL:28,outL:-12,bendL:98,yawL:38, // 左臂抱臂
      raiseR:38,outR:-3,bendR:121,yawR:9,wave:0},                     // 右手推眼镜
 cry:{raiseL:10,outL:-5,bendL:16,yawL:6,raiseR:42,outR:2,bendR:124,yawR:12}, // 抹眼泪
},
};
const EMO_KEYS=['headP','headY','headR','spineP','spineR','raiseL','raiseR','outL','outR',
'bendL','bendR','yawL','yawR','bounce','shake','tap','wave','sway'];
function emoPoseFor(id,expr){
const p={}; for (const k of EMO_KEYS) p[k]=0;
const apply=src=>{ if(!src) return;
for (const s of ['raise','out','bend','yaw']) if (src[s]!==undefined){ p[s+'L']=src[s]; p[s+'R']=src[s]; }
for (const k of EMO_KEYS) if (src[k]!==undefined) p[k]=src[k]; };
apply(EMO_POSE[expr]); apply(EMO_POSE_CHAR[id]&&EMO_POSE_CHAR[id][expr]);
return p;
}
// 头顶情绪气泡符号（照立绘自带符号：开心星星/惊讶感叹号/生气怒气/烦躁叹气云/哭泪滴）
const EMO_BUBBLE={hap:'✨',shy:'💗',sur:'❗',ann:'💢',irr:'💨',dis:'✋',cry:'💧'};
const EMO_BUBBLE_MS={sur:1600,hap:2600,shy:3200,ann:3200,irr:3200,dis:3200,cry:3600}; // 气泡显示时长(ms)
function applyCharMode(){
for (const ch of CHARACTERS){
const o=charObjs[ch.id];
if (!o.model) continue;
const useModel = prefs.charMode!=='sprite';
o.model.visible = useModel;
if (o.fillLight) o.fillLight.visible = useModel;
// 模型模式藏立绘面片（保留作点击判定）；立绘模式恢复
o.mat.opacity = useModel?0:1; o.mat.depthWrite = !useModel; o.mat.needsUpdate=true;
if (!useModel && o.bubble) o.bubble.classList.remove('on');
}
if (talkingTo){ const o=charObjs[talkingTo]; if (o) updateDlgAvatar(o.ch,o.expr); }
}
function playModelAnim(o, name){
if (!o.actions || o.curAnim===name || !o.actions[name]) return;
const next=o.actions[name];
next.reset().fadeIn(0.35).play();
if (o.curAnim && o.actions[o.curAnim]) o.actions[o.curAnim].fadeOut(0.35);
o.curAnim=name;
}
// 待机动画重定向：李佳瑜模型没有待机，借张宁远 Idle_3。
// 两模型同为 Mixamo 骨骼（骨骼名一致，GLTFLoader 已去掉冒号），轨道名直接对得上；
// 只借旋转轨道 + Hips 位移（按双方 Hips 静息高度比例缩放），
// 其余骨骼位移不借，避免把对方骨长/站姿比例套过来导致拉伸。
let donorIdle=null; // {clip, hipsY}
function ensureRetargetedIdle(o){
if (!donorIdle || o.hasOwnIdle || o.idleRetargeted || !o.mixer) return;
const ratio=(o.hipsRestY>0 && donorIdle.hipsY>0)? o.hipsRestY/donorIdle.hipsY : 1;
const tracks=[];
for (const t of donorIdle.clip.tracks){
if (t.name.endsWith('.quaternion')) tracks.push(t.clone());
else if (t.name.endsWith('Hips.position')){
const c=t.clone();
for (let i=0;i<c.values.length;i++) c.values[i]*=ratio;
tracks.push(c);
}
}
if (!tracks.length) return;
const clip=new THREE.AnimationClip('Idle_3_retargeted', donorIdle.clip.duration, tracks);
const act=o.mixer.clipAction(clip);
act.timeScale=MODEL_ANIM_SPEED.idle||1;
o.actions.idle=act;
o.idleRetargeted=true;
o.idleSource='retargeted';
// 若当前正拿说话手势兜底待机，立刻切到借来的待机（走路/说话中则等自然切回）
if (o.curAnim==='idle'){
act.reset().fadeIn(0.35).play();
if (o.actions.talk) o.actions.talk.fadeOut(0.35);
}
}
for (const ch of CHARACTERS){
if (!ch.model) continue;
const o=charObjs[ch.id];
gltfLoader.load(ch.model, gltf=>{
const model=gltf.scene;
// Meshy 导出本身约 1.6m 高、脚底在原点（骨骼厘米制经 Armature 0.01 缩放），
 // 不能用几何包围盒归一（蒙皮网格包围盒会被 Armature 缩放误导放大百倍）
model.scale.setScalar(1.01*(ch.height/1.62)); // 身高排序 张1.53<常1.62<李1.70，脚底仍在原点贴地
model.position.y=0;
model.traverse(n=>{
n.userData.charId=ch.id;
if (n.isMesh){ n.castShadow=true; n.receiveShadow=true; n.frustumCulled=false;
 // 提亮：emissiveMap 用贴图本身保底亮度（对齐立绘观感），color 乘亮、粗糙度封顶
 const mats=Array.isArray(n.material)?n.material:[n.material];
 for (const m of mats){ if(!m || modelMats.includes(m)) continue;
   if (m.map){ m.emissiveMap=m.map; m.emissive=new THREE.Color(0xffffff); }
   if (m.color) m.color.setRGB(MODEL_BRIGHT.colorMul,MODEL_BRIGHT.colorMul,MODEL_BRIGHT.colorMul);
   if ('roughness' in m) m.roughness=Math.min(m.roughness??1,MODEL_BRIGHT.roughnessMax);
   if ('metalness' in m) m.metalness=0;
   modelMats.push(m); }
}
if (n.name.endsWith('Hips')) o.hipsRestY=n.position.y;
if (n.name.endsWith('LeftFoot')) o.footL=n;
if (n.name.endsWith('RightFoot')) o.footR=n;
if (n.name.endsWith('LeftUpLeg')) o.upLegL=n;
if (n.name.endsWith('RightUpLeg')) o.upLegR=n;
if (n.name.endsWith('LeftLeg')) o.shinL=n;
if (n.name.endsWith('RightLeg')) o.shinR=n;
if (n.name.endsWith('LeftArm')) o.armL=n;
if (n.name.endsWith('RightArm')) o.armR=n;
if (n.name.endsWith('LeftForeArm')) o.foreL=n;
if (n.name.endsWith('RightForeArm')) o.foreR=n;
if (n.name.endsWith('LeftHand')) o.handL=n;
if (n.name.endsWith('RightHand')) o.handR=n;
if (n.name.endsWith('Head')) o.head=n;
if (n.name.endsWith('Neck')) o.neck=n;
if (n.name.endsWith('Spine2')) o.spine=n;
else if (!o.spine && (n.name.endsWith('Spine1')||n.name.endsWith('Spine'))) o.spine=n;
});
o.group.add(model);
o.model=model;
// 专属补光：贴身正面打光（位置在 tick 里跟随朝向），不投阴影省性能
o.fillLight=new THREE.PointLight(MODEL_BRIGHT.fillColor,0,7,2);
scene.add(o.fillLight); modelFills.push({light:o.fillLight,o});
applyModelBright();
o.mixer=new THREE.AnimationMixer(model);
o.actions={};
const pick=(...names)=>{ for (const n of names){ const c=gltf.animations.find(a=>a.name===n); if(c) return c; } return null; };
const ownIdle=pick('Idle_3','Idle_15','Idle_9')||gltf.animations.find(a=>/^Idle/.test(a.name))||null;
o.hasOwnIdle=!!ownIdle;
o.idleSource=ownIdle?'own':'talk-fallback'; // 无待机者先说话兜底，捐赠待机到位后 ensureRetargetedIdle 替换
const clips={ idle:ownIdle||pick('Talk_with_Hands_Open'), talk:pick('Talk_with_Hands_Open'),
walk:pick('Walking_Woman','Walking'), run:pick('Running','run_fast_5_inplace'), jump:pick('Happy_jump_f') };
for (const k in clips) if (clips[k]){ o.actions[k]=o.mixer.clipAction(clips[k]); o.actions[k].timeScale=MODEL_ANIM_SPEED[k]||1; }
o.curAnim=null;
playModelAnim(o,'idle');
if (ownIdle && ownIdle.name==='Idle_3' && !donorIdle){ // 捐赠待机只认张宁远 Idle_3，常一江 Idle_9 自用不当捐赠源
donorIdle={clip:ownIdle, hipsY:o.hipsRestY};
for (const c2 of CHARACTERS) ensureRetargetedIdle(charObjs[c2.id]);
} else ensureRetargetedIdle(o);
// 模型到位后按人物表现开关决定显模型还是立绘（加载失败则一直立绘兜底）
o.modelReady=true;
applyCharMode();
}, undefined, err=>{ console.warn('模型加载失败，保留立绘', ch.id, err); });
}


/* ================= 街道道具：常家豆浆铺门口桌椅 ================= */
// 豆浆铺固定在 +x 侧 z≈0.5（常一江家），招牌/店面玻璃盖在随机建筑前，保证桌椅有店可依
const PROP_OBSTACLES=[[6.65,-5.4],[6.65,2.7],[6.85,-8.5]]; // 溜达选点避让
{
const signTex=canvasTex(512,96,(g,w,h)=>{ g.fillStyle='#6e4a2f'; g.fillRect(0,0,w,h);
g.strokeStyle='rgba(255,230,180,.8)'; g.lineWidth=4; g.strokeRect(6,6,w-12,h-12);
g.fillStyle='#ffeec9'; g.font='bold 52px "PingFang SC","Microsoft YaHei",sans-serif';
g.textAlign='center'; g.textBaseline='middle'; g.fillText('常家豆浆铺',w/2,h/2+2); });
const sign=new THREE.Mesh(new THREE.PlaneGeometry(7.6,1.05),new THREE.MeshBasicMaterial({map:signTex}));
sign.position.set(7.30,3.1,0.5); sign.rotation.y=-Math.PI/2; scene.add(sign);
const glassTex=canvasTex(256,128,(g,w,h)=>{ const gr=g.createLinearGradient(0,0,0,h);
gr.addColorStop(0,'#e8a86b'); gr.addColorStop(1,'#9a5f46'); g.fillStyle=gr; g.fillRect(0,0,w,h);
g.fillStyle='rgba(70,40,50,.55)'; for(let i=0;i<5;i++) g.fillRect(14+i*50,58+((i*37)%26),30,70);
g.fillStyle='rgba(255,240,200,.5)'; g.fillRect(0,10,w,16);
g.strokeStyle='rgba(40,26,40,.9)'; g.lineWidth=7; g.strokeRect(0,0,w,h);
for(let i=1;i<4;i++){ g.beginPath(); g.moveTo(i*w/4,0); g.lineTo(i*w/4,h); g.stroke(); } });
const glass=new THREE.Mesh(new THREE.PlaneGeometry(7.2,2.3),new THREE.MeshBasicMaterial({map:glassTex}));
glass.position.set(7.33,1.3,0.5); glass.rotation.y=-Math.PI/2; scene.add(glass);
}
// 道具模型归一：按目标高度缩放、XZ 居中、脚底落人行道面 y=0.14，投/收阴影
function loadProp(url,targetH,spots){
gltfLoader.load(url,gltf=>{
const proto=gltf.scene;
proto.traverse(n=>{ if(n.isMesh){ n.castShadow=true; n.receiveShadow=true; } });
const box=new THREE.Box3().setFromObject(proto);
const size=box.getSize(new THREE.Vector3()), center=box.getCenter(new THREE.Vector3());
const sc=targetH/Math.max(size.y,0.001);
for (const [x,z,ry] of spots){
const m=proto.clone(true);
// 接触影贴地（真实投影之外保贴地感）
const blob=new THREE.Mesh(new THREE.CircleGeometry(Math.max(size.x,size.z)*sc*0.62,24),
new THREE.MeshBasicMaterial({map:blobShadowTex,transparent:true,opacity:0.32,depthWrite:false}));
blob.rotation.x=-Math.PI/2; blob.position.set(x,0.155,z); scene.add(blob);
m.scale.setScalar(sc);
m.position.set(x-center.x*sc,0.14-box.min.y*sc,z-center.z*sc);
m.rotation.y=ry||0;
scene.add(m);
}
window.__propsReady=(window.__propsReady||0)+1;
},undefined,err=>console.warn('道具模型加载失败',url,err));
}
// 两组：一桌配三凳（靠店面一侧不放凳，免得堵门），贴店面摆不挡溜达带
loadProp('assets/models/breakfast-table.glb',0.78,[[6.65,-5.4,0.3],[6.65,2.7,-0.2]]);
loadProp('assets/models/soy-stool.glb',0.45,[
[6.65,-6.15,0],[6.65,-4.65,2.8],[5.95,-5.4,1.2],
[6.65,1.95,0.5],[6.65,3.45,3.1],[5.95,2.7,-1.0]]);
// 售货机摆街边（豆浆铺同侧往南，贴店面朝马路）
loadProp('assets/models/vending.glb',1.85,[[6.85,-8.5,-Math.PI/2]]);
// 售货机发光面：夜晚橱窗透光（光晕+点光源，applyEnv 按路灯量调）
const vendingGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:steamTex,color:0xbfe3ff,transparent:true,opacity:0,depthWrite:false}));
vendingGlow.scale.set(2.2,2.6,1); vendingGlow.position.set(6.35,1.15,-8.5); scene.add(vendingGlow);
const vendingLight=new THREE.PointLight(0xbfe3ff,0,7,1.6);
vendingLight.position.set(6.1,1.2,-8.5); scene.add(vendingLight);
window.__vendingGlow=vendingGlow; window.__vendingLight=vendingLight;

/* ================= 街道小猫：随机行为（躺/撒娇伸懒腰/坐/走/叫） ================= */
const cat={group:new THREE.Group(),pos:[5.2,6.5],state:'idle',t:3,target:null,yaw:0,mixer:null,actions:{},cur:null,ready:false,petT:0,meowT:0};
let catAff=+(localStorage.getItem('xyl3d_cat_aff')||0);
const catHeart=new THREE.Sprite(new THREE.SpriteMaterial({map:canvasTex(128,128,g=>{g.font='92px serif';g.textAlign='center';g.fillText('💗',64,96);}),transparent:true,opacity:0,depthWrite:false}));
catHeart.scale.set(0.42,0.42,1); scene.add(catHeart); let catHeartT=0;
cat.group.position.set(cat.pos[0],0.14,cat.pos[1]); scene.add(cat.group);
{
const blob=new THREE.Mesh(new THREE.CircleGeometry(0.34,24),
new THREE.MeshBasicMaterial({map:blobShadowTex,transparent:true,opacity:0.32,depthWrite:false}));
blob.rotation.x=-Math.PI/2; blob.position.y=0.015; cat.group.add(blob);
}
function catPlay(name){
if (!cat.actions[name]||cat.cur===name) return;
const next=cat.actions[name];
if (cat.cur&&cat.actions[cat.cur]) cat.actions[cat.cur].fadeOut(0.35);
next.reset().fadeIn(0.35).play(); cat.cur=name;
}
gltfLoader.load('assets/models/cat.glb',gltf=>{
const m=gltf.scene;
m.traverse(n=>{ if(n.isMesh){ n.castShadow=true; n.receiveShadow=true; } });
const box=new THREE.Box3().setFromObject(m);
const size=box.getSize(new THREE.Vector3());
const sc=0.34/Math.max(size.y,0.001); // 站高约34cm
m.scale.setScalar(sc);
m.position.y=-box.min.y*sc+0.015; // 脚底贴地留1.5cm,动画下沉不陷地
cat.group.add(m); cat.model=m;
cat.mixer=new THREE.AnimationMixer(m);
for (const clip of gltf.animations) cat.actions[clip.name]=cat.mixer.clipAction(clip);
cat.ready=true; catPlay('cat_idle');
window.__catReady=true;
},undefined,err=>console.warn('猫模型加载失败',err));
function catGroundY(){ return Math.abs(cat.pos[0])>3.6?0.14:0; }
function catAvoid(){ // 推出桌椅/售货机/树/路灯/人物,防穿物体
const obs=[...PROP_OBSTACLES,[6.85,-8.5]];
for (const g of treeGroups) obs.push([g.userData.x,g.userData.z]);
for (const l of lampSpots) obs.push([l.x,l.z]);
for (const ch of CHARACTERS) obs.push(ch.pos);
for (const [ox,oz] of obs){ const dx=cat.pos[0]-ox,dz=cat.pos[1]-oz,d=Math.hypot(dx,dz);
if (d<0.55&&d>0.001){ cat.pos[0]=ox+dx/d*0.55; cat.pos[1]=oz+dz/d*0.55; } }
cat.pos[0]=THREE.MathUtils.clamp(cat.pos[0],-6.5,6.5);
cat.pos[1]=THREE.MathUtils.clamp(cat.pos[1],-34,34);
}
function updateCat(dt){
if (!cat.ready) return;
cat.mixer.update(dt);
if (catHeartT>0){ catHeartT-=dt; catHeart.position.set(cat.pos[0],0.75+(1.6-catHeartT)*0.25,cat.pos[1]);
catHeart.material.opacity=Math.min(1,catHeartT); } else catHeart.material.opacity=0;
// 主角走近:看你/蹭过来/撒娇/叫唤(睡觉不吵醒,除非摸它)
const dpCat=started?Math.hypot(player.pos.x-cat.pos[0],player.pos.z-cat.pos[1]):99;
if (started && dpCat<3.4 && cat.state!=='sleep'){
const want=Math.atan2(player.pos.x-cat.pos[0],player.pos.z-cat.pos[1]);
let dy=want-cat.yaw; dy=Math.atan2(Math.sin(dy),Math.cos(dy));
cat.yaw+=dy*Math.min(1,dt*5); // 转头看你
cat.meowT-=dt;
if (dpCat>0.95 && cat.state!=='pet' && cat.state!=='feed'){
cat.state='come'; catPlay('Walking');
cat.pos[0]+=Math.sin(cat.yaw)*0.85*dt; cat.pos[1]+=Math.cos(cat.yaw)*0.85*dt; // 蹭过来
} else if (cat.state==='come'){ cat.state='sajiao'; cat.t=3; catPlay('cat_sajiao');
playSfx('cat',0.8,1.05); }
if (cat.meowT<=0 && dpCat<2.2){ cat.meowT=4+Math.random()*5; playSfx('cat',0.55,0.98+Math.random()*0.15); }
catAvoid(); cat.group.position.set(cat.pos[0],catGroundY(),cat.pos[1]);
if (cat.model) cat.model.rotation.y=cat.yaw;
if (cat.state==='pet'||cat.state==='feed'){ cat.t-=dt; if(cat.t<=0){cat.state='sajiao';cat.t=3;catPlay('cat_sajiao');} }
return;
}
cat.t-=dt;
if (cat.state==='walk'&&cat.target){
const dx=cat.target[0]-cat.pos[0],dz=cat.target[1]-cat.pos[1],d=Math.hypot(dx,dz);
if (d<0.2){ cat.state='idle'; cat.t=2+Math.random()*5; catPlay(Math.random()<0.5?'cat_idle':'cat_idle1'); }
else{
const want=Math.atan2(dx,dz); let dy=want-cat.yaw; dy=Math.atan2(Math.sin(dy),Math.cos(dy));
cat.yaw+=dy*Math.min(1,dt*4);
const sp=0.55*Math.max(0.3,Math.cos(dy));
cat.pos[0]+=Math.sin(cat.yaw)*sp*dt; cat.pos[1]+=Math.cos(cat.yaw)*sp*dt;
}
} else if (cat.t<=0){
const roll=Math.random();
if (roll<0.3){ cat.state='walk';
cat.target=[(Math.random()<0.5?-1:1)*(4.6+Math.random()*1.8),
THREE.MathUtils.clamp(cat.pos[1]+(Math.random()*2-1)*14,-30,30)];
catPlay('Walking'); cat.t=20;
} else if (roll<0.48){ cat.state='sleep'; catPlay('cat_shuijiao'); cat.t=8+Math.random()*10; }
else if (roll<0.63){ cat.state='sajiao'; catPlay('cat_sajiao'); cat.t=3+Math.random()*3; }
else if (roll<0.76){ cat.state='meow'; catPlay('cat_idle1'); cat.t=2+Math.random()*2;
const dp=Math.hypot(player.pos.x-cat.pos[0],player.pos.z-cat.pos[1]);
if (started&&dp<18) playSfx('cat',Math.max(0.12,0.85-dp*0.04),0.95+Math.random()*0.12);
} else { cat.state='idle'; catPlay(Math.random()<0.5?'cat_idle':'cat_idle1'); cat.t=3+Math.random()*7; }
}
catAvoid(); cat.group.position.set(cat.pos[0],catGroundY(),cat.pos[1]);
if (cat.model) cat.model.rotation.y=cat.yaw;
}
/* ================= 第一人称眼高（无主角小人、无视角切换） ================= */
const viewMode='first';
// 主角身高：男性 1.72、女性 1.62，眼高按此取（女性眼高略高于常一江眼位、低于李佳瑜，男性俯视众人）；
// 设置里点性别即热改变眼高，保存后与档案一致（关设置未保存会还原）
const EYE_H_BY_GENDER={ m:1.72, f:1.62 };
let EYE_H=EYE_H_BY_GENDER[profile.gender==='f'?'f':'m'];
function applyEyeHeight(gender){
EYE_H=EYE_H_BY_GENDER[gender==='f'?'f':'m'];
}
function groundY(x){ return Math.abs(x)>3.6?0.14:0; } // 人行道高 0.14，马路 0

/* ================= 玩家移动与视角 ================= */
const player = { pos:new THREE.Vector3(0,1.62,16), yaw:0.12, pitch:-0.04, vel:new THREE.Vector3()};
if (savedPos && isFinite(savedPos.x) && isFinite(savedPos.z)){
player.pos.x=THREE.MathUtils.clamp(savedPos.x,-6.6,6.6);
player.pos.z=THREE.MathUtils.clamp(savedPos.z,-36,36);
if (isFinite(savedPos.yaw)) player.yaw=savedPos.yaw;
if (isFinite(savedPos.pitch)) player.pitch=THREE.MathUtils.clamp(savedPos.pitch,-0.9,0.9);
}
// 移动动作状态：跳跃/蹲下/奔跑体力
let jumpY=0, jumpVy=0, grounded=true;
let crouchToggle=false, crouchAmt=0; // crouchAmt 0..1 平滑过渡
let stamina=100, exhausted=false, lastRunAt=0;
let touchRun=false;
function tryJump(){
if (!started || !grounded) return;
grounded=false; jumpVy=4.6;
}
/* ---- 环境音效：Kenney CC0 / OpenGameArt CC0·CC-BY，文件在 assets/audio ---- */
const SFX={};
function playSfx(name,vol=1,rate=1){
if (!prefs.sfxOn || !(prefs.sfxVol>0)) return;
try{
const a=(SFX[name]||(SFX[name]=new Audio('assets/audio/'+name+'.mp3'))).cloneNode();
a.volume=Math.min(1,prefs.sfxVol*vol); a.playbackRate=rate; a.play().catch(()=>{});
}catch(e){}
}
let birdsAudio=null, ambientTimer=null;
function startAmbient(){
if (birdsAudio) return;
birdsAudio=new Audio('assets/audio/birds.mp3'); birdsAudio.loop=true;
birdsAudio.volume=prefs.sfxOn?prefs.sfxVol*0.32:0;
birdsAudio.play().catch(()=>{});
const animal=()=>{ // 猫叫/狗叫随机远处传来，别太频繁（45~120秒一次）
if (started && prefs.sfxOn) playSfx(Math.random()<0.5?'cat':'dog',0.18+Math.random()*0.3,0.92+Math.random()*0.16);
ambientTimer=setTimeout(animal,45000+Math.random()*75000);
};
ambientTimer=setTimeout(animal,30000+Math.random()*30000);
}
function syncAmbientVol(){ if (birdsAudio) birdsAudio.volume=prefs.sfxOn?prefs.sfxVol*0.32:0; }
document.addEventListener('click',e=>{ if (e.target.closest&&e.target.closest('button')) playSfx('click',0.7); });
const keys = {};
addEventListener('keydown',e=>{
if (e.target.tagName==='INPUT' || e.target.tagName==='SELECT' || e.target.tagName==='TEXTAREA') return;
// 游戏按键全拦默认行为,防蹲下(Ctrl兼容)+移动触发浏览器快捷键/滚动/查找等
// 注:Ctrl+W等系统级快捷键浏览器不给拦,所以潜行主推C键,Ctrl仅兼容
if (started && ['KeyW','KeyA','KeyS','KeyD','KeyE','KeyF','KeyC','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','ControlLeft','ControlRight'].includes(e.code)) e.preventDefault();
keys[e.code]=true;
if (e.code==='Space'){ e.preventDefault(); if (!e.repeat) tryJump(); }
if (e.code==='KeyC' && started && !e.repeat) crouchToggle=!crouchToggle;
if (e.code==='KeyE' && started &&!talkingTo && !e.repeat) doInteract();
if (e.code==='KeyF' && started &&!talkingTo && !e.repeat) feedCat();
if (e.code==='Escape' && talkingTo) closeDialog();
});
addEventListener('keyup',e=>keys[e.code]=false);

let dragging=false, dragId=null, dragMoved=0, lastX=0, lastY=0, downAt=0;
renderer.domElement.addEventListener('pointerdown',e=>{
if (dragging) return; // 已有手指在拖视角，其他手指（摇杆等）不许抢
dragging=true; dragId=e.pointerId; dragMoved=0; lastX=e.clientX; lastY=e.clientY; downAt=performance.now();
});
addEventListener('pointermove',e=>{
if(!dragging || e.pointerId!==dragId ||!started || pointerLocked()) return;
const dx=e.clientX-lastX, dy=e.clientY-lastY;
dragMoved+=Math.abs(dx)+Math.abs(dy);
player.yaw -= dx*0.0042*prefs.sens;
player.pitch = THREE.MathUtils.clamp(player.pitch - dy*0.0035*prefs.sens, -0.9, 0.9);
lastX=e.clientX; lastY=e.clientY;
});
function endDrag(e){
if (!dragging || e.pointerId!==dragId) return;
if (started && dragMoved<6 && performance.now()-downAt<400
&& e.target===renderer.domElement) clickChar(e.clientX,e.clientY);
dragging=false; dragId=null;
}
addEventListener('pointerup',endDrag);
addEventListener('pointercancel',endDrag);
addEventListener('blur',()=>{ dragging=false; dragId=null; for(const k in keys) keys[k]=false; });
/* 指针锁定（桌面端）：点击画面锁定鼠标隐藏光标，移动转视角，Esc 释放 */
const isCoarsePointer=matchMedia('(pointer:coarse)').matches;
const crosshair=document.createElement('div');
crosshair.textContent='＋';
crosshair.style.cssText='position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);color:rgba(255,255,255,.75);font-size:18px;pointer-events:none;display:none;z-index:5;text-shadow:0 0 4px #000';
document.body.appendChild(crosshair);
const pointerLocked=()=>document.pointerLockElement===renderer.domElement;
document.addEventListener('pointerlockchange',()=>{
crosshair.style.display=pointerLocked()?'block':'none';});
function lockPointer(){
if (isCoarsePointer || !started || talkingTo) return;
if (document.getElementById('settingsMask').style.display==='flex') return;
try{ const r=renderer.domElement.requestPointerLock({unadjustedMovement:true});
if (r && r.catch) r.catch(()=>{ try{renderer.domElement.requestPointerLock();}catch(e){} });
}catch(e){ try{renderer.domElement.requestPointerLock();}catch(e2){} }
}
function unlockPointer(){ if (pointerLocked()) document.exitPointerLock(); }
addEventListener('mousemove',e=>{
if (!pointerLocked() || !started || talkingTo) return;
player.yaw -= e.movementX*0.0021*prefs.sens;
player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY*0.0018*prefs.sens, -0.9, 0.9);
});
let altHeld=false;
addEventListener('keydown',e=>{
if (e.code==='AltLeft' || e.code==='AltRight'){
if (started){ e.preventDefault(); } // 防浏览器菜单焦点/组合键干扰
if (started && pointerLocked() && !altHeld){ altHeld=true; unlockPointer(); }
}});
addEventListener('keyup',e=>{
if (e.code==='AltLeft' || e.code==='AltRight'){
if (started) e.preventDefault();
if (altHeld){ altHeld=false; lockPointer(); } // 松开 Alt 重新锁定（失败则点击画面锁定）
}});
addEventListener('blur',()=>{ altHeld=false; });
renderer.domElement.addEventListener('click',e=>{
if (!started || talkingTo) return;
if (pointerLocked()){ clickChar(innerWidth/2, innerHeight/2); return; } // 锁定中点击=准星点人
lockPointer();
});

// 虚拟摇杆
const joyVec={x:0,y:0};
{
const joy=document.getElementById('joy'), knob=document.getElementById('joyKnob');
let jid=null;
joy.addEventListener('pointerdown',e=>{ jid=e.pointerId; try{joy.setPointerCapture(jid)}catch(e){} move(e);});
joy.addEventListener('pointermove',e=>{ if(e.pointerId===jid) move(e);});
const end=e=>{ if(e.pointerId===jid){ jid=null; joyVec.x=joyVec.y=0;
knob.style.transform='translate(-50%,-50%)';}};
joy.addEventListener('pointerup',end); joy.addEventListener('pointercancel',end);
function move(e){
const r=joy.getBoundingClientRect();
let dx=(e.clientX-(r.left+r.width/2))/(r.width/2);
let dy=(e.clientY-(r.top+r.height/2))/(r.height/2);
const len=Math.hypot(dx,dy); if(len>1){dx/=len;dy/=len;}
joyVec.x=dx; joyVec.y=dy;
knob.style.transform=`translate(calc(-50% + ${dx*34}px),calc(-50% + ${dy*34}px))`;
}
}
// 显示角色名称开关（设置里选，默认显示，存 prefs 即时生效；关掉只隐藏头顶名字牌，情绪气泡保留）
function applyNameplates(){
const on=prefs.nameOn!==false;
for (const id in charObjs){ const o=charObjs[id]; if (o&&o.plate) o.plate.style.display=on?'':'none'; }
}
// 手机摇杆开关（设置里选，默认开，存 prefs 即时生效；关掉隐藏摇杆，拖动转视角/按钮照常）
function applyJoy(){
const on=prefs.joyOn!==false;
document.getElementById('joy').style.display=(started&&on)?'':'none';
if (!on){ joyVec.x=joyVec.y=0;
document.getElementById('joyKnob').style.transform='translate(-50%,-50%)'; }
}
function nearestChar(maxDist){
let best=null, bd=maxDist;
for (const ch of CHARACTERS){
const d = Math.hypot(player.pos.x-ch.pos[0], player.pos.z-ch.pos[1]);
if (d<bd){ bd=d; best=ch.id;}
}
return best;
}
const raycaster = new THREE.Raycaster();
function clickChar(cx,cy){
const ndc = new THREE.Vector2(cx/innerWidth*2-1, -(cy/innerHeight)*2+1);
raycaster.setFromCamera(ndc, camera);
if (cat.model && raycaster.intersectObject(cat.model,true)[0]){
if (Math.hypot(player.pos.x-cat.pos[0],player.pos.z-cat.pos[1])<=2.6) petCat();
else toast('走近一点再摸小猫吧'); return; }
const planes = CHARACTERS.flatMap(c=>{ const o=charObjs[c.id]; return o.model? [o.plane,o.model] : [o.plane]; });
const hit = raycaster.intersectObjects(planes,true)[0];
if (!hit) return;
const id = hit.object.userData.charId;
const ch = CHARACTERS.find(c=>c.id===id);
const d = Math.hypot(player.pos.x-ch.pos[0], player.pos.z-ch.pos[1]);
if (d<=4.6){ if(talkingTo!==id) openDialog(id);}
else toast(`走近一点再和${ch.name}说话吧`);
}
let toastTimer=null;
function toast(msg){
const t=document.getElementById('toast');
t.textContent=msg; t.style.display='block';
clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.style.display='none',2400);
}
/* ================= 场景互动:E键提示/摸猫喂猫/售货机/坐下/摇树/路灯/进店买礼物 ================= */
let sitting=null;
let gift=JSON.parse(localStorage.getItem('xyl3d_gift')||'null');
const interactTip=document.createElement('div');
interactTip.style.cssText='position:fixed;left:50%;bottom:110px;transform:translateX(-50%);background:rgba(24,16,42,.78);border:1px solid rgba(255,190,90,.6);color:#ffe9c4;border-radius:999px;padding:7px 18px;font-size:14px;z-index:18;display:none;pointer-events:none;white-space:nowrap';
document.body.appendChild(interactTip);
const drinkCan=new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.045,0.13,14),
new THREE.MeshStandardMaterial({color:0xe04a5a,roughness:0.35,metalness:0.5}));
drinkCan.visible=false; drinkCan.castShadow=true; scene.add(drinkCan); let canT=0;
const STOOL_SPOTS=[[6.65,-6.15],[6.65,-4.65],[5.95,-5.4],[6.65,1.95],[6.65,3.45],[5.95,2.7]];
const SHOP_ITEMS={'学院路书店':'一本新漫画','奶茶店':'一杯珍珠奶茶','面包房':'一个奶油面包','文具店':'一支可爱钢笔','花店':'一束小雏菊','便利店':'一盒巧克力','面馆':'一碗热汤面','眼镜店':'一副新眼镜框','照相馆':'一张拍立得','常家豆浆铺':'一杯冰豆浆'};
function nearestInteract(){
if (!started||talkingTo) return null;
const cands=[];
const near=nearestChar(3.4);
if (near){ const ch=CHARACTERS.find(c=>c.id===near);
cands.push({kind:'char',id:near,d:Math.hypot(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]),label:`E 和${ch.name}说话`}); }
const dCat=Math.hypot(player.pos.x-cat.pos[0],player.pos.z-cat.pos[1]);
if (cat.ready&&dCat<2.4) cands.push({kind:'cat',d:dCat*0.8,label:'E 摸小猫 · F 喂香肠🌭'});
const dVend=Math.hypot(player.pos.x-6.85,player.pos.z+8.5);
if (dVend<2.4) cands.push({kind:'vending',d:dVend,label:'E 售货机买饮料🥤'});
for (const [x,z] of STOOL_SPOTS){ const d=Math.hypot(player.pos.x-x,player.pos.z-z);
if (d<1.5) cands.push({kind:'sit',x,z,d:d+0.4,label:sitting?'E 站起来':'E 坐在豆浆凳子上'}); }
for (const g of treeGroups){ const d=Math.hypot(player.pos.x-g.userData.x,player.pos.z-g.userData.z);
if (d<1.9) cands.push({kind:'tree',g,d:d+0.6,label:'E 摇一摇树🌸'}); }
for (const l of lampSpots){ const d=Math.hypot(player.pos.x-l.x,player.pos.z-l.z);
if (d<1.7) cands.push({kind:'lamp',l,d:d+0.8,label:l.on?'E 关掉这盏路灯':'E 打开这盏路灯'}); }
for (const sp of shopSpots){ const d=Math.hypot(player.pos.x-sp.x,player.pos.z-sp.z);
if (d<2.3&&SHOP_ITEMS[sp.name]) cands.push({kind:'shop',sp,d:d+0.5,label:`E 进${sp.name}买${SHOP_ITEMS[sp.name]}（送礼）`}); }
cands.sort((a,b)=>a.d-b.d); return cands[0]||null;
}
let lastTipLabel=null;
function updateInteractTip(){
const it=nearestInteract();
const label=it?it.label:null;
if (label!==lastTipLabel){ lastTipLabel=label; // 只在变化时写DOM,免每帧布局
interactTip.style.display=label?'block':'none';
if (label) interactTip.textContent=label; }
window.__interact=it?it.kind:null;
}
function petCat(){
cat.state='pet'; cat.t=2.6; catPlay('cat_sajiao'); catHeartT=1.6;
catAff++; localStorage.setItem('xyl3d_cat_aff',catAff); renderAff();
playSfx('cat',0.9,1.12); setTimeout(()=>playSfx('cat',0.6,1.25),500); // 呼噜感:高音短叫
toast(`🐱 你摸了摸小猫，它蹭你的手心，好感 ${catAff}`);
}
function feedCat(){
if (!started||talkingTo||feedState) return;
if (Math.hypot(player.pos.x-cat.pos[0],player.pos.z-cat.pos[1])>2.6){ toast('走近小猫再喂香肠吧'); return; }
feedState={id:'cat',t0:performance.now()}; cat.state='feed'; cat.t=3.2; catPlay('cat_idle1'); catHeartT=1.6;
catAff+=2; localStorage.setItem('xyl3d_cat_aff',catAff); renderAff();
[700,1250,1800].forEach(ms=>setTimeout(()=>playSfx('chew',0.8,1.15+Math.random()*0.2),ms));
toast(`🌭 小猫叼走香肠吃得呼噜呼噜，好感 ${catAff}`);
}
function doInteract(){
const it=nearestInteract(); if(!it) return;
if (it.kind==='char') openDialog(it.id);
else if (it.kind==='cat') petCat();
else if (it.kind==='vending'){ playSfx('vending',1); canT=1.6; drinkCan.visible=true;
drinkCan.position.set(6.45,0.85,-8.5); setTimeout(()=>playSfx('land',0.7,0.8),500);
toast('🥤 售货机哐当一声，掉出一罐饮料，你咕咚喝了'); }
else if (it.kind==='sit'){ if (sitting){ sitting=null; toast('你站了起来'); }
else { sitting={x:it.x,z:it.z}; player.pos.x=it.x; player.pos.z=it.z;
toast('🪑 你在豆浆铺门口坐下，歇一会儿'); playSfx('land',0.4,0.7); } }
else if (it.kind==='tree'){ it.g.userData.shake=1.2; playSfx('land',0.25,1.6);
const a=sakuraPts.geometry.attributes.position; // 摇落一蓬樱花
for(let i=0;i<70;i++){ a.setXYZ(i,it.g.userData.x+(Math.random()-.5)*1.8,2.6+Math.random()*1.2,it.g.userData.z+(Math.random()-.5)*1.8); }
a.needsUpdate=true; toast('🌸 哗啦啦，樱花落了你一头'); }
else if (it.kind==='lamp'){ it.l.on=!it.l.on;
it.l.bulb.material.color.set(it.l.on?0xffe2ae:0x555566);
it.l.glow.material.opacity=it.l.on?0.9:0; playSfx('click',0.9,0.7);
toast(it.l.on?'💡 路灯亮了':'🌙 路灯灭了'); }
else if (it.kind==='shop'){ gift={item:SHOP_ITEMS[it.sp.name],shop:it.sp.name};
localStorage.setItem('xyl3d_gift',JSON.stringify(gift)); playSfx('dialog',0.8);
toast(`🎁 在${it.sp.name}买了${gift.item}，对话时点「送礼物」送给她`); }
}
function updateInteractAnims(dt){
for (const g of treeGroups) if (g.userData.shake>0){ g.userData.shake-=dt;
g.rotation.z=Math.sin(g.userData.shake*22)*0.03*Math.max(0,g.userData.shake); }
else g.rotation.z=0;
if (canT>0){ canT-=dt; // 饮料罐掉出弹跳
const k=1.6-canT; drinkCan.position.y=k<0.5? 0.85-k*1.3 : 0.2+Math.abs(Math.sin((k-0.5)*9))*0.12*Math.max(0,1.1-k);
drinkCan.rotation.z=k*4; if(canT<=0) drinkCan.visible=false; }
// 喂猫香肠动画(角色版在人物循环里)
if (feedState&&feedState.id==='cat'){
const ft=(performance.now()-feedState.t0)/1000;
if (ft>3.4){ feedState=null; sausage.visible=false; }
else{ sausage.visible=true;
const mouth=new THREE.Vector3(cat.pos[0]+Math.sin(cat.yaw)*0.22,0.32,cat.pos[1]+Math.cos(cat.yaw)*0.22);
const hand=camera.position.clone(); hand.y-=0.28;
const k=ft<0.7?ft/0.7:ft>2.7?Math.max(0,1-(ft-2.7)/0.7):1, ease=k*k*(3-2*k);
sausage.position.lerpVectors(hand,mouth,ease);
if (ft>=0.7&&ft<=2.7) sausage.position.y+=Math.abs(Math.sin(ft*9))*0.01;
sausage.lookAt(mouth.x+Math.sin(cat.yaw),mouth.y,mouth.z+Math.cos(cat.yaw)); sausage.rotateX(Math.PI/2); }
}
}

let bobT=0;
function updatePlayer(dt){
if (!started) return;
let f=0,s=0;
if (keys.KeyW||keys.ArrowUp) f+=1;
if (keys.KeyS||keys.ArrowDown) f-=1;
if (keys.KeyA||keys.ArrowLeft) s-=1;
if (keys.KeyD||keys.ArrowRight) s+=1;
f += -joyVec.y; s += joyVec.x;
const len=Math.hypot(f,s); if(len>1){f/=len;s/=len;}
const moving = Math.abs(f)+Math.abs(s)>0.05;
// 蹲下(潜行)：C 切换为主推 / Ctrl 按住兼容(Ctrl+W拦不住,说明里已提示) / 手机按钮切换
const crouching = crouchToggle || keys.ControlLeft || keys.ControlRight;
crouchAmt += ((crouching?1:0)-crouchAmt)*Math.min(1,dt*10);
// 奔跑与体力
const wantRun = (keys.ShiftLeft||keys.ShiftRight||touchRun) && moving && !crouching && grounded;
let running=false;
if (wantRun && !exhausted && stamina>0){
running=true; stamina=Math.max(0,stamina-22*dt); lastRunAt=performance.now();
if (stamina<=0){ exhausted=true; toast('没体力了，喘口气…'); }
} else if (performance.now()-lastRunAt>800){
stamina=Math.min(100,stamina+14*dt);
if (exhausted && stamina>25) exhausted=false;
}
const stamEl=document.getElementById('stamina');
document.getElementById('staminaBar').style.width=stamina+'%';
stamEl.classList.toggle('tired',exhausted);
const speed=crouching?1.7:(running?7.2:3.6);
const sin=Math.sin(player.yaw), cos=Math.cos(player.yaw);
const vx=(-sin*f + cos*s)*speed, vz=(-cos*f - sin*s)*speed;
player.pos.x += vx*dt; player.pos.z += vz*dt;
// 边界与碰撞
player.pos.x = THREE.MathUtils.clamp(player.pos.x,-6.6,6.6);
player.pos.z = THREE.MathUtils.clamp(player.pos.z,-36,36);
for (const ch of CHARACTERS){
const dx=player.pos.x-ch.pos[0], dz=player.pos.z-ch.pos[1];
const d=Math.hypot(dx,dz);
if (d<0.85 && d>0.001){ player.pos.x=ch.pos[0]+dx/d*0.85; player.pos.z=ch.pos[1]+dz/d*0.85;}
}
// 跳跃重力（空中可移动，落地回地面）
if (!grounded){
jumpVy -= 13.5*dt;
jumpY += jumpVy*dt;
if (jumpY<=0){ jumpY=0; jumpVy=0; grounded=true; playSfx('land',0.8); }
}
const gy=groundY(player.pos.x);
if (sitting && moving){ sitting=null; toast('你站了起来'); }
const eyeY=sitting? 0.14+0.98 : gy + (EYE_H-0.57*crouchAmt) + jumpY;
const bobPrev=bobT;
bobT += dt*(moving&&grounded?speed*1.7:0);
if (moving&&grounded&&started&&Math.floor(bobPrev/Math.PI)!==Math.floor(bobT/Math.PI))
playSfx(Math.random()<0.5?'step1':'step2',0.5,0.92+Math.random()*0.16);
const bob=(moving&&grounded)?Math.sin(bobT)*0.035:0;
// 固定第一人称：相机就在玩家眼睛位置，蹲下 eyeY 已降低
camera.rotation.order='YXZ';
camera.position.set(player.pos.x, eyeY+bob, player.pos.z);
camera.rotation.y=player.yaw; camera.rotation.x=player.pitch;
// 聊着聊着走远了，自动结束对话
if (talkingTo){
const ch=CHARACTERS.find(c=>c.id===talkingTo);
if (Math.hypot(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1])>5.2){
closeDialog(); toast(`你走开了，${ch.name}目送你离开…`);
}
}
}

/* ================= 好感度面板 ================= */
function renderAff(changedId, delta){
const rows=document.getElementById('affRows');
rows.innerHTML='';
for (const ch of CHARACTERS){
const row=document.createElement('div'); row.className='affRow';
row.innerHTML=`<span class="dot" style="background:${ch.color}"></span>
<span class="who">${ch.name}</span><span>💗</span>
<span class="bar"><i style="width:${aff[ch.id]??10}%"></i></span>
<span class="val">${aff[ch.id]??10}</span>`;
if (changedId===ch.id && delta){
const f=document.createElement('span'); f.className='affFloat';
f.textContent=(delta>0?'+':'')+delta;
if(delta<0) f.style.color='#9ec7ff';
row.appendChild(f);
}
rows.appendChild(row);
}
const crow=document.createElement('div'); crow.className='affRow';
crow.innerHTML=`<span class="dot" style="background:#f0a35e"></span><span class="who">小猫</span><span>🐱</span><span class="bar"><i style="width:${Math.min(100,catAff*4)}%"></i></span><span class="val">${catAff}</span>`;
rows.appendChild(crow);
}
function addAff(id, delta){
delta = Math.round(THREE.MathUtils.clamp(delta||0,-5,8));
if (!delta) return;
aff[id]=THREE.MathUtils.clamp(aff[id]+delta,0,100);
localStorage.setItem('xyl3d_aff',JSON.stringify(aff));
renderAff(id,delta);
}
renderAff();

/* ================= AI 语音（只用 AI 语音，不用浏览器合成） ================= */
const VOICE_STYLE={
znyx:{rate:0.92,pitch:0.95,openai:'nova',instruction:'清冷慵懒的少女声，语速偏慢，语气平淡带一点疏离，像没睡醒'},
cyjg:{rate:1.05,pitch:1.05,openai:'shimmer',instruction:'元气傲娇的少女声，语速稍快，嘴硬但亲近'},
ljy:{rate:1.12,pitch:1.1,openai:'alloy',instruction:'活泼八卦的少女声，语速快，热情洋溢，感叹号很多'},
ctrx:{rate:1.08,pitch:1.25,openai:'shimmer',instruction:'稚气小女孩声，音调偏高，语速偏快，命令式气势十足，像小导演在训话，感叹号很多'},
};
let voiceAudio=null, voiceToken=0, voiceWarned={};
function stopVoice(){
voiceToken++;
if (voiceAudio){ try{voiceAudio.pause();}catch(e){} voiceAudio=null; }
}
function voiceFail(kind,msg){
console.warn('[voice]',kind,msg);
if (!voiceWarned[kind]){ voiceWarned[kind]=true; toast('语音没播出来：'+msg); }
}
async function fetchTtsUrl(line){
reloadPrefs();
if (!prefs.voiceOn || !line || line.who==='narrate') return null;
const ch=CHARACTERS.find(c=>c.id===line.who);
if (!ch) return null;
const style=VOICE_STYLE[ch.id]||{rate:1,pitch:1,openai:'nova',instruction:''};
// 显示语言与语音语言不一致时读 AI 附带的译文（tts 字段，旧 ja 字段兼容日语），没有就回退显示文本
const vLang=langOf(prefs.voiceLang), tLang=langOf(prefs.textLang);
const altText=line.tts||(vLang==='ja'?line.ja:'');
const useAlt=vLang!==tLang && altText;
if (vLang!==tLang && !altText && !voiceWarned.nottstext){ voiceWarned.nottstext=true;
toast('AI 这句没给'+LANGS[vLang].name+'版语音文本，先按显示文本读；下一句会自动要求它补'); }
const text=String((useAlt?altText:line.text)||'').replace(/[（(][^）)]*[）)]/g,'').trim();
if (!text) return null;
const key=cleanApiKey(prefs.ttsKey)||cfg.key;
try{
let audioUrl=null;
if (prefs.ttsProvider==='openai'){
const base=(prefs.ttsBase&&prefs.ttsBase.includes('dashscope'))?cfg.base:(prefs.ttsBase||cfg.base);
const model=(prefs.ttsModel&&!prefs.ttsModel.startsWith('cosyvoice'))?prefs.ttsModel:'tts-1';
const voice=prefs.voices[ch.id]||style.openai;
window.__ttsLast={provider:'openai',url:base.replace(/\/+$/,'')+'/audio/speech',model,voice,text};
const resp=await fetch(window.__ttsLast.url,{method:'POST',
headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},
body:JSON.stringify({model,voice,input:text})});
if (!resp.ok){ const t=await resp.text().catch(()=>'');
throw new Error('返回 '+resp.status+(resp.status===401?'（语音 Key 不对）':'')+(t?'：'+String(t).slice(0,140):'')); }
audioUrl=URL.createObjectURL(await resp.blob());
} else {
const ttsModel=prefs.ttsModel||'cosyvoice-v3.5-flash';
const isMiniMax=/^MiniMax\//i.test(ttsModel);
const isQwen=/^qwen-audio/i.test(ttsModel);
let voice=prefs.voices[ch.id];
if (!voice && isMiniMax) voice='female-shaonv'; // MiniMax 系统音色兜底
if (!voice && isQwen) voice='longanhuan_v3.1'; // Qwen-Audio 系统预置音色兜底
if (!voice){ voiceFail('novoice','还没填'+ch.name+'的音色 ID，去 AI 设置里填了她就能开口'); return null; }
if (!key){ voiceFail('nokey','语音 Key 没填'); return null; }
if (isMiniMax && /^cosyvoice-/i.test(voice)){
voiceFail('voicemismatch',ch.name+'填的是 CosyVoice 音色 ID，和 MiniMax 模型不通用，换 MiniMax 音色（如 female-shaonv）或把模型改回 CosyVoice'); return null; }
if (isQwen && /^cosyvoice-/i.test(voice)){
voiceFail('voicemismatch',ch.name+'填的是 CosyVoice 复刻音色 ID，和 Qwen-Audio 模型不通用，换系统预置音色（如 longanhuan_v3.1）或把模型改回 CosyVoice'); return null; }
if (!isQwen && !isMiniMax && /_v3\.1$/i.test(voice)){
voiceFail('voicemismatch',ch.name+'填的是 Qwen-Audio 预置音色（如 longanhuan_v3.1），和当前模型不通用，把语音模型改成 qwen-audio-3.1-tts-flash 或换回对应音色'); return null; }
const base=(prefs.ttsBase||'https://dashscope.aliyuncs.com').replace(/\/+$/,'')
.replace(/\/(compatible-mode\/v1|api\/v1)$/,''); // 用户从百炼 API Key 页复制的 Base 带 compatible-mode 后缀，语音接口要域名根
if (isMiniMax){
// 百炼第三方 MiniMax：走 multimodal-generation，voice_setting.voice_id，output_format=url
const url=base+'/api/v1/services/aigc/multimodal-generation/generation';
const body={model:ttsModel,input:{text,
voice_setting:{voice_id:voice,speed:style.rate,vol:1,pitch:Math.round((style.pitch-1)*10)},
audio_setting:{sample_rate:32000,bitrate:128000,format:'mp3',channel:1},
language_boost:LANGS[vLang].boost,output_format:'url'}};
window.__ttsLast={provider:'bailian-minimax',url,model:body.model,voice,text};
const resp=await fetch(url,{method:'POST',
headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},
body:JSON.stringify(body)});
const j=await resp.json().catch(()=>null);
const audio=j&&j.output&&j.output.data&&j.output.data.audio;
if (!resp.ok || !audio){
const code=(j&&((j.output&&j.output.base_resp&&j.output.base_resp.status_code)||j.code))||resp.status;
const msg=(j&&((j.output&&j.output.base_resp&&j.output.base_resp.status_msg)||j.message))||'';
throw new Error('百炼 MiniMax 返回 '+code+(msg?'：'+String(msg).slice(0,140):'')
+((resp.status===401||resp.status===403)?'（多半是语音 Key 不对）':'')
+(resp.status===400?'（检查音色 ID 是否为 MiniMax 音色）':'')); }
audioUrl=/^https?:\/\//.test(audio)?audio:URL.createObjectURL(new Blob(
[Uint8Array.from(audio.match(/../g).map(h=>parseInt(h,16)))],{type:'audio/mpeg'}));
} else {
const url=base+'/api/v1/services/audio/tts/SpeechSynthesizer';
const body={model:prefs.ttsModel||'cosyvoice-v3.5-flash',
input:{text,voice,format:'mp3',sample_rate:24000,rate:style.rate,pitch:style.pitch,
instruction:style.instruction+(vLang!=='zh'?'，用自然的'+LANGS[vLang].name+'语调朗读':''),language_hints:[LANGS[vLang].hint]}};
window.__ttsLast={provider:'bailian',url,model:body.model,voice,text};
const resp=await fetch(url,{method:'POST',
headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},
body:JSON.stringify(body)});
const j=await resp.json().catch(()=>null);
if (!resp.ok || !j || !j.output || !j.output.audio || !j.output.audio.url){
const code=(j&&(j.code||j.output&&j.output.code))||resp.status;
const msg=(j&&(j.message||j.output&&j.output.message))||'';
throw new Error('百炼返回 '+code+(msg?'：'+String(msg).slice(0,140):'')
+((resp.status===401||resp.status===403)?'（多半是语音 Key 不对）':'')
+(resp.status===400?'（检查音色 ID 和模型是否匹配）':''));
}
audioUrl=j.output.audio.url;
}
}
return audioUrl;
}catch(e){
if (e instanceof TypeError) voiceFail('cors','连不上语音接口（网络不通或跨域被拦），检查语音 Base');
else voiceFail('api',String(e&&e.message||e));
return null;
}
}
/* 语音缓存+预生成：台词对象 -> Promise<audioUrl|null>，推进时无缝播放 */
const ttsCache=new WeakMap();
function ttsPromise(line){
if (!line || line.who==='narrate') return Promise.resolve(null);
let p=ttsCache.get(line);
if (!p){ p=fetchTtsUrl(line).catch(()=>null); ttsCache.set(line,p); }
return p;
}
function prefetchVoice(lines){ (lines||[]).slice(0,2).forEach(l=>{ reloadPrefs(); if (prefs.voiceOn) ttsPromise(l); }); }
async function speakLine(line){
stopVoice();
const token=voiceToken;
const url=await ttsPromise(line);
if (!url || token!==voiceToken) return;
voiceAudio=new Audio(url);
voiceAudio.play().catch(e=>voiceFail('play','浏览器拦下了自动播放，点一下画面再试'));
}

/* ================= 对话系统 ================= */
const dlg=document.getElementById('dialog'), dlgName=document.getElementById('dlgName'),
dlgText=document.getElementById('dlgText'), dlgNext=document.getElementById('dlgNext'),
optsBox=document.getElementById('options'), dlgInput=document.getElementById('dlgInput');
let lineQueue=[], currentOptions=null, typing=false, typeTimer=null, fullLine='';

function openDialog(id){
unlockPointer();
if (!cfg.key){ toast('先填好 API Key 才能和她们对话'); openSettings(true); return; }
talkingTo=id; playSfx('dialog',0.8);
dlg.style.display='block';
const ch=CHARACTERS.find(c=>c.id===id);
preloadAvatar(ch); updateDlgAvatar(ch, charObjs[id].expr);
// 面向她
player.yaw = Math.atan2(-(ch.pos[0]-player.pos.x), -(ch.pos[1]-player.pos.z));
player.pitch = -0.03;
const first = histories[id].length===0;
askAI(id, first
? `（这是玩家第一次走近你。当前好感度 ${aff[id]}/100。主动打个招呼、自我介绍一下，开启一个话题）`
: `（玩家又走回来找你了。当前好感度 ${aff[id]}/100。接着刚才的话题自然地打个招呼）`);
}
function closeDialog(){
lineSeq++; gateSeq++; waitingVoice=false; currentPresent=null;
stopVoice();
talkingTo=null; lineQueue=[]; currentOptions=null;
dlg.style.display='none'; optsBox.style.display='none';
dlgAvatarEl.style.display='none';
for (const c of CHARACTERS){ const o=charObjs[c.id]; if (o.bubble){ clearTimeout(o.bubbleTimer); o.bubble.classList.remove('on'); } }
saveState();
}
document.getElementById('btnLeave').onclick=closeDialog;
for (const id of ['cfgSfxOn','cfgSfxVol']) document.getElementById(id).addEventListener('change',()=>{
prefs.sfxOn=document.getElementById('cfgSfxOn').value==='on';
prefs.sfxVol=document.getElementById('cfgSfxVol').value/100;
savePrefs(); syncAmbientVol(); playSfx('click',0.8);});
function feedSausage(){
if (!talkingTo || busy || feedState) return;
const id=talkingTo, ch=CHARACTERS.find(c=>c.id===id);
feedState={id,t0:performance.now()};
setExpr(id,'hap'); // 开心表情+面部面片
addAff(id,2);
pushLog(profile.name,'（喂'+ch.name+'吃了一根香肠）');
toast('🌭 喂'+ch.name+'吃香肠，好感+2');
[700,1250,1800].forEach(ms=>setTimeout(()=>playSfx('chew',0.9,0.9+Math.random()*0.25),ms));
setTimeout(()=>{ // 嚼完再让 AI 回应，喂食事件进上下文
if (talkingTo===id && !busy)
askAI(id,'（玩家刚刚喂你吃了一根香肠，你开心地嚼着，嘴里还有吃的。自然地回应这一口，带点被投喂的反应）');
else if (talkingTo===id) histories[id].push({role:'user',content:'（玩家喂你吃了一根香肠，你开心地吃掉了）'});
},2800);
}
document.getElementById('btnFeed').onclick=feedSausage;
document.getElementById('btnGift').onclick=()=>{
if (!talkingTo||busy) return;
if (!gift){ toast('🎁 还没买礼物，去书店/奶茶店门口按 E 买'); return; }
const id=talkingTo,ch=CHARACTERS.find(c=>c.id===id),item=gift.item;
gift=null; localStorage.removeItem('xyl3d_gift');
setExpr(id,'hap'); addAff(id,3); pushLog(profile.name,'（送给'+ch.name+item+'）');
toast('🎁 送出'+item+'，好感+3');
askAI(id,'（玩家刚刚送了你'+item+'。开心地收下，自然地回应这份礼物）');
};

let lineSeq=0, waitingVoice=false, currentPresent=null;
function showLine(line){
const seq=++lineSeq;
const ch=CHARACTERS.find(c=>c.id===line.who);
if (line.who==='narrate'){ dlgName.textContent='旁白'; dlgName.style.background='#5a5470';
dlgAvatarEl.style.display='none';
for (const c of CHARACTERS){ const o=charObjs[c.id]; if (o.bubble){ clearTimeout(o.bubbleTimer); o.bubble.classList.remove('on'); } }}
else if (ch){ dlgName.textContent=ch.name;
dlgName.style.background=`linear-gradient(90deg,${ch.color},#a06be0)`;
if (line.expr) setExpr(ch.id,line.expr);}
fullLine=line.text;
pushLog(line.who==='narrate'?'旁白':(ch?ch.name:line.who), line.text);
prefetchVoice(lineQueue); // 预生成后面两句，推进即播
const startType=()=>{ typing=true; dlgNext.className='';
let i=0; dlgText.textContent='';
clearInterval(typeTimer);
typeTimer=setInterval(()=>{
i++; dlgText.textContent=fullLine.slice(0,i);
if (i>=fullLine.length){ clearInterval(typeTimer); typing=false; dlgNext.className='on';}
},26); };
reloadPrefs();
if (!prefs.voiceOn || line.who==='narrate'){ waitingVoice=false; currentPresent=null;
dlgNext.textContent='▼ 点击继续'; startType(); return; }
// 语音开启：等音频生成好再声画同步呈现，最多等约3秒，超时先出字、声音好了再播
stopVoice(); const token=voiceToken;
waitingVoice=true; typing=false; dlgText.textContent='';
dlgNext.className=''; dlgNext.textContent='🎙 语音生成中…';
let presented=false;
const playUrl=url=>{ if (url && seq===lineSeq && token===voiceToken && !voiceAudio){
voiceAudio=new Audio(url);
voiceAudio.play().catch(e=>voiceFail('play','浏览器拦下了自动播放，点一下画面再试')); } };
const present=url=>{ if (presented || seq!==lineSeq) return; presented=true;
waitingVoice=false; currentPresent=null;
dlgNext.textContent='▼ 点击继续'; startType(); playUrl(url); };
currentPresent=null; // 不再超时先出字：等这句语音生成好（失败为 null，只出字）再声画同步呈现
const p=ttsPromise(line);
p.then(url=>{ if (!presented) present(url); else playUrl(url); });
}
function advance(){
if (waitingVoice) return; // 语音生成中点击不跳过，等声画同步呈现
stopVoice();
if (typing){ clearInterval(typeTimer); typing=false;
dlgText.textContent=fullLine; dlgNext.className='on'; return;}
if (lineQueue.length){ showLine(lineQueue.shift()); return;}
if (currentOptions){ showOptions(currentOptions); currentOptions=null; dlgNext.textContent='';}
}
document.getElementById('dlgBox').onclick=advance;

async function playTurn(id, turn){
// turn: {lines:[{who,text,expr}], options:[str|{text,...}], affection:{id:delta}}
lineQueue = (turn.lines||[]).slice();
currentOptions = turn.options && turn.options.length? turn.options: null;
if (turn.affection) for (const k in turn.affection) addAff(k, turn.affection[k]);
optsBox.style.display='none';
reloadPrefs();
const voiceLines=lineQueue.filter(l=>l.who!=='narrate');
if (prefs.voiceOn && voiceLines.length){
// 整轮语音全部生成好再开始逐句出字+播放；失败的句子跳过语音只出字并提示
const gateSeq=++lineSeq; waitingVoice=true;
let done=0, failed=0;
dlgText.textContent=''; dlgNext.className='';
dlgNext.textContent='🎙 语音生成中 0/'+voiceLines.length+'…';
await Promise.all(voiceLines.map(l=>ttsPromise(l).then(url=>{
done++; if (!url) failed++;
if (gateSeq===lineSeq) dlgNext.textContent='🎙 语音生成中 '+done+'/'+voiceLines.length+'…';
})));
if (gateSeq!==lineSeq || talkingTo!==id) return; // 等待期间已离开对话
waitingVoice=false;
if (failed) toast(failed+' 句语音生成失败，这几句只出字');
}
dlgNext.textContent='▼ 点击继续';
if (lineQueue.length) showLine(lineQueue.shift());
else if (currentOptions){ showOptions(currentOptions); currentOptions=null;}
}
function showOptions(options){
optsBox.innerHTML=''; optsBox.style.display='flex';
for (const opt of options){
const b=document.createElement('button'); b.className='optBtn';
b.textContent = opt;
b.onclick=()=>{
optsBox.style.display='none';
if (!talkingTo) return;
pushLog(profile.name,b.textContent);
askAI(talkingTo, b.textContent);
};
optsBox.appendChild(b);
}
}
function sendFree(){
const text=dlgInput.value.trim();
if (!text ||!talkingTo || busy) return;
dlgInput.value='';
pushLog(profile.name,text);
askAI(talkingTo, text);
}
document.getElementById('btnSend').onclick=sendFree;
dlgInput.addEventListener('keydown',e=>{ if(e.key==='Enter') sendFree(); e.stopPropagation();});

/* ---- AI 接入 ---- */
function systemPrompt(id){
const ch=CHARACTERS.find(c=>c.id===id);
const others=CHARACTERS.filter(c=>c.id!==id).map(c=>c.name).join('、');
reloadPrefs(); const tLang=langOf(prefs.textLang), vLang=langOf(prefs.voiceLang), needAlt=vLang!==tLang;
return `你正在扮演 galgame《学院路物语》里的角色，和玩家对话。只输出一个 JSON 对象，不要任何其他文字、不要 markdown 代码块。

放学后，清华附中学院路学校门口的街道。黄昏，路灯刚亮。${ch.name}站在街边，${others}也在附近。玩家叫「${profile.name}」，是刚转学来的${profile.gender==='f'?'女生':'男生'}转校生，站在你面前和你说话，也可能随时走开。称呼玩家时自然地用名字「${profile.name}」（还不熟时也可以叫同学），台词里涉及玩家性别时按${profile.gender==='f'?'女生':'男生'}来，千万别搞错。你对玩家当前的好感度是 ${aff[id]}/100，态度亲疏按这个来：低时客气疏离，高时亲近放松、会主动找话题。

${ch.persona}
性格和说话方式严格按上面来，不要变成客服腔，不要提自己是 AI。


{"lines":[{"who":"${id}","text":"台词"${needAlt?',"tts":"台词的语音语言版"':''},"expr":"nrm"}],"options":["选项1","选项2","选项3"],"affection":{"${id}":0}}
- lines 1-4 句，who 只能是 "${id}" 或 "narrate"（旁白），expr 从 nrm/hap/shy/sur/ann/irr/dis/cry 里选贴合情绪的。
- 台词 text、旁白和 options 全部用${LANGS[tLang].name}写（显示语言）。${needAlt?`
- 每句角色台词必须额外带 "tts" 字段：同一句台词的自然${LANGS[vLang].name}版（语音合成用，保留语气词和性格），text 仍是${LANGS[tLang].name}；旁白可以不带 tts。`:''}
- options 给玩家 2-4 个回应选项，短句，口语化，带一点 galgame 的心动/搞笑感，不要全是正经话。
- affection 是本回合好感增量，整数 -3 到 +5：聊得投机、被夸、被关心就加；无聊、冒犯、踩雷就减；平常 0 或 +1。
- 台词自然口语，像真人聊天，别写小说腔，别重复玩家的话。`;
}
function parseTurnJSON(raw){
let s=String(raw||'').replace(/```(?:json)?/gi,'').trim();
const a=s.indexOf('{'), b=s.lastIndexOf('}');
if (a<0||b<=a) throw new Error('no json');
const obj=JSON.parse(s.slice(a,b+1));
if (!Array.isArray(obj.lines)||!obj.lines.length) throw new Error('no lines');
obj.lines=obj.lines.filter(l=>l&&l.text).map(l=>({
who:['znyx','cyjg','ljy','ctrx','narrate'].includes(l.who)?l.who:'narrate',
text:String(l.text), ja:l.ja?String(l.ja):'', tts:l.tts?String(l.tts):(l.ja?String(l.ja):''), expr:EXPRS.includes(l.expr)?l.expr:'nrm'}));
obj.options=Array.isArray(obj.options)?obj.options.filter(o=>typeof o==='string'&&o.trim()).slice(0,4):[];
if (!obj.options.length) obj.options=['嗯，然后呢？','哈哈，真的假的','我先走啦，改天聊'];
obj.affection=(obj.affection&&typeof obj.affection==='object')?obj.affection:{};
return obj;
}
async function askAI(id, playerText, jaRetried){
if (busy) return;
busy=true;
optsBox.style.display='none';
const ch=CHARACTERS.find(c=>c.id===id);
dlgName.textContent=ch.name;
dlgName.style.background=`linear-gradient(90deg,${ch.color},#a06be0)`;
dlgNext.textContent='';
setExpr(id,'nrm');
// 思考中指示
let dots=0;
dlgText.textContent='思考中';
const thinkTimer=setInterval(()=>{ dots=(dots+1)%4; dlgText.textContent='思考中'+'·'.repeat(dots); },350);
const stopThink=()=>clearInterval(thinkTimer);
const hist=histories[id];
hist.push({role:'user',content:playerText});
try{
const resp=await fetch(cfg.base.replace(/\/+$/,'')+'/chat/completions',{
method:'POST',
headers:{'Content-Type':'application/json','Authorization':'Bearer '+cfg.key},
body:JSON.stringify({model:cfg.model, temperature:.85, max_tokens:700,
messages:[{role:'system',content:systemPrompt(id)},...hist.slice(-14)]})
});
if(!resp.ok) throw new Error('HTTP '+resp.status);
const data=await resp.json();
const raw=data.choices?.[0]?.message?.content||'';
const turn=parseTurnJSON(raw);
reloadPrefs();
if (langOf(prefs.voiceLang)!==langOf(prefs.textLang) && !jaRetried
&& turn.lines.some(l=>l.who!=='narrate' && !l.tts)){
stopThink(); busy=false;
return askAI(id, playerText+'\n（系统提醒：上一回合你漏了 tts 字段。本回合每句角色台词必须带 tts 语音语言版译文，重新回复）', true);
}
hist.push({role:'assistant',content:raw});
stopThink();
if (talkingTo===id) playTurn(id,turn);
}catch(err){
hist.pop();
stopThink();
if (talkingTo===id){
dlgName.textContent='系统';
dlgAvatarEl.style.display='none';
dlgName.style.background='#8a3b5e';
dlgText.textContent=`AI 请求失败：${err.message}。请检查左上角 AI 设置里的 Base / Key / 模型是否正确、网络是否通畅，然后重试。`;
dlgNext.textContent='';
optsBox.innerHTML=''; optsBox.style.display='flex';
for (const [label,fn] of [['重试',()=>askAI(id,playerText)],
['打开 AI 设置',()=>openSettings(false)],
['先离开',()=>closeDialog()]]){
const b=document.createElement('button'); b.className='optBtn'; b.textContent=label;
b.onclick=()=>{optsBox.style.display='none'; fn();};
optsBox.appendChild(b);
}
}
}finally{ busy=false;}
}

/* ================= 设置与开始 ================= */
const settingsMask=document.getElementById('settingsMask');
let settingsRequired=false; // true=没填 Key 不许关、保存后直接进游戏
let genderSel=profile.gender;
function syncGenderBtns(){
document.getElementById('genderM').classList.toggle('on',genderSel==='m');
document.getElementById('genderF').classList.toggle('on',genderSel==='f');
}
document.getElementById('genderM').onclick=()=>{ genderSel='m'; syncGenderBtns(); applyEyeHeight(genderSel); };
document.getElementById('genderF').onclick=()=>{ genderSel='f'; syncGenderBtns(); applyEyeHeight(genderSel); };
function openSettings(required){
unlockPointer();
settingsRequired=!!required;
document.getElementById('cfgPlayerName').value=profileSet?profile.name:'';
genderSel=profile.gender; syncGenderBtns();
document.getElementById('cfgBase').value=cfg.base;
document.getElementById('cfgKey').value=cfg.key;
document.getElementById('cfgModel').value=cfg.model;
document.getElementById('cfgSens').value=prefs.sens;
document.getElementById('sensVal').textContent='×'+Number(prefs.sens).toFixed(1);
document.getElementById('cfgQuality').value=prefs.quality;
document.getElementById('cfgCharMode').value=prefs.charMode==='sprite'?'sprite':'model';
document.getElementById('cfgTimeOfDay').value=ENV_PRESETS[prefs.timeOfDay]?prefs.timeOfDay:'dusk';
document.getElementById('cfgWeather').value=['rain','snow'].includes(prefs.weather)?prefs.weather:'clear';
document.getElementById('cfgJoyOn').value=prefs.joyOn===false?'off':'on';
document.getElementById('cfgNameOn').value=prefs.nameOn===false?'off':'on';
document.getElementById('cfgVoiceOn').value=prefs.voiceOn?'on':'off';
document.getElementById('cfgSfxOn').value=prefs.sfxOn?'on':'off';
document.getElementById('cfgSfxVol').value=Math.round((prefs.sfxVol??0.7)*100);
document.getElementById('cfgTtsProvider').value=prefs.ttsProvider;
document.getElementById('cfgTextLang').value=langOf(prefs.textLang);
document.getElementById('cfgVoiceLang').value=langOf(prefs.voiceLang);
document.getElementById('cfgTtsBase').value=prefs.ttsBase;
document.getElementById('cfgTtsKey').value=prefs.ttsKey;
document.getElementById('cfgTtsModel').value=prefs.ttsModel;
document.getElementById('cfgVoiceZnyx').value=prefs.voices.znyx;
document.getElementById('cfgVoiceCyjg').value=prefs.voices.cyjg;
document.getElementById('cfgVoiceLjy').value=prefs.voices.ljy;
document.getElementById('cfgVoiceCtrx').value=prefs.voices.ctrx;
document.getElementById('settingsTitle').textContent=!required?'⚙ AI 设置'
:(!cfg.key?'🔑 先填 API 才能开始':'先告诉她们你是谁');
document.getElementById('btnCloseCfg').style.display=required?'none':'';
document.getElementById('settingsHint').textContent=!required
?'Key 只保存在本机浏览器 localStorage，浏览器直连你填的接口，不经过任何服务器。'
:(!cfg.key
?'每一句话都由 AI 生成，所以进游戏前必须先填好 API。名字不填就叫「转校生」。Key 只保存在本机浏览器 localStorage，浏览器直连你填的接口，不经过任何服务器。'
:'填个名字、选个性别，她们就知道怎么称呼你了。名字不填就叫「转校生」。');
settingsMask.style.display='flex';
syncFullscreenBtn();
const mStat=document.getElementById('modelFetchStat');
if (mStat){ mStat.style.display='none'; mStat.textContent=''; }
const vStat=document.getElementById('voiceFetchStat');
if (vStat){ vStat.style.display='none'; vStat.textContent=''; }
}
document.getElementById('btnSettings').onclick=()=>openSettings(false);
document.getElementById('btnCloseCfg').onclick=()=>{ if(!settingsRequired){ settingsMask.style.display='none'; genderSel=profile.gender; syncGenderBtns(); applyEyeHeight(profile.gender); } };
document.getElementById('btnSaveCfg').onclick=()=>{
cfg={ base:document.getElementById('cfgBase').value.trim()||'https://api.deepseek.com/v1',
key:cleanApiKey(document.getElementById('cfgKey').value),
model:document.getElementById('cfgModel').value.trim()||'deepseek-chat'};
if (!cfg.key){ toast('API Key 还没填，填好才能开始'); document.getElementById('cfgKey').focus(); return; }
profile={ name:document.getElementById('cfgPlayerName').value.trim()||'转校生', gender:genderSel };
profileSet=true;
localStorage.setItem('xyl3d_player',JSON.stringify(profile));
applyEyeHeight(profile.gender);
prefs.sens=parseFloat(document.getElementById('cfgSens').value)||1;
prefs.quality=document.getElementById('cfgQuality').value;
prefs.charMode=document.getElementById('cfgCharMode').value==='sprite'?'sprite':'model'; applyCharMode();
prefs.timeOfDay=document.getElementById('cfgTimeOfDay').value;
prefs.weather=document.getElementById('cfgWeather').value; applyEnv();
prefs.joyOn=document.getElementById('cfgJoyOn').value!=='off'; applyJoy();
prefs.nameOn=document.getElementById('cfgNameOn').value!=='off'; applyNameplates();
prefs.voiceOn=document.getElementById('cfgVoiceOn').value==='on';
prefs.sfxOn=document.getElementById('cfgSfxOn').value==='on';
prefs.sfxVol=document.getElementById('cfgSfxVol').value/100; syncAmbientVol();
prefs.ttsProvider=document.getElementById('cfgTtsProvider').value;
prefs.textLang=langOf(document.getElementById('cfgTextLang').value);
prefs.voiceLang=langOf(document.getElementById('cfgVoiceLang').value);
prefs.ttsBase=document.getElementById('cfgTtsBase').value.trim()||'https://dashscope.aliyuncs.com';
prefs.ttsKey=cleanApiKey(document.getElementById('cfgTtsKey').value);
prefs.ttsModel=document.getElementById('cfgTtsModel').value.trim()
||(prefs.ttsProvider==='openai'?'tts-1':'cosyvoice-v3.5-flash');
prefs.voices={ znyx:document.getElementById('cfgVoiceZnyx').value.trim(),
cyjg:document.getElementById('cfgVoiceCyjg').value.trim(),
ljy:document.getElementById('cfgVoiceLjy').value.trim(),
ctrx:document.getElementById('cfgVoiceCtrx').value.trim() };
voiceWarned={};
savePrefs(); applyQuality();
if (!prefs.voiceOn) stopVoice();
localStorage.setItem('xyl3d_ai_cfg',JSON.stringify(cfg));
settingsMask.style.display='none';
if (settingsRequired &&!started) startGame();
else toast('AI 已接入，走近她们聊聊吧');
settingsRequired=false;
};
// 语音相关字段改动即自动保存，关设置不点保存也立即生效
['cfgVoiceOn','cfgTtsProvider','cfgTextLang','cfgVoiceLang','cfgTtsBase','cfgTtsKey','cfgTtsModel',
'cfgVoiceZnyx','cfgVoiceCyjg','cfgVoiceLjy','cfgVoiceCtrx'].forEach(id=>{
const el=document.getElementById(id);
if (el){ el.addEventListener('change',syncVoicePrefsFromForm); el.addEventListener('input',syncVoicePrefsFromForm); }
});
/* ---- 获取模型列表：GET {Base}/models（口径同原版 ai-engine fetchModels）---- */
/* Key 清洗同原版：手机粘贴带进的全角/中文/零宽字符会让 fetch 直接抛
   ISO-8859-1 错误，只留可打印 ASCII，合法 Key 原样不动 */
function cleanApiKey(k){
const s=String(k||''); let out='';
for (let i=0;i<s.length;i++){
let c=s.charCodeAt(i);
if (c>=0xFF01&&c<=0xFF5E) c-=0xFEE0;
else if (c===0x3000) c=0x20;
if (c<0x21||c>0x7E) continue;
out+=String.fromCharCode(c);
}
return out;
}
const btnFetchModels=document.getElementById('btnFetchModels');
const modelPick=document.getElementById('cfgModelPick');
function modelStat(msg){
const el=document.getElementById('modelFetchStat');
el.textContent=msg; el.style.display=msg?'block':'none';
}
modelPick.onchange=()=>{
if (modelPick.value) document.getElementById('cfgModel').value=modelPick.value;
};
btnFetchModels.onclick=async()=>{
const base=document.getElementById('cfgBase').value.trim();
const keyInput=document.getElementById('cfgKey');
const rawKey=keyInput.value;
const key=cleanApiKey(rawKey);
if (!base){ modelStat('先填接口地址 Base，再获取模型列表'); document.getElementById('cfgBase').focus(); return; }
if (!key){ modelStat('先填 API Key，再获取模型列表'); keyInput.focus(); return; }
let cleanedNote='';
if (key!==rawKey.trim()){ keyInput.value=key; cleanedNote='Key 里有多余字符，已自动清理。'; }
btnFetchModels.disabled=true;
modelStat(cleanedNote+'拉取中…');
try{
const resp=await fetch(base.replace(/\/+$/,'')+'/models',{
method:'GET',headers:{'Authorization':'Bearer '+key}});
if (!resp.ok){
const t=await resp.text().catch(()=>'');
throw new Error('返回 '+resp.status+(resp.status===401?'（Key 不对或没有权限）':'')+(t?'：'+String(t).slice(0,160):''));
}
const j=await resp.json();
const ids=[];
((j&&j.data)||[]).forEach(d=>{ const id=d&&d.id?String(d.id):''; if (id&&ids.indexOf(id)<0) ids.push(id); });
ids.sort();
if (!ids.length){ modelStat(cleanedNote+'接口有响应，但没返回模型列表，可继续手动填写模型名'); return; }
const dl=document.getElementById('cfgModelList');
dl.innerHTML='';
modelPick.innerHTML='';
const ph=document.createElement('option');
ph.value=''; ph.textContent='— 从 '+ids.length+' 个模型里选一个 —';
modelPick.appendChild(ph);
ids.forEach(id=>{
const o1=document.createElement('option'); o1.value=id; dl.appendChild(o1);
const o2=document.createElement('option'); o2.value=id; o2.textContent=id; modelPick.appendChild(o2);
});
const cur=document.getElementById('cfgModel').value.trim();
if (ids.indexOf(cur)>=0) modelPick.value=cur;
modelPick.style.display='block';
modelStat(cleanedNote+'已获取 '+ids.length+' 个模型，点下面选一个，或继续手动输入');
}catch(e){
const msg=(e instanceof TypeError)
?'连不上接口（网络不通，或接口不允许浏览器跨域 CORS）'
:String(e&&e.message||e);
modelStat('拉取失败：'+msg+'，可继续手动填写模型名');
}finally{
btnFetchModels.disabled=false;
}
};
/* ---- 语音模型获取列表 ----
   百炼 compatible-mode/v1/models 返回账号可用模型（含语音模型），
   筛出语音合成类与已知预设合并；拉不到就只给预设并如实说明。
   OpenAI 兼容服务商则拉 {语音Base}/models 全量。 */
const TTS_MODEL_PRESETS=[
['cosyvoice-v3.5-flash','CosyVoice v3.5 Flash（便宜，自定义音色）'],
['cosyvoice-v3.5-plus','CosyVoice v3.5 Plus（更好，自定义音色）'],
['cosyvoice-v3-flash','CosyVoice v3 Flash（系统预置音色）'],
['cosyvoice-v3-plus','CosyVoice v3 Plus（自定义音色）'],
['qwen-audio-3.1-tts-flash','Qwen-Audio 3.1 TTS Flash（百炼推荐，系统预置音色）'],
['qwen-audio-3.1-tts-plus','Qwen-Audio 3.1 TTS Plus（更好，系统预置/复刻音色）'],
['qwen-audio-3.0-tts-flash','Qwen-Audio 3.0 TTS Flash（系统预置音色）'],
['qwen-audio-3.0-tts-plus','Qwen-Audio 3.0 TTS Plus（系统预置音色）'],
['MiniMax/speech-2.8-hd','MiniMax speech-2.8-hd（百炼第三方，音质好）'],
['MiniMax/speech-2.8-turbo','MiniMax speech-2.8-turbo（百炼第三方，快）']];
const btnFetchTtsModels=document.getElementById('btnFetchTtsModels');
const ttsModelPick=document.getElementById('cfgTtsModelPick');
function ttsModelStat(msg){
const el=document.getElementById('ttsModelFetchStat');
el.textContent=msg; el.style.display=msg?'block':'none';
}
function fillTtsModelPick(fetchedIds){
const labels={};
TTS_MODEL_PRESETS.forEach(p=>labels[p[0]]=p[1]);
const ids=TTS_MODEL_PRESETS.map(p=>p[0]);
(fetchedIds||[]).forEach(id=>{ if (ids.indexOf(id)<0) ids.push(id); });
const dl=document.getElementById('cfgTtsModelList');
dl.innerHTML=''; ttsModelPick.innerHTML='';
const ph=document.createElement('option');
ph.value=''; ph.textContent='— 从 '+ids.length+' 个语音模型里选一个 —';
ttsModelPick.appendChild(ph);
ids.forEach(id=>{
const o1=document.createElement('option'); o1.value=id;
if (labels[id]) o1.label=labels[id];
dl.appendChild(o1);
const o2=document.createElement('option'); o2.value=id;
o2.textContent=labels[id]?id+'（'+labels[id].split('（')[1]:id;
ttsModelPick.appendChild(o2);
});
const cur=document.getElementById('cfgTtsModel').value.trim();
if (ids.indexOf(cur)>=0) ttsModelPick.value=cur;
ttsModelPick.style.display='block';
return ids.length;
}
ttsModelPick.onchange=()=>{
if (ttsModelPick.value){
document.getElementById('cfgTtsModel').value=ttsModelPick.value;
syncVoicePrefsFromForm();
}
};
btnFetchTtsModels.onclick=async()=>{
const provider=document.getElementById('cfgTtsProvider').value;
const key=cleanApiKey(document.getElementById('cfgTtsKey').value)
||cleanApiKey(document.getElementById('cfgKey').value);
if (!key){
const n=fillTtsModelPick([]);
ttsModelStat('先填语音 API Key 才能在线拉取；下面先给你 '+n+' 个常用语音模型预设可选，也可手动输入');
return;
}
let url;
if (provider==='bailian'){
const base=(document.getElementById('cfgTtsBase').value.trim()||'https://dashscope.aliyuncs.com')
.replace(/\/+$/,'').replace(/\/(compatible-mode\/v1|api\/v1)$/,'');
url=base+'/compatible-mode/v1/models';
}else{
const base=document.getElementById('cfgTtsBase').value.trim().replace(/\/+$/,'');
if (!base){ ttsModelStat('先填语音接口地址 Base，再获取模型列表'); return; }
url=base+'/models';
}
btnFetchTtsModels.disabled=true;
ttsModelStat('拉取语音模型列表中…');
try{
const resp=await fetch(url,{method:'GET',headers:{'Authorization':'Bearer '+key}});
if (!resp.ok){
const t=await resp.text().catch(()=>'');
throw new Error('返回 '+resp.status+(resp.status===401?'（Key 不对或没有权限）':'')+(t?'：'+String(t).slice(0,160):''));
}
const j=await resp.json();
let ids=[];
((j&&j.data)||[]).forEach(d=>{ const id=d&&d.id?String(d.id):''; if (id&&ids.indexOf(id)<0) ids.push(id); });
const total=ids.length;
if (provider==='bailian'){
/* 百炼全量模型里只留语音合成类，免得下拉几百个对话模型 */
ids=ids.filter(id=>/cosyvoice|qwen-audio.*tts|speech-2|[-/]tts[-.]|tts-/i.test(id)
&&!/realtime|asr|recognition/i.test(id));
}
ids.sort();
if (!ids.length){
const n=fillTtsModelPick([]);
ttsModelStat('接口有响应（共 '+total+' 个模型）但没筛到语音合成模型，下面先给你 '+n+' 个常用预设可选，也可手动输入');
return;
}
const n=fillTtsModelPick(ids);
ttsModelStat('已获取 '+ids.length+' 个语音模型（接口共返回 '+total+' 个模型，已筛出语音合成类），合并预设共 '+n+' 个可选，或继续手动输入');
}catch(e){
const msg=(e instanceof TypeError)
?'连不上接口（网络不通，或接口不允许浏览器跨域 CORS）'
:String(e&&e.message||e);
const n=fillTtsModelPick([]);
ttsModelStat('在线拉取失败：'+msg+'。下面先给你 '+n+' 个常用语音模型预设可选，也可手动输入');
}finally{
btnFetchTtsModels.disabled=false;
}
};
/* ---- 获取我的音色列表：百炼 customization list_voice ----
   控制台资产里音色 ID 显示不全、手抄少一截会报 Invalid voice [418]，
   这里用语音 Key/Base 直接拉完整 ID 列表选中填入。
   接口：POST {Base}/api/v1/services/audio/tts/customization
   body {model:'voice-enrollment',input:{action:'list_voice',page_size,page_index}}
   返回 output.voice_list[]：voice_id/gmt_create/gmt_modified/status/
   voice_prompt/preview_text（官方文档字段）。没有单独的名字字段——
   用户在控制台给音色起的名字就是创建时的 prefix，嵌在 voice_id 里：
   复刻 {target_model}-{prefix}-{唯一串}，设计 {target_model}-vd-{prefix}-{唯一串}，
   解析出来显示；若接口以后返回名字字段也优先用。复刻与设计走同一个
   voice-enrollment list_voice，一次拉全。 */
const VOICE_TARGET_MODELS=['cosyvoice-v3.5-flash','cosyvoice-v3.5-plus',
'cosyvoice-v3-flash','cosyvoice-v3-plus','qwen-audio-3.1-tts-flash',
'qwen-audio-3.1-tts-plus','qwen-audio-3.0-tts-flash','qwen-audio-3.0-tts-plus',
'qwen-audio-3.1-realtime-flash','qwen-audio-3.1-realtime-plus',
'qwen-audio-3.0-realtime-flash','qwen-audio-3.0-realtime-plus'];
// 列表每项只显示描述摘要（voice_prompt 前 30 字），不堆名字/完整 ID/时间；
// 没描述的复刻音色靠试听分辨。完整 ID 只存在 data 里，选中才填入输入框。
function voiceSummary(v){
const raw=String((v&&(v.voice_prompt||v.preview_text))||'').replace(/\s+/g,' ').trim();
if (!raw) return '（无描述，点试听分辨）';
return raw.length>30? raw.slice(0,30)+'…' : raw;
}
// 音色 ID 前缀就是创建时的目标模型，试听/选中都用对应模型，避免模型与音色不匹配
function voiceModelOf(id){
id=String(id||'');
for (const m of VOICE_TARGET_MODELS) if (id.indexOf(m+'-')===0) return m;
return '';
}
const AUDITION_TTS={zh:'你好呀。',ja:'こんにちは。',en:'Hello there.',ko:'안녕하세요.'};
const AUDITION_LINES={znyx:'你好呀，我是张宁远。',cyjg:'你好呀，我是常一江。',ljy:'你好呀，我是李佳瑜！',ctrx:'你好呀，我是陈天睿，戏剧社的导演！'};
async function auditionVoice(charId, voiceId, btn){
voiceId=String(voiceId||'').trim();
if (!voiceId){ toast('先填或选一个音色，再试听'); return; }
syncVoicePrefsFromForm();
const bak={voiceOn:prefs.voiceOn, model:prefs.ttsModel, voice:prefs.voices[charId]};
prefs.voiceOn=true;
prefs.voices[charId]=voiceId;
const vm=prefs.ttsProvider==='bailian'? voiceModelOf(voiceId) : '';
if (vm) prefs.ttsModel=vm; // 用音色对应的模型合成（qwen/cosyvoice 不通用）
savePrefs(); // fetchTtsUrl 会 reloadPrefs，必须把试听的临时音色/模型落盘才不被冲掉
voiceWarned={}; // 试听失败每次都 toast，不吃对话时的只报一次
const oldText=btn?btn.textContent:'';
if (btn){ btn.disabled=true; btn.textContent='合成中…'; }
try{
stopVoice();
const url=await fetchTtsUrl({who:charId,text:AUDITION_LINES[charId]||'你好呀。',tts:AUDITION_TTS[langOf(prefs.voiceLang)]});
if (url){
voiceAudio=new Audio(url);
await voiceAudio.play().catch(()=>toast('浏览器拦下了播放，再点一次试听'));
}
}catch(e){ toast('试听失败：'+String(e&&e.message||e)); }
finally{
// 试听不改已保存配置（选中音色才写入），恢复原值
prefs.voiceOn=bak.voiceOn; prefs.ttsModel=bak.model; prefs.voices[charId]=bak.voice;
savePrefs();
if (btn){ btn.disabled=false; btn.textContent=oldText; }
}
}
// 每个角色音色行旁的试听：听输入框里当前这个音色
document.querySelectorAll('.btnVoiceAudition').forEach(btn=>{
btn.onclick=()=>auditionVoice(btn.dataset.char,
document.getElementById(btn.dataset.target).value, btn);
});
const btnFetchVoices=document.getElementById('btnFetchVoices');
function voiceStat(msg){
const el=document.getElementById('voiceFetchStat');
el.textContent=msg; el.style.display=msg?'block':'none';
}
btnFetchVoices.onclick=async()=>{
if (document.getElementById('cfgTtsProvider').value!=='bailian'){
voiceStat('音色列表只支持阿里云百炼 CosyVoice，先把语音服务商切过去'); return;
}
const base=(document.getElementById('cfgTtsBase').value.trim()||'https://dashscope.aliyuncs.com')
.replace(/\/+$/,'').replace(/\/(compatible-mode\/v1|api\/v1)$/,'');
const key=cleanApiKey(document.getElementById('cfgTtsKey').value)
||cleanApiKey(document.getElementById('cfgKey').value);
if (!key){ voiceStat('先填语音 API Key（或上面的 API Key），再获取音色列表'); document.getElementById('cfgTtsKey').focus(); return; }
btnFetchVoices.disabled=true;
voiceStat('拉取音色列表中…');
try{
const voices=[]; const seen={};
for (let page=0; page<5; page++){
const resp=await fetch(base+'/api/v1/services/audio/tts/customization',{
method:'POST',
headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},
body:JSON.stringify({model:'voice-enrollment',
input:{action:'list_voice',page_size:50,page_index:page}})});
const j=await resp.json().catch(()=>null);
if (!resp.ok || !j || !j.output || !Array.isArray(j.output.voice_list)){
const code=(j&&j.code)||resp.status;
const msg=(j&&j.message)||'';
throw new Error('百炼返回 '+code+(msg?'：'+String(msg).slice(0,160):'')
+((resp.status===401||resp.status===403)?'（多半是语音 Key 不对）':''));
}
j.output.voice_list.forEach(v=>{
const id=v&&v.voice_id?String(v.voice_id):'';
if (id&&!seen[id]){ seen[id]=1; voices.push(v); }
});
if (j.output.voice_list.length<50) break;
}
if (!voices.length){
voiceStat('接口有响应，但你账号下还没有复刻/设计的音色。先去百炼控制台「音色复刻」或「音色设计」创建一个，再回来拉列表');
return;
}
voices.sort((a,b)=>String(b.gmt_create||'').localeCompare(String(a.gmt_create||'')));
document.querySelectorAll('.voicePickList').forEach(list=>{
list.innerHTML='';
voices.forEach(v=>{
const id=String(v.voice_id);
const item=document.createElement('div');
item.className='voiceItem';
item.dataset.voiceId=id;
const main=document.createElement('button');
main.type='button'; main.className='voiceItemMain';
main.textContent=voiceSummary(v)
+(v.status&&v.status!=='OK'?'（状态 '+v.status+'）':'');
if (v.voice_prompt) main.title=String(v.voice_prompt);
main.onclick=()=>{
document.getElementById(list.dataset.target).value=id;
const vm=voiceModelOf(id);
if (vm) document.getElementById('cfgTtsModel').value=vm;
syncVoicePrefsFromForm();
list.querySelectorAll('.voiceItem').forEach(it=>
it.classList.toggle('sel',it.dataset.voiceId===id));
voiceStat('已填入音色'+(vm?'，语音模型已切到 '+vm:'')+'；点「试听」听听，保存设置后生效');
};
const play=document.createElement('button');
play.type='button'; play.className='voiceItemPlay'; play.textContent='▶ 试听';
play.onclick=()=>auditionVoice(list.dataset.char, id, play);
item.appendChild(main); item.appendChild(play);
list.appendChild(item);
});
const cur=document.getElementById(list.dataset.target).value.trim();
list.querySelectorAll('.voiceItem').forEach(it=>
it.classList.toggle('sel',it.dataset.voiceId===cur));
list.style.display='block';
});
if (voices.length===1){
const id=String(voices[0].voice_id);
['cfgVoiceZnyx','cfgVoiceCyjg','cfgVoiceLjy','cfgVoiceCtrx'].forEach(i=>document.getElementById(i).value=id);
document.querySelectorAll('.voicePickList .voiceItem').forEach(it=>
it.classList.toggle('sel',it.dataset.voiceId===id));
voiceStat('已获取 1 个音色，完整 ID 已自动填给四个人，点每行「试听」听听；保存设置后生效');
}else{
voiceStat('已获取 '+voices.length+' 个音色：列表只显示描述摘要，分不清点每项「试听」，点描述选中填入；保存设置后生效');
}
}catch(e){
const msg=(e instanceof TypeError)
?'连不上接口（网络不通，或接口不允许浏览器跨域 CORS），检查语音 Base'
:String(e&&e.message||e);
voiceStat('拉取失败：'+msg);
}finally{
btnFetchVoices.disabled=false;
}
};
function startGame(){
started=true;
document.body.classList.add('started');
document.getElementById('startMask').style.display='none';
applyJoy(); applyNameplates();
toast('走近人物，按 E 或点她对话');
}
document.getElementById('btnStart').onclick=()=>{
if (!cfg.key || !profileSet){ openSettings(true); return; }
startGame(); startAmbient();
};

/* ---- 画质 / 面板 / 动作按钮 / 自动存档 ---- */
function applyQuality(){
const q=prefs.quality;
renderer.setPixelRatio(q==='low'?1:q==='mid'?Math.min(devicePixelRatio,1.25):Math.min(devicePixelRatio,IS_TOUCH?1.6:2));
sunLight.castShadow = q!=='low';
const sm=q==='high'&&!IS_TOUCH?2048:1024;
if (sunLight.shadow.mapSize.x!==sm){ sunLight.shadow.mapSize.set(sm,sm);
if (sunLight.shadow.map){ sunLight.shadow.map.dispose(); sunLight.shadow.map=null; } }
}
applyQuality();
document.getElementById('cfgSens').addEventListener('input',e=>{
document.getElementById('sensVal').textContent='×'+Number(e.target.value).toFixed(1);
});
document.getElementById('cfgCharMode').addEventListener('change',e=>{
prefs.charMode=e.target.value==='sprite'?'sprite':'model'; savePrefs(); applyCharMode();
});
document.getElementById('cfgTimeOfDay').addEventListener('change',e=>{
prefs.timeOfDay=e.target.value; savePrefs(); applyEnv();
});
document.getElementById('cfgWeather').addEventListener('change',e=>{
prefs.weather=e.target.value; savePrefs(); applyEnv();
});
document.getElementById('cfgJoyOn').addEventListener('change',e=>{
prefs.joyOn=e.target.value!=='off'; savePrefs(); applyJoy();
});
document.getElementById('cfgNameOn').addEventListener('change',e=>{
prefs.nameOn=e.target.value!=='off'; savePrefs(); applyNameplates();
});
document.getElementById('btnVoiceTest').onclick=()=>{
// 用当前表单值试听，并同步保存（试听什么样，对话就什么样）
syncVoicePrefsFromForm();
prefs.voiceOn=true;
// 试听用第一个填了音色的人（只填张宁远也能听）
const testLines={znyx:'……听得见吗？我是张宁远。',cyjg:'听得见吗？我是常一江。',ljy:'喂喂，听得见吗？我是李佳瑜，本班情报中心！',ctrx:'喂，听得见吗？我是陈天睿！不许拒绝，导演的话一律照办！'};
const testJa={znyx:'……聞こえる？張寧遠よ。',cyjg:'聞こえる？常一江だよ。',ljy:'ねえねえ、聞こえる？李佳瑜、このクラスの情報センターよ！',ctrx:'ねえ、聞こえる？陳天睿よ！拒否は許さない、監督の言う通りにして！'};
const testWho=['znyx','cyjg','ljy','ctrx'].find(id=>prefs.voices[id])||'ljy';
speakLine({who:testWho,text:testLines[testWho],ja:testJa[testWho],tts:{zh:testLines[testWho],ja:testJa[testWho],en:'Hello, can you hear me?',ko:'여보세요, 들리나요?'}[langOf(prefs.voiceLang)]});
};
document.getElementById('btnResetSave').onclick=()=>{
if (!confirm('重置存档？好感、对话记录、位置和名字性别都会清掉，API 配置保留。')) return;
['xyl3d_aff','xyl3d_hist','xyl3d_log','xyl3d_pos','xyl3d_player'].forEach(k=>localStorage.removeItem(k));
location.reload();
};
// 剧情记录面板
document.getElementById('btnLog').onclick=()=>{
const list=document.getElementById('logList');
if (!logEntries.length) list.innerHTML='<div class="empty">还没有聊过天，走近她们说说话吧</div>';
else list.innerHTML=logEntries.map(e=>{
const ch=CHARACTERS.find(c=>c.name===e.who);
const color=ch?ch.color:(e.who==='旁白'?'#9a8fc0':'#ffd9a0');
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
return `<div><span class="who" style="color:${color}">${esc(e.who)}</span>${esc(e.text)}</div>`;
}).join('');
document.getElementById('logMask').style.display='flex';
list.scrollTop=list.scrollHeight;
};
document.getElementById('btnCloseLog').onclick=()=>document.getElementById('logMask').style.display='none';
// 主角面板
document.getElementById('btnProfile').onclick=()=>{
document.getElementById('profileBody').innerHTML=
`<div>名字：<b>${profile.name}</b></div>
<div>性别：${profile.gender==='f'?'♀ 女生':'♂ 男生'}（转校生）</div>
<div style="margin-top:8px;color:#d9c6ff;letter-spacing:2px;font-size:13px">💗 好感总览</div>`+
CHARACTERS.map(ch=>`<div><span style="color:${ch.color}">●</span> ${ch.name}　${aff[ch.id]} / 100</div>`).join('');
document.getElementById('profileMask').style.display='flex';
};
document.getElementById('btnCloseProfile').onclick=()=>document.getElementById('profileMask').style.display='none';
// 手机动作按钮
const bindHold=(id,on,off)=>{
const el=document.getElementById(id);
el.addEventListener('pointerdown',e=>{ e.preventDefault(); on(); el.classList.add('on'); });
const end=()=>{ if(off)off(); el.classList.remove('on'); };
el.addEventListener('pointerup',end); el.addEventListener('pointercancel',end); el.addEventListener('pointerleave',end);
};
bindHold('btnJump',()=>tryJump());
bindHold('btnRun',()=>{ touchRun=true; },()=>{ touchRun=false; });
document.getElementById('btnCrouch').onclick=e=>{
crouchToggle=!crouchToggle;
e.currentTarget.classList.toggle('on',crouchToggle);
};
// 自动存档：定时 + 关页面
setInterval(()=>{ if (started) saveState(); },3000);
addEventListener('beforeunload',saveState);
document.addEventListener('visibilitychange',()=>{ if (document.hidden) saveState(); });

/* ---- 全屏与强制横屏 ---- */
const fsBtn=document.getElementById('btnFullscreen');
const FS_OK=!!(document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen);
function isFullscreen(){ return !!(document.fullscreenElement||document.webkitFullscreenElement); }
function syncFullscreenBtn(){
if (!FS_OK){ fsBtn.textContent='全屏（此浏览器不支持）'; fsBtn.disabled=true; fsBtn.style.opacity=.45; return; }
fsBtn.textContent=isFullscreen()?'退出全屏':'进入全屏';
const sm=document.getElementById('btnStartFullscreen');
if (sm) sm.textContent=isFullscreen()?'退出全屏':'⛶ 全屏游玩';
}
async function toggleFullscreen(){
try{
if (isFullscreen()) await (document.exitFullscreen?document.exitFullscreen():document.webkitExitFullscreen());
else {
const el=document.documentElement;
await (el.requestFullscreen?el.requestFullscreen():el.webkitRequestFullscreen());
try{ await screen.orientation.lock('landscape'); }catch(e){/* 锁方向失败静默 */}
}
}catch(e){ toast('全屏失败，请用浏览器菜单或手动旋转设备'); }
syncFullscreenBtn();
}
fsBtn.onclick=toggleFullscreen;
document.getElementById('btnStartFullscreen').onclick=toggleFullscreen;
document.addEventListener('fullscreenchange',()=>{ syncFullscreenBtn(); checkOrientation(); });
document.addEventListener('webkitfullscreenchange',()=>{ syncFullscreenBtn(); checkOrientation(); });
async function forceLandscape(){
try{
if (!isFullscreen()){
const el=document.documentElement;
if (el.requestFullscreen) await el.requestFullscreen();
else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
else throw new Error('no fullscreen');
}
await screen.orientation.lock('landscape');
}catch(e){
toast('此浏览器不支持锁方向，请手动把设备旋转成横屏');
}
checkOrientation();
}
document.getElementById('btnLandscape').onclick=forceLandscape;
document.getElementById('btnRotateLandscape').onclick=forceLandscape;
function checkOrientation(){
const portrait=innerHeight>innerWidth;
document.getElementById('rotateMask').style.display=portrait?'flex':'none';
}
addEventListener('resize',checkOrientation);
addEventListener('orientationchange',()=>setTimeout(checkOrientation,60));
checkOrientation(); syncFullscreenBtn();

/* ================= 人物走动（在自家一侧人行道溜达） ================= */
// 人行道 x 范围约 ±(4.0~7.4)，溜达带取 ±(4.7~6.3)；z 以出生点为中心 ±15
const ROAM={ nearStop:3.2, modelSpeed:0.95, spriteSpeed:0.6, zRange:15 };
function initRoam(o,ch){
o.roam={ state:'pause', t:0.5+Math.random()*6, target:null, yaw:0, speedK:0.8+Math.random()*0.35, lookYaw:0,
home:[ch.pos[0],ch.pos[1]], side:Math.sign(ch.pos[0])||1, stepPhase:Math.random()*6 };
}
for (const ch of CHARACTERS) initRoam(charObjs[ch.id],ch);
function pickRoamTarget(o,ch){
for (let i=0;i<8;i++){
const x=o.roam.side*(4.7+Math.random()*1.6);
const z=THREE.MathUtils.clamp(o.roam.home[1]+(Math.random()*2-1)*ROAM.zRange,-32,32);
if (Math.hypot(x-ch.pos[0],z-ch.pos[1])<3.5) continue;
let clash=false;
for (const c2 of CHARACTERS) if (c2!==ch && Math.hypot(x-c2.pos[0],z-c2.pos[1])<2.2) clash=true;
for (const ob of PROP_OBSTACLES) if (Math.hypot(x-ob[0],z-ob[1])<1.15) clash=true; // 避开豆浆铺桌椅
if (!clash) return [x,z];
}
return null; // 选不到就原地歇着,别往脚边目标打转
}
// 返回本帧状态：'walk' 正在溜达 / 'idle' 停下（待机或面对玩家）
function updateRoam(o,ch,dt){
const r=o.roam;
const distPlayer=Math.hypot(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]);
const mustStop = talkingTo===ch.id || (started && distPlayer<ROAM.nearStop);
if (mustStop){ r.state='pause'; r.t=Math.max(r.t,1.2); return 'idle'; }
r.t-=dt;
if (r.state==='pause'){
if (r.t<=0){ r.target=pickRoamTarget(o,ch); if(!r.target){r.t=2+Math.random()*3; return 'idle';} r.state='walk'; r.walkT=0; r.speedK=0.78+Math.random()*0.42; }
else return 'idle';
}
if (r.state==='walk' && r.target){
const dx=r.target[0]-ch.pos[0], dz=r.target[1]-ch.pos[1];
const dist=Math.hypot(dx,dz);
if (dist<0.25){ r.state='pause'; r.t=Math.random()<0.18? 9+Math.random()*8 : 1.5+Math.random()*6.5; r.target=null; return 'idle'; }
if (Math.random()<dt*0.03){ r.state='pause'; r.t=1+Math.random()*3.5; return 'idle'; } // 走一半随机停下发呆
r.walkT=(r.walkT||0)+dt;
if (r.walkT>16){ r.state='pause'; r.t=2+Math.random()*4; r.target=null; return 'idle'; } // 卡住超时放弃,防原地打转
const wantYaw=Math.atan2(dx,dz);
let dy=wantYaw-r.yaw; dy=Math.atan2(Math.sin(dy),Math.cos(dy));
const turnCap=2.0*dt; r.yaw+=THREE.MathUtils.clamp(dy,-turnCap,turnCap); // 转速封顶不甩头
// 转向没对准时先慢走，避免横着滑
const speed=(o.model&&prefs.charMode!=='sprite'?ROAM.modelSpeed:ROAM.spriteSpeed)
*Math.max(0.25,Math.cos(dy))*r.speedK;
ch.pos[0]+=Math.sin(r.yaw)*speed*dt;
ch.pos[1]+=Math.cos(r.yaw)*speed*dt;
r.stepPhase+=dt*speed*3.4;
return 'walk';
}
return 'idle';
}

/* ================= 主循环 ================= */
const clock=new THREE.Clock();
const projV=new THREE.Vector3();
function tick(){
requestAnimationFrame(tick);
const dt=Math.min(clock.getDelta(),0.1);
const t=clock.elapsedTime;
if (!started){ // 开始前缓慢环绕展示
camera.position.set(Math.sin(t*0.07)*7.5, 2.6, 15+Math.cos(t*0.07)*3);
camera.lookAt(0,1.4,-2);
} else updatePlayer(dt);
updatePrecip(dt,t); updateParticles(dt,t); updateCat(dt); updateInteractTip(); updateInteractAnims(dt);
// 方向光阴影相机跟随玩家：影子始终罩住周边，贴图密度不浪费在远处
sunLight.position.set(player.pos.x+sunOffset[0],sunOffset[1],player.pos.z+sunOffset[2]);
sunLight.target.position.set(player.pos.x,0,player.pos.z);
sunLight.target.updateMatrixWorld();
for (const ch of CHARACTERS){
const o=charObjs[ch.id];
// 人物走动：更新 ch.pos（对话距离/名字牌/点击判定都跟随），group 跟着平移
const roamState=window.__noRoam? 'idle' : updateRoam(o,ch,dt);
o.group.position.set(ch.pos[0],0.14,ch.pos[1]);
// Y 轴 billboard；立绘走动时轻微上下浮动+左右摇模拟步伐（幅度小，不飘）
o.plane.rotation.y=Math.atan2(camera.position.x-ch.pos[0], camera.position.z-ch.pos[1]);
if (roamState==='walk' && !(o.model&&prefs.charMode!=='sprite')){
o.plane.position.y=o.baseY+Math.abs(Math.sin(o.roam.stepPhase))*0.035;
o.plane.rotation.z=Math.sin(o.roam.stepPhase)*0.022;
} else { o.plane.position.y=o.baseY; o.plane.rotation.z=0; }
if (o.model){
 // 真模型：溜达时朝移动方向，停下/对话时平滑转身面向玩家
 // 只在对话/走近时面对玩家;远处停下保持朝向,绝不追着玩家原地转圈
 const dP=Math.hypot(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]);
 const facePlayer = talkingTo===ch.id || (started && dP<3.4);
 const targetYaw=window.__faceYaw??(facePlayer? Math.atan2(player.pos.x-ch.pos[0], player.pos.z-ch.pos[1]) : o.roam.yaw);
 let dy=targetYaw-o.model.rotation.y;
 dy=Math.atan2(Math.sin(dy),Math.cos(dy));
 if (Math.abs(dy)>0.015) o.model.rotation.y+=THREE.MathUtils.clamp(dy,-2.0*dt,2.0*dt);
 if (facePlayer) o.roam.yaw=o.model.rotation.y; // 同步溜达朝向,起步不猛转
 // 随机小动作：停下时偶尔歪头/左右张望/小幅蹦一下，别整齐划一
 if (roamState!=='walk' && talkingTo!==ch.id){
   o.microT=(o.microT??(2+Math.random()*7))-dt;
   if (o.microT<=0){ o.microT=3.5+Math.random()*8;
     o.micro={kind:['tilt','lookL','lookR','bounce'][Math.random()*4|0],t:0,dur:0.9+Math.random()*0.9}; }
 }
 if (o.micro){ const m=o.micro; m.t+=dt; const k=Math.sin(Math.min(1,m.t/m.dur)*Math.PI);
   if (m.kind==='tilt') o.model.rotation.z=k*0.07;
   else if (m.kind==='bounce') o.model.position.y+=Math.abs(Math.sin(m.t*9))*0.03*k;
   else o.model.rotation.y+=(m.kind==='lookL'?-1:1)*k*0.45;
   if (m.t>=m.dur){ o.micro=null; o.model.rotation.z=0; } }
 // mixer 更新前先还原骨骼到上一帧动画姿态：否则 mixer 会把叠加的偏移
 // 当成原始姿态保留，偏移被重复叠加一遍（脚外旋实测 16° 变 32°，脚尖外翻过头像反着）
 const offsetBones=[o.footL,o.footR,o.upLegL,o.upLegR,o.shinL,o.shinR,o.armL,o.armR,o.foreL,o.foreR,o.handL,o.handR,o.head,o.neck,o.spine].filter(Boolean);
 if (o.poseSaved) for (const [bone,q] of o.poseSaved) bone.quaternion.copy(q);
 if (o.mixer) o.mixer.update(dt);
 o.poseSaved=offsetBones.map(b=>[b,b.quaternion.clone()]);
 // 世界轴换算到骨骼本地轴再叠偏移（骨骼本地轴与世界轴不一致，直接绕本地轴无效）
 const applyWorldRot=(bone,worldAxis,deg)=>{
   if (!bone||!deg) return;
   const qw=new THREE.Quaternion(); bone.getWorldQuaternion(qw);
   const axis=worldAxis.clone().applyQuaternion(qw.invert()).normalize();
   bone.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axis,THREE.MathUtils.degToRad(deg)));
 };
 // 脚尖外旋修正内八
 if (o.footL && o.footR){
   const targetDeg=window.__footOutDeg??(FOOT_OUT_DEG[o.curAnim]??6);
   o.footDegCur=(o.footDegCur??targetDeg)+(targetDeg-(o.footDegCur??targetDeg))*Math.min(1,dt*6);
   applyWorldRot(o.footL,new THREE.Vector3(0,1,0),o.footDegCur);
   applyWorldRot(o.footR,new THREE.Vector3(0,1,0),-o.footDegCur);
 }
 // 待机/说话内八站姿：大腿内旋+内收（膝盖微内扣靠拢）、小腿内旋，脚尖由 FOOT_OUT_DEG 负值微内八
 const legInTgt=LEG_IN[o.curAnim]??0;
 o.legInCur=(o.legInCur??legInTgt)+(legInTgt-(o.legInCur??legInTgt))*Math.min(1,dt*5);
 if (o.legInCur>0.01 && o.upLegL && o.upLegR){
   const k=o.legInCur, upY=new THREE.Vector3(0,1,0);
   const fwd0=new THREE.Vector3(Math.sin(o.model.rotation.y),0,Math.cos(o.model.rotation.y));
   // 内旋方向与脚外旋相反：左腿负、右腿正
   applyWorldRot(o.upLegL,upY,-LEG_IN_DEG.thighY*k);
   applyWorldRot(o.upLegR,upY, LEG_IN_DEG.thighY*k);
   if (o.shinL) applyWorldRot(o.shinL,upY,-LEG_IN_DEG.shinY*k);
   if (o.shinR) applyWorldRot(o.shinR,upY, LEG_IN_DEG.shinY*k);
   // 大腿内收：膝盖向中线靠（绕朝向轴，方向与手臂外展相反）
   applyWorldRot(o.upLegL,fwd0,-LEG_IN_DEG.thighAdd*k);
   applyWorldRot(o.upLegR,fwd0, LEG_IN_DEG.thighAdd*k);
 }
 // 可爱小女生跑姿：双臂微微外张+肘微屈+手腕放松，随步频左右小幅外摆
 const armCfg=ARM_OUT[o.curAnim];
 o.armAmt=(o.armAmt??0)+(((armCfg)?1:0)-(o.armAmt??0))*Math.min(1,dt*4);
 if (o.armAmt>0.01 && o.armL && o.armR){
   // 参数平滑过渡，切动画时手臂不跳变
   if (!o.armCfgCur) o.armCfgCur={...(armCfg||ARM_OUT.idle)};
   const tgt=armCfg||ARM_OUT.idle;
   for (const k in tgt) o.armCfgCur[k]+=(tgt[k]-o.armCfgCur[k])*Math.min(1,dt*5);
   const cfg=o.armCfgCur;
   const act=o.actions&&o.actions[o.curAnim];
   // 走/跑跟步频相位；待机/说话用慢呼吸相位小晃
   const phase=(o.curAnim==='walk'||o.curAnim==='run')&&act&&act.getClip().duration>0
     ? (act.time/act.getClip().duration)*Math.PI*2 : t*1.6;
   const fwd=new THREE.Vector3(Math.sin(o.model.rotation.y),0,Math.cos(o.model.rotation.y));
   const lat=new THREE.Vector3(fwd.z,0,-fwd.x); // 角色左侧方向
   const swayL=Math.sin(phase)*cfg.sway, swayR=Math.sin(phase+Math.PI)*cfg.sway;
   const k=o.armAmt;
   // 上臂绕朝向轴外展（左臂正、右臂负，与脚外旋同理）
   applyWorldRot(o.armL,fwd,(cfg.upper+swayL)*k);
   applyWorldRot(o.armR,fwd,-(cfg.upper+swayR)*k);
   // 前臂再外摆一点+肘微屈（绕侧轴向前屈）
   applyWorldRot(o.foreL,fwd,(cfg.fore+swayL*0.7)*k);
   applyWorldRot(o.foreR,fwd,-(cfg.fore+swayR*0.7)*k);
   applyWorldRot(o.foreL,lat,-cfg.elbow*k);
   applyWorldRot(o.foreR,lat,-cfg.elbow*k);
   // 手腕放松外松
   applyWorldRot(o.handL,fwd,cfg.hand*k);
   applyWorldRot(o.handR,fwd,-cfg.hand*k);
   // 跑步轻微弹跳感（走路不加）
   o.model.position.y=o.curAnim==='run'? Math.abs(Math.sin(phase))*0.018*k : 0;
 } else o.model.position.y=0;
 // 表情情绪姿态：对话且模型模式时按立绘姿势叠骨骼偏移（参数平滑、强度淡入淡出）
 const emoOn=(talkingTo===ch.id && prefs.charMode!=='sprite')?1:0;
 o.emoAmt=(o.emoAmt??0)+(emoOn-(o.emoAmt??0))*Math.min(1,dt*4.5);
 if (o.emoAmt>0.01){
   const tgt=emoPoseFor(ch.id,o.emoExpr||'nrm');
   if (!o.emoCur){ o.emoCur={}; for (const k of EMO_KEYS) o.emoCur[k]=0; }
   for (const k of EMO_KEYS) o.emoCur[k]+=(tgt[k]-o.emoCur[k])*Math.min(1,dt*6);
   const e=o.emoCur, k=o.emoAmt;
   const fwdE=new THREE.Vector3(Math.sin(o.model.rotation.y),0,Math.cos(o.model.rotation.y));
   const latE=new THREE.Vector3(fwdE.z,0,-fwdE.x);
   const upE=new THREE.Vector3(0,1,0);
   const shakeR=e.shake? Math.sin(t*27)*1.7*e.shake:0;   // 哭：肩抖
   const swayR=e.sway? Math.sin(t*1.9)*2.2*e.sway:0;      // 害羞：轻晃
   if (o.spine){ applyWorldRot(o.spine,latE,e.spineP*0.65*k);
     applyWorldRot(o.spine,fwdE,(e.spineR+shakeR+swayR)*k); }
   if (o.neck){ applyWorldRot(o.neck,latE,(e.headP*0.35+e.spineP*0.2)*k);
     applyWorldRot(o.neck,upE,e.headY*0.4*k); }
   if (o.head){ applyWorldRot(o.head,latE,e.headP*0.75*k);
     applyWorldRot(o.head,upE,e.headY*0.7*k);
     applyWorldRot(o.head,fwdE,(e.headR+shakeR*0.6+swayR*0.5)*k); }
   // 手臂：前抬绕侧轴（负）、外展绕朝向轴（左正右负）、肘屈绕侧轴（负）、前臂内收绕竖轴（左负右正）
   if (o.armL){ applyWorldRot(o.armL,latE,-e.raiseL*k); applyWorldRot(o.armL,fwdE,e.outL*k); }
   if (o.armR){ applyWorldRot(o.armR,latE,-e.raiseR*k); applyWorldRot(o.armR,fwdE,-e.outR*k); }
   if (o.foreL){ applyWorldRot(o.foreL,latE,-e.bendL*k); applyWorldRot(o.foreL,upE,-e.yawL*k); }
   if (o.foreR){ applyWorldRot(o.foreR,latE,-e.bendR*k);
     applyWorldRot(o.foreR,upE,(e.yawR+(e.wave?Math.sin(t*8.5)*16*e.wave:0))*k); }
   if (e.tap && o.footR) applyWorldRot(o.footR,latE,Math.sin(t*9.5)*11*e.tap*k); // 生气脚尖点地
   if (e.bounce) o.model.position.y+=Math.abs(Math.sin(t*7.2))*0.032*e.bounce*k; // 开心小跳
 }
 // 对话时头颈看向玩家脸（相机位置）：平滑转向、幅度钳制别扭脖子；溜达时不强制（淡出回正）
 const lookOn=(talkingTo===ch.id && prefs.charMode!=='sprite')?1:0;
 o.lookAmt=(o.lookAmt??0)+(lookOn-(o.lookAmt??0))*Math.min(1,dt*4.5);
 if (o.lookAmt>0.01 && (o.head||o.neck)){
   const dx=camera.position.x-ch.pos[0], dz=camera.position.z-ch.pos[1];
   let relYaw=Math.atan2(dx,dz)-o.model.rotation.y;
   relYaw=Math.atan2(Math.sin(relYaw),Math.cos(relYaw));
   const yawDeg=THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(relYaw),-38,38);
   const headY=0.14+ch.height*0.92;
   const pitchDeg=THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(
     Math.atan2(camera.position.y-headY,Math.max(0.4,Math.hypot(dx,dz)))),-16,22);
   o.lookYawCur=(o.lookYawCur??0)+(yawDeg-(o.lookYawCur??0))*Math.min(1,dt*5);
   o.lookPitchCur=(o.lookPitchCur??0)+(pitchDeg-(o.lookPitchCur??0))*Math.min(1,dt*5);
   const fwdL=new THREE.Vector3(Math.sin(o.model.rotation.y),0,Math.cos(o.model.rotation.y));
   const latL=new THREE.Vector3(fwdL.z,0,-fwdL.x), upL=new THREE.Vector3(0,1,0);
   const k=o.lookAmt;
   if (o.neck){ applyWorldRot(o.neck,upL,o.lookYawCur*0.35*k);
     applyWorldRot(o.neck,latL,-o.lookPitchCur*0.3*k); }
   if (o.head){ applyWorldRot(o.head,upL,o.lookYawCur*0.65*k);
     applyWorldRot(o.head,latL,-o.lookPitchCur*0.7*k); }
 }
 // 面部表情面片贴合脸前：随模型朝向+看向玩家的头转一起动，平常/非对话不显示
 if (o.facePlane){
   const showFace=talkingTo===ch.id && prefs.charMode!=='sprite' && o.emoExpr && o.emoExpr!=='nrm';
   o.facePlane.visible=!!showFace;
   if (showFace){
     if (o.facePlane.userData.expr!==o.emoExpr){ o.facePlane.userData.expr=o.emoExpr;
       o.facePlane.material.map=faceTex(o.emoExpr); o.facePlane.material.needsUpdate=true; }
     const yaw=o.model.rotation.y+THREE.MathUtils.degToRad((o.lookYawCur||0)*0.8);
     const d=0.145*(ch.height/1.62)+0.015;
     o.facePlane.position.set(Math.sin(yaw)*d, ch.height*0.912, Math.cos(yaw)*d);
     o.facePlane.rotation.set(-THREE.MathUtils.degToRad((o.lookPitchCur||0)*0.7), yaw, 0, 'YXZ');
   }
 }
 // 喂香肠动画：从玩家手边递到嘴边，嚼动（头/身体小幅点头）后收回
 if (feedState && feedState.id===ch.id){
   const ft=(performance.now()-feedState.t0)/1000;
   if (ft>3.4){ feedState=null; sausage.visible=false; }
   else{
     sausage.visible=true;
     const yaw=o.model.rotation.y;
     const mouth=new THREE.Vector3(ch.pos[0]+Math.sin(yaw)*0.17,0.14+ch.height*0.885,ch.pos[1]+Math.cos(yaw)*0.17);
     const hand=camera.position.clone(); hand.y-=0.28;
     const k=ft<0.7? ft/0.7 : ft>2.7? Math.max(0,1-(ft-2.7)/0.7) : 1;
     const ease=k*k*(3-2*k);
     sausage.position.lerpVectors(hand,mouth,ease);
     if (ft>=0.7&&ft<=2.7) sausage.position.y+=Math.abs(Math.sin(ft*9))*0.012; // 咀嚼小抖
     sausage.lookAt(mouth.x+Math.sin(yaw),mouth.y,mouth.z+Math.cos(yaw));
     sausage.rotateX(Math.PI/2); // 胶囊长轴对准嘴
     if (ft>=0.7&&ft<=2.7){ o.model.position.y+=Math.abs(Math.sin(ft*9))*0.01;
       if (o.facePlane) o.facePlane.scale.y=1+Math.sin(ft*18)*0.05; }
   }
 } else if (o.facePlane) o.facePlane.scale.y=1;
 // 补光贴在模型正前方偏上，朝向哪边亮哪边（正面永远看得清）
 if (o.fillLight){ const fy=o.model.rotation.y;
   o.fillLight.position.set(ch.pos[0]+Math.sin(fy)*1.6,0.14+ch.height+0.25,ch.pos[1]+Math.cos(fy)*1.6); }
 // 非平常表情时切待机作底子叠立绘情绪姿势（说话手势会把姿势搅乱）；平常表情照常说话手势
 if (!window.__forceAnim) playModelAnim(o,
   talkingTo===ch.id? ((o.emoExpr&&o.emoExpr!=='nrm'&&o.actions&&o.actions.idle)?'idle':'talk')
   : roamState==='walk'? 'walk' : 'idle');
}
// 名字牌投影
projV.set(ch.pos[0], 0.14+ch.height+(SPRITE_MODE==='local'?0.24:0.02), ch.pos[1]).project(camera);
const behind=projV.z>1;
o.plate.style.opacity=behind?0:1;
o.plate.style.left=((projV.x*0.5+0.5)*innerWidth)+'px';
o.plate.style.top=((-projV.y*0.5+0.5)*innerHeight)+'px';
const d=Math.hypot(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]);
o.plate.classList.toggle('near', started &&!talkingTo && d<3.4);
if (o.bubble){
if (o.bubble.classList.contains('on') && o.bubbleUntil && performance.now()>o.bubbleUntil){
o.bubble.classList.remove('on');
if (o.bubbleExpr==='sur' && o.emoExpr==='sur') o.emoExpr='nrm';
}
if (o.bubble.classList.contains('on')){
projV.set(ch.pos[0],0.14+ch.height+0.34,ch.pos[1]).project(camera);
o.bubble.style.opacity=projV.z>1?0:1;
o.bubble.style.left=((projV.x*0.5+0.5)*innerWidth+42)+'px';
o.bubble.style.top=((-projV.y*0.5+0.5)*innerHeight)+'px';
} else o.bubble.style.opacity=0; // 内联 opacity 必须同步清，否则摘 class 后气泡还留着
}
}
renderer.render(scene,camera);
}
tick();
function syncViewport(){
camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
renderer.setSize(innerWidth,innerHeight,false);
}
addEventListener('resize',syncViewport);
addEventListener('orientationchange',()=>setTimeout(syncViewport,60));
if (window.visualViewport) visualViewport.addEventListener('resize',syncViewport);
syncViewport();

// 调试/测试钩子
window.__game={player, aff, prefs, openDialog, closeDialog, setExpr, charObjs, playModelAnim, applyCharMode, applyEnv, playTurn, emoPoseFor,
start:()=>document.getElementById('btnStart').click(),
get started(){return started;}, get cfg(){return cfg;},
get profile(){return profile;}, systemPrompt, cat, petCat, feedCat, doInteract, nearestInteract, get catAff(){return catAff;}, get sitting(){return sitting;}, get gift(){return gift;}, shopSpots, treeGroups, lampSpots,
get viewMode(){return viewMode;}, tryJump,
get stamina(){return stamina;}, get exhausted(){return exhausted;},
get jumpY(){return jumpY;}, get grounded(){return grounded;},
get crouchAmt(){return crouchAmt;}, get logEntries(){return logEntries;},
get prefs(){return prefs;}, speakLine, stopVoice, saveState, get eyeH(){return EYE_H;},
get talkingTo(){return talkingTo;}, feedSausage, get feedState(){return feedState;}};
