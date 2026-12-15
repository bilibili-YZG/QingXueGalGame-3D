import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/* ================= 配置 ================= */
// 贴图来源：默认本地全身图 assets/；?sprites=remote 时热链原站半身立绘
const SPRITE_MODE = new URLSearchParams(location.search).get('sprites') === 'remote'? 'remote': 'local';
const REMOTE_BASE = 'https://aigal.slpd.club/assets/sprites/';
const CHARACTERS = [
{ id:'znyx', name:'张宁远', height:1.53, color:'#b78fff', pos:[-6.1,-19], remotePrefix:'spr_znyx_cas_', model:'assets/models/znyx.glb',
persona:'张宁远（性转女版），高二(4)班，编程高手，懂 AI，会调模型写提示词。话不多，冷静直接，爱用技术梗；聊代码和 AI 滔滔不绝，别的就「嗯」「哦」。灰紫双马尾、黑紫耳机挂脖、紫水晶吊坠，清冷慵懒，半睁着眼像没睡醒。硬件一窍不通。'},
{ id:'cyjg', name:'常一江', height:1.62, color:'#ffb35c', pos:[6.1,1.5], remotePrefix:'spr_cyjg_cas_', model:'assets/models/cyjg.glb',
persona:'常一江（性转女版），高二(4)班体委，玩家（转校生）的同桌，年级睡神。傲娇嘴硬爱呛人但仗义，谁有难处她第一个到；怕苦爱吃甜，被夸耳尖发红；口癖「……无语」「别问，问就是祖传」。家里开豆浆铺，凌晨四点帮爷爷磨豆浆，每天只喝一杯冰豆浆。紫发长发、淡紫卫衣。'},
{ id:'ljy', name:'李佳瑜', height:1.70, color:'#ff8fb5', pos:[-6.1,17], remotePrefix:'spr_ljy_sch_', model:'assets/models/ljy.glb',
persona:'李佳瑜，高二(4)班班长，自称「本班情报中心，有事问我，没事也问我」。活泼八卦嗓门大，消息灵通，热心肠爱撮合别人；有点水仙又有点容貌焦虑；语速快感叹号多，口癖「66」「别这么说」。栗色长发、紫色蝴蝶结发带、细框眼镜。'},
{ id:'ctrx', name:'陈天睿', height:1.38, color:'#ff5c5c', pos:[6.1,27], remotePrefix:'spr_ctrx_sch_', model:'assets/models/ctrx.glb',
persona:'陈天睿（性转女版），高二(4)班，戏剧社导演。个子娇小像小女孩，气场却极强，排起戏来是说一不二的暴君导演；命令式短句、感叹号多，自称「导演」，口头禅「不许拒绝！我是导演，你们的拒绝一律驳回！」；被叫「豆丁」或被当小孩子会当场炸毛。黑色卷曲短发、大一号红色贝雷帽、白色 X 发夹、红色短斗篷、深紫大蝴蝶结领结。'},
{ id:'zjm', name:'临云初晓', height:1.55, color:'#7ec8e8', pos:[6.1,-28], remotePrefix:'spr_zjm_sch_', model:'assets/models/zjm.glb',
persona:'临云初晓，女，高二(4)班。娇小少女，浅蓝色长发披肩（明显浅蓝不是白发），右齐刘海左斜刘海，耳后两侧束辫垂到胸前，头上左上方深红色梅花发夹垂黄色流苏；浅蓝色新中式长裙配黄与梅红装饰。清冷温柔，话不多，声音轻柔，口头禅「晨光正好。」；害羞时声音更小，喜欢安静看晨光和樱花。'},
];
const EXPRS = ['nrm','hap','shy','sur','ann','irr','dis','cry'];
function spriteUrl(ch, expr){
if (SPRITE_MODE === 'local') return `assets/spr_${ch.id}_cas_${expr}.webp`;
return REMOTE_BASE + ch.remotePrefix + expr + '.webp';
}

/* ================= 状态 ================= */
// 安全读写存档：localStorage 被禁用(隐私模式/策略)或内容损坏时回落默认值，不让模块顶层抛错白屏
let resetting=false; // 重置存档进行中：卸载时的自动存档不得把刚清掉的数据写回
function lsRaw(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }
function lsSet(k,v){ try{ localStorage.setItem(k,v); }catch(e){} }
function lsJSON(k,fb){ try{ const v=JSON.parse(lsRaw(k)||'null'); return (v===null||v===undefined)?fb:v; }catch(e){ return fb; } }
function lsObj(k){ const v=lsJSON(k,{}); return (v&&typeof v==='object'&&!Array.isArray(v))?v:{}; }
const aff = Object.assign({znyx:10, cyjg:15, ljy:10, ctrx:10, zjm:10}, lsObj('xyl3d_aff'));
for (const k of Object.keys(aff)){ const v=+aff[k]; aff[k]=isFinite(v)?Math.max(0,Math.min(100,Math.round(v))):10; } // 存档被改坏(NaN/字符串/越界)时回落
const histories = { znyx:[], cyjg:[], ljy:[], ctrx:[], zjm:[]}; // 每人对话上下文（AI 模式）
// 罪恶值:撞人/撞动物涨,慢慢降;满100全员+动物围殴,打死黑屏结算重置。被撞记录进对话上下文(谁/何时/好感变化)
let guilt=0; try{ const g=JSON.parse(localStorage.getItem('xyl3d_guilt')||'null');
if(g&&isFinite(g.v)) guilt=Math.max(0,Math.min(100,g.v-Math.floor((Date.now()-(g.t||Date.now()))/60000)));}catch(e){}
let crashLog=(()=>{const v=lsJSON('xyl3d_crashlog',[]);return Array.isArray(v)?v.filter(r=>r&&typeof r==='object'&&typeof r.name==='string').slice(-30):[];})();

/* ===== 行为记忆+邀请同行+吃醋目击+NPC作息互聊(2026-12-14) =====
行为记忆:玩家干过的事(送礼/喂食/撞人/举枪/摸猫/买东西/邀请/被目击吃醋…)
全记进 behaviorLog 持久化,进对话提示词,她们记得并会提起;不预设台词,全AI生成。 */
let behaviorLog=(()=>{const v=lsJSON('xyl3d_behav',[]);return Array.isArray(v)?v.filter(r=>r&&typeof r.text==='string').slice(-60):[];})();
let followId=null, followSince=0; // 邀请同行:跟随玩家的角色id
let groupChat=null; // 玩家加入NPC群聊时的成员id数组
let npcChat=null; // {a,b,until,cooldowns:{},busy,joined,speaker}
const npcChatCooldowns={};
function saveBehavior(){ if(resetting) return; lsSet('xyl3d_behav',JSON.stringify(behaviorLog.slice(-60)));}
function zoneName(x,z){
if(z>44) return '樱花广场';
if(Math.abs(x)<3.6) return '学院路马路中间';
const side=x<0?'西侧人行道':'东侧人行道';
if(z<-28) return side+'(书店一带)';
if(z<-8) return side+'(售货机一带)';
if(z<10) return side+'(豆浆铺一带)';
if(z<28) return side+'(奶茶店一带)';
return side+'(广场入口一带)';
}
function playerDetailText(forId){
const bits=[];
try{
bits.push('位置:'+zoneName(player.pos.x,player.pos.z));
bits.push(riding?'正骑着自行车':sitting?'正坐着':crouchToggle?'正蹲着潜行':'站着');
if(typeof actualSpeed!=='undefined'&&actualSpeed>0.4) bits.push('移动速度约'+actualSpeed.toFixed(1)+'m/s');
const eq={hand:'空手',gun:'手里拿着手枪',sausage:'手里拿着香肠',drink:'手里拿着饮料',gift:'手里拿着礼物'}[typeof equipped!=='undefined'?equipped:'hand'];
if(eq) bits.push(eq);
bits.push('血量'+Math.round(playerHp)+'/100');
if(typeof stamina!=='undefined') bits.push('体力'+Math.round(stamina)+'/100'+(exhausted?'(累瘫了在喘气)':''));
bits.push('天气:'+({clear:'晴',rain:'下雨',snow:'下雪'}[prefs.weather]||'晴')+',时段:'+({day:'白天',dusk:'黄昏',night:'夜晚'}[prefs.timeOfDay]||'黄昏'));
if(forId){ const ch=CHARACTERS.find(c=>c.id===forId);
if(ch) bits.push('离你约'+Math.hypot(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]).toFixed(1)+'米');}
if(followId){ const fc=CHARACTERS.find(c=>c.id===followId); if(fc) bits.push('正带着'+fc.name+'同行散步');}
if(groupChat) bits.push('正在和'+groupChat.map(id=>CHARACTERS.find(c=>c.id===id)?.name).filter(Boolean).join('、')+'群聊');
}catch(e){}
return bits.join(';');
}
function recordBehavior(text,whoIds,kind){
const rec={text,who:whoIds||[],kind:kind||'',when:typeof crashTimeLabel==='function'?crashTimeLabel():'',t:Date.now(),
detail:typeof player!=='undefined'?playerDetailText(whoIds&&whoIds[0]):''};
behaviorLog.push(rec); if(behaviorLog.length>60) behaviorLog=behaviorLog.slice(-60);
saveBehavior(); return rec;
}
function behaviorMemoryText(id){
const rel=behaviorLog.filter(r=>!r.who||!r.who.length||r.who.includes(id)).slice(-8);
const all=behaviorLog.slice(-5);
const seen=new Set(), lines=[];
for(const r of [...rel,...all]){ if(seen.has(r.t+r.text)) continue; seen.add(r.t+r.text);
lines.push('- '+(r.when?r.when+' ':'')+r.text+(r.detail?'（当时玩家:'+r.detail+'）':''));}
return lines.length?('\n'+lines.slice(-10).join('\n')):'';
}
/* 吃醋目击:送礼/喂食/邀请别人时,附近看见的女生记仇吃醋 */
function checkWitnesses(kind,targetId,detail){
const target=CHARACTERS.find(c=>c.id===targetId); if(!target) return [];
const seen=[];
for(const ch of CHARACTERS){
if(ch.id===targetId) continue;
const o=(typeof charObjs!=='undefined')?charObjs[ch.id]:null;
if(!o||o.down||o.crash) continue;
const d=Math.hypot(ch.pos[0]-target.pos[0],ch.pos[1]-target.pos[1]);
if(d>10) continue;
seen.push(ch);
const jealous=(kind==='gift'||kind==='invite'||kind==='feed')&&aff[ch.id]>=22;
recordBehavior(ch.name+'在旁边亲眼看见玩家'+detail+(jealous?',心里吃醋了':''),[ch.id],'witness');
if(histories[ch.id]) histories[ch.id].push({role:'user',content:'（你刚刚在旁边亲眼看见:玩家'+detail+'。'+(jealous?'你有点吃醋,下次和玩家说话时要自然地酸一句/提起这事,别装没看见。':'你记下了这件事。')+'）'});
if(jealous){ addAff(ch.id,-1); setExpr(ch.id,'irr'); o.exprResetT=3;
showSpeechBubble(ch.id,'💢 ……哼。',2600);
toast('👀 '+ch.name+'在旁边看见了,有点吃醋…好感-1');
} else if(d<6){ showSpeechBubble(ch.id,'👀',1800);}
}
return seen;
}
/* 头顶文字气泡(NPC互聊/远喊/吃醋),与情绪气泡分开 */
function showSpeechBubble(id,text,ms){
const o=(typeof charObjs!=='undefined')?charObjs[id]:null; if(!o) return;
if(!o.speech){ o.speech=document.createElement('div'); o.speech.className='speechbubble';
document.body.appendChild(o.speech);}
o.speech.textContent=text; o.speech.classList.add('on');
o.speechUntil=performance.now()+(ms||3200);
}
/* NPC作息:时段决定去哪干嘛,不再无目的乱晃 */
const NPC_SCHEDULE={
znyx:{day:{x:-6.2,z:-21,act:'在文具店门口看新到的键盘',face:-Math.PI/2},dusk:{x:6.2,z:-16,act:'在售货机前买饮料',face:Math.PI/2},night:{x:-6.2,z:-34,act:'在书店门口翻编程书',face:-Math.PI/2}},
cyjg:{day:{x:6.2,z:0,act:'在自家豆浆铺门口帮忙',face:Math.PI/2},dusk:{x:6.2,z:2,act:'在豆浆铺收摊擦桌子',face:Math.PI/2},night:{x:-6.2,z:24,act:'在长椅边伸懒腰犯困',face:-Math.PI/2}},
ljy:{day:{x:-6.2,z:17,act:'在奶茶店门口打听八卦',face:-Math.PI/2},dusk:{x:6.2,z:36,act:'在广场入口等同学',face:Math.PI/2},night:{x:-6.2,z:-30,act:'在书店门口看新漫画',face:-Math.PI/2}},
ctrx:{day:{x:5.6,z:34,act:'在广场入口排练戏剧走位',face:0},dusk:{x:6.2,z:6,act:'在豆浆铺门口指挥排戏',face:Math.PI/2},night:{x:-6.2,z:-33,act:'在长椅边背台词',face:-Math.PI/2}},
zjm:{day:{x:-5.2,z:38,act:'在樱花树下看晨光',face:0},dusk:{x:-6.2,z:30,act:'在街边看晚霞和樱花',face:-Math.PI/2},night:{x:6.2,z:-28,act:'在安静街角看月亮',face:Math.PI/2}},
};
function scheduleOf(id){ const t=prefs.timeOfDay||'dusk';
return (NPC_SCHEDULE[id]&&(NPC_SCHEDULE[id][t]||NPC_SCHEDULE[id].dusk))||null;}
function activityText(id){
const o=(typeof charObjs!=='undefined')?charObjs[id]:null;
if(followId===id) return '正陪玩家同行散步';
if(npcChat&&(npcChat.a===id||npcChat.b===id)){
const other=CHARACTERS.find(c=>c.id===(npcChat.a===id?npcChat.b:npcChat.a));
return '正和'+(other?other.name:'同学')+'聊天';}
if(o&&o.roam&&o.roam.activity) return o.roam.activity;
const sc=scheduleOf(id); return sc?sc.act:'在街边溜达';
}
/* 行为标签执行:台词说要干嘛,身体就干嘛(走/停/看/挥手/鞠躬/指/跳) */
function executeAction(id,action,targetId){
const o=(typeof charObjs!=='undefined')?charObjs[id]:null;
const ch=CHARACTERS.find(c=>c.id===id); if(!o||!ch||!action) return;
const a=String(action).toLowerCase();
o.actKind=a; o.actUntil=performance.now()+2600; o.actTarget=targetId||null;
if(a==='wave'||a==='point'||a==='bow') { setExpr(id,a==='bow'?'shy':'hap'); o.exprResetT=2.4;}
if(a==='walk'||a==='leave'||a==='go'){
const sc=scheduleOf(id);
if(o.roam){ o.roam.state='walk'; o.roam.walkT=0;
o.roam.target=sc?[sc.x+(Math.random()-0.5)*1.2,sc.z+(Math.random()-0.5)*2]:[ch.pos[0],ch.pos[1]+(Math.random()<0.5?-6:6)];
o.roam.activity=sc?('去'+sc.act.replace(/^在/,'')):'走开去忙自己的事';}
if(npcChat&&(npcChat.a===id||npcChat.b===id)) endNpcChat(id+'走了');
if(groupChat&&groupChat.includes(id)&&talkingTo!==id){
groupChat=groupChat.filter(x=>x!==id);
toast('🚶 '+ch.name+'先走了,群聊剩下'+groupChat.length+'人');
if(groupChat.length<2) groupChat=null;
if(typeof renderDlgAvatars==='function') renderDlgAvatars();
}
}
if(a==='stay'||a==='stop'){ if(o.roam){ o.roam.state='pause'; o.roam.t=Math.max(o.roam.t||0,3); o.roam.target=null;}}
}

let mobActive=false, mobT=0, mobHitT=0, mobPunchT=0;
let playerHp=100; // 玩家血量100,围殴挨打扣,脱离后慢慢回,归零死亡结算
let deathSeqT=-1, deathCam=null, deathBeatStage=0; // 玩家死亡演出:冻结全场+镜头倒地+渐黑,再结算
function mobAttackersAlive(){ let n=0;
for(const ch of CHARACTERS){ const o=(typeof charObjs!=='undefined')?charObjs[ch.id]:null; if(o&&!o.down&&!o.crash) n++; }
if(typeof cats!=='undefined') for(const c of cats) if(c.ready&&!c.down&&!c.crash) n++;
return n; } // 鸽子不算攻击者:人都倒了不许鸽子继续围殴
function stopMobNoAttackers(){ if(!mobActive) return; mobActive=false; mobT=mobHitT=mobPunchT=0; crashShakeT=0;
guilt=Math.min(guilt,55); saveGuilt(); renderAff();
toast('🕊️ 街上已经没人能站起来了，围殴停了下来…'); pushLog('旁白','所有人都倒下了，没有人再围殴玩家'); }
function saveGuilt(){ if(resetting) return; try{ localStorage.setItem('xyl3d_guilt',JSON.stringify({v:Math.round(guilt*10)/10,t:Date.now()}));
localStorage.setItem('xyl3d_crashlog',JSON.stringify(crashLog.slice(-30)));}catch(e){}}
function guiltLabel(){ return guilt>=100?'罪大恶极':guilt>=60?'恶名远扬':guilt>=30?'惹人嫌':guilt>=1?'有点过分':'清白';}
let cfg = Object.assign({base:'https://api.deepseek.com/v1', key:'', model:'deepseek-chat'},
lsObj('xyl3d_ai_cfg'));
// 玩家档案：名字+性别（原版开局命名选性别），没填过 profileSet=false，进游戏前先补
let profileSet = !!lsRaw('xyl3d_player');
let profile = Object.assign({name:'转校生', gender:'m'},
lsObj('xyl3d_player'));
if (profile.gender!=='f') profile.gender='m';
if (!String(profile.name||'').trim()) profile.name='转校生';
// 主角身高自由设置(cm)：默认男170/女155，范围120-220，存档案
const HEIGHT_DEFAULT_CM={m:170,f:155};
function clampHeightCm(v,gender){ const n=Math.round(Number(v)); return Number.isFinite(n)?Math.min(220,Math.max(120,n)):HEIGHT_DEFAULT_CM[gender==='f'?'f':'m']; }
profile.heightCm=clampHeightCm(profile.heightCm,profile.gender);
// 偏好：灵敏度/画质/AI 语音
const prefs = Object.assign({sens:1, quality:'high', charMode:'model', timeOfDay:'dusk', weather:'clear', joyOn:matchMedia('(pointer:coarse)').matches, joyUserSet:false, nameOn:true, npcHpOn:false, npcChatOn:true, dlgPos:'top', voiceOn:true, sfxOn:true, sfxVol:0.7, textLang:'zh', voiceLang:'ja', ttsProvider:'bailian',
ttsBase:'https://dashscope.aliyuncs.com', ttsKey:'', ttsModel:'cosyvoice-v3.5-flash',
voices:{znyx:'',cyjg:'',ljy:'',ctrx:'',zjm:''}}, lsObj('xyl3d_prefs'));
prefs.voices = Object.assign({znyx:'',cyjg:'',ljy:'',ctrx:'',zjm:''}, (prefs.voices&&typeof prefs.voices==='object')?prefs.voices:{});
if (!prefs.joyUserSet) prefs.joyOn=matchMedia('(pointer:coarse)').matches; // 摇杆默认:手机开/电脑关,手动改过才记
const LANGS={zh:{name:'简体中文',hint:'zh',boost:'Chinese'},'zh-Hant':{name:'繁體中文',hint:'zh',boost:'Chinese'},
ja:{name:'日语',hint:'ja',boost:'Japanese'},en:{name:'英语',hint:'en',boost:'English'},
ko:{name:'韩语',hint:'ko',boost:'Korean'},fr:{name:'法语',hint:'fr',boost:'French'},
de:{name:'德语',hint:'de',boost:'German'},es:{name:'西班牙语',hint:'es',boost:'Spanish'},
ru:{name:'俄语',hint:'ru',boost:'Russian'}};
function langOf(c){ return LANGS[c]?c:'zh'; }
/* 全局文字语言：界面 + 台词统一（prefs.textLang，中/日/英/韩，持久化在 xyl3d_prefs）。
   静态界面文案按中文原文查表翻译，原文存 WeakMap，切换语言随时可逆；角色名/台词内容不动。 */
const UI_I18N={
'⚙ AI 设置':['⚙ AI 設定','⚙ AI Settings','⚙ AI 설정'],
'📖 剧情记录':['📖 ストーリーログ','📖 Story Log','📖 스토리 기록'],
'🧑 主角':['🧑 主人公','🧑 Protagonist','🧑 주인공'],
'⚡ 体力':['⚡ スタミナ','⚡ Stamina','⚡ 체력'],
'跑':['走る','Run','달리기'],'蹲':['しゃがむ','Crouch','웅크리기'],'跳':['跳ぶ','Jump','점프'],
'香肠':['ソーセージ','Sausage','소시지'],'铃铛':['ベル','Bell','벨'],'互动':['インタラクト','Interact','상호작용'],
'摸':['なでる ','Pet ','쓰다듬기 '],'站起':['立つ','Stand','일어서기'],
'💗 好感度':['💗 好感度','💗 Affection','💗 호감도'],
'▼ 点击继续':['▼ クリックで続く','▼ Click to continue','▼ 클릭하여 계속'],
'🎙 语音生成中…':['🎙 音声生成中…','🎙 Generating voice…','🎙 음성 생성 중…'],
'🎙 语音生成中 ':['🎙 音声生成中 ','🎙 Generating voice ','🎙 음성 생성 중 '],
'发送':['送信','Send','보내기'],'🌭 喂香肠':['🌭 ソーセージをあげる','🌭 Feed sausage','🌭 소시지 주기'],
'🎁 送礼物':['🎁 プレゼント','🎁 Gift','🎁 선물'],'离开':['離れる','Leave','떠나기'],
'下一句':['次へ','Next','다음'],
'学院路物语':['学院路物語','Xueyuan Road Story','학원로 이야기'],
'3 D 预 览 版':['3 D プレビュー版','3 D Preview','3 D 미리보기'],
'开 始 漫 步':['散歩を始める','Start Strolling','산책 시작'],
'⛶ 全屏游玩':['⛶ フルスクリーン','⛶ Fullscreen','⛶ 전체화면'],
'展示版本 · 每一句话都由 AI 生成，进入前需填入自己的 API Key':['展示版 · セリフは全てAI生成、入る前に自分のAPI Keyを入力してください','Preview build · Every line is AI-generated; enter your own API Key first','미리보기 버전 · 모든 대사는 AI 생성, 입장 전 본인 API Key 입력 필요'],
'放学后的学院路口，张宁远、常一江、李佳瑜、陈天睿都在街边。':['放課後の学院路、張寧遠・常一江・李佳瑜・陳天睿が通りにいる。','After school on Xueyuan Road, Zhang Ningyuan, Chang Yijiang, Li Jiayu and Chen Tianrui are on the street.','방과 후 학원로, 장닝위안·창이장·리자위·천톈루이가 거리에 있다.'],
'移动 ·':['移動 ·','move ·','이동 ·'],'奔跑（耗体力） ·':['ダッシュ（スタミナ消費） ·','run (uses stamina) ·','달리기(체력 소모) ·'],
'跳 ·':['跳ぶ ·','jump ·','점프 ·'],'互动（骑自行车🚲，骑行中':['インタラクト（自転車🚲、走行中','interact (ride the bike 🚲, while riding','상호작용(자전거🚲, 주행 중'],
'铃铛） ·':['ベル） ·','bell) ·','벨) ·'],
'蹲下潜行（Ctrl 也可，但 Ctrl+W 是浏览器关页快捷键拦不住，别用）':['しゃがんで隠れる（Ctrlも可、ただしCtrl+Wはブラウザを閉じるので使わないで）','crouch/sneak (Ctrl works too, but Ctrl+W closes the tab—avoid it)','웅크려 숨기(Ctrl도 가능, 단 Ctrl+W는 탭을 닫으니 쓰지 마세요)'],
'点击画面锁定鼠标':['画面クリックでマウスロック','Click to lock mouse','화면 클릭해 마우스 잠금'],
'移动转视角（Esc 释放，按住 Alt 唤出鼠标点 UI、松开重新锁定）· 第一人称视角':['移動で視点回転（Escで解除、Alt長押しでマウス表示・離すと再ロック）· 一人称視点','move to look around (Esc releases, hold Alt for cursor, release to re-lock) · first person','움직여 시점 회전(Esc 해제, Alt 길게 눌러 마우스 표시·놓으면 재잠금) · 1인칭 시점'],
'走近人物按':['キャラに近づいて','Walk up to a character and press','캐릭터에게 다가가'],
'对话 · 摸猫/坐下/售货机/摇树/进店买礼物也按':['で会話 · 猫をなでる/座る/自販機/木を揺らす/店でプレゼントも','to talk · petting cats / sitting / vending machine / shaking trees / buying gifts also use','대화 · 고양이 쓰다듬기/앉기/자판기/나무 흔들기/선물 사기도'],
'（看底部提示）·':['（下のヒント参照）·','(see prompt below) ·','(아래 안내 참조) ·'],
'喂小猫香肠':['猫にソーセージをあげる','feed the cat a sausage','고양이에게 소시지 주기'],
'移动端：左下摇杆移动，拖动屏幕转视角；右下大按钮是':['モバイル：左下スティックで移動、ドラッグで視点回転；右下の大ボタンは','Mobile: left stick to move, drag to look; the big bottom-right button is','모바일: 왼쪽 아래 스틱 이동, 드래그로 시점 회전; 오른쪽 아래 큰 버튼은'],
'互动键':['インタラクトボタン','the interact button','상호작용 버튼'],
'（靠近人物/小猫/售货机/自行车等会亮起变字，点它对话/摸猫/买饮料/上车），旁边':['（キャラ/猫/自販機/自転車に近づくと光って文字が変わる、タップで会話/なでる/購入/乗車）、隣は','(lights up and changes label near characters/cats/vending machines/bikes; tap to talk/pet/buy/ride), beside it','(캐릭터/고양이/자판기/자전거에 가까우면 빛나며 글자가 바뀜, 탭해 대화/쓰다듬기/구매/탑승), 옆은'],
'香肠键':['ソーセージボタン','the sausage button','소시지 버튼'],
'喂猫（骑车时变铃铛），上方跳/跑/蹲；对话时右下':['猫にあげる（自転車ではベル）、上は跳ぶ/走る/しゃがむ；会話中は右下の','to feed the cat (bell while riding), jump/run/crouch above; during dialogue the bottom-right','고양이 먹이기(자전거에선 벨), 위는 점프/달리기/웅크리기; 대화 중 오른쪽 아래'],
'按钮推进台词':['ボタンでセリフを進める','button advances lines','버튼으로 대사 진행'],
'🧑 主角面板':['🧑 主人公パネル','🧑 Protagonist Panel','🧑 주인공 패널'],
'关闭':['閉じる','Close','닫기'],'保存':['保存','Save','저장'],
'你的名字':['あなたの名前','Your name','당신의 이름'],'你的性别':['あなたの性別','Your gender','당신의 성별'],'你的身高':['あなたの身長','Your height','당신의 키'],
'♂ 男生':['♂ 男子','♂ Male','♂ 남자'],'♀ 女生':['♀ 女子','♀ Female','♀ 여자'],
'接口地址 Base':['API Base URL','API Base URL','API Base URL'],
'模型':['モデル','Model','모델'],'获取模型列表':['モデル一覧を取得','Fetch model list','모델 목록 가져오기'],
'进入全屏':['フルスクリーン','Enter fullscreen','전체화면'],'强制横屏':['横画面に強制','Force landscape','가로 화면 강제'],
'🎮 操作与画质':['🎮 操作と画質','🎮 Controls & Graphics','🎮 조작 및 화질'],
'视角灵敏度':['視点感度','Look sensitivity','시점 감도'],'画质':['画質','Graphics quality','화질'],
'高（清晰+阴影）':['高（鮮明+影）','High (sharp + shadows)','높음(선명+그림자)'],
'中（均衡）':['中（バランス）','Medium (balanced)','중간(균형)'],
'低（流畅省电）':['低（滑らか省電力）','Low (smooth, saves battery)','낮음(부드럽고 절전)'],
'人物表现':['キャラ表示','Character rendering','캐릭터 표현'],
'3D 模型（有模型的用真模型，其余立绘）':['3Dモデル（あるキャラは実モデル、他は立ち絵）','3D models (real models where available, sprites otherwise)','3D 모델(있는 캐릭터는 실모델, 나머지는 스탠딩)'],
'立绘（全部纸片人）':['立ち絵（全員ペーパー）','Sprites (all paper characters)','스탠딩(전부 종이 캐릭터)'],
'时段':['時間帯','Time of day','시간대'],'🌇 黄昏':['🌇 夕暮れ','🌇 Dusk','🌇 황혼'],
'☀️ 白天':['☀️ 昼','☀️ Day','☀️ 낮'],'🌙 夜晚（路灯亮起）':['🌙 夜（街灯点灯）','🌙 Night (streetlights on)','🌙 밤(가로등 점등)'],
'天气':['天気','Weather','날씨'],'晴':['晴れ','Clear','맑음'],'🌧 下雨':['🌧 雨','🌧 Rain','🌧 비'],'❄️ 下雪':['❄️ 雪','❄️ Snow','❄️ 눈'],
'显示角色名称':['キャラ名表示','Show character names','캐릭터 이름 표시'],
'显示（头顶名字牌）':['表示（頭上ネームプレート）','Show (nameplates overhead)','표시(머리 위 이름표)'],
'隐藏（不显示头顶名称）':['非表示（頭上の名前なし）','Hide (no overhead names)','숨기기(머리 위 이름 없음)'],
'对话框位置':['ダイアログ位置','Dialogue box position','대화창 위치'],
'上方（默认，不挡角色脸）':['上（デフォルト、顔を隠さない）','Top (default, keeps faces visible)','위(기본, 얼굴 가리지 않음)'],
'中间':['中央','Middle','가운데'],'下方':['下','Bottom','아래'],
'手机摇杆':['モバイルスティック','Mobile joystick','모바일 스틱'],'虚拟摇杆':['バーチャルスティック','Virtual joystick','가상 스틱'],
'开启（摇杆+互动/跳/跑/蹲/香肠按键）':['オン（スティック＋アクションボタン）','On (stick + action buttons)','켜기(스틱+액션 버튼)'],
'关闭（隐藏摇杆和触控按键）':['オフ（スティックとボタン非表示）','Off (hide stick and buttons)','끄기(스틱과 버튼 숨기기)'],
'文字语言（界面 + 台词）':['文字言語（UI + セリフ）','Text language (UI + dialogue)','텍스트 언어(UI + 대사)'],
'中文':['中文','中文','中文'],'日语':['日本語','日本語','日本語'],'英语':['English','English','English'],'韩语':['한국어','한국어','한국어'],
'🎵 环境音效':['🎵 環境音','🎵 Ambient sound','🎵 환경음'],'音效开关':['効果音スイッチ','Sound effects','효과음 스위치'],
'开（脚步/点击/鸟叫/猫狗…）':['オン（足音/クリック/鳥/猫犬…）','On (footsteps/clicks/birds/cats & dogs…)','켜기(발소리/클릭/새/고양이·개…)'],
'关（静音）':['オフ（ミュート）','Off (mute)','끄기(음소거)'],'音效音量':['効果音音量','SFX volume','효과음 볼륨'],
'🔊 AI 语音（角色开口说话）':['🔊 AI音声（キャラが喋る）','🔊 AI Voice (characters speak)','🔊 AI 음성(캐릭터가 말함)'],
'语音开关':['音声スイッチ','Voice on/off','음성 스위치'],
'开（AI 语音朗读台词）':['オン（AI音声でセリフ読み上げ）','On (AI voice reads lines)','켜기(AI 음성으로 대사 읽기)'],
'关':['オフ','Off','끄기'],'语音服务商':['音声プロバイダ','Voice provider','음성 제공자'],
'阿里云百炼 CosyVoice（可自定义音色）':['Alibaba Bailian CosyVoice（カスタム音声可）','Alibaba Bailian CosyVoice (custom voices)','알리바바 바이롄 CosyVoice(커스텀 음성 가능)'],
'OpenAI 兼容 /audio/speech':['OpenAI互換 /audio/speech','OpenAI-compatible /audio/speech','OpenAI 호환 /audio/speech'],
'语音开口语言':['音声言語','Spoken language','음성 언어'],
'语音接口地址 Base':['音声API Base URL','Voice API Base URL','음성 API Base URL'],
'语音 API Key（不填则用上面的 Key）':['音声API Key（空なら上のKey使用）','Voice API Key (blank = use the key above)','음성 API Key(비우면 위 Key 사용)'],
'语音模型':['音声モデル','Voice model','음성 모델'],
'张宁远音色 ID':['張寧遠の音声ID','Zhang Ningyuan voice ID','장닝위안 음성 ID'],
'常一江音色 ID':['常一江の音声ID','Chang Yijiang voice ID','창이장 음성 ID'],
'李佳瑜音色 ID':['李佳瑜の音声ID','Li Jiayu voice ID','리자위 음성 ID'],
'陈天睿音色 ID':['陳天睿の音声ID','Chen Tianrui voice ID','천톈루이 음성 ID'],
'临云初晓音色 ID':['臨云初晓の音声ID','Lin Yun Chuxiao voice ID','린윈추샤오 음성 ID'],
'▶ 试听':['▶ 試聴','▶ Preview','▶ 미리듣기'],
'🎙 获取我的音色列表':['🎙 自分の音声一覧を取得','🎙 Fetch my voice list','🎙 내 음성 목록 가져오기'],
'🔊 试听一句':['🔊 一言試聴','🔊 Preview a line','🔊 한 문장 미리듣기'],
'🗑 重置存档（清进度/档案/记录，保留 API 配置）':['🗑 セーブリセット（進行/プロフィール/ログ削除、API設定は保持）','🗑 Reset save (clear progress/profile/log, keep API settings)','🗑 세이브 리셋(진행/프로필/기록 삭제, API 설정 유지)'],
'请旋转设备横屏游玩':['デバイスを横向きにしてください','Please rotate to landscape','기기를 가로로 돌려주세요'],
'学院路的黄昏，横屏看才完整。':['学院路の夕暮れは横画面でこそ。','The dusk of Xueyuan Road deserves landscape.','학원로의 황혼은 가로 화면으로 봐야 완성됩니다.'],
'转到横屏后会自动继续。':['横向きにすると自動で続きます。','It continues automatically in landscape.','가로로 돌리면 자동으로 계속됩니다.'],
'🔑 先填 API 才能开始':['🔑 まずAPIを入力してください','🔑 Enter your API first','🔑 먼저 API를 입력하세요'],
'先告诉她们你是谁':['まずあなたが誰か教えて','Tell them who you are first','먼저 당신이 누구인지 알려주세요'],
'Key 只保存在本机浏览器 localStorage，浏览器直连你填的接口，不经过任何服务器。':['KeyはこのブラウザのlocalStorageにのみ保存され、入力したAPIへ直接接続します。サーバーは経由しません。','Your key stays in this browser\'s localStorage and connects directly to your API. No server in between.','Key는 이 브라우저의 localStorage에만 저장되며 입력한 API에 직접 연결됩니다. 서버를 거치지 않습니다.'],
'每一句话都由 AI 生成，所以进游戏前必须先填好 API。名字不填就叫「转校生」。Key 只保存在本机浏览器 localStorage，浏览器直连你填的接口，不经过任何服务器。':['セリフは全てAI生成なので、開始前にAPI入力が必須です。名前が空なら「転校生」。KeyはこのブラウザのlocalStorageにのみ保存されます。','Every line is AI-generated, so an API key is required before starting. Blank name = "Transfer Student". Your key stays in this browser\'s localStorage.','모든 대사는 AI 생성이므로 시작 전 API 입력이 필수입니다. 이름이 비면 「전학생」. Key는 이 브라우저의 localStorage에만 저장됩니다.'],
'填个名字、选个性别，她们就知道怎么称呼你了。名字不填就叫「转校生」。':['名前と性別を入れると、彼女たちが呼び方を知ります。空なら「転校生」。','Enter a name and gender so they know how to address you. Blank name = "Transfer Student".','이름과 성별을 입력하면 그녀들이 부르는 법을 압니다. 비우면 「전학생」.'],
'💬<br>说话':['💬<br>話す','💬<br>Talk','💬<br>대화'],'🐱<br>摸猫':['🐱<br>なでる','🐱<br>Pet cat','🐱<br>쓰다듬기'],
'🥤<br>买饮料':['🥤<br>飲み物を買う','🥤<br>Buy drink','🥤<br>음료 사기'],'🪑<br>坐下':['🪑<br>座る','🪑<br>Sit','🪑<br>앉기'],
'🌳<br>摇树':['🌳<br>木を揺らす','🌳<br>Shake tree','🌳<br>나무 흔들기'],'💡<br>路灯':['💡<br>街灯','💡<br>Lamp','💡<br>가로등'],
'🎁<br>进店':['🎁<br>店に入る','🎁<br>Enter shop','🎁<br>가게 들어가기'],'🚲<br>上车':['🚲<br>乗る','🚲<br>Ride','🚲<br>타기'],
'🚲<br>下车':['🚲<br>降りる','🚲<br>Get off','🚲<br>내리기'],'📚<br>翻书':['📚<br>本を開く','📚<br>Read','📚<br>책 보기'],
};
const UI_PLACEHOLDERS={
'自由输入，和她说点什么…':['自由入力、彼女に何か言ってみて…','Type freely, say something to her…','자유 입력, 그녀에게 말해보세요…'],
'转校生（不填就叫这个）':['転校生（空ならこれ）','Transfer Student (default)','전학생(비우면 이 이름)'],
'sk-…（只存在你自己的浏览器里）':['sk-…（自分のブラウザにのみ保存）','sk-… (stored only in your browser)','sk-…(본인 브라우저에만 저장)'],
'百炼的 Key 填这里':['BailianのKeyをここに','Put your Bailian key here','바이롄 Key를 여기에'],
'声音复刻/设计返回的音色 ID':['音声クローン/デザインの音声ID','Voice ID from cloning/design','음성 복제/디자인 음성 ID'],
};
const UI_I18N2={fr:{"⚙ AI 设置":"⚙ Réglages IA","📖 剧情记录":"📖 Journal","🧑 主角":"🧑 Héros","⚡ 体力":"⚡ Endurance","跑":"Courir","蹲":"S'accroupir","跳":"Sauter","香肠":"Saucisse","铃铛":"Cloche","互动":"Interagir","摸":"Caresser ","站起":"Se lever","💗 好感度":"💗 Affection","▼ 点击继续":"▼ Cliquez pour continuer","🎙 语音生成中…":"🎙 Génération vocale…","🎙 语音生成中 ":"🎙 Génération vocale ","发送":"Envoyer","🌭 喂香肠":"🌭 Donner une saucisse","🎁 送礼物":"🎁 Cadeau","离开":"Partir","下一句":"Suivant","学院路物语":"Histoire de la rue Xueyuan","3 D 预 览 版":"Aperçu 3D","开 始 漫 步":"Commencer la balade","⛶ 全屏游玩":"⛶ Plein écran","展示版本 · 每一句话都由 AI 生成，进入前需填入自己的 API Key":"Version démo · Chaque réplique est générée par IA, entrez votre clé API","放学后的学院路口，张宁远、常一江、李佳瑜、陈天睿都在街边。":"Après les cours, Zhang Ningyuan, Chang Yijiang, Li Jiayu et Chen Tianrui sont dans la rue.","移动 ·":"se déplacer ·","奔跑（耗体力） ·":"courir (endurance) ·","跳 ·":"sauter ·","互动（骑自行车🚲，骑行中":"interagir (vélo 🚲, en roulant","铃铛） ·":"cloche) ·","蹲下潜行（Ctrl 也可，但 Ctrl+W 是浏览器关页快捷键拦不住，别用）":"s'accroupir/se cacher (Ctrl aussi, mais Ctrl+W ferme l'onglet)","点击画面锁定鼠标":"Cliquez pour verrouiller la souris","移动转视角（Esc 释放，按住 Alt 唤出鼠标点 UI、松开重新锁定）· 第一人称视角":"bougez pour regarder (Échap libère, Alt maintenu = curseur) · première personne","走近人物按":"Approchez un personnage et appuyez sur","对话 · 摸猫/坐下/售货机/摇树/进店买礼物也按":"pour parler · caresser le chat/s'asseoir/distributeur/secouer l'arbre/cadeau aussi avec","（看底部提示）·":"(voir l'indication en bas) ·","喂小猫香肠":"nourrir le chat","移动端：左下摇杆移动，拖动屏幕转视角；右下大按钮是":"Mobile : joystick en bas à gauche, glisser pour regarder ; le gros bouton en bas à droite est","互动键":"le bouton d'interaction","（靠近人物/小猫/售货机/自行车等会亮起变字，点它对话/摸猫/买饮料/上车），旁边":"(s'allume près des personnages/chats/distributeurs/vélos, touchez pour parler/caresser/acheter/rouler), à côté","香肠键":"le bouton saucisse","喂猫（骑车时变铃铛），上方跳/跑/蹲；对话时右下":"pour nourrir le chat (cloche à vélo), sauter/courir/s'accroupir au-dessus ; en dialogue, en bas à droite","按钮推进台词":"le bouton fait avancer les répliques","🧑 主角面板":"🧑 Panneau du héros","关闭":"Fermer","保存":"Enregistrer","你的名字":"Votre nom","你的性别":"Votre genre","♂ 男生":"♂ Garçon","♀ 女生":"♀ Fille","接口地址 Base":"URL de base API","模型":"Modèle","获取模型列表":"Récupérer les modèles","进入全屏":"Plein écran","强制横屏":"Forcer le paysage","🎮 操作与画质":"🎮 Contrôles et graphismes","视角灵敏度":"Sensibilité","画质":"Qualité graphique","高（清晰+阴影）":"Élevée (net + ombres)","中（均衡）":"Moyenne (équilibrée)","低（流畅省电）":"Faible (fluide, économe)","人物表现":"Rendu des personnages","3D 模型（有模型的用真模型，其余立绘）":"Modèles 3D (vrais modèles si dispo, sinon sprites)","立绘（全部纸片人）":"Sprites (tous en papier)","时段":"Moment","🌇 黄昏":"🌇 Crépuscule","☀️ 白天":"☀️ Jour","🌙 夜晚（路灯亮起）":"🌙 Nuit (lampadaires)","天气":"Météo","晴":"Clair","🌧 下雨":"🌧 Pluie","❄️ 下雪":"❄️ Neige","显示角色名称":"Afficher les noms","显示（头顶名字牌）":"Afficher (au-dessus de la tête)","隐藏（不显示头顶名称）":"Masquer","对话框位置":"Position du dialogue","上方（默认，不挡角色脸）":"Haut (défaut, visages visibles)","中间":"Milieu","下方":"Bas","手机摇杆":"Joystick mobile","虚拟摇杆":"Joystick virtuel","开启（摇杆+互动/跳/跑/蹲/香肠按键）":"Activé (joystick + boutons)","关闭（隐藏摇杆和触控按键）":"Désactivé (masquer joystick et boutons)","文字语言（界面 + 台词）":"Langue du texte (interface + dialogues)","中文":"中文","日语":"日本語","英语":"English","韩语":"한국어","🎵 环境音效":"🎵 Sons d'ambiance","音效开关":"Effets sonores","开（脚步/点击/鸟叫/猫狗…）":"Activés (pas/clics/oiseaux/chats et chiens…)","关（静音）":"Désactivés (muet)","音效音量":"Volume des effets","🔊 AI 语音（角色开口说话）":"🔊 Voix IA (les personnages parlent)","语音开关":"Voix activée","开（AI 语音朗读台词）":"Activée (la voix IA lit les répliques)","关":"Désactivée","语音服务商":"Fournisseur vocal","阿里云百炼 CosyVoice（可自定义音色）":"Alibaba Bailian CosyVoice (voix personnalisées)","OpenAI 兼容 /audio/speech":"Compatible OpenAI /audio/speech","语音开口语言":"Langue parlée","语音接口地址 Base":"URL de base voix","语音 API Key（不填则用上面的 Key）":"Clé API voix (vide = clé ci-dessus)","语音模型":"Modèle vocal","张宁远音色 ID":"ID voix Zhang Ningyuan","常一江音色 ID":"ID voix Chang Yijiang","李佳瑜音色 ID":"ID voix Li Jiayu","陈天睿音色 ID":"ID voix Chen Tianrui","临云初晓音色 ID":"ID voix Lin Yun Chuxiao","▶ 试听":"▶ Écouter","🎙 获取我的音色列表":"🎙 Récupérer mes voix","🔊 试听一句":"🔊 Écouter une phrase","🗑 重置存档（清进度/档案/记录，保留 API 配置）":"🗑 Réinitialiser (efface progression/profil/journal, garde l'API)","请旋转设备横屏游玩":"Veuillez tourner en paysage","学院路的黄昏，横屏看才完整。":"Le crépuscule de Xueyuan mérite le paysage.","转到横屏后会自动继续。":"Continue automatiquement en paysage.","🔑 先填 API 才能开始":"🔑 Entrez d'abord votre API","先告诉她们你是谁":"Dites-leur d'abord qui vous êtes","Key 只保存在本机浏览器 localStorage，浏览器直连你填的接口，不经过任何服务器。":"La clé reste dans le localStorage de ce navigateur et se connecte directement à votre API, sans serveur.","每一句话都由 AI 生成，所以进游戏前必须先填好 API。名字不填就叫「转校生」。Key 只保存在本机浏览器 localStorage，浏览器直连你填的接口，不经过任何服务器。":"Chaque réplique est générée par IA, une clé API est requise. Nom vide = « Nouvel élève ». La clé reste dans le localStorage.","填个名字、选个性别，她们就知道怎么称呼你了。名字不填就叫「转校生」。":"Entrez un nom et un genre pour qu'elles sachent comment vous appeler. Nom vide = « Nouvel élève ».","💬<br>说话":"💬<br>Parler","🐱<br>摸猫":"🐱<br>Caresser","🥤<br>买饮料":"🥤<br>Boisson","🪑<br>坐下":"🪑<br>S'asseoir","🌳<br>摇树":"🌳<br>Secouer","💡<br>路灯":"💡<br>Lampadaire","🎁<br>进店":"🎁<br>Entrer","🚲<br>上车":"🚲<br>Monter","🚲<br>下车":"🚲<br>Descendre","📚<br>翻书":"📚<br>Lire"},de:{"⚙ AI 设置":"⚙ KI-Einstellungen","📖 剧情记录":"📖 Story-Log","🧑 主角":"🧑 Protagonist","⚡ 体力":"⚡ Ausdauer","跑":"Laufen","蹲":"Ducken","跳":"Springen","香肠":"Wurst","铃铛":"Klingel","互动":"Interagieren","摸":"Streicheln ","站起":"Aufstehen","💗 好感度":"💗 Zuneigung","▼ 点击继续":"▼ Klicken zum Weiter","🎙 语音生成中…":"🎙 Stimme wird erzeugt…","🎙 语音生成中 ":"🎙 Stimme wird erzeugt ","发送":"Senden","🌭 喂香肠":"🌭 Wurst geben","🎁 送礼物":"🎁 Geschenk","离开":"Gehen","下一句":"Weiter","学院路物语":"Geschichte der Xueyuan-Straße","3 D 预 览 版":"3D-Vorschau","开 始 漫 步":"Spaziergang starten","⛶ 全屏游玩":"⛶ Vollbild","展示版本 · 每一句话都由 AI 生成，进入前需填入自己的 API Key":"Vorschau · Jede Zeile ist KI-generiert, eigenen API-Key eingeben","放学后的学院路口，张宁远、常一江、李佳瑜、陈天睿都在街边。":"Nach der Schule sind Zhang Ningyuan, Chang Yijiang, Li Jiayu und Chen Tianrui auf der Straße.","移动 ·":"bewegen ·","奔跑（耗体力） ·":"rennen (Ausdauer) ·","跳 ·":"springen ·","互动（骑自行车🚲，骑行中":"interagieren (Fahrrad 🚲, beim Fahren","铃铛） ·":"Klingel) ·","蹲下潜行（Ctrl 也可，但 Ctrl+W 是浏览器关页快捷键拦不住，别用）":"ducken/schleichen (Ctrl geht auch, aber Ctrl+W schließt den Tab)","点击画面锁定鼠标":"Klicken, um Maus zu sperren","移动转视角（Esc 释放，按住 Alt 唤出鼠标点 UI、松开重新锁定）· 第一人称视角":"bewegen zum Umsehen (Esc löst, Alt halten = Cursor) · Ego-Perspektive","走近人物按":"Geh zu einer Figur und drücke","对话 · 摸猫/坐下/售货机/摇树/进店买礼物也按":"zum Reden · Katze streicheln/sitzen/Automat/Baum schütteln/Geschenk auch mit","（看底部提示）·":"(siehe Hinweis unten) ·","喂小猫香肠":"Katze füttern","移动端：左下摇杆移动，拖动屏幕转视角；右下大按钮是":"Mobil: Stick unten links, wischen zum Umsehen; der große Button unten rechts ist","互动键":"der Interaktions-Button","（靠近人物/小猫/售货机/自行车等会亮起变字，点它对话/摸猫/买饮料/上车），旁边":"(leuchtet bei Figuren/Katzen/Automaten/Fahrrädern, tippen zum Reden/Streicheln/Kaufen/Fahren), daneben","香肠键":"der Wurst-Button","喂猫（骑车时变铃铛），上方跳/跑/蹲；对话时右下":"zum Füttern (Klingel beim Radfahren), oben springen/laufen/ducken; im Dialog unten rechts","按钮推进台词":"der Button blättert Zeilen weiter","🧑 主角面板":"🧑 Protagonisten-Panel","关闭":"Schließen","保存":"Speichern","你的名字":"Dein Name","你的性别":"Dein Geschlecht","♂ 男生":"♂ Junge","♀ 女生":"♀ Mädchen","接口地址 Base":"API Base URL","模型":"Modell","获取模型列表":"Modellliste holen","进入全屏":"Vollbild","强制横屏":"Querformat erzwingen","🎮 操作与画质":"🎮 Steuerung & Grafik","视角灵敏度":"Blickempfindlichkeit","画质":"Grafikqualität","高（清晰+阴影）":"Hoch (scharf + Schatten)","中（均衡）":"Mittel (ausgewogen)","低（流畅省电）":"Niedrig (flüssig, sparsam)","人物表现":"Figurendarstellung","3D 模型（有模型的用真模型，其余立绘）":"3D-Modelle (echte Modelle falls vorhanden, sonst Sprites)","立绘（全部纸片人）":"Sprites (alle Papierfiguren)","时段":"Tageszeit","🌇 黄昏":"🌇 Dämmerung","☀️ 白天":"☀️ Tag","🌙 夜晚（路灯亮起）":"🌙 Nacht (Straßenlaternen)","天气":"Wetter","晴":"Klar","🌧 下雨":"🌧 Regen","❄️ 下雪":"❄️ Schnee","显示角色名称":"Namen anzeigen","显示（头顶名字牌）":"Anzeigen (über dem Kopf)","隐藏（不显示头顶名称）":"Ausblenden","对话框位置":"Dialogbox-Position","上方（默认，不挡角色脸）":"Oben (Standard, Gesichter sichtbar)","中间":"Mitte","下方":"Unten","手机摇杆":"Mobiler Joystick","虚拟摇杆":"Virtueller Joystick","开启（摇杆+互动/跳/跑/蹲/香肠按键）":"An (Stick + Aktionstasten)","关闭（隐藏摇杆和触控按键）":"Aus (Stick und Tasten ausblenden)","文字语言（界面 + 台词）":"Textsprache (UI + Dialoge)","中文":"中文","日语":"日本語","英语":"English","韩语":"한국어","🎵 环境音效":"🎵 Umgebungsgeräusche","音效开关":"Soundeffekte","开（脚步/点击/鸟叫/猫狗…）":"An (Schritte/Klicks/Vögel/Katzen & Hunde…)","关（静音）":"Aus (stumm)","音效音量":"Effektlautstärke","🔊 AI 语音（角色开口说话）":"🔊 KI-Stimme (Figuren sprechen)","语音开关":"Stimme an/aus","开（AI 语音朗读台词）":"An (KI-Stimme liest Zeilen)","关":"Aus","语音服务商":"Stimmanbieter","阿里云百炼 CosyVoice（可自定义音色）":"Alibaba Bailian CosyVoice (eigene Stimmen)","OpenAI 兼容 /audio/speech":"OpenAI-kompatibel /audio/speech","语音开口语言":"Gesprochene Sprache","语音接口地址 Base":"Stimm-API Base URL","语音 API Key（不填则用上面的 Key）":"Stimm-API-Key (leer = Key oben)","语音模型":"Stimmmodell","张宁远音色 ID":"Stimm-ID Zhang Ningyuan","常一江音色 ID":"Stimm-ID Chang Yijiang","李佳瑜音色 ID":"Stimm-ID Li Jiayu","陈天睿音色 ID":"Stimm-ID Chen Tianrui","临云初晓音色 ID":"Stimm-ID Lin Yun Chuxiao","▶ 试听":"▶ Anhören","🎙 获取我的音色列表":"🎙 Meine Stimmen holen","🔊 试听一句":"🔊 Satz anhören","🗑 重置存档（清进度/档案/记录，保留 API 配置）":"🗑 Zurücksetzen (Fortschritt/Profil/Log löschen, API behalten)","请旋转设备横屏游玩":"Bitte ins Querformat drehen","学院路的黄昏，横屏看才完整。":"Die Dämmerung der Xueyuan-Straße verdient Querformat.","转到横屏后会自动继续。":"Geht im Querformat automatisch weiter.","🔑 先填 API 才能开始":"🔑 Zuerst API eingeben","先告诉她们你是谁":"Sag ihnen zuerst, wer du bist","Key 只保存在本机浏览器 localStorage，浏览器直连你填的接口，不经过任何服务器。":"Der Key bleibt im localStorage dieses Browsers und verbindet direkt mit deiner API, ohne Server.","每一句话都由 AI 生成，所以进游戏前必须先填好 API。名字不填就叫「转校生」。Key 只保存在本机浏览器 localStorage，浏览器直连你填的接口，不经过任何服务器。":"Jede Zeile ist KI-generiert, ein API-Key ist nötig. Leerer Name = „Neuer Schüler“. Der Key bleibt im localStorage.","填个名字、选个性别，她们就知道怎么称呼你了。名字不填就叫「转校生」。":"Name und Geschlecht eingeben, damit sie wissen, wie sie dich ansprechen. Leerer Name = „Neuer Schüler“.","💬<br>说话":"💬<br>Reden","🐱<br>摸猫":"🐱<br>Streicheln","🥤<br>买饮料":"🥤<br>Getränk","🪑<br>坐下":"🪑<br>Sitzen","🌳<br>摇树":"🌳<br>Schütteln","💡<br>路灯":"💡<br>Laterne","🎁<br>进店":"🎁<br>Betreten","🚲<br>上车":"🚲<br>Aufsteigen","🚲<br>下车":"🚲<br>Absteigen","📚<br>翻书":"📚<br>Lesen"},es:{"⚙ AI 设置":"⚙ Ajustes de IA","📖 剧情记录":"📖 Registro","🧑 主角":"🧑 Protagonista","⚡ 体力":"⚡ Resistencia","跑":"Correr","蹲":"Agacharse","跳":"Saltar","香肠":"Salchicha","铃铛":"Timbre","互动":"Interactuar","摸":"Acariciar ","站起":"Levantarse","💗 好感度":"💗 Afecto","▼ 点击继续":"▼ Clic para continuar","🎙 语音生成中…":"🎙 Generando voz…","🎙 语音生成中 ":"🎙 Generando voz ","发送":"Enviar","🌭 喂香肠":"🌭 Dar salchicha","🎁 送礼物":"🎁 Regalo","离开":"Salir","下一句":"Siguiente","学院路物语":"Historia de la calle Xueyuan","3 D 预 览 版":"Vista previa 3D","开 始 漫 步":"Empezar el paseo","⛶ 全屏游玩":"⛶ Pantalla completa","展示版本 · 每一句话都由 AI 生成，进入前需填入自己的 API Key":"Vista previa · Cada frase la genera la IA, introduce tu clave API","放学后的学院路口，张宁远、常一江、李佳瑜、陈天睿都在街边。":"Tras la escuela, Zhang Ningyuan, Chang Yijiang, Li Jiayu y Chen Tianrui están en la calle.","移动 ·":"moverse ·","奔跑（耗体力） ·":"correr (resistencia) ·","跳 ·":"saltar ·","互动（骑自行车🚲，骑行中":"interactuar (bicicleta 🚲, al montar","铃铛） ·":"timbre) ·","蹲下潜行（Ctrl 也可，但 Ctrl+W 是浏览器关页快捷键拦不住，别用）":"agacharse/ocultarse (Ctrl también, pero Ctrl+W cierra la pestaña)","点击画面锁定鼠标":"Clic para bloquear el ratón","移动转视角（Esc 释放，按住 Alt 唤出鼠标点 UI、松开重新锁定）· 第一人称视角":"muévete para mirar (Esc libera, Alt = cursor) · primera persona","走近人物按":"Acércate a un personaje y pulsa","对话 · 摸猫/坐下/售货机/摇树/进店买礼物也按":"para hablar · acariciar al gato/sentarse/máquina/sacudir árbol/regalo también con","（看底部提示）·":"(ver aviso abajo) ·","喂小猫香肠":"alimentar al gato","移动端：左下摇杆移动，拖动屏幕转视角；右下大按钮是":"Móvil: joystick abajo a la izquierda, arrastra para mirar; el botón grande abajo a la derecha es","互动键":"el botón de interacción","（靠近人物/小猫/售货机/自行车等会亮起变字，点它对话/摸猫/买饮料/上车），旁边":"(se ilumina cerca de personajes/gatos/máquinas/bicis, toca para hablar/acariciar/comprar/montar), al lado","香肠键":"el botón salchicha","喂猫（骑车时变铃铛），上方跳/跑/蹲；对话时右下":"para alimentar al gato (timbre en bici), arriba saltar/correr/agacharse; en diálogo, abajo a la derecha","按钮推进台词":"el botón avanza las frases","🧑 主角面板":"🧑 Panel del protagonista","关闭":"Cerrar","保存":"Guardar","你的名字":"Tu nombre","你的性别":"Tu género","♂ 男生":"♂ Chico","♀ 女生":"♀ Chica","接口地址 Base":"URL base de la API","模型":"Modelo","获取模型列表":"Obtener modelos","进入全屏":"Pantalla completa","强制横屏":"Forzar horizontal","🎮 操作与画质":"🎮 Controles y gráficos","视角灵敏度":"Sensibilidad","画质":"Calidad gráfica","高（清晰+阴影）":"Alta (nítido + sombras)","中（均衡）":"Media (equilibrada)","低（流畅省电）":"Baja (fluido, ahorra batería)","人物表现":"Renderizado","3D 模型（有模型的用真模型，其余立绘）":"Modelos 3D (reales si hay, si no sprites)","立绘（全部纸片人）":"Sprites (todos de papel)","时段":"Momento del día","🌇 黄昏":"🌇 Atardecer","☀️ 白天":"☀️ Día","🌙 夜晚（路灯亮起）":"🌙 Noche (farolas)","天气":"Clima","晴":"Despejado","🌧 下雨":"🌧 Lluvia","❄️ 下雪":"❄️ Nieve","显示角色名称":"Mostrar nombres","显示（头顶名字牌）":"Mostrar (sobre la cabeza)","隐藏（不显示头顶名称）":"Ocultar","对话框位置":"Posición del diálogo","上方（默认，不挡角色脸）":"Arriba (defecto, caras visibles)","中间":"Centro","下方":"Abajo","手机摇杆":"Joystick móvil","虚拟摇杆":"Joystick virtual","开启（摇杆+互动/跳/跑/蹲/香肠按键）":"Activado (joystick + botones)","关闭（隐藏摇杆和触控按键）":"Desactivado (ocultar joystick y botones)","文字语言（界面 + 台词）":"Idioma del texto (interfaz + diálogos)","中文":"中文","日语":"日本語","英语":"English","韩语":"한국어","🎵 环境音效":"🎵 Sonido ambiental","音效开关":"Efectos de sonido","开（脚步/点击/鸟叫/猫狗…）":"Activados (pasos/clics/pájaros/gatos y perros…)","关（静音）":"Desactivados (silencio)","音效音量":"Volumen de efectos","🔊 AI 语音（角色开口说话）":"🔊 Voz IA (los personajes hablan)","语音开关":"Voz sí/no","开（AI 语音朗读台词）":"Activada (la voz IA lee las frases)","关":"Desactivada","语音服务商":"Proveedor de voz","阿里云百炼 CosyVoice（可自定义音色）":"Alibaba Bailian CosyVoice (voces personalizadas)","OpenAI 兼容 /audio/speech":"Compatible con OpenAI /audio/speech","语音开口语言":"Idioma hablado","语音接口地址 Base":"URL base de voz","语音 API Key（不填则用上面的 Key）":"Clave API de voz (vacío = la de arriba)","语音模型":"Modelo de voz","张宁远音色 ID":"ID de voz Zhang Ningyuan","常一江音色 ID":"ID de voz Chang Yijiang","李佳瑜音色 ID":"ID de voz Li Jiayu","陈天睿音色 ID":"ID de voz Chen Tianrui","临云初晓音色 ID":"ID de voz Lin Yun Chuxiao","▶ 试听":"▶ Escuchar","🎙 获取我的音色列表":"🎙 Obtener mis voces","🔊 试听一句":"🔊 Escuchar una frase","🗑 重置存档（清进度/档案/记录，保留 API 配置）":"🗑 Reiniciar (borra progreso/perfil/registro, guarda la API)","请旋转设备横屏游玩":"Gira a horizontal","学院路的黄昏，横屏看才完整。":"El atardecer de Xueyuan merece horizontal.","转到横屏后会自动继续。":"Continúa automáticamente en horizontal.","🔑 先填 API 才能开始":"🔑 Introduce primero tu API","先告诉她们你是谁":"Primero diles quién eres","Key 只保存在本机浏览器 localStorage，浏览器直连你填的接口，不经过任何服务器。":"La clave queda en el localStorage de este navegador y conecta directo a tu API, sin servidor.","每一句话都由 AI 生成，所以进游戏前必须先填好 API。名字不填就叫「转校生」。Key 只保存在本机浏览器 localStorage，浏览器直连你填的接口，不经过任何服务器。":"Cada frase la genera la IA, se requiere clave API. Nombre vacío = «Alumno nuevo». La clave queda en localStorage.","填个名字、选个性别，她们就知道怎么称呼你了。名字不填就叫「转校生」。":"Introduce nombre y género para que sepan cómo llamarte. Nombre vacío = «Alumno nuevo».","💬<br>说话":"💬<br>Hablar","🐱<br>摸猫":"🐱<br>Acariciar","🥤<br>买饮料":"🥤<br>Bebida","🪑<br>坐下":"🪑<br>Sentarse","🌳<br>摇树":"🌳<br>Sacudir","💡<br>路灯":"💡<br>Farola","🎁<br>进店":"🎁<br>Entrar","🚲<br>上车":"🚲<br>Subir","🚲<br>下车":"🚲<br>Bajar","📚<br>翻书":"📚<br>Leer"},ru:{"⚙ AI 设置":"⚙ Настройки ИИ","📖 剧情记录":"📖 Журнал","🧑 主角":"🧑 Герой","⚡ 体力":"⚡ Выносливость","跑":"Бег","蹲":"Присесть","跳":"Прыжок","香肠":"Сосиска","铃铛":"Звонок","互动":"Действие","摸":"Гладить ","站起":"Встать","💗 好感度":"💗 Симпатия","▼ 点击继续":"▼ Нажмите, чтобы продолжить","🎙 语音生成中…":"🎙 Генерация голоса…","🎙 语音生成中 ":"🎙 Генерация голоса ","发送":"Отправить","🌭 喂香肠":"🌭 Дать сосиску","🎁 送礼物":"🎁 Подарок","离开":"Уйти","下一句":"Далее","学院路物语":"История улицы Сюэюань","3 D 预 览 版":"3D предпросмотр","开 始 漫 步":"Начать прогулку","⛶ 全屏游玩":"⛶ Полный экран","展示版本 · 每一句话都由 AI 生成，进入前需填入自己的 API Key":"Предпросмотр · Каждая реплика генерируется ИИ, введите свой API-ключ","放学后的学院路口，张宁远、常一江、李佳瑜、陈天睿都在街边。":"После школы Чжан Нинъюань, Чан Ицзян, Ли Цзяюй и Чэнь Тяньжуй на улице.","移动 ·":"движение ·","奔跑（耗体力） ·":"бег (выносливость) ·","跳 ·":"прыжок ·","互动（骑自行车🚲，骑行中":"действие (велосипед 🚲, при езде","铃铛） ·":"звонок) ·","蹲下潜行（Ctrl 也可，但 Ctrl+W 是浏览器关页快捷键拦不住，别用）":"присесть/скрыться (Ctrl тоже, но Ctrl+W закрывает вкладку)","点击画面锁定鼠标":"Клик — захватить мышь","移动转视角（Esc 释放，按住 Alt 唤出鼠标点 UI、松开重新锁定）· 第一人称视角":"двигайтесь, чтобы осматриваться (Esc освобождает, Alt = курсор) · от первого лица","走近人物按":"Подойдите к персонажу и нажмите","对话 · 摸猫/坐下/售货机/摇树/进店买礼物也按":"чтобы говорить · гладить кота/сидеть/автомат/трясти дерево/подарок тоже","（看底部提示）·":"(см. подсказку внизу) ·","喂小猫香肠":"покормить кота","移动端：左下摇杆移动，拖动屏幕转视角；右下大按钮是":"Мобильно: стик слева внизу, свайп — обзор; большая кнопка справа внизу —","互动键":"кнопка действия","（靠近人物/小猫/售货机/自行车等会亮起变字，点它对话/摸猫/买饮料/上车），旁边":"(загорается рядом с персонажами/котами/автоматами/велосипедами, нажмите говорить/гладить/купить/ехать), рядом","香肠键":"кнопка сосиски","喂猫（骑车时变铃铛），上方跳/跑/蹲；对话时右下":"покормить кота (на велосипеде звонок), выше прыжок/бег/присед; в диалоге справа внизу","按钮推进台词":"кнопка листает реплики","🧑 主角面板":"🧑 Панель героя","关闭":"Закрыть","保存":"Сохранить","你的名字":"Ваше имя","你的性别":"Ваш пол","♂ 男生":"♂ Мальчик","♀ 女生":"♀ Девочка","接口地址 Base":"Базовый URL API","模型":"Модель","获取模型列表":"Получить модели","进入全屏":"Полный экран","强制横屏":"Принудительно горизонтально","🎮 操作与画质":"🎮 Управление и графика","视角灵敏度":"Чувствительность","画质":"Качество графики","高（清晰+阴影）":"Высокое (чётко + тени)","中（均衡）":"Среднее (баланс)","低（流畅省电）":"Низкое (плавно, экономно)","人物表现":"Отображение персонажей","3D 模型（有模型的用真模型，其余立绘）":"3D-модели (настоящие, где есть, иначе спрайты)","立绘（全部纸片人）":"Спрайты (все бумажные)","时段":"Время суток","🌇 黄昏":"🌇 Сумерки","☀️ 白天":"☀️ День","🌙 夜晚（路灯亮起）":"🌙 Ночь (фонари)","天气":"Погода","晴":"Ясно","🌧 下雨":"🌧 Дождь","❄️ 下雪":"❄️ Снег","显示角色名称":"Показывать имена","显示（头顶名字牌）":"Показывать (над головой)","隐藏（不显示头顶名称）":"Скрыть","对话框位置":"Позиция диалога","上方（默认，不挡角色脸）":"Сверху (по умолчанию, лица видны)","中间":"Посередине","下方":"Снизу","手机摇杆":"Мобильный джойстик","虚拟摇杆":"Виртуальный джойстик","开启（摇杆+互动/跳/跑/蹲/香肠按键）":"Вкл (стик + кнопки действий)","关闭（隐藏摇杆和触控按键）":"Выкл (скрыть стик и кнопки)","文字语言（界面 + 台词）":"Язык текста (интерфейс + диалоги)","中文":"中文","日语":"日本語","英语":"English","韩语":"한국어","🎵 环境音效":"🎵 Фоновый звук","音效开关":"Звуковые эффекты","开（脚步/点击/鸟叫/猫狗…）":"Вкл (шаги/клики/птицы/кошки и собаки…)","关（静音）":"Выкл (тишина)","音效音量":"Громкость эффектов","🔊 AI 语音（角色开口说话）":"🔊 Голос ИИ (персонажи говорят)","语音开关":"Голос вкл/выкл","开（AI 语音朗读台词）":"Вкл (голос ИИ читает реплики)","关":"Выкл","语音服务商":"Провайдер голоса","阿里云百炼 CosyVoice（可自定义音色）":"Alibaba Bailian CosyVoice (свои голоса)","OpenAI 兼容 /audio/speech":"Совместимо с OpenAI /audio/speech","语音开口语言":"Язык речи","语音接口地址 Base":"Базовый URL голоса","语音 API Key（不填则用上面的 Key）":"API-ключ голоса (пусто = ключ выше)","语音模型":"Модель голоса","张宁远音色 ID":"ID голоса Чжан Нинъюань","常一江音色 ID":"ID голоса Чан Ицзян","李佳瑜音色 ID":"ID голоса Ли Цзяюй","陈天睿音色 ID":"ID голоса Чэнь Тяньжуй","临云初晓音色 ID":"ID голоса Линь Юнь Чусяо","▶ 试听":"▶ Прослушать","🎙 获取我的音色列表":"🎙 Получить мои голоса","🔊 试听一句":"🔊 Прослушать фразу","🗑 重置存档（清进度/档案/记录，保留 API 配置）":"🗑 Сброс (очистить прогресс/профиль/журнал, API сохранить)","请旋转设备横屏游玩":"Поверните горизонтально","学院路的黄昏，横屏看才完整。":"Сумерки Сюэюань заслуживают горизонтали.","转到横屏后会自动继续。":"Продолжится автоматически в горизонтали.","🔑 先填 API 才能开始":"🔑 Сначала введите API","先告诉她们你是谁":"Сначала скажите им, кто вы","Key 只保存在本机浏览器 localStorage，浏览器直连你填的接口，不经过任何服务器。":"Ключ остаётся в localStorage этого браузера и подключается напрямую к вашему API, без сервера.","每一句话都由 AI 生成，所以进游戏前必须先填好 API。名字不填就叫「转校生」。Key 只保存在本机浏览器 localStorage，浏览器直连你填的接口，不经过任何服务器。":"Каждая реплика генерируется ИИ, нужен API-ключ. Пустое имя = «Новенький». Ключ остаётся в localStorage.","填个名字、选个性别，她们就知道怎么称呼你了。名字不填就叫「转校生」。":"Введите имя и пол, чтобы они знали, как к вам обращаться. Пустое имя = «Новенький».","💬<br>说话":"💬<br>Говорить","🐱<br>摸猫":"🐱<br>Гладить","🥤<br>买饮料":"🥤<br>Напиток","🪑<br>坐下":"🪑<br>Сесть","🌳<br>摇树":"🌳<br>Трясти","💡<br>路灯":"💡<br>Фонарь","🎁<br>进店":"🎁<br>Войти","🚲<br>上车":"🚲<br>Сесть","🚲<br>下车":"🚲<br>Слезть","📚<br>翻书":"📚<br>Читать"}};
const UI_PH2={fr:{"自由输入，和她说点什么…":"Écrivez librement, dites-lui quelque chose…","转校生（不填就叫这个）":"Nouvel élève (défaut)","sk-…（只存在你自己的浏览器里）":"sk-… (stocké seulement dans votre navigateur)","百炼的 Key 填这里":"Clé Bailian ici","声音复刻/设计返回的音色 ID":"ID de voix clonée/conçue"},de:{"自由输入，和她说点什么…":"Frei schreiben, sag etwas zu ihr…","转校生（不填就叫这个）":"Neuer Schüler (Standard)","sk-…（只存在你自己的浏览器里）":"sk-… (nur in deinem Browser gespeichert)","百炼的 Key 填这里":"Bailian-Key hier","声音复刻/设计返回的音色 ID":"Stimm-ID aus Klonen/Design"},es:{"自由输入，和她说点什么…":"Escribe libremente, dile algo…","转校生（不填就叫这个）":"Alumno nuevo (defecto)","sk-…（只存在你自己的浏览器里）":"sk-… (solo en tu navegador)","百炼的 Key 填这里":"Clave Bailian aquí","声音复刻/设计返回的音色 ID":"ID de voz clonada/diseñada"},ru:{"自由输入，和她说点什么…":"Пишите свободно, скажите ей что-нибудь…","转校生（不填就叫这个）":"Новенький (по умолчанию)","sk-…（只存在你自己的浏览器里）":"sk-… (только в вашем браузере)","百炼的 Key 填这里":"Ключ Bailian сюда","声音复刻/设计返回的音色 ID":"ID голоса клонирования/дизайна"}};
// 简体→繁体常用字转换（界面文案用）
const S2T={'设':'設','置':'置','剧':'劇','录':'錄','体':'體','铃':'鈴','铛':'鐺','话':'話','语':'語','说':'說','开':'開','始':'始','漫':'漫','步':'步','览':'覽','显':'顯','个':'個','为':'為','进':'進','时':'時','张':'張','宁':'寧','远':'遠','陈':'陳','睿':'睿','边':'邊','动':'動','奔':'奔','骑':'騎','车':'車','铃':'鈴','潜':'潛','别':'別','点':'點','击':'擊','画':'畫','锁':'鎖','标':'標','转':'轉','视':'視','释':'釋','唤':'喚','松':'鬆','认':'認','对':'對','摸':'摸','买':'買','礼':'禮','摇':'搖','树':'樹','机':'機','见':'見','门':'門','键':'鍵','临':'臨','云':'雲','晓':'曉','喂':'餵','猫':'貓','时':'時','变':'變','钮':'鈕','进':'進','词':'詞','关':'關','闭':'閉','你':'你','别':'別','称':'稱','呼':'呼','称':'稱','声':'聲','听':'聽','试':'試','获':'獲','档':'檔','清':'清','记':'記','选':'選','项':'項','质':'質','灵':'靈','敏':'敏','画':'畫','阴':'陰','确':'確','确':'確','还':'還','纸':'紙','时':'時','段':'段','黄':'黃','昼':'晝','夜':'夜','晚':'晚','灯':'燈','气':'氣','下':'下','称':'稱','显':'顯','头':'頭','顶':'頂','隐':'隱','藏':'藏','对':'對','框':'框','挡':'擋','脸':'臉','间':'間','摇':'搖','杆':'桿','启':'啟','虚':'虛','拟':'擬','闭':'閉','文':'文','语':'語','界':'界','简':'簡','繁':'繁','环':'環','境':'境','效':'效','开':'開','脚':'腳','鸟':'鳥','静':'靜','量':'量','语':'語','角':'角','开':'開','口':'口','读':'讀','关':'關','务':'務','商':'商','阿':'阿','里':'里','炼':'煉','自':'自','义':'義','色':'色','兼':'兼','容':'容','开':'開','语':'語','接':'接','语':'語','填':'填','则':'則','语':'語','张':'張','宁':'寧','远':'遠','临':'臨','云':'雲','晓':'曉','试':'試','听':'聽','获':'獲','取':'取','列':'列','试':'試','听':'聽','句':'句','置':'置','档':'檔','清':'清','档':'檔','记':'記','录':'錄','请':'請','旋':'旋','转':'轉','备':'備','横':'橫','屏':'屏','游':'遊','戏':'戲','学':'學','黄':'黃','横':'橫','才':'才','转':'轉','横':'橫','后':'後','动':'動','续':'續','填':'填','开':'開','诉':'訴','谁':'誰','只':'只','保':'保','存':'存','机':'機','浏':'瀏','览':'覽','器':'器','直':'直','连':'連','接':'接','经':'經','过':'過','务':'務','每':'每','话':'話','进':'進','戏':'戲','须':'須','填':'填','转':'轉','学':'學','只':'只','保':'保','机':'機','浏':'瀏','览':'覽','填':'填','选':'選','别':'別','称':'稱','呼':'呼','转':'轉','学':'學','说':'說','买':'買','饮':'飲','摇':'搖','进':'進','翻':'翻','书':'書','输':'輸','转':'轉','学':'學','只':'只','复':'複','设':'設','计':'計','返':'返','这':'這','们':'們','个':'個','来':'來','国':'國','现':'現','发':'發','过':'過','还':'還','没':'沒','让':'讓','给':'給','长':'長','点':'點','击':'擊','继':'繼','续':'續','产':'產','欢':'歡','迎':'迎'};
function s2t(str){ return String(str).split('').map(c=>S2T[c]||c).join(''); }
function t(zh){ const lang=langOf(prefs.textLang); if (lang==='zh') return zh;
if (lang==='zh-Hant') return s2t(zh);
if (UI_I18N2[lang] && UI_I18N2[lang][zh]) return UI_I18N2[lang][zh];
if (typeof DYN_I18N!=='undefined' && DYN_I18N[zh]) return DYN_I18N[zh][{ja:0,en:1,ko:2,fr:3,de:4,es:5,ru:6}[lang]]||zh;
const e=UI_I18N[zh]; if (!e) return zh;
return {ja:e[0],en:e[1],ko:e[2]}[lang]||e[1]; }
/* 动态提醒/提示文本翻译（toast、互动提示、体力类提醒等）：模板 {0}{1} 为名字/数字占位。
   顺序 [ja,en,ko,fr,de,es,ru]；繁体走 s2t。静态界面漏译项也补在这里，t() 一并查。 */
const DYN_I18N={
'没体力了，喘口气…':['スタミナ切れ、少し休んで…','Out of stamina, catch your breath…','체력이 다했어요, 잠시 쉬어요…','Plus d’endurance, reprends ton souffle…','Keine Ausdauer mehr, verschnauf kurz…','Sin resistencia, respira un poco…','Выносливость кончилась, передохни…'],
'🥤 咕咚咕咚喝完，体力恢复了':['🥤 ごくごく飲んでスタミナ回復','🥤 Glug glug, stamina restored','🥤 꿀꺽꿀꺽, 체력 회복','🥤 Glou glou, endurance restaurée','🥤 Schluck schluck, Ausdauer wieder da','🥤 Glup glup, resistencia recuperada','🥤 Буль-буль, выносливость восстановлена'],
'🥤 没饮料了':['🥤 飲み物がない','🥤 No drinks left','🥤 음료가 없어요','🥤 Plus de boisson','🥤 Keine Getränke mehr','🥤 No quedan bebidas','🥤 Напитков не осталось'],
'🏃 奔跑锁定，再点一次解锁':['🏃 ダッシュ固定、もう一度タップで解除','🏃 Run locked, tap again to unlock','🏃 달리기 잠금, 다시 탭하면 해제','🏃 Course verrouillée, touchez pour déverrouiller','🏃 Rennen gesperrt, erneut tippen zum Lösen','🏃 Carrera bloqueada, toca para desbloquear','🏃 Бег зафиксирован, нажми ещё раз, чтобы снять'],
'奔跑解锁':['ダッシュ解除','Run unlocked','달리기 잠금 해제','Course déverrouillée','Rennen gelöst','Carrera desbloqueada','Бег снят'],
'你站了起来':['立ち上がった','You stood up','일어섰어요','Tu te lèves','Du bist aufgestanden','Te levantaste','Ты встал(а)'],
'😡 罪恶值满了！所有人和动物都围过来揍你了！':['😡 罪悪値MAX！みんなと動物が殴りに来た！','😡 Guilt maxed! Everyone and every animal is coming to beat you up!','😡 죄악 수치가 가득! 모두와 동물이 때리러 와요!','😡 Culpabilité au max ! Tout le monde et les animaux viennent te tabasser !','😡 Schuld am Anschlag! Alle und jedes Tier kommen, um dich zu verprügeln!','😡 ¡Culpa al máximo! Todos y los animales vienen a golpearte','😡 Вина на максимуме! Все и все животные идут тебя бить!'],
'走近一点再和{0}说话吧':['もう少し近づいて{0}と話そう','Move closer to talk to {0}','조금 더 다가가서 {0}와 이야기해요','Approche-toi pour parler à {0}','Geh näher ran, um mit {0} zu reden','Acércate para hablar con {0}','Подойди ближе, чтобы поговорить с {0}'],
'🌭 买了香肠收进背包（共{0}根）':['🌭 ソーセージを買ってバッグへ（計{0}本）','🌭 Bought a sausage, in your bag ({0} total)','🌭 소시지를 사서 가방에 넣었어요(총 {0}개)','🌭 Saucisse achetée, dans le sac ({0} au total)','🌭 Wurst gekauft, in die Tasche ({0} insgesamt)','🌭 Salchicha comprada, a la mochila ({0} en total)','🌭 Купил(а) сосиску, в рюкзак (всего {0})'],
'🎒 买了{0}收进背包（共{1}件），聊天时点「送礼物」当面送':['🎒 {0}を買ってバッグへ（計{1}点）、会話中に「プレゼント」で直接渡そう','🎒 Bought {0}, in your bag ({1} total); give it in person via “Gift” while chatting','🎒 {0}을(를) 사서 가방에 넣었어요(총 {1}개), 대화 중 「선물」로 직접 주세요','🎒 {0} acheté, dans le sac ({1} au total) ; offre-le en personne via « Cadeau » en discutant','🎒 {0} gekauft, in die Tasche ({1} insgesamt); beim Chatten per „Geschenk“ persönlich übergeben','🎒 Compraste {0}, a la mochila ({1} en total); entrégalo en persona con «Regalo» al chatear','🎒 Купил(а) {0}, в рюкзак (всего {1}); вручи лично через «Подарок» в разговоре'],
'🔫 背包里已经有一把手枪了':['🔫 バッグにもう拳銃がある','🔫 You already have a pistol in your bag','🔫 가방에 이미 권총이 있어요','🔫 Tu as déjà un pistolet dans le sac','🔫 Du hast schon eine Pistole in der Tasche','🔫 Ya tienes una pistola en la mochila','🔫 В рюкзаке уже есть пистолет'],
'🔫 捡到一把手枪，收进背包…装备栏按 2 拿在手上':['🔫 拳銃を拾ってバッグへ…装備欄の2で手に持てる','🔫 Picked up a pistol, into your bag… press 2 in the equipment bar to hold it','🔫 권총을 주워 가방에 넣었어요… 장비 칸 2번으로 손에 들 수 있어요','🔫 Pistolet ramassé, dans le sac… touche 2 de la barre d’équipement pour le tenir','🔫 Pistole aufgehoben, in die Tasche… mit 2 in der Ausrüstungsleiste in die Hand nehmen','🔫 Recogiste una pistola, a la mochila… pulsa 2 en la barra de equipo para empuñarla','🔫 Подобрал(а) пистолет, в рюкзак… нажми 2 на панели снаряжения, чтобы взять в руку'],
'💀 {0}倒下了…':['💀 {0}が倒れた…','💀 {0} went down…','💀 {0}이(가) 쓰러졌어요…','💀 {0} est tombé(e)…','💀 {0} ist umgefallen…','💀 {0} cayó…','💀 {0} упал(а)…'],
'💥 {0}受伤了，吓得逃开！':['💥 {0}が怪我して逃げた！','💥 {0} got hurt and fled in fright!','💥 {0}이(가) 다쳐서 놀라 도망갔어요!','💥 {0} est blessé(e) et s’enfuit !','💥 {0} wurde verletzt und flieht erschrocken!','💥 ¡{0} se hirió y huyó asustado!','💥 {0} ранен(а) и в испуге убежал(а)!'],
'🔫 你举枪对着{0}，她吓得脸都白了！罪恶+15':['🔫 {0}に銃を向けた、彼女は真っ青！罪悪+15','🔫 You point the gun at {0}; she goes pale! Guilt +15','🔫 {0}에게 총을 겨눴어요, 얼굴이 하얘졌어요! 죄악 +15','🔫 Tu pointes l’arme sur {0}, elle pâlit ! Culpabilité +15','🔫 Du richtest die Waffe auf {0}, sie wird kreidebleich! Schuld +15','🔫 Apuntas a {0} con la pistola, ¡se pone pálida! Culpa +15','🔫 Ты направил(а) пистолет на {0}, она побледнела! Вина +15'],
'💥 你开枪打中了{0}！罪恶+35':['💥 {0}を撃った！罪悪+35','💥 You shot {0}! Guilt +35','💥 {0}을(를) 쐈어요! 죄악 +35','💥 Tu as tiré sur {0} ! Culpabilité +35','💥 Du hast {0} angeschossen! Schuld +35','💥 ¡Disparaste a {0}! Culpa +35','💥 Ты выстрелил(а) в {0}! Вина +35'],
'💥 你开枪打中了{0}！罪恶+25':['💥 {0}を撃った！罪悪+25','💥 You shot {0}! Guilt +25','💥 {0}을(를) 쐈어요! 죄악 +25','💥 Tu as tiré sur {0} ! Culpabilité +25','💥 Du hast {0} angeschossen! Schuld +25','💥 ¡Disparaste a {0}! Culpa +25','💥 Ты выстрелил(а) в {0}! Вина +25'],
'💥 砰！子弹打空了，街上的人都吓了一跳':['💥 バン！外れた、通りのみんながびっくり','💥 Bang! You missed; everyone on the street jumped','💥 빵! 빗나갔어요, 거리 사람들이 깜짝 놀랐어요','💥 Pan ! Raté, toute la rue a sursauté','💥 Peng! Daneben, alle auf der Straße zucken zusammen','💥 ¡Bang! Fallaste, toda la calle se sobresaltó','💥 Бах! Мимо, вся улица вздрогнула'],
'💫 {0}摇摇晃晃爬起来了…':['💫 {0}がふらふら起き上がった…','💫 {0} shakily got back up…','💫 {0}이(가) 비틀거리며 일어났어요…','💫 {0} se relève en titubant…','💫 {0} steht schwankend wieder auf…','💫 {0} se levantó tambaleándose…','💫 {0} шатаясь поднялся(лась)…'],
'🌭 背包里没香肠了，去商店买一根吧':['🌭 バッグにソーセージがない、お店で買おう','🌭 No sausages in your bag; buy one at a shop','🌭 가방에 소시지가 없어요, 가게에서 사세요','🌭 Plus de saucisse dans le sac, achètes-en une','🌭 Keine Wurst in der Tasche, kauf eine im Laden','🌭 No hay salchichas en la mochila, compra una','🌭 В рюкзаке нет сосисок, купи в магазине'],
'走近小动物再喂香肠吧':['小動物に近づいてからソーセージをあげよう','Move closer to a small animal to feed it a sausage','작은 동물에게 다가가서 소시지를 주세요','Approche-toi d’un petit animal pour lui donner une saucisse','Geh näher an ein Tierchen, um es zu füttern','Acércate a un animalito para darle una salchicha','Подойди к зверьку, чтобы покормить сосиской'],
'🥤 售货机哐当一声，饮料收进背包（共{0}罐），装备后按 F 喝':['🥤 自販機がガタン、飲み物をバッグへ（計{0}本）、装備してFで飲める','🥤 Clunk from the vending machine; drink in your bag ({0} total), equip and press F to drink','🥤 자판기가 덜컹, 음료를 가방에 넣었어요(총 {0}캔), 장비 후 F로 마셔요','🥤 La machine fait clac, boisson dans le sac ({0} au total), équipe-la et F pour boire','🥤 Der Automat rumpelt, Getränk in die Tasche ({0} insgesamt), ausrüsten und F zum Trinken','🥤 La máquina hace clac, bebida a la mochila ({0} en total), equípala y F para beber','🥤 Автомат громыхнул, напиток в рюкзак (всего {0}), экипируй и пей по F'],
'📚 学习角摆着漫画和习题集，你随手翻了几页':['📚 学習コーナーに漫画と問題集、ぱらぱらめくった','📚 Manga and workbooks at the study corner; you flip through a few pages','📚 학습 코너에 만화와 문제집, 몇 장 넘겨봤어요','📚 Mangas et cahiers au coin étude, tu feuillettes quelques pages','📚 Manga und Übungshefte in der Lernecke, du blätterst ein paar Seiten','📚 Manga y cuadernos en el rincón de estudio, hojeas unas páginas','📚 В учебном уголке манга и сборники задач, ты полистал(а) несколько страниц'],
'🚲 下车了，自行车停在这儿':['🚲 降りた、自転車はここに停めた','🚲 You got off; the bike stays here','🚲 내렸어요, 자전거는 여기에 세워뒀어요','🚲 Tu descends, le vélo reste ici','🚲 Abgestiegen, das Rad bleibt hier','🚲 Te bajaste, la bici se queda aquí','🚲 Ты слез(ла), велосипед остался здесь'],
'💫 她倒在地上起不来，没法说话…':['💫 彼女は倒れて起き上がれない、話せない…','💫 She is down and cannot get up or talk…','💫 그녀는 쓰러져 일어나지 못해 말할 수 없어요…','💫 Elle est au sol, incapable de se relever ou de parler…','💫 Sie liegt am Boden und kann nicht aufstehen oder reden…','💫 Está en el suelo, no puede levantarse ni hablar…','💫 Она лежит и не может встать или говорить…'],
'先填好 API Key 才能和她们对话':['API Keyを入れてから彼女たちと話そう','Fill in your API Key first to talk with them','API Key를 먼저 입력해야 대화할 수 있어요','Entre d’abord ta clé API pour leur parler','Trag zuerst deinen API-Key ein, um mit ihnen zu reden','Introduce primero tu clave API para hablar con ellas','Сначала введи API-ключ, чтобы говорить с ними'],
'API Key 还没填，填好才能开始':['API Keyが未入力、入れてから開始','API Key is empty; fill it in to start','API Key가 비어 있어요, 입력해야 시작해요','Clé API vide, entre-la pour commencer','API-Key leer, eintragen zum Starten','Clave API vacía, introdúcela para empezar','API-ключ пуст, введи его, чтобы начать'],
'走近人物，点互动键或点她对话':['キャラに近づいて、インタラクトボタンか彼女をタップして会話','Walk up to a character, tap Interact or tap her to talk','캐릭터에게 다가가 상호작용 버튼이나 그녀를 탭해 대화하세요','Approche-toi d’un personnage, touche Interagir ou touche-la pour parler','Geh zu einer Figur, tippe Interagieren oder sie an zum Reden','Acércate a un personaje, toca Interactuar o tócala para hablar','Подойди к персонажу, нажми действие или на неё, чтобы говорить'],
'走近人物，按 E 或点她对话':['キャラに近づいて、Eか彼女をクリックして会話','Walk up to a character, press E or click her to talk','캐릭터에게 다가가 E를 누르거나 그녀를 클릭해 대화하세요','Approche-toi d’un personnage, appuie sur E ou clique sur elle pour parler','Geh zu einer Figur, drücke E oder klicke sie an zum Reden','Acércate a un personaje, pulsa E o haz clic en ella para hablar','Подойди к персонажу, нажми E или кликни по ней, чтобы говорить'],
'AI 已接入，走近她们聊聊吧':['AI接続完了、近づいて話そう','AI connected, walk up and chat with them','AI 연결 완료, 다가가서 이야기해요','IA connectée, approche-toi et discute','KI verbunden, geh hin und plaudere','IA conectada, acércate y conversa','ИИ подключён, подойди и пообщайся'],
'走近人物/小猫/售货机等再点互动':['キャラ/猫/自販機などに近づいてからインタラクト','Move near a character, cat, vending machine, etc., then tap Interact','캐릭터/고양이/자판기 등에 다가가서 상호작용을 탭하세요','Approche-toi d’un personnage, chat, distributeur, etc., puis touche Interagir','Geh zu Figur, Katze, Automat usw., dann Interagieren tippen','Acércate a un personaje, gato, máquina, etc., y toca Interactuar','Подойди к персонажу, кошке, автомату и т.д., затем нажми действие'],
'全屏失败，请用浏览器菜单或手动旋转设备':['フルスクリーン失敗、ブラウザメニューか手動で回転して','Fullscreen failed; use the browser menu or rotate manually','전체화면 실패, 브라우저 메뉴나 수동 회전을 이용하세요','Plein écran impossible, utilise le menu du navigateur ou tourne manuellement','Vollbild fehlgeschlagen, Browsermenü nutzen oder manuell drehen','Pantalla completa falló, usa el menú del navegador o gira manualmente','Полный экран не удался, используй меню браузера или поверни вручную'],
'此浏览器不支持锁方向，请手动把设备旋转成横屏':['このブラウザは方向ロック非対応、手動で横画面に回転して','This browser cannot lock orientation; rotate to landscape manually','이 브라우저는 방향 잠금을 지원하지 않아요, 수동으로 가로로 돌리세요','Ce navigateur ne verrouille pas l’orientation, tourne en paysage manuellement','Dieser Browser kann die Ausrichtung nicht sperren, manuell ins Querformat drehen','Este navegador no bloquea la orientación, gira a horizontal manualmente','Этот браузер не блокирует ориентацию, поверни вручную в альбомную'],
'💀 你被围殴打死了…':['💀 囲まれて殴り殺された…','💀 You were beaten to death by the mob…','💀 둘러싸여 맞아 죽었어요…','💀 Tu as été battu à mort par la foule…','💀 Du wurdest von allen totgeprügelt…','💀 Te golpearon hasta morir entre todos…','💀 Тебя забили толпой до смерти…'],
'{0} 你摸了摸{1}，它蹭你的手心，好感 {2}':['{0} {1}をなでた、手のひらにすりすり、好感度 {2}','{0} You pet {1}; it rubs against your palm. Affection {2}','{0} {1}을(를) 쓰다듬었어요, 손바닥에 비벼요, 호감도 {2}','{0} Tu caresses {1}, il se frotte à ta paume. Affection {2}','{0} Du streichelst {1}, es reibt sich an deiner Handfläche. Zuneigung {2}','{0} Acaricias a {1}, se frota en tu palma. Afecto {2}','{0} Ты погладил(а) {1}, оно трётся о ладонь. Симпатия {2}'],
'🌭 {0}叼走香肠吃得香喷喷，好感 {1}':['🌭 {0}がソーセージをくわえて美味しそう、好感度 {1}','🌭 {0} grabs the sausage and munches happily. Affection {1}','🌭 {0}이(가) 소시지를 물고 맛있게 먹어요, 호감도 {1}','🌭 {0} prend la saucisse et la dévore. Affection {1}','🌭 {0} schnappt sich die Wurst und mampft glücklich. Zuneigung {1}','🌭 {0} agarra la salchicha y la devora feliz. Afecto {1}','🌭 {0} хватает сосиску и аппетитно ест. Симпатия {1}'],
'你走开了，{0}目送你离开…':['離れた、{0}が見送っている…','You walked away; {0} watches you leave…','떠났어요, {0}이(가) 배웅해요…','Tu t’éloignes, {0} te regarde partir…','Du gehst weg, {0} schaut dir nach…','Te alejaste, {0} te mira partir…','Ты ушёл(ла), {0} смотрит вслед…'],
'🌭 喂{0}吃香肠，好感+2':['🌭 {0}にソーセージをあげた、好感度+2','🌭 Fed {0} a sausage, affection +2','🌭 {0}에게 소시지를 줬어요, 호감도 +2','🌭 Saucisse donnée à {0}, affection +2','🌭 {0} eine Wurst gegeben, Zuneigung +2','🌭 Salchicha para {0}, afecto +2','🌭 Дал(а) {0} сосиску, симпатия +2'],
'语言已切换：显示 {0} / 语音 {1}，下一轮对话生效':['言語切替：表示 {0} / 音声 {1}、次の会話から有効','Language switched: display {0} / voice {1}, applies next turn','언어 전환: 표시 {0} / 음성 {1}, 다음 대화부터 적용','Langue changée : affichage {0} / voix {1}, dès le prochain échange','Sprache gewechselt: Anzeige {0} / Stimme {1}, ab nächster Runde','Idioma cambiado: pantalla {0} / voz {1}, desde el próximo turno','Язык сменён: текст {0} / голос {1}, со следующего хода'],
'先填或选一个音色，再试听':['音色を入力か選択してから試聴','Fill in or pick a voice first, then audition','음색을 입력하거나 선택한 뒤 들어보세요','Entre ou choisis une voix, puis écoute','Stimme eintragen oder wählen, dann anhören','Introduce o elige una voz y luego escucha','Сначала введи или выбери голос, затем прослушай'],
'浏览器拦下了播放，再点一次试听':['ブラウザが再生をブロック、もう一度試聴をタップ','Browser blocked playback; tap audition again','브라우저가 재생을 막았어요, 다시 탭하세요','Le navigateur a bloqué la lecture, retouche Écouter','Browser hat die Wiedergabe blockiert, erneut Anhören tippen','El navegador bloqueó la reproducción, toca escuchar otra vez','Браузер заблокировал воспроизведение, нажми прослушать ещё раз'],
'试听失败：{0}':['試聴失敗：{0}','Audition failed: {0}','듣기 실패: {0}','Écoute échouée : {0}','Anhören fehlgeschlagen: {0}','Escucha falló: {0}','Прослушивание не удалось: {0}'],
'语音没播出来：{0}':['音声が再生されなかった：{0}','Voice did not play: {0}','음성이 재생되지 않았어요: {0}','La voix ne s’est pas jouée : {0}','Stimme wurde nicht abgespielt: {0}','La voz no se reprodujo: {0}','Голос не воспроизвёлся: {0}'],
'E 下车🚲 · B 按铃铛🔔':['E 降りる🚲 · B ベル🔔','E Get off 🚲 · B Bell 🔔','E 내리기🚲 · B 벨🔔','E Descendre 🚲 · B Timbre 🔔','E Absteigen 🚲 · B Klingel 🔔','E Bajar 🚲 · B Timbre 🔔','E Слезть 🚲 · B Звонок 🔔'],
'E 站起来':['E 立ち上がる','E Stand up','E 일어서기','E Se lever','E Aufstehen','E Levantarse','E Встать'],
'E 骑自行车🚲':['E 自転車に乗る🚲','E Ride the bike 🚲','E 자전거 타기🚲','E Monter à vélo 🚲','E Fahrrad fahren 🚲','E Montar en bici 🚲','E Сесть на велосипед 🚲'],
'E 和{0}说话':['E {0}と話す','E Talk to {0}','E {0}와 이야기하기','E Parler à {0}','E Mit {0} reden','E Hablar con {0}','E Говорить с {0}'],
'E 摸{0} · F 喂香肠🌭':['E {0}をなでる · F ソーセージ🌭','E Pet {0} · F Feed sausage 🌭','E {0} 쓰다듬기 · F 소시지 주기🌭','E Caresser {0} · F Saucisse 🌭','E {0} streicheln · F Wurst geben 🌭','E Acariciar a {0} · F Salchicha 🌭','E Гладить {0} · F Дать сосиску 🌭'],
'E 拾取地上的东西🔫':['E 地面の物を拾う🔫','E Pick up the thing on the ground 🔫','E 바닥의 물건 줍기🔫','E Ramasser l’objet au sol 🔫','E Ding am Boden aufheben 🔫','E Recoger lo del suelo 🔫','E Подобрать предмет с земли 🔫'],
'E 售货机买饮料🥤':['E 自販機で飲み物🥤','E Buy a drink 🥤','E 자판기에서 음료 사기🥤','E Acheter une boisson 🥤','E Getränk kaufen 🥤','E Comprar bebida 🥤','E Купить напиток 🥤'],
'E 坐在豆浆凳子上':['E 豆乳屋の椅子に座る','E Sit on the soy-milk stool','E 두유 가게 의자에 앉기','E S’asseoir sur le tabouret du lait de soja','E Auf den Sojamilch-Hocker setzen','E Sentarse en el taburete de leche de soja','E Сесть на табурет у соевого молока'],
'E 坐在长椅上':['E ベンチに座る','E Sit on the bench','E 벤치에 앉기','E S’asseoir sur le banc','E Auf die Bank setzen','E Sentarse en el banco','E Сесть на скамейку'],
'E 翻翻学习角的书📚':['E 学習コーナーの本をめくる📚','E Flip through study-corner books 📚','E 학습 코너 책 넘기기📚','E Feuilleter les livres du coin étude 📚','E Bücher in der Lernecke durchblättern 📚','E Hojear libros del rincón de estudio 📚','E Полистать книги в учебном уголке 📚'],
'E 摇一摇大樱花🌸':['E 大きな桜を揺らす🌸','E Shake the big cherry tree 🌸','E 큰 벚나무 흔들기🌸','E Secouer le grand cerisier 🌸','E Großen Kirschbaum schütteln 🌸','E Sacudir el gran cerezo 🌸','E Потрясти большую сакуру 🌸'],
'E 摇一摇树🌳':['E 木を揺らす🌳','E Shake the tree 🌳','E 나무 흔들기🌳','E Secouer l’arbre 🌳','E Baum schütteln 🌳','E Sacudir el árbol 🌳','E Потрясти дерево 🌳'],
'E 进{0}选礼物🎁':['E {0}でプレゼントを選ぶ🎁','E Enter {0} to pick a gift 🎁','E {0}에 들어가 선물 고르기🎁','E Entrer dans {0} pour choisir un cadeau 🎁','E In {0} ein Geschenk aussuchen 🎁','E Entrar en {0} a elegir un regalo 🎁','E Зайти в {0} выбрать подарок 🎁'],
'加 载 中 …':['読 み 込 み 中 …','L o a d i n g …','로 딩 중 …','C h a r g e m e n t …','L ä d t …','C a r g a n d o …','З а г р у з к а …'],
'正在加载街道与模型…':['通りとモデルを読み込み中…','Loading street and models…','거리와 모델을 불러오는 중…','Chargement de la rue et des modèles…','Straße und Modelle werden geladen…','Cargando la calle y los modelos…','Загрузка улицы и моделей…'],
'WASD / 方向键':['WASD / 方向キー','WASD / Arrow keys','WASD / 방향키','WASD / Flèches','WASD / Pfeiltasten','WASD / Flechas','WASD / Стрелки'],
'空格':['スペース','Space','스페이스','Espace','Leertaste','Espacio','Пробел'],
'学院路物语 3D 预览版':['学院路物語 3D プレビュー版','Xueyuan Road Story 3D Preview','학원로 이야기 3D 미리보기','Histoire de la rue Xueyuan Aperçu 3D','Geschichte der Xueyuan-Straße 3D-Vorschau','Historia de la calle Xueyuan Vista previa 3D','История улицы Сюэюань 3D предпросмотр'],
'一本新漫画':['新しい漫画','a new manga','새 만화','un nouveau manga','ein neuer Manga','un manga nuevo','новая манга'],
'一杯珍珠奶茶':['タピオカミルクティー','a bubble tea','버블티','un bubble tea','ein Bubble Tea','un té de burbujas','бабл-ти'],
'一个奶油面包':['クリームパン','a cream bun','크림빵','un pain à la crème','ein Cremebrötchen','un pan de crema','булочка с кремом'],
'一支可爱钢笔':['可愛い万年筆','a cute fountain pen','귀여운 만년필','un stylo plume mignon','ein niedlicher Füller','una pluma bonita','милая перьевая ручка'],
'一束小雏菊':['小さなデイジーの束','a bunch of daisies','작은 데이지 다발','un bouquet de pâquerettes','ein Strauß Gänseblümchen','un ramo de margaritas','букетик маргариток'],
'一盒巧克力':['チョコレート一箱','a box of chocolates','초콜릿 한 상자','une boîte de chocolats','eine Schachtel Pralinen','una caja de bombones','коробка шоколада'],
'一碗热汤面':['熱いスープ麺','a bowl of hot noodle soup','따뜻한 국수 한 그릇','un bol de nouilles chaudes','eine Schale heiße Nudelsuppe','un bol de fideos calientes','миска горячего супа с лапшой'],
'一副新眼镜框':['新しい眼鏡フレーム','new glasses frames','새 안경테','une nouvelle monture','eine neue Brillenfassung','una montura nueva','новая оправа'],
'一张拍立得':['ポラロイド写真','a polaroid photo','폴라로이드 사진','une photo polaroid','ein Polaroidfoto','una foto polaroid','полароидное фото'],
'一杯冰豆浆':['冷たい豆乳','an iced soy milk','차가운 두유','un lait de soja glacé','eine eisgekühlte Sojamilch','una leche de soja fría','холодное соевое молоко'],
'一包猫条':['猫おやつ','a pack of cat treats','고양이 간식','des friandises pour chat','eine Packung Katzenleckerli','premios para gato','пачка кошачьих лакомств'],
'一瓶冰可乐':['冷たいコーラ','an iced cola','차가운 콜라','un cola glacé','eine eisgekühlte Cola','una cola fría','холодная кола'],
};
Object.assign(S2T,{'恶':'惡','复':'複','锁':'鎖','满':'滿','围':'圍','买':'買','枪':'槍','捡':'撿','伤':'傷','吓':'嚇','举':'舉','脸':'臉','开':'開','摇':'搖','卖':'賣','机':'機','当':'當','饮':'飲','装':'裝','习':'習','摆':'擺','画':'畫','随':'隨','页':'頁','这':'這','儿':'兒','语':'語','换':'換','显':'顯','轮':'輪','试':'試','听':'聽','浏':'瀏','览':'覽','拦':'攔','败':'敗','蹭':'蹭','掌':'掌','叼':'叼','喷':'噴','围':'圍','殴':'毆','横':'橫','锁':'鎖','败':'敗','败':'敗','载':'載','模':'模','型':'型','键':'鍵','盘':'盤','单':'單','击':'擊','续':'續','离':'離','开':'開','馈':'饋','赠':'贈','礼':'禮','选':'選','进':'進','书':'書','店':'店','奶':'奶','茶':'茶','面':'面','包':'包','房':'房','文':'文','具':'具','花':'花','便':'便','利':'利','馆':'館','镜':'鏡','宠':'寵','条':'條','乐':'樂','热':'熱','汤':'湯','雏':'雛','菊':'菊','钢':'鋼','笔':'筆','珍':'珍','珠':'珠'});
Object.assign(DYN_I18N,{
'🔫 点右下开枪按钮开枪，拖屏瞄准':['🔫 右下の撃つボタンで発砲、ドラッグで照準','🔫 Tap the Fire button bottom-right, drag to aim','🔫 오른쪽 아래 발사 버튼을 탭하고 드래그로 조준','🔫 Touche Tirer en bas à droite, glisse pour viser','🔫 Feuern-Button unten rechts tippen, ziehen zum Zielen','🔫 Toca Disparar abajo a la derecha, arrastra para apuntar','🔫 Нажми «Огонь» справа внизу, веди для прицела'],
'开枪':['撃つ','Fire','발사','Tirer','Feuern','Disparar','Огонь'],
'人物':['キャラ','Characters','인물','Personnages','Figuren','Personajes','Персонажи'],
'动物':['動物','Animals','동물','Animaux','Tiere','Animales','Животные'],
'点互动键对话':['インタラクトボタンで会話','Tap Interact to talk','상호작용 버튼으로 대화','Touche Interagir pour parler','Interagieren tippen zum Reden','Toca Interactuar para hablar','Нажми действие, чтобы говорить'],
'按 E 对话':['Eで会話','Press E to talk','E로 대화','E pour parler','E zum Reden','E para hablar','E — говорить'],
'💀 被围殴打死了':['💀 囲まれて殴り殺された','💀 Beaten to death by the mob','💀 둘러싸여 맞아 죽었어요','💀 Battu à mort par la foule','💀 Von allen totgeprügelt','💀 Golpeado hasta morir entre todos','💀 Забит толпой до смерти'],
'罪恶值满 100，学院路全员 + 猫狗鸽子一起动手。':['罪悪値100、学院路全員＋猫・犬・鳩が一斉に。','Guilt hit 100; everyone on Xueyuan Road plus cats, dogs and pigeons joined in.','죄악 수치 100, 학원로 전원과 고양이·개·비둘기가 함께.','Culpabilité à 100 ; toute la rue Xueyuan plus chats, chiens et pigeons s’y sont mis.','Schuld 100; die ganze Xueyuan-Straße plus Katzen, Hunde und Tauben haben mitgemacht.','Culpa a 100; toda la calle Xueyuan más gatos, perros y palomas participaron.','Вина достигла 100; вся улица Сюэюань плюс кошки, собаки и голуби подключились.'],
'结算：好感度重置 · 罪恶值清零 · 对话记录清空':['清算：好感度リセット · 罪悪値ゼロ · 会話記録クリア','Settlement: affection reset · guilt cleared · dialogue log cleared','정산: 호감도 초기화 · 죄악 수치 0 · 대화 기록 삭제','Bilan : affection réinitialisée · culpabilité effacée · journal effacé','Abrechnung: Zuneigung zurückgesetzt · Schuld gelöscht · Dialogprotokoll gelöscht','Balance: afecto reiniciado · culpa borrada · registro borrado','Итог: симпатия сброшена · вина обнулена · журнал диалогов очищен'],
'下次骑车看路。':['次は自転車で前を見て。','Watch the road next time you ride.','다음엔 자전거 탈 때 앞을 봐요.','Regarde la route la prochaine fois à vélo.','Schau nächstes Mal beim Radfahren auf den Weg.','Mira el camino la próxima vez en bici.','В следующий раз смотри на дорогу на велосипеде.'],
'回 到 开 始':['最 初 に 戻 る','B a c k  t o  S t a r t','처 음 으 로','R e t o u r','Z u r ü c k','V o l v e r','В  н а ч а л о'],
'先不买了':['やめておく','Not buying','안 살래요','Finalement non','Doch nicht kaufen','Mejor no','Не буду покупать'],
'关上背包':['バッグを閉じる','Close bag','가방 닫기','Fermer le sac','Tasche schließen','Cerrar mochila','Закрыть рюкзак'],
'🎒 背包':['🎒 バッグ','🎒 Bag','🎒 가방','🎒 Sac','🎒 Tasche','🎒 Mochila','🎒 Рюкзак'],
'礼物 / 手枪 / 香肠 / 饮料都在这,点装备切换手持（数字键 1-5 / Q 也行）':['プレゼント/拳銃/ソーセージ/飲み物はここ、装備タップで持ち替え（数字キー1-5/Qも可）','Gifts, pistol, sausages and drinks are here; tap Equip to switch hands (keys 1-5 / Q work too)','선물/권총/소시지/음료가 여기 있어요, 장비를 탭해 손을 바꾸세요(숫자키 1-5/Q도 가능)','Cadeaux, pistolet, saucisses et boissons ici ; touche Équiper pour changer de main (touches 1-5 / Q aussi)','Geschenke, Pistole, Würste und Getränke hier; Ausrüsten tippen zum Wechseln (Tasten 1-5 / Q gehen auch)','Regalos, pistola, salchichas y bebidas aquí; toca Equipar para cambiar de mano (teclas 1-5 / Q también)','Подарки, пистолет, сосиски и напитки здесь; нажми экипировать, чтобы сменить руку (клавиши 1-5 / Q тоже)'],
'装备后左键开枪 · 聊天可举枪吓人':['装備後左クリックで発砲 · 会話中に銃で脅せる','Equip, then left-click to shoot · threaten while chatting','장비 후 좌클릭 발사 · 대화 중 총으로 위협 가능','Équipé : clic gauche pour tirer · menacer en discutant','Ausgerüstet: Linksklick schießt · beim Chatten drohen','Equipado: clic izquierdo para disparar · amenaza al chatear','Экипировано: левый клик стреляет · угрожать в разговоре'],
'装备后 F 喂猫/喂她':['装備後Fで猫/彼女にあげる','Equip, then F to feed the cat or her','장비 후 F로 고양이/그녀에게 주기','Équipé : F pour nourrir le chat ou elle','Ausgerüstet: F füttert Katze oder sie','Equipado: F para dar al gato o a ella','Экипировано: F — покормить кошку или её'],
'装备后 F 喝,回体力':['装備後Fで飲む、スタミナ回復','Equip, then F to drink and restore stamina','장비 후 F로 마시고 체력 회복','Équipé : F pour boire et restaurer l’endurance','Ausgerüstet: F trinken, Ausdauer zurück','Equipado: F para beber y recuperar resistencia','Экипировано: F — выпить и восстановить выносливость'],
'聊天时点「送礼物」选一件当面送':['会話中に「プレゼント」で選んで直接渡す','While chatting, tap “Gift” and pick one to give in person','대화 중 「선물」을 눌러 골라 직접 주기','En discutant, touche « Cadeau » et choisis-en un à offrir en personne','Beim Chatten „Geschenk“ tippen und eins persönlich übergeben','Al chatear, toca «Regalo» y elige uno para entregar en persona','В разговоре нажми «Подарок» и выбери вручить лично'],
'手持中':['手持ち中','In hand','손에 듦','En main','In der Hand','En mano','В руке'],
'装备':['装備','Equip','장비','Équiper','Ausrüsten','Equipar','Экипировать'],
'罪恶值':['罪悪値','Guilt','죄악 수치','Culpabilité','Schuld','Culpa','Вина'],
'旁白':['ナレーション','Narration','내레이션','Narration','Erzählung','Narración','Рассказчик'],
'系统':['システム','System','시스템','Système','System','Sistema','Система'],
'思考中':['考え中','Thinking','생각 중','Réflexion','Denkt nach','Pensando','Думает'],
'请求超时（45 秒没有响应）':['リクエスト時間切れ（45秒無応答）','Request timed out (no response for 45s)','요청 시간 초과(45초 무응답)','Délai dépassé (aucune réponse depuis 45 s)','Zeitüberschreitung (45 s keine Antwort)','Tiempo agotado (sin respuesta en 45 s)','Тайм-аут запроса (нет ответа 45 с)'],
'AI 请求失败：{0}。请检查左上角 AI 设置里的 Base / Key / 模型是否正确、网络是否通畅，然后重试。':['AIリクエスト失敗：{0}。左上のAI設定でBase/Key/モデルとネットワークを確認して再試行。','AI request failed: {0}. Check Base / Key / model in AI Settings (top-left) and your network, then retry.','AI 요청 실패: {0}. 왼쪽 위 AI 설정의 Base/Key/모델과 네트워크를 확인하고 다시 시도하세요.','Échec de la requête IA : {0}. Vérifie Base / Key / modèle dans les réglages IA (en haut à gauche) et le réseau, puis réessaie.','KI-Anfrage fehlgeschlagen: {0}. Base / Key / Modell in den KI-Einstellungen (oben links) und Netzwerk prüfen, dann erneut versuchen.','Fallo de la solicitud IA: {0}. Revisa Base / Key / modelo en Ajustes IA (arriba a la izquierda) y la red, y reintenta.','Запрос ИИ не удался: {0}. Проверь Base / Key / модель в настройках ИИ (слева вверху) и сеть, затем повтори.'],
'— 从 {0} 个模型里选一个 —':['— {0}個のモデルから選択 —','— Pick one of {0} models —','— 모델 {0}개 중 선택 —','— Choisis parmi {0} modèles —','— Eins von {0} Modellen wählen —','— Elige uno de {0} modelos —','— Выбери одну из {0} моделей —'],
'— 从 {0} 个语音模型里选一个 —':['— {0}個の音声モデルから選択 —','— Pick one of {0} voice models —','— 음성 모델 {0}개 중 선택 —','— Choisis parmi {0} modèles vocaux —','— Eins von {0} Stimmmodellen wählen —','— Elige uno de {0} modelos de voz —','— Выбери одну из {0} голосовых моделей —'],
'合成中…':['合成中…','Synthesizing…','합성 중…','Synthèse…','Synthese…','Sintetizando…','Синтез…'],
'还没有聊过天，走近她们说说话吧':['まだ話していない、近づいて話そう','No chats yet; walk up and talk with them','아직 대화가 없어요, 다가가서 이야기해요','Aucune discussion, approche-toi et parle-leur','Noch keine Gespräche, geh hin und rede mit ihnen','Aún no hay chats, acércate y habla con ellas','Разговоров ещё не было, подойди и поговори с ними'],
'全屏（此浏览器不支持）':['フルスクリーン（このブラウザ非対応）','Fullscreen (unsupported in this browser)','전체화면(이 브라우저 미지원)','Plein écran (non pris en charge)','Vollbild (in diesem Browser nicht unterstützt)','Pantalla completa (no compatible)','Полный экран (браузер не поддерживает)'],
'退出全屏':['フルスクリーン終了','Exit fullscreen','전체화면 종료','Quitter le plein écran','Vollbild verlassen','Salir de pantalla completa','Выйти из полного экрана'],
'进入全屏':['フルスクリーン','Enter fullscreen','전체화면','Plein écran','Vollbild','Pantalla completa','Полный экран'],
'🎁 送给{0}{1}，{2} 好感+{3}':['🎁 {0}に{1}を渡した、{2} 好感度+{3}','🎁 Gave {1} to {0}; {2} Affection +{3}','🎁 {0}에게 {1}을(를) 줬어요, {2} 호감도 +{3}','🎁 {1} offert à {0} ; {2} Affection +{3}','🎁 {1} an {0} übergeben; {2} Zuneigung +{3}','🎁 Entregaste {1} a {0}; {2} Afecto +{3}','🎁 Вручил(а) {1} для {0}; {2} Симпатия +{3}'],
'看起来很喜欢,笑得很开心':['とても気に入って嬉しそうに笑っている','She seems to love it, smiling happily','아주 좋아하며 활짝 웃어요','Elle semble adorer, grand sourire','Sie scheint es zu lieben und lächelt glücklich','Parece encantarle, sonríe feliz','Ей явно очень нравится, счастливо улыбается'],
'礼貌地收下了,好像不太合口味…':['礼儀正しく受け取った、好みじゃないみたい…','She accepts politely; maybe not her taste…','정중히 받았지만 취향은 아닌 듯…','Elle accepte poliment, pas trop son goût…','Sie nimmt es höflich, wohl nicht ihr Geschmack…','Lo acepta con cortesía, quizá no es su gusto…','Вежливо приняла, похоже, не её вкус…'],
'开心地收下了':['嬉しそうに受け取った','She accepts happily','기쁘게 받았어요','Elle accepte avec joie','Sie nimmt es freudig an','Lo acepta feliz','Радостно приняла'],
});
const _dynPatterns=Object.keys(DYN_I18N).filter(k=>k.includes('{')).map(k=>({
re:new RegExp('^'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\\\{(\d+)\\\}/g,'(.+?)')+'$'),tpl:k}));
function dynT(msg){
const lang=langOf(prefs.textLang); if (lang==='zh') return msg;
if (lang==='zh-Hant') return s2t(msg);
const idx={ja:0,en:1,ko:2,fr:3,de:4,es:5,ru:6}[lang]; if (idx===undefined) return msg;
if (DYN_I18N[msg]) return DYN_I18N[msg][idx];
for (const p of _dynPatterns){ const m=msg.match(p.re); if (!m) continue;
return DYN_I18N[p.tpl][idx].replace(/\{(\d+)\}/g,(_,n)=>{
const cap=m[+n+1]||''; return DYN_I18N[cap]?DYN_I18N[cap][idx]:cap; }); }
return msg;
}

const _uiOrig=new WeakMap();
function applyUILang(){
const lang=langOf(prefs.textLang);
document.documentElement.lang={zh:'zh-CN','zh-Hant':'zh-Hant',ja:'ja',en:'en',ko:'ko',fr:'fr',de:'de',es:'es',ru:'ru'}[lang];
const skip=new Set(['dlgText','dlgName','logList','profileBody','affRows','options','toast','voicePickList']);
const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
const nodes=[]; while (walker.nextNode()) nodes.push(walker.currentNode);
for (const n of nodes){
let el=n.parentElement, bad=false;
while (el && el!==document.body){
if (skip.has(el.id)||el.id==='cfgTextLang'||el.id==='cfgVoiceLang'||el.classList.contains('voicePickList')||el.tagName==='SCRIPT'||el.tagName==='STYLE'){ bad=true; break; }
el=el.parentElement;
}
if (bad) continue;
if (!_uiOrig.has(n)) _uiOrig.set(n,n.nodeValue);
const orig=_uiOrig.get(n), key=orig.trim();
if (!key) continue;
const tr=t(key);
n.nodeValue=orig.replace(key,tr);
}
document.querySelectorAll('input[placeholder]').forEach(inp=>{
if (!inp.dataset.phOrig) inp.dataset.phOrig=inp.placeholder;
const orig=inp.dataset.phOrig;
inp.placeholder=lang==='zh'?orig:lang==='zh-Hant'?s2t(orig)
:(UI_PH2[lang]&&UI_PH2[lang][orig])?UI_PH2[lang][orig]
:(UI_PLACEHOLDERS[orig]?UI_PLACEHOLDERS[orig][{ja:0,en:1,ko:2}[lang]]||UI_PLACEHOLDERS[orig][1]:orig);
});
// 开始/全屏按钮文案是加载后动态改的,不走静态文本节点,切语言时单独同步
const _bs=document.getElementById('btnStart');
if (_bs && !_bs.disabled) _bs.textContent=t('开 始 漫 步');
const _bf=document.getElementById('btnStartFullscreen');
if (_bf) _bf.textContent=(document.fullscreenElement||document.webkitFullscreenElement)?dynT('退出全屏'):t('⛶ 全屏游玩');
}
applyUILang();
/* 语言校验：按文字系统粗判一句话到底是哪种语言（假名=日语/谚文=韩语/拉丁字母占优=英语/汉字=中文）。
   游戏中途切语言时历史台词是旧语言，模型容易被带偏继续旧语言、或把 text/tts 两字段写反，
   靠这里校验发现并自动纠正一轮；语音合成前也用它核对，宁可不出声也不拿外语腔硬读中文（诡异音源头）。 */
function scriptCounts(s){ const t=String(s||'');
return { kana:(t.match(/[ぁ-んァ-ヶ]/g)||[]).length, hangul:(t.match(/[가-힣]/g)||[]).length,
han:(t.match(/[一-鿿]/g)||[]).length, latin:(t.match(/[A-Za-zÀ-ÿ]/g)||[]).length,
cyrillic:(t.match(/[Ѐ-ӿ]/g)||[]).length }; }
function detectLang(s){ const c=scriptCounts(s);
if (c.kana>0) return 'ja';
if (c.hangul>0) return 'ko';
if (c.cyrillic>0) return 'ru';
if (c.latin>=3 && c.latin>=c.han) return 'en';
if (c.han>0) return 'zh';
return null; }
function langMatches(s,lang){ const c=scriptCounts(s), total=c.kana+c.hangul+c.han+c.latin+c.cyrillic;
if (total<3) return true; // 太短（嗯/OK/名字）判不准，放行
if (lang==='ja') return c.kana>0 && c.hangul===0; // 自然日语必带假名；纯汉字多半是没切过来的中文
if (lang==='ko') return c.hangul>0 && c.kana===0;
if (lang==='ru') return c.cyrillic>0 && c.kana===0 && c.hangul===0;
// 英/法/德/西同为拉丁字母，粗判只认文字系统（具体语言靠提示词指令）
if (['en','fr','de','es'].includes(lang))
return c.latin>=3 && c.latin>=c.han && c.kana===0 && c.hangul===0 && c.cyrillic===0;
return c.han>0 && c.kana===0 && c.hangul===0 && c.latin<=c.han*2+4; } // zh/zh-Hant：容忍 AI/OK 等少量英文
const FALLBACK_OPTIONS={zh:['嗯，然后呢？','哈哈，真的假的','我先走啦，改天聊'],
ja:['うん、それで？','はは、本当？','そろそろ行くね、また今度'],
en:['Mm-hm, and then?','Haha, really?','I should go, talk later'],
ko:['응, 그래서?','하하, 진짜?','나 먼저 갈게, 다음에 얘기하자'],
'zh-Hant':['嗯，然後呢？','哈哈，真的假的','我先走啦，改天聊'],
fr:['Mmh, et ensuite ?','Haha, vraiment ?','Je dois y aller, à plus tard'],
de:['Mhm, und dann?','Haha, wirklich?','Ich muss los, bis später'],
es:['Ajá, ¿y luego?','Jaja, ¿en serio?','Me tengo que ir, hablamos luego'],
ru:['Угу, и что дальше?','Ха-ха, правда?','Мне пора, поговорим позже']};
function langDirective(){ reloadPrefs();
const t=langOf(prefs.textLang), v=langOf(prefs.voiceLang), need=v!==t;
return `【语言设置·最高优先级，覆盖对话历史】玩家刚把语言改成：显示语言=${LANGS[t].name}，语音语言=${LANGS[v].name}，从这一轮起立刻生效。对话历史里旧语言的台词只是旧设置下的记录，绝对不要被它带偏、不要模仿它的语言。`
+`\n- lines 的 text、旁白、options 只能用${LANGS[t].name}写，一个字都不许用其他语言（人名除外）。`
+(need?`\n- 每句角色台词必须带 "tts" 字段，只能用${LANGS[v].name}写，是 text 那句的自然${LANGS[v].name}版；text 是${LANGS[t].name}、tts 是${LANGS[v].name}，两个字段千万别写反。旁白可不带 tts。`
:`\n- 不要带 tts 字段，text 本身就是${LANGS[t].name}，语音会直接读 text。`); }
function savePrefs(){ try{ localStorage.setItem('xyl3d_prefs',JSON.stringify(prefs)); }catch(e){} }
// 不在 pagehide 落盘：内存 prefs 可能比刚写入的保存值旧，刷新时反冲掉设置（语音重置元凶之一）
// 对话朗读/请求前现读最新保存的语音配置，设置改完立即生效，不吃旧缓存
function reloadPrefs(){ try{ const saved=JSON.parse(localStorage.getItem('xyl3d_prefs')||'null');
if (saved){ Object.assign(prefs,saved); prefs.voices=Object.assign({znyx:'',cyjg:'',ljy:'',ctrx:'',zjm:''},saved.voices||{});
if (!prefs.joyUserSet) prefs.joyOn=matchMedia('(pointer:coarse)').matches; } }catch(e){} }
// 把设置表单里的语音字段同步进 prefs 并保存（改动即生效，不用等点保存）
let settingsFormReady=false; // openSettings 填完表单才置 true；没打开过设置时浏览器自动填充触发的 input 不能拿 HTML 默认值冲掉已保存的语音设置
function syncVoicePrefsFromForm(){
if (!settingsFormReady) return;
const g=id=>document.getElementById(id);
if (!g('cfgVoiceLang')) return;
const oldTextLang=langOf(prefs.textLang), oldVoiceLang=langOf(prefs.voiceLang);
prefs.voiceOn=g('cfgVoiceOn').value==='on';
prefs.ttsProvider=g('cfgTtsProvider').value;
prefs.voiceLang=langOf(g('cfgVoiceLang').value);
if (g('cfgTextLang')) prefs.textLang=langOf(g('cfgTextLang').value);
prefs.ttsBase=g('cfgTtsBase').value.trim()||'https://dashscope.aliyuncs.com';
prefs.ttsKey=cleanApiKey(g('cfgTtsKey').value);
prefs.ttsModel=g('cfgTtsModel').value.trim()||(prefs.ttsProvider==='openai'?'tts-1':'cosyvoice-v3.5-flash');
prefs.voices={ znyx:g('cfgVoiceZnyx').value.trim(), cyjg:g('cfgVoiceCyjg').value.trim(), ljy:g('cfgVoiceLjy').value.trim(), ctrx:g('cfgVoiceCtrx').value.trim(), zjm:(g('cfgVoiceZjm')||{value:''}).value.trim() };
voiceWarned={}; savePrefs(); applyUILang();
if (langOf(prefs.textLang)!==oldTextLang || langOf(prefs.voiceLang)!==oldVoiceLang)
toast('语言已切换：显示 '+LANGS[langOf(prefs.textLang)].name+' / 语音 '+LANGS[langOf(prefs.voiceLang)].name+'，下一轮对话生效');
}
// 自动存档恢复：对话上下文 / 剧情记录 / 位置视角
try{ const h=lsObj('xyl3d_hist');
for (const k in histories) if (Array.isArray(h[k])) histories[k]=h[k].filter(m=>m&&typeof m==='object'&&typeof m.content==='string').slice(-30); }catch(e){}
let logEntries=(()=>{const v=lsJSON('xyl3d_log',[]);return Array.isArray(v)?v.filter(r=>r&&typeof r==='object'&&typeof r.text==='string').slice(-300):[];})();
const savedPos=(()=>{ const p=lsObj('xyl3d_pos'); return [p.x,p.z,p.yaw,p.pitch].every(Number.isFinite)?{x:p.x,z:p.z,yaw:p.yaw,pitch:Math.max(-1.5,Math.min(1.5,p.pitch))}:null; })();
function saveState(){
if (resetting) return;
lsSet('xyl3d_hist',JSON.stringify(histories));
lsSet('xyl3d_log',JSON.stringify(logEntries.slice(-300)));
if (typeof player!=='undefined'&&[player.pos.x,player.pos.z,player.yaw,player.pitch].every(Number.isFinite))
lsSet('xyl3d_pos',JSON.stringify({x:player.pos.x,z:player.pos.z,yaw:player.yaw,pitch:player.pitch}));
}
function pushLog(who,text){
logEntries.push({who,text,t:Date.now()});
if (logEntries.length>300) logEntries=logEntries.slice(-300);
}
let started = false, talkingTo = null, busy = false;

/* ================= 场景 ================= */
const IS_TOUCH = matchMedia('(pointer:coarse)').matches;
const renderer = new THREE.WebGLRenderer({antialias:!IS_TOUCH,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, IS_TOUCH?1.5:1.75)); // 动态分辨率上限,最低1.0保清晰(见tick)
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; // 阴影隔帧更新,省一半阴影渲染
renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.14; // 原神风:明亮清透不灰
if('outputColorSpace' in renderer) renderer.outputColorSpace=THREE.SRGBColorSpace;
document.getElementById('scene').appendChild(renderer.domElement);
Object.defineProperty(window,'__perf',{configurable:true,get(){const r=renderer.info.render,m=renderer.info.memory;let pointLights=0;scene.traverse(n=>{if(n.isPointLight)pointLights++;});return{calls:r.calls,triangles:r.triangles,geometries:m.geometries,textures:m.textures,programs:renderer.info.programs?.length,dpr:renderer.getPixelRatio(),pointLights,shadowUpdates:window.__shadowUpdates||0,loadQueue:window.__loadQueue||null};}});

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc791bd, 34, 125);
const camera = new THREE.PerspectiveCamera(66, innerWidth/innerHeight, 0.1, 300);
// ===== 二次元动漫渲染(GPT第9批):三档赛璐璐分段光照+人物rim/假描边+饱和,零后期 =====
const animePatched=new WeakSet();
const charFillUniform={value:0.22}; // 人物补光迁入shader(GPT优化1):不再每人一盏PointLight,applyModelBright按时段写
function patchAnimeMaterial(m,character=false){
 if(!m||!m.isMeshStandardMaterial||animePatched.has(m)) return;
 if(m.transparent&&m.opacity<0.95) return;
 const chunk=THREE.ShaderChunk.lights_physical_pars_fragment;
 const target=/vec3\s+irradiance\s*=\s*dotNL\s*\*\s*directLight\.color\s*;/;
 if(!chunk||!target.test(chunk)) return;
 animePatched.add(m);
 const oldCompile=m.onBeforeCompile, oldKey=m.customProgramCacheKey();
 m.onBeforeCompile=function(shader,renderer){
  oldCompile.call(this,shader,renderer);
  if(character) shader.uniforms.uCharFill=charFillUniform;
  const animeChunk=chunk.replace(target,`
   float animeBand=0.30+0.34*smoothstep(0.16,0.30,dotNL)+0.36*smoothstep(0.55,0.72,dotNL); // 原神柔和色阶:暗部抬亮不死黑
   animeBand*=smoothstep(0.0,0.10,dotNL);
   float animeNL=mix(dotNL,animeBand,${character?'0.94':'0.80'});
   vec3 irradiance=animeNL*directLight.color;`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',animeChunk);
  if(character) shader.fragmentShader='uniform float uCharFill;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
   ${character?`float animeFace=max(dot(normalize(normal),normalize(vViewPosition)),0.0);
   outgoingLight*=1.0+uCharFill*(0.35+0.65*animeFace); // 正面补光(原贴身PointLight效果),只算人物材质
   outgoingLight+=vec3(1.0,0.89,0.92)*uCharFill*0.05*animeFace;
   float animeNV=animeFace;
   float animeRim=1.0-smoothstep(0.12,0.38,animeNV);
   float animeEdge=1.0-smoothstep(0.035,0.14,animeNV);
   outgoingLight+=vec3(0.16,0.12,0.20)*animeRim*(1.0-animeEdge); // 轮廓光更明显
   outgoingLight*=1.0-animeEdge*0.45; // 描边加深`:''}
   float animeLum=dot(outgoingLight,vec3(0.2126,0.7152,0.0722));
   outgoingLight=max(mix(vec3(animeLum),outgoingLight,${character?'1.14':'1.24'}),vec3(0.0)); // 饱和清新
   outgoingLight+=vec3(0.030,0.042,0.062)*max(0.0,1.0-animeLum*1.6); // 暗部补天光蓝,清透不闷
   #include <opaque_fragment>`);
 };
 m.customProgramCacheKey=()=>oldKey+(character?'|anime-char-v3':'|anime-env-v2');
 m.needsUpdate=true;
}
function applyAnimeWorld(root){
 root.traverse(n=>{ if(!n.isMesh||n.isSkinnedMesh) return;
  const mats=Array.isArray(n.material)?n.material:[n.material];
  for(const m of mats){ if(!m||!m.isMeshStandardMaterial||m.transparent||m.emissiveMap) continue;
   if(m.emissive&&m.emissive.getHex()!==0) continue;
   if((m.metalness??0)<0.35){ m.roughness=Math.max(m.roughness??1,0.90); m.metalness=0; }
   patchAnimeMaterial(m,false); } });
}
// 异步模型陆续加载:前20秒每2秒扫一遍补上,之后停
let _animeSweeps=0; const _animeTimer=setInterval(()=>{ applyAnimeWorld(scene); if(++_animeSweeps>=10) clearInterval(_animeTimer); },2000);


// 天空（渐变穹顶，颜色随昼夜切换，见 applyEnv）
let skyMat, sunDisc, sunGlow, moonDisc, moonGlow;
{
skyMat = new THREE.ShaderMaterial({
side: THREE.BackSide, depthWrite:false, fog:false,
uniforms:{ uTop:{value:new THREE.Color(0.16,0.14,0.38)},
uMid:{value:new THREE.Color(0.55,0.32,0.55)}, uLow:{value:new THREE.Color(1.0,0.55,0.35)} },
vertexShader:'varying vec3 vP; void main(){ vP=position; vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0); gl_Position=clip.xyww; }',
fragmentShader:`varying vec3 vP; uniform vec3 uTop,uMid,uLow;
void main(){
float h = normalize(vP).y;
vec3 c = h>0.25? mix(uMid,uTop,smoothstep(0.25,0.75,h)): mix(uLow,uMid,smoothstep(-0.05,0.25,h));
c+=vec3(0.13,0.07,0.02)*pow(max(0.0,1.0-abs(h-0.03)*4.5),2.0); // 地平线雾光
c=mix(c,vec3(dot(c,vec3(0.333))),0.0)+c*0.06; // 整体提亮清透
gl_FragColor=vec4(c,1.0);
}`
});
const skyDome=new THREE.Mesh(new THREE.SphereGeometry(220,32,20),skyMat); skyDome.frustumCulled=false; skyDome.renderOrder=-100; scene.add(skyDome);
// 太阳/月亮贴图:日轮(白黄芯+橙边+柔光冕+淡光芒)/月牙(带陨石坑,挖出弯月)/各自光晕,随昼夜流逝走弧线(applyEnv)
const sunTex=canvasTex(256,256,(g)=>{
let gr=g.createRadialGradient(128,128,10,128,128,126);
gr.addColorStop(0,'rgba(255,246,214,1)'); gr.addColorStop(.34,'rgba(255,224,150,1)');
gr.addColorStop(.46,'rgba(255,186,92,.98)'); gr.addColorStop(.54,'rgba(255,150,70,.55)');
gr.addColorStop(.72,'rgba(255,130,70,.16)'); gr.addColorStop(1,'rgba(255,120,60,0)');
g.fillStyle=gr; g.fillRect(0,0,256,256);
g.save(); g.translate(128,128); // 淡光芒
for(let i=0;i<12;i++){ g.rotate(Math.PI/6); const lg=g.createLinearGradient(58,0,124,0);
lg.addColorStop(0,'rgba(255,210,130,.34)'); lg.addColorStop(1,'rgba(255,170,90,0)');
g.fillStyle=lg; g.beginPath(); g.moveTo(58,-5); g.lineTo(124,0); g.lineTo(58,5); g.closePath(); g.fill(); }
g.restore();
gr=g.createRadialGradient(112,112,4,128,128,62); // 日轮本体:亮芯偏左上,边缘橙
gr.addColorStop(0,'rgba(255,252,236,1)'); gr.addColorStop(.62,'rgba(255,236,178,1)');
gr.addColorStop(.9,'rgba(255,205,120,1)'); gr.addColorStop(1,'rgba(255,178,92,.92)');
g.fillStyle=gr; g.beginPath(); g.arc(128,128,60,0,7); g.fill(); });
const moonTex=canvasTex(256,256,(g)=>{
let gr=g.createRadialGradient(128,128,20,128,128,126); // 月晕
gr.addColorStop(0,'rgba(214,226,255,.34)'); gr.addColorStop(.55,'rgba(170,190,255,.13)');
gr.addColorStop(1,'rgba(150,175,255,0)'); g.fillStyle=gr; g.fillRect(0,0,256,256);
gr=g.createRadialGradient(104,104,6,128,128,66); // 月面:冷白带蓝灰
gr.addColorStop(0,'rgba(252,253,255,1)'); gr.addColorStop(.7,'rgba(232,238,252,1)');
gr.addColorStop(1,'rgba(196,208,236,1)');
g.fillStyle=gr; g.beginPath(); g.arc(128,128,64,0,7); g.fill();
g.fillStyle='rgba(168,182,214,.5)'; // 陨石坑
for(const [x,y,r] of [[104,96,11],[88,132,8],[116,152,13],[96,168,6],[128,112,7],[82,108,5]]){
g.beginPath(); g.arc(x,y,r,0,7); g.fill();
g.fillStyle='rgba(140,158,196,.45)'; g.beginPath(); g.arc(x+r*.25,y+r*.25,r*.62,0,7); g.fill();
g.fillStyle='rgba(168,182,214,.5)'; }
g.globalCompositeOperation='destination-out'; // 挖掉右上成月牙(只挖月面,不挖月晕:先挖再补晕)
g.beginPath(); g.arc(166,104,58,0,7); g.fill();
g.globalCompositeOperation='source-over';
gr=g.createRadialGradient(104,128,30,104,128,118);
gr.addColorStop(0,'rgba(220,232,255,.20)'); gr.addColorStop(1,'rgba(170,195,255,0)');
g.fillStyle=gr; g.fillRect(0,0,256,256); });
const glowTexSoft=canvasTex(128,128,(g)=>{
const gr=g.createRadialGradient(64,64,2,64,64,62);
gr.addColorStop(0,'rgba(255,255,255,.9)'); gr.addColorStop(.4,'rgba(255,255,255,.32)');
gr.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle=gr; g.fillRect(0,0,128,128); });
function skySprite(tex,size,color,opacity){
const m=new THREE.Mesh(new THREE.PlaneGeometry(size,size),
new THREE.MeshBasicMaterial({map:tex,color,fog:false,transparent:true,opacity,depthWrite:false}));
m.renderOrder=-1; scene.add(m); return m; }
sunGlow=skySprite(glowTexSoft,86,0xff9a5c,.4);
sunDisc=skySprite(sunTex,38,0xffffff,.98);
moonGlow=skySprite(glowTexSoft,44,0xaec6ff,0);
moonDisc=skySprite(moonTex,24,0xffffff,0);
sunDisc.position.set(-38,13,-150); moonDisc.position.set(62,6,-145);
}
const hemiLight = new THREE.HemisphereLight(0xdcc2ff, 0x6a4a5e, 1.45);
scene.add(hemiLight);
const sunLight = new THREE.DirectionalLight(0xffc08a, 2.1);
sunLight.position.set(-25,26,-40); sunLight.castShadow = true;
// 阴影贴图：桌面 2048 / 手机 1024（画质档在 applyQuality 里再调）；相机收紧并跟随玩家（见 tick），
// 范围小了每像素覆盖的地面才细，影子边缘不锯齿。黄昏太阳低=长影，白天高=短影，夜晚月光影。
sunLight.shadow.mapSize.set(IS_TOUCH?1024:1536, IS_TOUCH?1024:1536);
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
t.anisotropy=renderer.capabilities.getMaxAnisotropy(); t.colorSpace=THREE.SRGBColorSpace; // 各向异性拉满,地面斜看不糊
return t;
}
{
const roadTex = canvasTex(256,256,(g,w,h)=>{
g.fillStyle='#575263'; g.fillRect(0,0,w,h);
for(let i=0;i<2600;i++){ g.fillStyle=`rgba(${140+Math.random()*60},${135+Math.random()*50},${160+Math.random()*50},${Math.random()*.14})`;
g.fillRect(Math.random()*w,Math.random()*h,2,2);}
g.fillStyle='rgba(255,220,130,.85)'; g.fillRect(w/2-3,18,6,96); // 中央虚线
},1,31);
const outerTex = canvasTex(512,512,(g,w,h)=>{ // 外围地面: muted 草地/铺装噪点,不再一片纯色虚空
g.fillStyle='#5d5a66'; g.fillRect(0,0,w,h);
for(let i=0;i<90;i++){ const x=Math.random()*w,y=Math.random()*h,r=24+Math.random()*80;
const gr=g.createRadialGradient(x,y,2,x,y,r);
const green=Math.random()<0.55;
gr.addColorStop(0,green?'rgba(74,96,66,.55)':'rgba(112,98,112,.5)'); gr.addColorStop(1,'rgba(0,0,0,0)');
g.fillStyle=gr; g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill(); }
for(let i=0;i<9000;i++){ g.fillStyle=`rgba(${40+Math.random()*90},${55+Math.random()*80},${45+Math.random()*70},${Math.random()*.22})`;
g.fillRect(Math.random()*w,Math.random()*h,2.5,2.5); }
g.strokeStyle='rgba(40,36,52,.28)'; g.lineWidth=2;
for(let i=0;i<=4;i++){ g.beginPath();g.moveTo(i*128,0);g.lineTo(i*128,h);g.stroke();
g.beginPath();g.moveTo(0,i*128);g.lineTo(w,i*128);g.stroke(); }
},56,56);
const baseGround = new THREE.Mesh(new THREE.CircleGeometry(195,72),
new THREE.MeshStandardMaterial({map:outerTex, roughness:1}));
baseGround.rotation.x=-Math.PI/2; baseGround.position.y=-0.03; baseGround.receiveShadow=true; scene.add(baseGround);
const road = new THREE.Mesh(new THREE.PlaneGeometry(8.8,108),
new THREE.MeshStandardMaterial({map:roadTex, roughness:.95}));
road.rotation.x=-Math.PI/2; road.receiveShadow=true; scene.add(road);

const walkTex = canvasTex(256,256,(g,w,h)=>{
g.fillStyle='#ab9fb4'; g.fillRect(0,0,w,h);
g.strokeStyle='rgba(60,50,75,.55)'; g.lineWidth=3;
for(let i=0;i<=4;i++){ g.beginPath();g.moveTo(i*64,0);g.lineTo(i*64,h);g.stroke();
g.beginPath();g.moveTo(0,i*64);g.lineTo(w,i*64);g.stroke();}
for(let i=0;i<1500;i++){ g.fillStyle=`rgba(50,42,66,${Math.random()*.16})`;
g.fillRect(Math.random()*w,Math.random()*h,2,2);}
},1.9,53);
for (const s of [-1,1]){
const walk = new THREE.Mesh(new THREE.BoxGeometry(4.0,0.14,108),
new THREE.MeshStandardMaterial({map:walkTex, roughness:.95}));
walk.position.set(s*6.4,0.07,0); walk.receiveShadow=true; scene.add(walk);
// 路缘石黄黑条
const curbTex = canvasTex(128,16,(g,w,h)=>{ for(let i=0;i<8;i++){ g.fillStyle=i%2?'#2c2c34':'#e8b93c'; g.fillRect(i*16,0,16,h);}},48,1);
const curb = new THREE.Mesh(new THREE.BoxGeometry(0.24,0.15,108),
new THREE.MeshStandardMaterial({map:curbTex}));
curb.position.set(s*4.45,0.075,0); curb.receiveShadow=true; scene.add(curb);
}
// 斑马线
const zebra = new THREE.Group();
for(let i=0;i<7;i++){
const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.8,3.1),
new THREE.MeshStandardMaterial({color:0xf2ead8, roughness:.9}));
stripe.rotation.x=-Math.PI/2; stripe.position.set(-3.85+i*1.28,0.012,5.2);
stripe.receiveShadow=true; zebra.add(stripe);
}
scene.add(zebra);
}

/* ---- 建筑 ---- */
const COLLIDERS=[]; // {minX,maxX,minZ,maxZ} 碰撞按模型包围盒1:1贴合(只取2m以下顶点=地面占地,雨棚招牌不挡人行道)
const shopSpots=[]; // {name,x,z} 供进店互动
// 街道建筑:旧低模楼全删,只留真模型连排+远景。店铺与洋楼(米白)/居民楼(公寓)轮换,
// 既有特殊店位不动,空缺按段宽选最接近的模型补齐(沿街向微拉伸),无缝衔接不留空不重叠
const BLD={stationery:{h:9,w:4.99,shop:'文具店'},cream:{h:9.5,w:7.05},bookstore:{h:9,w:7.25,shop:'学院路书店'},
petshop:{h:8.5,w:6.92,shop:'宠物店'},apartment:{h:12.5,w:5.48},guardhouse:{h:4.6,w:5.22},
shop:{h:8.5,w:7.23,shop:'商店'},soyhouse:{h:7.5,w:6.16,shop:'常家豆浆铺'}};
const BLD_SPECIALS={ '-1':[['bookstore',-36],['cream',-26],['apartment',-14],['stationery',6],['petshop',31]],
'1':[['stationery',-30],['shop',-17],['soyhouse',0.5],['cream',14],['apartment',25]] }; // 门卫室不在街排,移南端校门口成组
const BUILDING_ROW=[];
for (const side of [-1,1]){
const items=BLD_SPECIALS[String(side)].map(([k,z])=>({k,side,z,w:BLD[k].w}));
let cursor=-48; // 两排都从南端校门起连排
const row=[];
const fillGap=(from,to,nextK)=>{
const gap=to-from; if(gap<0.05) return;
const n=Math.max(1,Math.round(gap/6.8)), seg=gap/n;
for(let i=0;i<n;i++){
const cand=['cream','apartment','shop','stationery','bookstore','petshop']
.filter(k=>k!==nextK&&(!row.length||row[row.length-1].k!==k))
.sort((a,b)=>Math.abs(BLD[a].w-seg)-Math.abs(BLD[b].w-seg));
row.push({k:cand[0],side,z:from+seg*(i+0.5),w:seg});
}};
for (const it of items){
const start=it.z-it.w/2, gap=start-cursor;
if (gap>=3.6) fillGap(cursor,start,it.k);
else if (gap>0.05&&row.length){ // 小空缺:相邻两栋各向中间扩半个空缺(中心微移+沿街拉伸),外侧边不动
const prev=row[row.length-1]; prev.z+=gap/4; prev.w+=gap/2; it.z-=gap/4; it.w+=gap/2; }
row.push(it); cursor=it.z+it.w/2;
}
fillGap(cursor,34,null); // 北端接到广场开口
BUILDING_ROW.push(...row);
}
for (const b of BUILDING_ROW) if (BLD[b.k].shop) shopSpots.push({name:BLD[b.k].shop,x:b.side*7.55,z:b.z});
window.__buildingRow=BUILDING_ROW;
// 建筑缝隙:只补背景墙(缝里看是邻楼墙面,不露远景),不加绿植柱/招牌/花坛。
{
const backTex=buildingTexture('#6a5578',.34); backTex.repeat.set(16,1);
for (const side of [-1,1]){
const wall=new THREE.Mesh(new THREE.BoxGeometry(0.6,14,86),
new THREE.MeshBasicMaterial({map:backTex,color:0xb8a8c8}));
wall.position.set(side*13.6,7-1.5,-7); scene.add(wall); // z-50..36,底埋地下
}
}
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
// 远景楼群:两圈错落、立面朝街区中心(不再盒子乱朝向看着歪)、底座埋进地面+裙楼台基,
// 前面一圈绿化树篱+地面雾带遮住楼脚,不悬空不露虚空。固定种子,每次刷新排布一致。
let _seed=20261213; const srand=()=>{ _seed=(_seed*1664525+1013904223)>>>0; return _seed/4294967296; };
const skylineTexes=[buildingTexture('#5d4a78',.5),buildingTexture('#65527e',.42),buildingTexture('#54456e',.58)];
const skylineSideTexes=[buildingTexture('#4a3c60',.3),buildingTexture('#51426a',.26),buildingTexture('#423457',.34)];
const skylineRoofTex=canvasTex(128,128,(g,w,h)=>{ g.fillStyle='#3d3549'; g.fillRect(0,0,w,h);
for(let i=0;i<500;i++){ g.fillStyle=`rgba(255,255,255,${Math.random()*.06})`; g.fillRect(Math.random()*w,Math.random()*h,3,3);}
g.strokeStyle='rgba(0,0,0,.4)'; g.lineWidth=6; g.strokeRect(3,3,w-6,h-6);});
const skylineBaseMat=new THREE.MeshStandardMaterial({color:0x4c4258,roughness:1});
const skylineRoofMat=new THREE.MeshStandardMaterial({map:skylineRoofTex,roughness:1});
const skylineMats=skylineTexes.map((tex,i)=>{
const front=new THREE.MeshStandardMaterial({map:tex,emissive:0xffffff,emissiveMap:tex,emissiveIntensity:.5,roughness:.95});
const side=new THREE.MeshStandardMaterial({map:skylineSideTexes[i],emissive:0xffffff,emissiveMap:skylineSideTexes[i],emissiveIntensity:.42,roughness:.95});
return [side,side,skylineRoofMat,skylineBaseMat,side,front];});
{ const roadMat=new THREE.MeshStandardMaterial({color:0x4b4656,roughness:1});
const ring=new THREE.Mesh(new THREE.RingGeometry(61,69,72),roadMat);
ring.rotation.x=-Math.PI/2; ring.position.y=0.012; ring.receiveShadow=true; scene.add(ring);
for(let i=0;i<10;i++){ const a=i/10*Math.PI*2+0.31;
const rd=new THREE.Mesh(new THREE.PlaneGeometry(6.5,74),roadMat);
rd.rotation.x=-Math.PI/2; rd.rotation.z=-a;
rd.position.set(Math.sin(a)*56,0.011,Math.cos(a)*56); rd.receiveShadow=true; scene.add(rd);}}
let skylineCount=0;
for (const ring of [{n:30,r0:76,r1:90,h0:15,h1:34},{n:24,r0:98,r1:118,h0:24,h1:46}]){
for (let i=0;i<ring.n;i++){
const ang=(i+srand()*0.55)/ring.n*Math.PI*2;
const r=ring.r0+srand()*(ring.r1-ring.r0);
const h=(ring.h0+srand()*(ring.h1-ring.h0))*(0.82+srand()*0.45), w=11+srand()*10, d=12+srand()*8;
const x=Math.sin(ang)*r, z=Math.cos(ang)*r;
const mats=skylineMats[(srand()*3)|0];
const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mats);
m.position.set(x,h/2-2.2,z);
m.rotation.set(0,ang+(srand()-0.5)*0.14,0);
scene.add(m);
const roofY=h-2.2;
const slab=new THREE.Mesh(new THREE.BoxGeometry(w+0.7,0.55,d+0.7),skylineBaseMat);
slab.position.set(x,roofY+0.2,z); slab.rotation.y=m.rotation.y; scene.add(slab);
if(srand()<0.55){ const tw=w*(0.42+srand()*0.25), th=2.2+srand()*3.6;
const tier=new THREE.Mesh(new THREE.BoxGeometry(tw,th,d*0.62),mats);
const off=(srand()-0.5)*w*0.3;
tier.position.set(x+Math.cos(m.rotation.y)*off,roofY+th/2,z-Math.sin(m.rotation.y)*off);
tier.rotation.y=m.rotation.y; scene.add(tier);}
if(srand()<0.5){ const tank=new THREE.Mesh(new THREE.CylinderGeometry(1.1,1.1,1.7,10),skylineBaseMat);
tank.position.set(x+(srand()-0.5)*w*0.5,roofY+1.25,z+(srand()-0.5)*d*0.4); scene.add(tank);}
const podium=new THREE.Mesh(new THREE.BoxGeometry(w+2.4,2.6,d+2.4),skylineBaseMat);
podium.position.set(x,0.55,z); podium.rotation.y=ang; podium.receiveShadow=true; scene.add(podium);
skylineCount++;
}}
// 绿化遮挡:楼群前一圈树篱团(避开街道走廊与广场圆盘)+广场北侧/学校南侧树线,压住楼脚与空地
const hedgePts=[];
for(let i=0;i<220;i++){ const ang=srand()*Math.PI*2, r=60+srand()*13;
const x=Math.sin(ang)*r, z=Math.cos(ang)*r;
if (Math.abs(x)<17&&z>-68&&z<72) continue; // 街道+广场走廊不种
if (Math.hypot(x,z-54)<17.5) continue; // 广场圆盘外留空
hedgePts.push([x,z,1.7+srand()*2.3]); }
for(let i=0;i<46;i++){ const a=(srand()-0.5)*2.5; // 广场北侧树线(大樱花后方),遮北面楼脚
hedgePts.push([Math.sin(a)*(21+srand()*7),54+Math.cos(a)*(21+srand()*7),1.8+srand()*2.2]); }
for(let i=0;i<30;i++){ const a=(srand()-0.5)*2.2; // 学校南侧树线
hedgePts.push([Math.sin(a)*(66+srand()*8),-Math.cos(a)*(66+srand()*8),1.8+srand()*2.2]); }
const hedges=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),
new THREE.MeshStandardMaterial({color:0xffffff,roughness:1,flatShading:true}),hedgePts.length);
{ const dummy=new THREE.Object3D();
hedgePts.forEach(([x,z,sc],i)=>{
dummy.position.set(x,sc*0.42,z); dummy.rotation.set(0,srand()*Math.PI*2,0);
dummy.scale.set(sc,sc*0.62,sc*0.85); dummy.updateMatrix();
hedges.setMatrixAt(i,dummy.matrix);
hedges.setColorAt(i,new THREE.Color().setHSL(0.31+srand()*0.05,0.34,0.20+srand()*0.10));
}); }
hedges.receiveShadow=true; // 远景绿篱不投阴影省性能 scene.add(hedges);
// 地面雾带:楼脚一圈水平雾面,颜色随昼夜(applyEnv调),把楼底与地面衔接糊住
const mistTex=canvasTex(256,256,(g)=>{
const gr=g.createRadialGradient(128,128,58,128,128,128);
gr.addColorStop(0,'rgba(255,255,255,0)'); gr.addColorStop(0.45,'rgba(255,255,255,.55)');
gr.addColorStop(0.8,'rgba(255,255,255,.35)'); gr.addColorStop(1,'rgba(255,255,255,0)');
g.fillStyle=gr; g.fillRect(0,0,256,256); });
const mistMat=new THREE.MeshBasicMaterial({map:mistTex,transparent:true,opacity:0.30,depthWrite:false,color:0xa8749c});
const mist=new THREE.Mesh(new THREE.RingGeometry(64,138,72),mistMat);
mist.rotation.x=-Math.PI/2; mist.position.y=0.55; mist.renderOrder=2; scene.add(mist);
window.__skyline={count:skylineCount,hedges:hedgePts.length};
window.__mistMat=mistMat;
}

/* ---- 路灯与行道树 ---- */
const lampGlowTex = canvasTex(128,128,(g)=>{
const gr=g.createRadialGradient(64,64,2,64,64,62);
gr.addColorStop(0,'rgba(255,214,150,.95)'); gr.addColorStop(.35,'rgba(255,180,100,.4)');
gr.addColorStop(1,'rgba(255,160,80,0)');
g.fillStyle=gr; g.fillRect(0,0,128,128);
});
const lampBulbs=[], lampGlows=[], lampLights=[], lampSpots=[], treeGroups=[], edgeGlows=[], streetLampGroups=[], plazaLampGroups=[]; // edgeGlows=广场边缘地灯光晕(小号,applyEnv单独调)
// 灯罩贴图自发光:模型单材质单贴图,按几何坐标圈出灯罩区,贴图色*暖光自发光(黑框贴图黑不亮,玻璃亮),不靠大光球
const lampShadeUniform={value:0};
function lampShadeGlow(proto,x0,x1,y0,y1,absX){
proto.traverse(n=>{ if(!n.isMesh) return;
const m=n.material.clone(); n.material=m;
m.onBeforeCompile=sh=>{ sh.uniforms.uLampAmt=lampShadeUniform;
sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vLampPos;')
.replace('#include <begin_vertex>','#include <begin_vertex>\nvLampPos=position;');
sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vLampPos;\nuniform float uLampAmt;')
.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
{ float lx=${absX?'abs(vLampPos.x)':'vLampPos.x'};
float mx=smoothstep(${x0.toFixed(3)}-0.02,${x0.toFixed(3)}+0.02,lx)*(1.0-smoothstep(${x1.toFixed(3)}-0.02,${x1.toFixed(3)}+0.02,lx));
float my=smoothstep(${y0.toFixed(3)}-0.03,${y0.toFixed(3)}+0.03,vLampPos.y)*(1.0-smoothstep(${y1.toFixed(3)}-0.03,${y1.toFixed(3)}+0.03,vLampPos.y));
vec3 shadeTex=texture2D(map,vMapUv).rgb;
totalEmissiveRadiance+=(shadeTex*vec3(1.0,0.60,0.26)*3.2+vec3(1.0,0.62,0.30)*0.16)*mx*my*uLampAmt; }`); };
m.customProgramCacheKey=()=>'lampShade'+x0+'_'+y0; }); }
window.__lampGlowInfo=()=>({shade:lampShadeUniform.value,glows:lampGlows.map(g=>[+g.scale.x.toFixed(2),+g.material.opacity.toFixed(2)])});
{
const poleMat = new THREE.MeshStandardMaterial({color:0x2e2a3a, roughness:.6, metalness:.5});
for (let z=-42; z<=42; z+=12) for (const s of [-1,1]){ if(s>0&&z>36) continue; if(s>0&&z===-6) continue; // 豆浆铺门口路灯去掉(z+6=0正对店门)
const g = new THREE.Group(); // 灯杆换真模型路灯(道具段加载),灯泡/光晕保留发光开关
streetLampGroups.push({g,s});
// 旧光球已删:只留光晕对准真模型灯罩正下方(罩心距杆1.20m、罩底4.42m,顶点实测)
const glow = new THREE.Sprite(new THREE.SpriteMaterial({map:lampGlowTex, transparent:true, depthWrite:false}));
glow.scale.set(1.0,1.0,1); glow.position.set(-s*1.20,4.42,0); glow.userData.baseScale=1; glow.userData.opacityMul=0.42; // 光晕小淡,亮靠灯罩自发光
g.add(glow); lampGlows.push(glow); // 光晕对准灯罩正下方(罩心距杆1.20m/罩底4.42m);旧写法这句被行尾注释吞掉=街边路灯从不亮
g.position.set(s*7.7,0.14,z + (s>0?6:0));
scene.add(g); lampSpots.push({x:s*7.7,z:z+(s>0?6:0),glow,glows:[glow]}); // 无手动开关:黄昏夜晚自动亮、白天灭(applyEnv)
}
// 街边小树:两侧对称、等距12m(z=-33..27),与两侧路灯(左-42起/右-36起,合起来每6m一盏)全错开3m防穿灯
const TREE_SPOTS={ '-1':[-33,-21,-9,3,15,27], '1':[-33,-21,-9,3,15,27] }; // 真模型街边小树在道具段统一加载
}

/* ================= 昼夜与天气 ================= */
// 夜晚路灯真光源（沿街 4 盏点光源，够照亮路面又不拖性能）
for (const [lx,ly,lz] of [[-6.5,4.42,-30],[6.5,4.42,-12],[-6.5,4.42,6],[6.5,4.42,30],[-6.8,3.1,47.2],[6.8,3.1,60.8]]){
const pl=new THREE.PointLight(0xffb36b,0,18,1.6); pl.position.set(lx,ly,lz); // 对准真路灯灯头/广场庭院灯
pl.userData.mul=1; lampLights.push(pl); // GPT性能:真光源只留最近3盏灯池,昼夜强度仍写lampLights
}
const lampPool=Array.from({length:3},()=>{const p=new THREE.PointLight(0xffbf83,0,16,1.8);scene.add(p);return p;});
const lampRank=lampLights; // 同引用:售货机候选后加入也参与排名
function updateLampPool(){ const p=camera.position;
 const d2=l=>{const x=l.position.x-p.x,z=l.position.z-p.z;return x*x+z*z;};
 lampRank.sort((a,b)=>d2(a)-d2(b));
 for(let i=0;i<lampPool.length;i++){ const src=lampRank[i],dst=lampPool[i];
  if(!src){dst.intensity=0;continue;}
  const d=Math.sqrt(d2(src)), fade=1-THREE.MathUtils.smoothstep(d,18,30);
  dst.position.copy(src.position); dst.intensity=src.intensity*fade; dst.color.copy(src.color); dst.distance=src.distance; dst.decay=src.decay; } }
// 雨雪粒子（Points 循环下落，范围覆盖整条街道）
function makePrecip(count,size,color,opacity){
const pos=new Float32Array(count*3);
for (let i=0;i<count;i++){ pos[i*3]=(Math.random()-.5)*24; pos[i*3+1]=Math.random()*15; pos[i*3+2]=(Math.random()-.5)*124+7; } // z覆盖-55..69含广场
const geo=new THREE.BufferGeometry();
geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
const pmat=new THREE.PointsMaterial({size,color,transparent:true,opacity,depthWrite:false});
pmat.onBeforeCompile=sh=>{ sh.fragmentShader=sh.fragmentShader.replace('#include <alphatest_fragment>',
'vec2 puv=gl_PointCoord-vec2(0.5); float pr=length(puv); if(pr>0.5) discard; diffuseColor.a*=1.0-smoothstep(0.22,0.5,pr);\n#include <alphatest_fragment>'); };
const pts=new THREE.Points(geo,pmat);
pts.visible=false; pts.frustumCulled=false; scene.add(pts);
return pts;
}
const rainPts=makePrecip(IS_TOUCH?850:1250,0.038,0xa9c6ff,0.43);
const snowPts=makePrecip(IS_TOUCH?480:750,0.072,0xfff7fd,0.72);
// 豆浆铺蒸汽：桌上碗/摊位位置白色软粒子上升消散（Sprite 逐个调透明度/大小）
const steamTex=canvasTex(128,128,(g)=>{
const gr=g.createRadialGradient(64,64,4,64,64,62);
gr.addColorStop(0,'rgba(255,255,255,.85)'); gr.addColorStop(.55,'rgba(255,255,255,.35)');
gr.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle=gr; g.fillRect(0,0,128,128);
});
const steamSprites=[];
{
const spots=[[7.55,0.98,-1.3],[7.55,0.98,2.3]]; // 只在两张蒸笼桌上冒(旧第三个点在店门中间悬空错位成光团,已删)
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
// 花瓣只在人行道上方飘(4.8~7.0),不飘进建筑(墙面8.4)
pos[i*3]=side*(4.8+Math.random()*2.2); pos[i*3+1]=Math.random()*7; pos[i*3+2]=(Math.random()-.5)*100; }
const geo=new THREE.BufferGeometry();
geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
const pts=new THREE.Points(geo,new THREE.PointsMaterial({size:0.16,map:steamTex,color:0xff9ec4,transparent:true,opacity:0.9,depthWrite:false}));
pts.frustumCulled=false; scene.add(pts); return pts;
})();
let sakuraBurstUntil=0; // 摇树落叶/落樱的短暂粒子窗
let plazaPetals=null; const plazaPetalSpeed=new Float32Array(800).map(()=>0.3+Math.random()*0.45);
let southCurtainMat=null; const southMist=[]; let southStorm=null; // 南端尽头光幕/雾墙/樱花风暴墙
const southStormSpeed=new Float32Array(900).map(()=>0.5+Math.random()*0.9);
function updateParticles(dt,t){
// 蒸汽：每颗按相位循环上升、变大、淡出，带横向飘移
for (const sp of steamSprites){
const u=sp.userData; u.phase=(u.phase+dt*u.speed)%1;
const k=u.phase;
sp.position.set(u.base[0]+u.drift*k+Math.sin(t*1.7+u.sway)*0.08*k,
  u.base[1]+k*1.5, u.base[2]+Math.cos(t*1.3+u.sway)*0.08*k);
const sc=0.16+k*0.46; sp.scale.set(sc,sc,1);
sp.material.opacity=Math.sin(k*Math.PI)*0.15; // 淡一点,不成白光团
}
// 樱花：缓落+左右摇摆，落到地面回树冠高度（雨雪天藏起，免得和降水打架）
sakuraPts.visible=prefs.weather==='clear'&&performance.now()<sakuraBurstUntil; // 樱花只在广场,街边不常驻飘粉
if (sakuraPts.visible){
const a=sakuraPts.geometry.attributes.position;
const bc=window.__burstCrown||{x:0,z:54,r:5.4,top:9.7,drop:3.1};
for (let i=0;i<a.count;i++){ let y=a.getY(i)-dt*sakuraSpeed[i];
if(y<0.15){ const ang=Math.random()*Math.PI*2, rr=Math.sqrt(Math.random())*bc.r;
a.setX(i,bc.x+Math.cos(ang)*rr); a.setZ(i,bc.z+Math.sin(ang)*rr);
y=bc.top-Math.pow(rr/Math.max(bc.r,0.1),2)*bc.drop+Math.random()*0.4; // 落地回被摇那棵的树冠面生成
sakuraSpeed[i]=0.35+Math.random()*0.5; }
a.setY(i,y); a.setX(i,a.getX(i)+Math.sin(t*(1.1+(i%7)*0.23)+i*1.7)*dt*(0.25+(i%5)*0.12)); }
a.needsUpdate=true;
}
if (plazaPetals){ // 广场大樱花下密花瓣:树冠范围缓落,落地回冠高
plazaPetals.visible=prefs.weather==='clear';
if (plazaPetals.visible){ const pa=plazaPetals.geometry.attributes.position;
for (let i=0;i<pa.count;i++){ let y=pa.getY(i)-dt*plazaPetalSpeed[i];
if(y<0.2){ const ang=Math.random()*Math.PI*2, rr=Math.sqrt(Math.random())*5.4;
// 生成点贴大樱花树冠表面(冠半径约5.85/冠顶约10.4m):中心高、边缘低的伞形冠面,不在空中凭空生成
pa.setX(i,Math.cos(ang)*rr); pa.setZ(i,54+Math.sin(ang)*rr);
y=9.7-Math.pow(rr/5.85,2)*3.1+Math.random()*0.5; }
pa.setY(i,y); pa.setX(i,pa.getX(i)+Math.sin(t*1.3+i*2.1)*dt*0.35); }
pa.needsUpdate=true; } }
// 南端尽头特效:光幕流光+雾墙漂移+樱花风暴墙旋落
if (southCurtainMat) southCurtainMat.uniforms.uTime.value=t;
for (const sp of southMist){ const u=sp.userData;
sp.position.x=u.x+Math.sin(t*0.22+u.phase)*1.1;
sp.position.y=u.y+Math.sin(t*0.35+u.phase*2.1)*0.22;
sp.material.opacity=u.op*(0.75+0.25*Math.sin(t*0.5+u.phase*3.0)); }
if (southStorm){ const sa=southStorm.geometry.attributes.position;
for (let i=0;i<sa.count;i++){ let y=sa.getY(i)-dt*southStormSpeed[i];
let x=sa.getX(i)+Math.sin(t*2.2+i*1.93)*dt*1.5+dt*0.35; // 横风+旋涡抖动
if (y<0.1){ y=7.6+Math.random()*1.2; x=(Math.random()-0.5)*17; }
if (x>8.8) x=-8.8; if (x<-8.8) x=8.8;
sa.setY(i,y); sa.setX(i,x); }
sa.needsUpdate=true; }
}
const charObjs = {}; // 提前声明：applyEnv 首次调用时就要遍历（此时为空，人物建好后填充）
// 模型提亮：立绘是无光照材质（MeshBasicMaterial）永远全亮，模型是标准材质，
// 黄昏太阳在背后时正面只吃半球光，看着比立绘暗一截。修法三件套：
// ① emissiveMap=贴图本身轻微自发光（像立绘一样保底亮度）② color 乘 >1 提亮
// ③ 人物shader正面补光(uCharFill,GPT优化1迁入,不占PointLight)。按时段分档，夜晚不过曝。
const MODEL_BRIGHT = {
colorMul:1.08, roughnessMax:0.96,
emissive:{ dusk:0.32, day:0.20, night:0.32 },
fill:{ dusk:4.0, day:1.8, night:3.6 }, // 补光强度（距离 7、衰减 2，贴身约 1.6m 处打正面）
fillColor:0xffe4ec,
};
const modelMats=[];   // 已加载模型的材质（applyEnv 统一调 emissiveIntensity）
function applyModelBright(a,b,k){
const lerp=(x,y)=>x+(y-x)*k;
const em=a?lerp(MODEL_BRIGHT.emissive[a],MODEL_BRIGHT.emissive[b]):MODEL_BRIGHT.emissive[prefs.timeOfDay]??0.42;
const fl=a?lerp(MODEL_BRIGHT.fill[a],MODEL_BRIGHT.fill[b]):MODEL_BRIGHT.fill[prefs.timeOfDay]??5.5;
for (const m of modelMats) m.emissiveIntensity=em;
charFillUniform.value=fl*0.055; // shader补光强度(原贴身点光源4.0/1.8/3.6映射)
}
const ENV_PRESETS={
dusk:{ top:[0.24,0.26,0.58], mid:[0.72,0.44,0.66], low:[1.05,0.66,0.42],
fog:0xe9bcd8, fogNear:38, fogFar:142, hemiSky:0xe8d4ff, hemiGround:0x8a6070, hemiInt:1.5,
sun:0xffc890, sunInt:2.35, sunPos:[-25,26,-40], disc:0xffc98a, discOp:.95, discPos:[-38,13,-150],
glow:0xff9a5c, glowOp:.28, lamp:0.88 }, // 黄昏路灯就亮起来(旧0.55太暗)
day:{ top:[0.16,0.46,0.95], mid:[0.42,0.72,1.0], low:[0.82,0.92,1.0],
fog:0xd9edff, fogNear:46, fogFar:178, hemiSky:0xf0f8ff, hemiGround:0xa89880, hemiInt:1.9,
sun:0xfff4dc, sunInt:3.0, sunPos:[20,42,-25], disc:0xfff6da, discOp:.95, discPos:[45,72,-140],
glow:0xfff0c0, glowOp:.18, lamp:0 },
night:{ top:[0.03,0.05,0.16], mid:[0.10,0.13,0.34], low:[0.24,0.20,0.44],
fog:0x7d8acb, fogNear:32, fogFar:128, hemiSky:0xa8bcff, hemiGround:0x3a3450, hemiInt:0.72,
sun:0xbdd2ff, sunInt:0.65, sunPos:[18,34,-30], disc:0xe8eeff, discOp:.92, discPos:[42,58,-145],
glow:0x9db4ff, glowOp:.16, lamp:1 },
};
// 时间自然流逝:昼夜循环自动推进(进游戏后),各时段停留+渐变过渡,路灯随时间亮灭;
// 设置里切时段=跳到该时段起点再继续流逝。整圈约6分半:白天120→渐变40→黄昏45→渐变40→夜晚120→黎明渐变45
const ENV_SEGMENTS=[
{tod:'day',dur:120},{from:'day',to:'dusk',dur:40},
{tod:'dusk',dur:45},{from:'dusk',to:'night',dur:40},
{tod:'night',dur:120},{from:'night',to:'day',dur:45}];
const ENV_CYCLE=ENV_SEGMENTS.reduce((a,x)=>a+x.dur,0);
function envPhaseStart(tod){ let acc=0;
for (const seg of ENV_SEGMENTS){ if (seg.tod===tod) return acc; acc+=seg.dur; } return 160; }
let envClock=envPhaseStart(ENV_PRESETS[prefs.timeOfDay]?prefs.timeOfDay:'dusk');
let envLampAmt=0, envTod=prefs.timeOfDay;
function envBlendAt(clock){
let acc=0; const c=((clock%ENV_CYCLE)+ENV_CYCLE)%ENV_CYCLE;
for (const seg of ENV_SEGMENTS){
if (c<acc+seg.dur){
if (seg.tod) return {a:seg.tod,b:seg.tod,k:0,tod:seg.tod,seg};
const raw=(c-acc)/seg.dur, k=raw*raw*(3-2*raw); // smoothstep渐变,不硬跳
return {a:seg.from,b:seg.to,k,tod:k<0.5?seg.from:seg.to,seg};
}
acc+=seg.dur; }
return {a:'dusk',b:'dusk',k:0,tod:'dusk'};
}
function setEnvPhase(tod){ // 设置切时段:跳到该时段起点,之后继续自然流逝
if (!ENV_PRESETS[tod]) return;
prefs.timeOfDay=tod; envClock=envPhaseStart(tod); savePrefs(); applyEnv();
}
window.__envState=()=>({clock:envClock,tod:envTod,lamp:envLampAmt,blend:envBlendAt(envClock)});
window.__setEnvClock=v=>{ envClock=v; applyEnv(); };
const _cA=new THREE.Color(),_cB=new THREE.Color();
function applyEnv(opts){
const blend=envBlendAt(envClock), pa=ENV_PRESETS[blend.a], pb=ENV_PRESETS[blend.b], k=blend.k;
const tod=blend.tod; envTod=tod;
const wet=prefs.weather==='rain'||prefs.weather==='snow';
const L=(x,y)=>x+(y-x)*k;
const LA=(x,y)=>[L(x[0],y[0]),L(x[1],y[1]),L(x[2],y[2])];
const LC=(target,ha,hb)=>target.copy(_cA.setHex(ha)).lerp(_cB.setHex(hb),k);
skyMat.uniforms.uTop.value.setRGB(...LA(pa.top,pb.top));
skyMat.uniforms.uMid.value.setRGB(...LA(pa.mid,pb.mid));
skyMat.uniforms.uLow.value.setRGB(...LA(pa.low,pb.low));
LC(scene.fog.color,pa.fog,pb.fog);
scene.fog.near=wet?Math.min(L(pa.fogNear,pb.fogNear),26):L(pa.fogNear,pb.fogNear);
scene.fog.far=wet?Math.min(L(pa.fogFar,pb.fogFar),85):L(pa.fogFar,pb.fogFar);
LC(hemiLight.color,pa.hemiSky,pb.hemiSky); LC(hemiLight.groundColor,pa.hemiGround,pb.hemiGround);
hemiLight.intensity=L(pa.hemiInt,pb.hemiInt)*(wet?0.82:1);
LC(sunLight.color,pa.sun,pb.sun); sunLight.intensity=L(pa.sunInt,pb.sunInt)*(wet?0.55:1);
sunOffset=LA(pa.sunPos,pb.sunPos); // 实际位置在 tick 里 = 玩家 + 偏移（阴影相机跟随）
applyModelBright(blend.a,blend.b,k);
// 脚下接触影随渐变拉长/缩短
const BLOB={ dusk:{sx:1.5,sz:.62,ox:.34,oz:.52,op:.30},
day:{sx:1.05,sz:.58,ox:.12,oz:.18,op:.26}, night:{sx:1.25,sz:.6,ox:.2,oz:.3,op:.36} };
const ba=BLOB[blend.a], bb=BLOB[blend.b];
const blobCfg={sx:L(ba.sx,bb.sx),sz:L(ba.sz,bb.sz),ox:L(ba.ox,bb.ox),oz:L(ba.oz,bb.oz),op:L(ba.op,bb.op)};
for (const id in charObjs){ const bs=charObjs[id].blobShadow; if(!bs) continue;
bs.scale.set(blobCfg.sx,blobCfg.sz,1); bs.position.x=blobCfg.ox; bs.position.z=blobCfg.oz;
bs.material.opacity=blobCfg.op; }
const nightK=(blend.a==='night'?1-k:0)+(blend.b==='night'?k:0);
// 日月随时间自然流逝走弧线:关键帧按 envClock(白天0-120/渐变黄昏120-160/黄昏160-205/渐变夜205-245/夜245-365/黎明365-410)
const SUN_KEYS=[[0,58,34,-140],[120,30,80,-140],[160,-38,15,-150],[205,-58,-8,-150],[360,-58,-8,-150],[365,58,-8,-140],[410,58,34,-140]]; // 夜里地平线下绕回东边,黎明东升
const MOON_KEYS=[[0,-58,8,-145],[155,-58,-8,-145],[160,64,2,-145],[205,56,18,-145],[245,34,58,-145],[365,-34,58,-145],[410,-58,8,-145]]; // 黄昏东边升起,夜里西行,黎明西沉
const celPos=keys=>{ const c=((envClock%ENV_CYCLE)+ENV_CYCLE)%ENV_CYCLE;
for(let i=0;i<keys.length-1;i++){ const A=keys[i],B=keys[i+1];
if(c>=A[0]&&c<=B[0]){ const t=(c-A[0])/Math.max(1,B[0]-A[0]), e=t*t*(3-2*t);
return [A[1]+(B[1]-A[1])*e,A[2]+(B[2]-A[2])*e,A[3]+(B[3]-A[3])*e]; } }
return keys[0].slice(1); };
const sunPosNow=celPos(SUN_KEYS), moonPosNow=celPos(MOON_KEYS);
const duskK=(blend.a==='dusk'?1-k:0)+(blend.b==='dusk'?k:0);
sunDisc.position.set(...sunPosNow).add(camera.position); sunDisc.lookAt(camera.position);
sunDisc.material.opacity=(wet?0.3:1)*Math.max(0,1-nightK*1.15); // 入夜沉下淡出
sunGlow.position.set(sunPosNow[0]*1.018,sunPosNow[1]*1.018,sunPosNow[2]*1.018).add(camera.position); sunGlow.quaternion.copy(sunDisc.quaternion);
LC(sunGlow.material.color,pa.glow,pb.glow);
sunGlow.material.opacity=(wet?0.25:1)*Math.max(0,1-nightK)*(0.30+duskK*0.34); // 黄昏光晕最盛
moonDisc.position.set(...moonPosNow).add(camera.position); moonDisc.lookAt(camera.position);
moonDisc.material.opacity=(wet?0.3:1)*nightK; // 月牙夜里升起
moonGlow.position.set(moonPosNow[0]*1.018,moonPosNow[1]*1.018,moonPosNow[2]*1.018).add(camera.position); moonGlow.quaternion.copy(moonDisc.quaternion);
moonGlow.material.opacity=(wet?0.2:1)*nightK*0.34;
window.__celFollow=()=>{ sunDisc.position.set(sunPosNow[0]+camera.position.x,sunPosNow[1]+camera.position.y,sunPosNow[2]+camera.position.z);
sunGlow.position.set(sunPosNow[0]*1.018+camera.position.x,sunPosNow[1]*1.018+camera.position.y,sunPosNow[2]*1.018+camera.position.z);
moonDisc.position.set(moonPosNow[0]+camera.position.x,moonPosNow[1]+camera.position.y,moonPosNow[2]+camera.position.z);
moonGlow.position.set(moonPosNow[0]*1.018+camera.position.x,moonPosNow[1]*1.018+camera.position.y,moonPosNow[2]*1.018+camera.position.z); };
window.__celestial=()=>({clock:envClock,sun:sunDisc.position.toArray().map(v=>+v.toFixed(1)),sunOp:+sunDisc.material.opacity.toFixed(2),moon:moonDisc.position.toArray().map(v=>+v.toFixed(1)),moonOp:+moonDisc.material.opacity.toFixed(2)});
// 路灯随时间自动亮灭(无手动开关):白天0、黄昏0.88、夜晚1,渐变段平滑亮起/熄灭,雨雪再亮一点
const lampAmt=Math.min(1,L(pa.lamp,pb.lamp)+(wet?0.25:0)); envLampAmt=lampAmt;
for (const b of lampBulbs) b.material.color.setHex(lampAmt>0.05?0xffe2ae:0x9a94a8);
lampShadeUniform.value=lampAmt; // 灯罩贴图自发光随昼夜
for (const g of lampGlows){ g.material.opacity=lampAmt*(g.userData.opacityMul||0.4);
const sc=(0.55+lampAmt*0.55)*(g.userData.baseScale||1); g.scale.set(sc,sc,1); } // 光晕小淡(旧夜晚2.3-3.2m大光球诡异)
for (const g of edgeGlows){ g.material.opacity=lampAmt*0.85; const sc=0.55+lampAmt*0.55; g.scale.set(sc,sc,1); }
for (const pl of lampLights) pl.intensity=lampAmt*26*(pl.userData.mul||1);
if (window.__edgeDomeMat) window.__edgeDomeMat.emissiveIntensity=lampAmt*1.1;
if (window.__mistMat){ window.__mistMat.color.copy(scene.fog.color);
window.__mistMat.opacity=0.16+0.16*Math.max(lampAmt,1-nightK)* (wet?1.25:1); }
if (window.__vendingGlow) window.__vendingGlow.material.opacity=lampAmt*0.5; // 售货机光并入灯池候选,不再单独占PointLight
rainPts.visible=prefs.weather==='rain';
snowPts.visible=prefs.weather==='snow';
if (!opts||opts.ambient!==false){ try{ syncAmbientVol(); }catch(e){} } // 逐帧推进时不刷环境音(段切换时刷)
}
applyEnv();
function updatePrecip(dt,t){
if (rainPts.visible){ const a=rainPts.geometry.attributes.position,p=a.array,dx=dt*1.1;
for (let i=0,j=0;i<a.count;i++,j+=3){ let y=p[j+1]-dt*(8.5+(i%9)); if(y<0)y=13+Math.random()*4;
p[j+1]=y; const x=p[j]+dx; p[j]=x>12?x-24:x; }
a.needsUpdate=true; }
if (snowPts.visible){ const a=snowPts.geometry.attributes.position,p=a.array;
const ss=[0,1,2,3,4].map(k=>Math.sin(t*(0.9+k*0.3))), sc=[0,1,2,3,4].map(k=>Math.cos(t*(0.9+k*0.3)));
for (let i=0,j=0;i<a.count;i++,j+=3){ let y=p[j+1]-dt*(0.9+(i%7)*0.14); if(y<0)y=13+Math.random()*4;
p[j+1]=y; const k=i%5; p[j]+=(ss[k]*Math.cos(i)+sc[k]*Math.sin(i))*dt*(0.2+(i%4)*0.12); }
a.needsUpdate=true; }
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
plate.innerHTML=`<span class="nm" style="color:${ch.color}">${ch.name}</span><span class="tip">${dynT(touchUiOn()?'点互动键对话':'按 E 对话')}</span><span class="npchp" style="display:none;width:64px;height:5px;margin:3px auto 0;background:rgba(0,0,0,.45);border-radius:3px;overflow:hidden"><i style="display:block;height:100%;width:100%;background:linear-gradient(90deg,#7be495,#2fbf71);transform-origin:left center"></i></span>`;
document.body.appendChild(plate);
const bubble=document.createElement('div');
bubble.className='emobubble';
document.body.appendChild(bubble);
charObjs[ch.id] = { ch, group, plane, mat, plate, bubble, blobShadow:shadow, expr:'nrm', emoExpr:'nrm', texCache:{}, baseY:plane.position.y};
setExpr(ch.id,'nrm');
}
function setExpr(id, expr){
const o = charObjs[id]; if(!o ||!EXPRS.includes(expr)) return;
o.expr = expr; o.emoExpr = expr;
// 模型模式表情三件套：情绪姿态（tick 里叠骨骼）+ 头顶气泡 + 对话框立绘头像
if (o.bubble){
clearTimeout(o.bubbleTimer);
const sym=(prefs.charMode!=='sprite' && o.model)? EMO_BUBBLE[expr] : null;
if (sym && (talkingTo===id||(groupChat&&groupChat.includes(id)))){ o.bubble.textContent=sym;
o.bubble.classList.remove('on'); void o.bubble.offsetWidth; o.bubble.classList.add('on');
// 气泡按时消失：惊讶短暂显示后清（姿势一并收回），其余表情几秒后清；换句/对话结束也会清
o.bubbleUntil=performance.now()+(EMO_BUBBLE_MS[expr]||3200); // tick 里按截止时间摘，帧驱动不靠定时器
o.bubbleExpr=expr;
}
else { o.bubble.classList.remove('on'); o.bubbleUntil=0; o.bubbleExpr=null; o.bubble.textContent=''; }
}
if (talkingTo===id||(groupChat&&groupChat.includes(id))) renderDlgAvatars();
applyFaceTex(o);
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
const dlgAvatarEls=[dlgAvatarEl,document.getElementById('dlgAvatar2')];
let dlgSpeakerId=null; // 当前说话的人(群聊高亮她、另一人变暗);旁白/系统时为null
/* 群聊立绘:每位成员一个槽位,各自按自己的id/expr渲染(旧版只有一个槽且只认talkingTo,
   第二人说话头像不更新、看着像渲染成了第一人)。单聊只用第一个槽。 */
function renderDlgAvatars(){
const ids=(groupChat&&groupChat.length)?groupChat.slice(0,2):(talkingTo?[talkingTo]:[]);
dlgAvatarEls.forEach((el,i)=>{
const id=ids[i], ch=id&&CHARACTERS.find(c=>c.id===id), o=id&&charObjs[id];
if (!ch || !o || !o.model || prefs.charMode==='sprite'){ el.style.display='none'; el.dataset.id=''; return; }
const expr=EXPRS.includes(o.expr)?o.expr:'nrm';
const url=spriteUrl(ch,expr), img=el.querySelector('img');
el.className='dlgAvatar'+((SPRITE_MODE==='remote'||ch.id==='ctrx'||ch.id==='zjm')?' remote':'')
 +(ids.length>1&&dlgSpeakerId?(id===dlgSpeakerId?' speaking':' dim'):'');
el.dataset.id=id;
el.querySelector('.avaName').textContent=ids.length>1?ch.name:'';
if (img.dataset.url!==url){ img.dataset.url=url; img.src=url;
el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
el.style.display='block';
});
}
function hideDlgAvatars(){ dlgSpeakerId=null; for(const el of dlgAvatarEls){ el.style.display='none'; el.dataset.id=''; } }
function updateDlgAvatar(ch, expr){ if(ch&&charObjs[ch.id]&&EXPRS.includes(expr)) charObjs[ch.id].expr=expr; renderDlgAvatars(); }

/* 模型脸部表情=改贴图本身:离线从几何取脸部顶点[x,y,u,v](归一化模型坐标),
   运行时在原贴图副本上按模型坐标画眉/眼睑/嘴/腮红印章,逐表情缓存切换材质map。
   印章跟随UV岛,不会错位成面具;平常/非对话恢复原贴图。 */
const FACE_PTS={"znyx":[[-0.114,0.835,0.732,0.262],[-0.107,0.838,0.735,0.259],[-0.099,0.862,0.732,0.252],[-0.104,0.857,0.73,0.255],[-0.101,0.87,0.835,0.25],[-0.088,0.88,0.731,0.246],[-0.094,0.857,0.735,0.252],[-0.104,0.835,0.737,0.258],[-0.111,0.817,0.738,0.263],[-0.103,0.831,0.739,0.258],[-0.107,0.817,0.74,0.262],[-0.106,0.809,0.569,0.842],[-0.11,0.799,0.742,0.267],[-0.114,0.799,0.568,0.838],[-0.11,0.796,0.741,0.269],[-0.11,0.794,0.741,0.269],[-0.108,0.781,0.542,0.939],[-0.108,0.776,0.016,0.49],[-0.111,0.785,0.742,0.271],[-0.111,0.782,0.744,0.271],[-0.109,0.765,0.464,0.829],[-0.109,0.761,0.745,0.277],[-0.106,0.75,0.746,0.28],[-0.106,0.747,0.747,0.281],[-0.114,0.779,0.493,0.782],[-0.11,0.791,0.417,0.721],[-0.113,0.764,0.419,0.728],[-0.106,0.77,0.42,0.726],[-0.112,0.761,0.42,0.729],[-0.105,0.768,0.323,0.17],[-0.112,0.772,0.032,0.212],[-0.109,0.813,0.414,0.715],[-0.078,0.73,0.936,0.069],[-0.075,0.74,0.546,0.274],[-0.074,0.744,0.207,0.955],[-0.078,0.733,0.936,0.068],[-0.08,0.734,0.937,0.067],[-0.08,0.74,0.938,0.067],[-0.081,0.73,0.936,0.066],[-0.102,0.752,0.328,0.171],[-0.105,0.759,0.326,0.171],[-0.098,0.755,0.327,0.169],[-0.1,0.761,0.325,0.169],[-0.102,0.764,0.324,0.17],[-0.094,0.742,0.562,0.335],[-0.084,0.72,0.825,0.627],[-0.087,0.724,0.823,0.629],[-0.088,0.727,0.825,0.63],[-0.092,0.733,0.825,0.632],[-0.096,0.739,0.55,0.282],[-0.092,0.739,0.563,0.334],[-0.092,0.743,0.823,0.635],[-0.092,0.747,0.823,0.636],[-0.093,0.749,0.56,0.335],[-0.097,0.75,0.827,0.637],[-0.065,0.731,0.876,0.59],[-0.059,0.73,0.874,0.591],[-0.063,0.732,0.875,0.59],[-0.066,0.734,0.211,0.954],[-0.056,0.73,0.394,0.562],[-0.066,0.73,0.393,0.565],[-0.07,0.736,0.21,0.955],[-0.072,0.739,0.209,0.955],[-0.068,0.737,0.004,0.17],[0.063,0.726,0.297,0.731],[-0.114,0.751,0.942,0.606],[-0.103,0.873,0.836,0.25],[-0.11,0.845,0.574,0.39],[-0.114,0.885,0.842,0.245],[-0.104,0.885,0.84,0.249],[-0.111,0.872,0.837,0.246],[-0.107,0.87,0.835,0.248],[-0.103,0.868,0.834,0.25],[-0.101,0.875,0.506,0.054],[0.049,0.869,0.535,0.866],[0.097,0.875,0.012,0.742],[0.072,0.726,0.947,0.271],[0.071,0.729,0.948,0.273],[0.069,0.727,0.947,0.274],[0.074,0.738,0.95,0.274],[0.073,0.732,0.948,0.274],[0.077,0.747,0.953,0.274],[0.074,0.743,0.951,0.273],[0.078,0.757,0.515,0.765],[0.074,0.75,0.953,0.272],[0.111,0.775,0.848,0.782],[0.11,0.785,0.911,0.466],[0.113,0.798,0.052,0.338],[0.115,0.792,0.916,0.467],[0.082,0.731,0.947,0.62],[0.079,0.727,0.947,0.621],[0.086,0.734,0.839,0.463],[0.08,0.732,0.946,0.62],[0.085,0.739,0.945,0.617],[0.086,0.741,0.838,0.461],[0.089,0.748,0.946,0.615],[0.089,0.728,0.839,0.465],[0.099,0.745,0.843,0.462],[0.101,0.756,0.964,0.694],[0.102,0.762,0.965,0.694],[0.106,0.764,0.966,0.695],[0.105,0.769,0.871,0.982],[0.114,0.762,0.123,0.022],[0.113,0.758,0.123,0.021],[0.112,0.765,0.125,0.022],[0.109,0.776,0.735,0.723],[0.108,0.765,0.126,0.021],[0.113,0.808,0.813,0.856],[0.111,0.813,0.813,0.857],[0.113,0.818,0.811,0.858],[0.107,0.804,0.055,0.338],[0.113,0.822,0.143,0.137],[0.106,0.835,0.707,0.263],[0.111,0.827,0.144,0.135],[0.113,0.834,0.947,0.863],[0.106,0.844,0.706,0.262],[0.094,0.876,0.965,0.435],[0.09,0.873,0.696,0.262],[0.103,0.849,0.704,0.261],[0.104,0.848,0.705,0.262],[0.111,0.837,0.708,0.261],[0.1,0.856,0.702,0.261],[0.099,0.853,0.703,0.262],[0.105,0.842,0.706,0.262],[0.09,0.865,0.773,0.036],[0.099,0.846,0.704,0.264],[0.097,0.833,0.825,0.192],[0.106,0.828,0.146,0.137],[0.101,0.836,0.706,0.268],[0.094,0.842,0.104,0.015],[0.098,0.84,0.705,0.268],[0.091,0.856,0.7,0.266],[0.092,0.847,0.702,0.268],[0.093,0.845,0.703,0.269],[0.086,0.853,0.7,0.269],[0.078,0.866,0.695,0.269],[0.069,0.879,0.691,0.269],[0.069,0.869,0.693,0.271],[0.094,0.881,0.963,0.434],[0.091,0.875,0.775,0.04],[0.093,0.873,0.776,0.039],[0.091,0.87,0.966,0.437],[0.098,0.865,0.776,0.035],[0.103,0.865,0.779,0.035],[0.104,0.867,0.779,0.035],[0.114,0.869,0.782,0.035],[0.107,0.866,0.78,0.036],[0.115,0.868,0.783,0.035],[0.104,0.877,0.966,0.43],[0.096,0.868,0.777,0.037],[0.108,0.882,0.965,0.428],[0.112,0.881,0.965,0.426],[-0.111,0.771,0.017,0.49],[-0.105,0.78,0.543,0.94],[-0.103,0.784,0.013,0.49],[-0.099,0.792,0.542,0.944],[-0.101,0.789,0.038,0.213],[-0.104,0.792,0.038,0.212],[-0.102,0.795,0.541,0.944],[-0.097,0.797,0.009,0.49],[-0.098,0.799,0.041,0.213],[-0.107,0.778,0.034,0.213],[-0.098,0.807,0.042,0.211],[-0.097,0.81,0.043,0.21],[-0.098,0.813,0.043,0.209],[-0.105,0.807,0.567,0.841],[-0.094,0.819,0.045,0.21],[-0.102,0.816,0.044,0.208],[-0.09,0.827,0.048,0.211],[-0.093,0.822,0.047,0.211],[-0.089,0.832,0.049,0.209],[-0.086,0.839,0.052,0.21],[-0.087,0.84,0.052,0.209],[-0.093,0.814,0.045,0.212],[-0.097,0.808,0.043,0.212],[-0.115,0.764,0.02,0.49],[-0.095,0.797,0.009,0.489],[-0.094,0.805,0.006,0.49],[-0.09,0.81,0.005,0.489],[-0.113,0.805,0.109,0.41],[-0.109,0.804,0.568,0.84],[-0.097,0.824,0.78,0.487],[-0.103,0.809,0.567,0.842],[-0.09,0.837,0.78,0.491],[-0.097,0.839,0.783,0.49],[-0.083,0.864,0.782,0.498],[-0.092,0.857,0.784,0.495],[-0.084,0.873,0.784,0.5],[-0.082,0.878,0.785,0.502],[-0.074,0.877,0.781,0.503],[-0.066,0.881,0.508,0.284],[-0.075,0.866,0.779,0.5],[-0.083,0.857,0.78,0.497],[-0.079,0.856,0.779,0.497],[-0.088,0.723,0.098,0.1],[-0.093,0.726,0.475,0.825],[-0.09,0.729,0.566,0.334],[-0.093,0.734,0.565,0.335],[-0.096,0.728,0.1,0.102],[-0.099,0.732,0.102,0.102],[-0.102,0.737,0.103,0.103],[-0.102,0.744,0.105,0.102],[-0.097,0.753,0.559,0.336],[-0.107,0.754,0.467,0.829],[-0.098,0.737,0.471,0.826],[-0.106,0.788,0.457,0.828],[-0.1,0.768,0.462,0.825],[-0.098,0.781,0.458,0.825],[-0.082,0.724,0.854,0.826],[-0.082,0.719,0.855,0.825],[-0.092,0.751,0.56,0.332],[-0.092,0.754,0.559,0.333],[-0.088,0.76,0.542,0.279],[-0.091,0.769,0.54,0.281],[-0.092,0.776,0.552,0.335],[-0.087,0.778,0.552,0.333],[-0.085,0.782,0.55,0.333],[-0.094,0.763,0.556,0.335],[-0.097,0.772,0.553,0.336],[-0.092,0.774,0.553,0.335],[-0.093,0.779,0.551,0.335],[0.065,0.732,0.666,0.491],[0.073,0.746,0.663,0.494],[0.071,0.758,0.514,0.762],[0.065,0.738,0.666,0.493],[0.055,0.74,0.669,0.494],[0.065,0.744,0.988,0.668],[0.065,0.748,0.511,0.762],[0.072,0.751,0.513,0.764],[0.056,0.741,0.508,0.761],[0.05,0.751,0.67,0.497],[0.059,0.746,0.668,0.495],[0.061,0.747,0.989,0.663],[0.065,0.751,0.988,0.662],[0.069,0.758,0.988,0.659],[0.051,0.758,0.669,0.499],[0.023,0.755,0.677,0.5],[0.034,0.764,0.674,0.502],[0.045,0.765,0.67,0.502],[0.037,0.77,0.672,0.504],[0.055,0.767,0.667,0.502],[0.062,0.766,0.665,0.501],[0.072,0.764,0.663,0.5],[0.068,0.759,0.664,0.499],[0.073,0.769,0.986,0.656],[0.071,0.776,0.662,0.503],[0.077,0.777,0.52,0.761],[0.073,0.785,0.661,0.505],[0.073,0.789,0.273,0.197],[0.074,0.793,0.825,0.798],[0.069,0.782,0.663,0.505],[0.066,0.778,0.664,0.504],[0.063,0.772,0.665,0.503],[0.055,0.769,0.667,0.502],[0.043,0.769,0.67,0.503],[0.05,0.79,0.667,0.508],[0.046,0.783,0.669,0.506],[0.032,0.775,0.673,0.505],[0.024,0.772,0.676,0.505],[0.03,0.784,0.673,0.508],[0.032,0.794,0.672,0.51],[0.036,0.801,0.671,0.512],[0.032,0.796,0.672,0.511],[0.051,0.805,0.281,0.197],[0.069,0.791,0.274,0.197],[0.069,0.805,0.402,0.079],[0.067,0.809,0.17,0.917],[0.063,0.81,0.405,0.078],[0.06,0.817,0.663,0.515],[0.065,0.816,0.024,0.127],[0.061,0.824,0.022,0.129],[0.052,0.829,0.665,0.519],[0.053,0.831,0.985,0.954],[0.05,0.83,0.412,0.079],[0.047,0.831,0.412,0.079],[0.045,0.837,0.752,0.08],[0.031,0.842,0.671,0.524],[0.041,0.84,0.668,0.523],[0.035,0.843,0.24,0.113],[0.031,0.847,0.671,0.526],[0.025,0.85,0.672,0.527],[0.021,0.853,0.673,0.528],[0.017,0.855,0.674,0.528],[0.02,0.846,0.674,0.526],[0.017,0.828,0.675,0.521],[0.028,0.831,0.416,0.074],[0.038,0.832,0.242,0.115],[0.028,0.827,0.749,0.074],[0.019,0.825,0.861,0.362],[0.016,0.825,0.861,0.365],[0.038,0.828,0.67,0.52],[0.032,0.815,0.672,0.516],[0.04,0.809,0.515,0.05],[0.057,0.809,0.011,0.441],[0.054,0.812,0.01,0.441],[0.047,0.808,0.668,0.513],[0.037,0.804,0.671,0.513],[0.031,0.804,0.672,0.513],[0.016,0.798,0.677,0.512],[0.002,0.796,0.137,0.942],[0.006,0.816,0.488,0.821],[0.003,0.832,0.679,0.523],[0.004,0.855,0.678,0.529],[0.01,0.858,0.676,0.53],[0.014,0.856,0.675,0.529],[0.01,0.855,0.49,0.832],[-0.002,0.853,0.68,0.529],[-0.003,0.852,0.68,0.528],[-0.007,0.855,0.681,0.529],[-0.009,0.834,0.682,0.524],[-0.003,0.822,0.859,0.37],[-0.002,0.782,0.848,0.367],[0.004,0.789,0.653,0.267],[0.005,0.78,0.656,0.267],[0.001,0.773,0.656,0.269],[0.007,0.764,0.006,0.383],[0.001,0.764,0.442,0.128],[0.006,0.755,0.683,0.501],[0.018,0.784,0.677,0.508],[0.029,0.796,0.673,0.511],[0.064,0.804,0.014,0.44],[0.061,0.801,0.254,0.115],[0.042,0.803,0.408,0.071],[0.029,0.789,0.673,0.509],[-0.003,0.755,0.66,0.673],[-0.005,0.766,0.048,0.067],[-0.012,0.756,0.663,0.674],[-0.008,0.77,0.047,0.068],[-0.009,0.779,0.436,0.129],[-0.007,0.788,0.651,0.271],[-0.008,0.796,0.852,0.37],[-0.017,0.817,0.44,0.091],[-0.026,0.833,0.435,0.092],[-0.026,0.825,0.422,0.131],[-0.019,0.799,0.665,0.686],[-0.013,0.786,0.664,0.682],[-0.029,0.774,0.669,0.679],[-0.033,0.755,0.67,0.674],[-0.02,0.749,0.665,0.672],[-0.037,0.745,0.671,0.671],[-0.051,0.74,0.675,0.67],[-0.058,0.733,0.678,0.668],[-0.065,0.744,0.679,0.671],[-0.07,0.74,0.874,0.587],[-0.074,0.747,0.874,0.585],[-0.076,0.751,0.009,0.171],[-0.073,0.761,0.978,0.836],[-0.061,0.749,0.975,0.832],[-0.058,0.754,0.677,0.674],[-0.061,0.762,0.678,0.676],[-0.039,0.761,0.672,0.675],[-0.035,0.771,0.671,0.678],[-0.039,0.767,0.672,0.677],[-0.046,0.765,0.674,0.677],[-0.058,0.765,0.677,0.677],[-0.067,0.768,0.68,0.678],[-0.078,0.77,0.014,0.171],[-0.077,0.775,0.977,0.84],[-0.07,0.783,0.278,0.017],[-0.069,0.776,0.68,0.68],[-0.061,0.777,0.678,0.68],[-0.073,0.787,0.681,0.684],[-0.074,0.793,0.977,0.845],[-0.066,0.795,0.62,0.764],[-0.074,0.797,0.977,0.847],[-0.051,0.783,0.675,0.682],[-0.049,0.795,0.674,0.685],[-0.06,0.798,0.677,0.686],[-0.048,0.799,0.673,0.686],[-0.063,0.799,0.529,0.275],[-0.069,0.801,0.679,0.687],[-0.067,0.807,0.527,0.277],[-0.068,0.81,0.617,0.766],[-0.062,0.814,0.677,0.691],[-0.054,0.809,0.674,0.689],[-0.059,0.807,0.62,0.768],[-0.055,0.802,0.675,0.687],[-0.042,0.796,0.508,0.813],[-0.034,0.794,0.967,0.621],[-0.033,0.783,0.67,0.681],[-0.03,0.786,0.967,0.623],[-0.034,0.795,0.967,0.621],[-0.04,0.799,0.029,0.38],[-0.046,0.803,0.508,0.815],[-0.052,0.807,0.674,0.689],[-0.035,0.801,0.506,0.815],[-0.042,0.805,0.671,0.688],[-0.043,0.808,0.671,0.689],[-0.04,0.816,0.507,0.819],[-0.048,0.823,0.672,0.694],[-0.06,0.818,0.676,0.692],[-0.057,0.825,0.522,0.276],[-0.034,0.824,0.72,0.862],[-0.039,0.827,0.669,0.695],[-0.047,0.827,0.671,0.695],[-0.037,0.834,0.505,0.824],[-0.052,0.823,0.521,0.274],[-0.039,0.84,0.964,0.608],[-0.051,0.838,0.672,0.698],[-0.043,0.846,0.507,0.827],[-0.035,0.858,0.413,0.135],[-0.031,0.856,0.428,0.091],[-0.023,0.857,0.429,0.088],[-0.019,0.86,0.662,0.703],[-0.014,0.858,0.497,0.831],[-0.021,0.858,0.663,0.703],[-0.026,0.856,0.664,0.703],[-0.031,0.859,0.665,0.703],[-0.093,0.786,0.536,0.283],[-0.092,0.8,0.532,0.284],[-0.091,0.78,0.537,0.282],[-0.09,0.765,0.541,0.281],[-0.087,0.759,0.543,0.281],[-0.087,0.755,0.543,0.279],[-0.083,0.769,0.539,0.279],[-0.085,0.795,0.532,0.281],[-0.081,0.774,0.537,0.278],[-0.079,0.792,0.421,0.949],[-0.078,0.804,0.422,0.952],[-0.08,0.81,0.528,0.281],[-0.077,0.812,0.266,1.0],[-0.084,0.815,0.527,0.282],[-0.075,0.83,0.522,0.281],[-0.069,0.826,0.421,0.958],[-0.063,0.85,0.421,0.965],[-0.063,0.865,0.512,0.281],[-0.053,0.877,0.421,0.973],[-0.058,0.85,0.516,0.278],[-0.065,0.826,0.522,0.278],[-0.06,0.827,0.522,0.277],[-0.06,0.814,0.525,0.276],[-0.056,0.84,0.518,0.277],[-0.052,0.854,0.514,0.277],[-0.054,0.836,0.519,0.276],[-0.05,0.84,0.517,0.275],[-0.054,0.831,0.52,0.275],[-0.052,0.829,0.52,0.274],[-0.049,0.814,0.523,0.272],[-0.063,0.877,0.509,0.283],[-0.068,0.874,0.51,0.284],[-0.068,0.866,0.512,0.283],[-0.072,0.865,0.513,0.284],[-0.072,0.858,0.515,0.283],[-0.076,0.848,0.518,0.283],[-0.074,0.854,0.516,0.283],[-0.081,0.847,0.518,0.284],[-0.08,0.851,0.517,0.285],[-0.077,0.86,0.515,0.285],[-0.079,0.84,0.52,0.284],[-0.088,0.826,0.524,0.285],[-0.082,0.829,0.523,0.283],[-0.087,0.817,0.527,0.284],[-0.091,0.815,0.527,0.285],[-0.081,0.77,0.348,0.51],[-0.077,0.765,0.979,0.838],[-0.082,0.767,0.254,0.998],[-0.079,0.757,0.203,0.955],[-0.077,0.755,0.204,0.955],[-0.077,0.743,0.208,0.956],[-0.083,0.747,0.545,0.277],[-0.085,0.742,0.341,0.508],[-0.065,0.736,0.109,0.322],[-0.067,0.748,0.977,0.831],[-0.069,0.749,0.977,0.833],[-0.064,0.75,0.976,0.832],[-0.069,0.754,0.977,0.834],[-0.072,0.755,0.978,0.835],[-0.073,0.763,0.978,0.837],[-0.078,0.781,0.197,0.952],[-0.077,0.79,0.978,0.845],[-0.077,0.784,0.976,0.843],[-0.076,0.79,0.02,0.171],[-0.073,0.8,0.977,0.847],[-0.076,0.802,0.421,0.952],[-0.074,0.805,0.024,0.171],[-0.072,0.815,0.027,0.17],[-0.078,0.762,0.202,0.954],[-0.076,0.746,0.207,0.955],[-0.086,0.775,0.742,0.024],[-0.07,0.779,0.623,0.76],[-0.064,0.812,0.613,0.764],[-0.074,0.775,0.277,0.02],[-0.07,0.783,0.621,0.76],[-0.069,0.778,0.622,0.759],[-0.066,0.786,0.623,0.763],[-0.065,0.788,0.622,0.762],[-0.064,0.793,0.623,0.765],[-0.067,0.813,0.617,0.767],[-0.063,0.821,0.616,0.769],[-0.053,0.828,0.155,0.795],[-0.056,0.831,0.615,0.773],[-0.052,0.832,0.617,0.775],[-0.048,0.847,0.508,0.827],[-0.048,0.849,0.614,0.778],[-0.047,0.851,0.613,0.779],[-0.042,0.855,0.613,0.78],[-0.068,0.794,0.277,0.012],[-0.081,0.781,0.275,0.018],[-0.043,0.855,0.507,0.83],[-0.035,0.856,0.414,0.134],[-0.079,0.752,0.25,0.997],[-0.079,0.778,0.421,0.945],[-0.076,0.795,0.421,0.95],[-0.072,0.818,0.421,0.956],[-0.082,0.762,0.253,0.998],[-0.082,0.787,0.26,1.0],[-0.066,0.838,0.421,0.962],[-0.072,0.833,0.598,0.942],[-0.067,0.843,0.275,0.999],[-0.061,0.856,0.279,0.998],[-0.062,0.859,0.28,0.999],[-0.059,0.863,0.421,0.969],[-0.058,0.869,0.598,0.931],[-0.053,0.87,0.283,0.997],[-0.059,0.855,0.279,0.997],[-0.053,0.872,0.421,0.972],[-0.045,0.884,0.094,0.834],[-0.074,0.818,0.422,0.956],[-0.07,0.829,0.422,0.959],[-0.062,0.848,0.421,0.965],[-0.058,0.861,0.421,0.969],[-0.05,0.876,0.42,0.973],[-0.047,0.885,0.42,0.976],[-0.052,0.881,0.421,0.975],[-0.066,0.833,0.109,0.833],[-0.063,0.842,0.106,0.834],[-0.051,0.871,0.098,0.834],[-0.08,0.797,0.598,0.952],[-0.078,0.81,0.598,0.948],[-0.067,0.846,0.598,0.938],[0.01,0.758,0.053,0.068],[0.002,0.761,0.051,0.067],[0.008,0.761,0.443,0.127],[-0.002,0.769,0.048,0.069],[-0.012,0.775,0.045,0.067],[-0.013,0.777,0.044,0.068],[-0.017,0.786,0.434,0.131],[-0.018,0.785,0.042,0.068],[-0.015,0.782,0.043,0.069],[-0.021,0.792,0.04,0.068],[-0.022,0.8,0.037,0.067],[0.003,0.765,0.441,0.127],[-0.005,0.777,0.437,0.128],[-0.011,0.791,0.432,0.129],[-0.016,0.793,0.432,0.13],[-0.021,0.815,0.425,0.131],[-0.015,0.809,0.427,0.128],[-0.016,0.813,0.441,0.091],[-0.003,0.802,0.445,0.088],[-0.008,0.804,0.429,0.127],[-0.022,0.818,0.424,0.13],[-0.021,0.826,0.437,0.091],[-0.031,0.837,0.419,0.132],[-0.031,0.84,0.502,0.825],[-0.033,0.845,0.417,0.133],[-0.026,0.813,0.426,0.132],[-0.009,0.773,0.438,0.13],[-0.029,0.809,0.469,0.974],[-0.03,0.82,0.424,0.134],[-0.031,0.828,0.422,0.134],[-0.033,0.852,0.503,0.828],[-0.034,0.851,0.415,0.135],[-0.026,0.803,0.429,0.134],[-0.028,0.805,0.428,0.134],[-0.025,0.791,0.432,0.135],[-0.032,0.805,0.721,0.857],[-0.021,0.785,0.434,0.134],[-0.016,0.775,0.438,0.134],[-0.018,0.777,0.437,0.134],[-0.015,0.771,0.439,0.134],[-0.04,0.787,0.155,0.807],[-0.038,0.791,0.031,0.38],[-0.035,0.785,0.033,0.379],[-0.033,0.779,0.034,0.379],[-0.045,0.821,0.856,0.382],[-0.049,0.807,0.155,0.801],[-0.037,0.785,0.507,0.81],[-0.044,0.809,0.508,0.817],[-0.047,0.822,0.508,0.82],[-0.048,0.859,0.508,0.831],[-0.043,0.881,0.508,0.837],[-0.04,0.875,0.507,0.835],[-0.042,0.867,0.507,0.833],[-0.039,0.861,0.506,0.831],[-0.04,0.837,0.506,0.824],[-0.043,0.833,0.508,0.824],[-0.042,0.823,0.508,0.821],[-0.037,0.847,0.505,0.827],[-0.035,0.872,0.505,0.834],[-0.035,0.868,0.504,0.833],[-0.034,0.862,0.504,0.831],[-0.034,0.877,0.504,0.835],[-0.032,0.872,0.503,0.834],[-0.029,0.877,0.503,0.836],[-0.023,0.882,0.501,0.837],[0.018,0.881,0.49,0.84],[-0.012,0.877,0.498,0.836],[-0.023,0.869,0.5,0.833],[-0.01,0.862,0.496,0.832],[-0.005,0.871,0.496,0.835],[-0.003,0.86,0.494,0.832],[-0.001,0.872,0.495,0.836],[0.004,0.879,0.494,0.838],[0.007,0.881,0.493,0.839],[0.013,0.883,0.491,0.84],[0.019,0.873,0.489,0.838],[0.022,0.872,0.488,0.838],[0.029,0.864,0.485,0.836],[0.034,0.857,0.484,0.835],[0.041,0.852,0.481,0.834],[0.038,0.85,0.483,0.832],[0.046,0.848,0.48,0.833],[0.049,0.848,0.479,0.833],[0.042,0.854,0.481,0.834],[0.053,0.847,0.478,0.833],[0.061,0.843,0.476,0.832],[0.07,0.839,0.473,0.831],[-0.043,0.814,0.024,0.381],[-0.042,0.812,0.025,0.38],[-0.042,0.821,0.022,0.38],[-0.028,0.795,0.469,0.978],[-0.03,0.811,0.854,0.377],[-0.017,0.822,0.438,0.09],[-0.014,0.802,0.853,0.372],[-0.006,0.785,0.849,0.368],[-0.011,0.811,0.442,0.089],[-0.001,0.786,0.653,0.269],[0.004,0.768,0.658,0.269],[0.008,0.77,0.659,0.267],[0.015,0.762,0.006,0.387],[0.003,0.795,0.137,0.942],[-0.001,0.802,0.445,0.087],[-0.007,0.819,0.858,0.371],[-0.012,0.822,0.858,0.372],[-0.016,0.844,0.864,0.375],[0.003,0.819,0.859,0.368],[0.005,0.805,0.855,0.367],[0.008,0.813,0.857,0.366],[-0.001,0.843,0.865,0.371],[0.007,0.849,0.867,0.369],[0.013,0.852,0.868,0.368],[0.009,0.832,0.489,0.825],[0.019,0.83,0.863,0.364],[0.009,0.811,0.487,0.82],[0.009,0.794,0.448,0.085],[0.007,0.789,0.485,0.814],[0.008,0.78,0.484,0.811],[0.013,0.774,0.482,0.81],[0.014,0.77,0.481,0.809],[0.012,0.779,0.848,0.363],[0.007,0.781,0.484,0.811],[0.015,0.796,0.853,0.363],[0.015,0.807,0.485,0.82],[0.022,0.833,0.863,0.363],[0.018,0.807,0.856,0.363],[0.012,0.8,0.485,0.818],[0.017,0.809,0.857,0.362],[0.02,0.817,0.859,0.363],[0.021,0.83,0.863,0.363],[-0.029,0.797,0.72,0.854],[-0.026,0.782,0.72,0.85],[-0.023,0.776,0.469,0.984],[-0.029,0.801,0.47,0.977],[-0.037,0.83,0.964,0.611],[-0.037,0.811,0.966,0.616],[-0.027,0.788,0.47,0.98],[0.016,0.762,0.006,0.388],[0.004,0.774,0.657,0.268],[0.003,0.799,0.446,0.087],[0.002,0.812,0.646,0.266],[-0.002,0.817,0.644,0.267],[0.0,0.834,0.64,0.265],[-0.005,0.828,0.641,0.267],[-0.014,0.817,0.643,0.271],[0.012,0.765,0.66,0.266],[0.004,0.792,0.486,0.814],[0.007,0.8,0.487,0.817],[0.016,0.829,0.486,0.825],[0.017,0.84,0.487,0.829],[0.014,0.858,0.489,0.833],[0.021,0.848,0.487,0.831],[0.019,0.867,0.488,0.836],[0.025,0.854,0.486,0.833],[0.011,0.87,0.491,0.836],[0.008,0.866,0.492,0.835],[0.001,0.861,0.493,0.833],[0.004,0.847,0.492,0.829],[-0.001,0.847,0.493,0.829],[0.012,0.839,0.488,0.828],[0.013,0.819,0.486,0.822],[0.012,0.812,0.486,0.821],[0.004,0.84,0.491,0.827],[-0.03,0.79,0.721,0.853],[-0.036,0.82,0.721,0.861],[0.011,0.791,0.139,0.943],[0.019,0.789,0.142,0.943],[-0.073,0.868,0.06,0.208],[-0.022,0.845,0.864,0.377],[-0.018,0.855,0.867,0.376],[-0.029,0.866,0.426,0.089],[-0.031,0.862,0.426,0.091],[-0.028,0.86,0.427,0.09],[-0.019,0.842,0.433,0.088],[-0.007,0.846,0.433,0.085],[-0.01,0.828,0.437,0.087],[-0.024,0.833,0.435,0.091],[-0.011,0.812,0.441,0.089],[-0.006,0.806,0.443,0.087],[-0.025,0.827,0.437,0.092],[-0.029,0.843,0.432,0.092],[-0.028,0.852,0.429,0.09],[-0.027,0.845,0.431,0.09],[-0.025,0.838,0.433,0.09],[0.043,0.871,0.347,0.875],[0.044,0.873,0.348,0.875],[0.047,0.864,0.346,0.877],[0.047,0.86,0.346,0.878],[0.049,0.858,0.346,0.879],[0.052,0.855,0.346,0.88],[0.05,0.863,0.347,0.878],[0.053,0.849,0.833,0.205],[0.054,0.843,0.344,0.883],[0.026,0.881,0.578,0.023],[0.021,0.879,0.578,0.024],[0.03,0.865,0.583,0.025],[0.039,0.869,0.583,0.021],[0.044,0.851,0.833,0.208],[0.078,0.739,0.511,0.768],[0.083,0.743,0.513,0.768],[0.083,0.747,0.514,0.768],[0.079,0.746,0.513,0.767],[0.083,0.756,0.516,0.766],[0.082,0.765,0.826,0.789],[0.081,0.771,0.825,0.791],[0.082,0.773,0.839,0.452],[0.074,0.759,0.515,0.763],[0.059,0.741,0.509,0.762],[0.056,0.739,0.508,0.761],[0.076,0.768,0.517,0.762],[0.094,0.739,0.841,0.462],[0.087,0.727,0.838,0.465],[0.089,0.744,0.84,0.461],[0.094,0.741,0.841,0.462],[0.095,0.748,0.842,0.46],[0.097,0.747,0.842,0.461],[0.099,0.75,0.845,0.462],[0.1,0.76,0.845,0.458],[0.098,0.766,0.844,0.456],[0.094,0.758,0.842,0.457],[0.09,0.754,0.841,0.458],[0.088,0.751,0.84,0.458],[0.09,0.763,0.841,0.456],[0.089,0.771,0.842,0.453],[0.087,0.769,0.84,0.453],[0.083,0.778,0.84,0.451],[0.089,0.78,0.842,0.451],[0.094,0.786,0.16,0.915],[0.091,0.793,0.845,0.448],[0.089,0.798,0.584,0.615],[0.085,0.803,0.844,0.445],[0.087,0.794,0.163,0.915],[0.079,0.789,0.164,0.917],[0.086,0.76,0.84,0.456],[0.08,0.78,0.839,0.45],[0.078,0.79,0.839,0.446],[0.076,0.796,0.733,0.711],[0.07,0.803,0.732,0.708],[0.078,0.8,0.84,0.444],[0.079,0.811,0.842,0.442],[0.079,0.805,0.167,0.914],[0.081,0.81,0.843,0.442],[0.078,0.816,0.843,0.44],[0.071,0.825,0.842,0.437],[0.076,0.82,0.842,0.439],[0.072,0.833,0.842,0.434],[0.071,0.828,0.842,0.436],[0.07,0.814,0.839,0.439],[0.068,0.814,0.171,0.916],[0.071,0.817,0.84,0.438],[0.082,0.817,0.837,0.437],[0.077,0.829,0.841,0.434],[0.085,0.813,0.845,0.796],[0.087,0.808,0.835,0.438],[0.079,0.825,0.839,0.435],[0.072,0.841,0.513,0.566],[0.08,0.842,0.83,0.198],[0.07,0.847,0.844,0.43],[0.074,0.852,0.845,0.429],[0.083,0.828,0.846,0.438],[0.089,0.81,0.846,0.444],[0.094,0.809,0.847,0.445],[0.101,0.794,0.848,0.451],[0.104,0.796,0.849,0.451],[0.066,0.753,0.987,0.661],[0.078,0.781,0.825,0.794],[0.075,0.774,0.989,0.936],[0.071,0.798,0.825,0.799],[0.069,0.799,0.016,0.44],[0.074,0.793,0.273,0.195],[0.061,0.796,0.277,0.197],[0.054,0.802,0.279,0.196],[0.038,0.814,0.171,0.842],[0.037,0.817,0.172,0.843],[0.033,0.828,0.414,0.075],[0.045,0.814,0.284,0.198],[0.036,0.823,0.287,0.198],[0.048,0.809,0.283,0.198],[0.059,0.799,0.278,0.198],[0.066,0.796,0.256,0.115],[0.059,0.806,0.013,0.441],[0.052,0.812,0.25,0.115],[0.049,0.819,0.008,0.441],[0.044,0.823,0.246,0.115],[0.042,0.83,0.004,0.44],[0.043,0.83,0.004,0.44],[0.043,0.839,0.415,0.079],[0.086,0.751,0.839,0.458],[0.056,0.805,0.252,0.115],[0.049,0.814,0.249,0.115],[0.1,0.776,0.733,0.721],[0.101,0.774,0.87,0.983],[0.1,0.777,0.157,0.915],[0.104,0.78,0.735,0.72],[0.105,0.781,0.849,0.785],[0.097,0.784,0.867,0.984],[0.096,0.794,0.848,0.79],[0.113,0.771,0.734,0.725],[0.093,0.781,0.159,0.916],[0.099,0.787,0.736,0.717],[0.108,0.779,0.848,0.783],[0.094,0.795,0.737,0.714],[0.088,0.804,0.166,0.913],[0.07,0.806,0.733,0.707],[0.08,0.79,0.732,0.713],[0.087,0.783,0.732,0.716],[0.091,0.801,0.848,0.793],[0.108,0.771,0.733,0.724],[0.094,0.779,0.732,0.719],[0.063,0.82,0.023,0.129],[0.051,0.824,0.41,0.078],[0.058,0.816,0.407,0.079],[0.06,0.83,0.02,0.128],[0.029,0.853,0.42,0.079],[0.033,0.838,0.417,0.077],[0.041,0.822,0.412,0.075],[0.029,0.822,0.414,0.073],[0.033,0.811,0.411,0.071],[0.036,0.814,0.411,0.073],[0.036,0.812,0.411,0.072],[0.043,0.804,0.408,0.072],[0.049,0.798,0.406,0.071],[0.042,0.819,0.754,0.075],[0.047,0.802,0.171,0.837],[0.034,0.818,0.512,0.05],[0.029,0.817,0.511,0.048],[0.03,0.83,0.508,0.051],[0.053,0.794,0.521,0.05],[0.054,0.795,0.17,0.835],[0.049,0.799,0.519,0.05],[0.059,0.838,0.018,0.127],[0.064,0.823,0.023,0.127],[0.088,0.804,0.513,0.554],[0.081,0.819,0.513,0.559],[0.074,0.834,0.513,0.563],[0.064,0.844,0.832,0.202],[0.043,0.854,0.834,0.208],[0.068,0.847,0.83,0.201],[0.064,0.854,0.829,0.204],[0.064,0.861,0.827,0.205],[0.056,0.877,0.825,0.209],[0.059,0.88,0.824,0.209],[0.071,0.859,0.826,0.203],[0.083,0.839,0.828,0.197],[0.091,0.828,0.828,0.193],[0.098,0.817,0.829,0.189],[0.104,0.805,0.829,0.185],[0.102,0.811,0.829,0.187],[0.099,0.817,0.827,0.189],[0.082,0.847,0.825,0.198],[0.082,0.854,0.824,0.199],[0.091,0.84,0.825,0.195],[0.1,0.824,0.826,0.19],[0.108,0.814,0.825,0.185],[0.108,0.822,0.822,0.186],[0.115,0.823,0.142,0.137],[0.109,0.829,0.11,0.014],[0.108,0.83,0.145,0.134],[0.103,0.834,0.146,0.134]],"cyjg":[[-0.108,0.826,0.117,0.05],[-0.115,0.811,0.705,0.987],[-0.105,0.832,0.703,0.995],[-0.108,0.836,0.696,0.642],[-0.115,0.771,0.611,0.568],[-0.108,0.782,0.587,0.568],[-0.031,0.739,0.994,0.898],[-0.11,0.87,0.468,0.194],[-0.097,0.869,0.474,0.198],[-0.088,0.88,0.478,0.196],[-0.109,0.843,0.464,0.202],[-0.115,0.826,0.697,0.872],[-0.107,0.874,0.705,0.409],[-0.047,0.758,0.474,0.981],[-0.093,0.803,0.495,0.97],[-0.073,0.775,0.486,0.979],[-0.05,0.747,0.476,0.99],[-0.039,0.733,0.471,0.994],[-0.069,0.761,0.484,0.988],[-0.07,0.748,0.485,0.996],[-0.076,0.775,0.776,0.967],[-0.085,0.752,0.49,0.99],[-0.091,0.755,0.492,0.99],[-0.074,0.752,0.487,0.997],[-0.069,0.749,0.485,0.998],[-0.075,0.765,0.912,0.495],[-0.099,0.762,0.494,0.987],[-0.096,0.765,0.493,0.986],[-0.104,0.773,0.495,0.985],[-0.101,0.783,0.703,0.912],[-0.106,0.787,0.498,0.982],[-0.103,0.797,0.499,0.98],[-0.094,0.802,0.71,0.914],[-0.085,0.787,0.492,0.979],[-0.105,0.83,0.508,0.97],[0.069,0.772,0.794,0.274],[0.036,0.747,0.779,0.271],[0.025,0.732,0.773,0.268],[0.04,0.734,0.781,0.259],[0.045,0.733,0.785,0.254],[0.061,0.746,0.609,0.132],[0.046,0.722,0.788,0.236],[0.008,0.701,0.775,0.226],[0.063,0.736,0.794,0.242],[0.07,0.751,0.795,0.255],[0.081,0.749,0.798,0.261],[0.07,0.767,0.601,0.131],[0.092,0.759,0.802,0.266],[0.098,0.76,0.805,0.265],[0.101,0.775,0.806,0.272],[0.08,0.78,0.813,0.604],[0.092,0.797,0.913,0.381],[0.103,0.792,0.595,0.151],[0.106,0.784,0.807,0.273],[0.102,0.8,0.808,0.276],[0.093,0.804,0.807,0.277],[0.083,0.791,0.802,0.276],[0.085,0.792,0.801,0.28],[0.088,0.793,0.803,0.278],[0.098,0.817,0.586,0.149],[0.093,0.754,0.66,0.048],[0.106,0.787,0.344,0.274],[0.101,0.799,0.339,0.276],[0.1,0.784,0.344,0.279],[0.092,0.8,0.337,0.279],[0.099,0.818,0.333,0.274],[0.115,0.801,0.002,0.886],[0.112,0.804,0.339,0.266],[0.104,0.836,0.73,0.422],[0.1,0.825,0.33,0.271],[0.103,0.84,0.323,0.264],[0.112,0.827,0.027,0.804],[0.111,0.815,0.03,0.807],[0.104,0.858,0.018,0.796],[0.097,0.843,0.018,0.808],[0.09,0.872,0.008,0.804],[0.089,0.854,0.012,0.81],[0.077,0.884,0.0,0.807],[0.098,0.808,0.808,0.758],[0.111,0.838,0.727,0.424],[0.102,0.849,0.727,0.418],[0.093,0.88,0.725,0.407],[0.103,0.853,0.73,0.417],[-0.108,0.737,0.612,0.556],[-0.111,0.734,0.611,0.555],[-0.106,0.744,0.604,0.558],[-0.106,0.729,0.601,0.552],[-0.108,0.748,0.601,0.559],[-0.11,0.803,0.601,0.579],[-0.103,0.787,0.704,0.911],[-0.11,0.804,0.605,0.579],[-0.106,0.806,0.594,0.579],[-0.107,0.816,0.605,0.584],[-0.104,0.823,0.605,0.587],[-0.089,0.724,0.147,0.207],[-0.1,0.752,0.684,0.115],[-0.1,0.755,0.684,0.127],[-0.092,0.747,0.687,0.123],[-0.09,0.735,0.692,0.123],[-0.091,0.74,0.69,0.125],[-0.111,0.831,0.699,0.641],[-0.102,0.846,0.692,0.642],[-0.097,0.862,0.685,0.642],[-0.107,0.825,0.971,0.954],[-0.048,0.721,0.904,0.658],[-0.004,0.7,0.894,0.64],[-0.005,0.701,0.892,0.641],[0.002,0.701,0.891,0.638],[-0.051,0.73,0.895,0.66],[-0.059,0.731,0.904,0.664],[-0.068,0.743,0.901,0.668],[-0.055,0.743,0.892,0.665],[-0.071,0.765,0.955,0.082],[-0.081,0.776,0.9,0.681],[-0.083,0.804,0.248,0.746],[-0.092,0.846,0.893,0.705],[-0.088,0.849,0.933,0.901],[-0.093,0.833,0.899,0.701],[-0.1,0.849,0.895,0.708],[-0.107,0.845,0.912,0.709],[-0.107,0.852,0.903,0.71],[-0.088,0.802,0.248,0.748],[-0.087,0.782,0.918,0.685],[-0.091,0.786,0.963,0.09],[-0.112,0.848,0.916,0.711],[-0.112,0.801,0.316,0.268],[-0.084,0.76,0.742,0.939],[-0.094,0.781,0.733,0.942],[-0.102,0.799,0.726,0.942],[-0.089,0.78,0.963,0.087],[-0.014,0.726,0.984,0.084],[-0.059,0.77,0.948,0.085],[-0.031,0.764,0.972,0.074],[-0.009,0.763,0.981,0.07],[-0.11,0.773,0.95,0.925],[-0.098,0.807,0.586,0.579],[-0.095,0.788,0.938,0.922],[-0.094,0.772,0.592,0.566],[-0.087,0.745,0.936,0.938],[-0.09,0.775,0.932,0.928],[-0.087,0.755,0.935,0.935],[-0.081,0.746,0.932,0.938],[-0.074,0.736,0.932,0.943],[-0.091,0.818,0.925,0.914],[-0.086,0.828,0.925,0.91],[-0.099,0.833,0.941,0.905],[-0.094,0.844,0.939,0.901],[-0.086,0.86,0.933,0.896],[-0.079,0.871,0.929,0.893],[-0.076,0.856,0.926,0.899],[-0.079,0.839,0.959,0.109],[-0.084,0.833,0.925,0.908],[-0.063,0.875,0.92,0.892],[-0.066,0.876,0.923,0.891],[-0.069,0.875,0.926,0.891],[-0.078,0.725,0.592,0.548],[-0.066,0.718,0.589,0.544],[-0.097,0.77,0.6,0.118],[-0.092,0.716,0.581,0.115],[-0.057,0.807,0.888,0.165],[-0.024,0.796,0.888,0.152],[-0.007,0.784,0.89,0.144],[0.013,0.783,0.838,0.015],[-0.002,0.804,0.883,0.146],[0.019,0.811,0.877,0.139],[0.043,0.783,0.884,0.127],[0.025,0.755,0.896,0.131],[0.069,0.769,0.601,0.132],[0.064,0.802,0.874,0.122],[0.082,0.827,0.864,0.117],[0.066,0.833,0.864,0.125],[0.019,0.85,0.864,0.144],[-0.017,0.842,0.871,0.155],[-0.066,0.844,0.877,0.173],[-0.08,0.861,0.873,0.18],[-0.062,0.868,0.867,0.174],[-0.051,0.864,0.868,0.17],[-0.042,0.875,0.863,0.168],[-0.039,0.867,0.865,0.166],[-0.027,0.868,0.863,0.162],[-0.036,0.876,0.862,0.166],[-0.015,0.875,0.86,0.158],[-0.016,0.872,0.861,0.158],[-0.002,0.874,0.858,0.154],[0.005,0.868,0.86,0.151],[0.026,0.869,0.857,0.144],[0.012,0.877,0.856,0.15],[0.028,0.872,0.855,0.144],[0.034,0.879,0.852,0.143],[0.043,0.864,0.856,0.137],[0.049,0.879,0.85,0.138],[0.036,0.88,0.851,0.143],[0.071,0.864,0.853,0.128],[0.064,0.858,0.856,0.129],[0.078,0.86,0.853,0.124],[-0.077,0.728,0.591,0.549],[-0.085,0.744,0.592,0.555],[-0.069,0.735,0.93,0.944],[-0.098,0.798,0.59,0.576],[-0.097,0.844,0.586,0.592],[-0.094,0.844,0.583,0.591],[-0.085,0.877,0.58,0.604],[-0.089,0.763,0.708,0.929],[-0.069,0.755,0.908,0.494],[-0.062,0.751,0.906,0.492],[-0.075,0.769,0.261,0.747],[-0.084,0.779,0.96,0.088],[-0.081,0.778,0.96,0.086],[-0.083,0.812,0.245,0.75],[-0.086,0.815,0.243,0.746],[-0.083,0.83,0.238,0.749],[-0.104,0.781,0.702,0.914],[-0.095,0.796,0.708,0.913],[-0.081,0.79,0.921,0.493],[-0.078,0.832,0.936,0.488],[-0.067,0.864,0.947,0.486],[-0.069,0.834,0.937,0.486],[-0.05,0.875,0.848,0.784],[-0.064,0.838,0.938,0.483],[-0.069,0.81,0.928,0.484],[-0.037,0.88,0.954,0.474],[-0.043,0.872,0.951,0.476],[-0.042,0.849,0.943,0.475],[-0.045,0.832,0.937,0.477],[-0.041,0.82,0.644,0.025],[-0.039,0.815,0.93,0.476],[-0.032,0.809,0.928,0.474],[-0.046,0.866,0.949,0.478],[-0.054,0.849,0.943,0.48],[-0.05,0.843,0.941,0.478],[-0.084,0.773,0.96,0.085],[-0.087,0.807,0.962,0.097],[-0.084,0.793,0.959,0.093],[-0.084,0.842,0.962,0.11],[-0.08,0.796,0.958,0.094],[-0.077,0.824,0.957,0.104],[-0.07,0.863,0.958,0.118],[-0.07,0.832,0.955,0.107],[-0.053,0.88,0.953,0.126],[-0.064,0.844,0.954,0.112],[-0.057,0.846,0.951,0.114],[-0.06,0.825,0.951,0.106],[-0.083,0.817,0.762,0.971],[-0.061,0.777,0.949,0.088],[-0.068,0.78,0.951,0.089],[-0.052,0.767,0.945,0.085],[0.053,0.738,0.912,0.345],[0.074,0.766,0.602,0.135],[0.088,0.815,0.928,0.372],[0.081,0.775,0.915,0.365],[0.085,0.782,0.908,0.376],[0.09,0.806,0.92,0.376],[0.092,0.783,0.906,0.381],[0.088,0.774,0.904,0.378],[0.078,0.772,0.905,0.374],[0.076,0.759,0.904,0.368],[0.085,0.759,0.901,0.373],[-0.069,0.785,0.772,0.984],[-0.067,0.797,0.768,0.986],[-0.075,0.808,0.765,0.98],[-0.112,0.844,0.287,0.174],[-0.104,0.841,0.69,0.875],[-0.055,0.847,0.845,0.794],[-0.055,0.806,0.951,0.099],[-0.062,0.815,0.952,0.102],[-0.06,0.835,0.844,0.8],[-0.049,0.813,0.307,0.994],[-0.053,0.834,0.315,0.996],[-0.053,0.823,0.311,0.993],[-0.046,0.805,0.304,0.991],[-0.047,0.845,0.635,0.029],[-0.046,0.868,0.628,0.033],[-0.043,0.882,0.624,0.034],[-0.024,0.875,0.861,0.162],[0.006,0.865,0.876,0.019],[0.004,0.884,0.881,0.021],[0.006,0.849,0.872,0.019],[0.003,0.835,0.868,0.017],[0.001,0.825,0.865,0.016],[0.012,0.873,0.874,0.022],[0.02,0.86,0.868,0.024],[0.015,0.839,0.861,0.021],[0.032,0.865,0.869,0.03],[0.038,0.825,0.853,0.029],[0.031,0.828,0.855,0.026],[0.058,0.87,0.89,0.618],[0.034,0.87,0.882,0.613],[0.044,0.85,0.881,0.621],[0.035,0.864,0.881,0.615],[0.054,0.862,0.887,0.619],[0.053,0.876,0.889,0.615],[0.057,0.865,0.888,0.619],[0.06,0.848,0.887,0.625],[0.062,0.841,0.81,0.58],[0.062,0.838,0.886,0.628],[0.062,0.814,0.881,0.635],[0.056,0.819,0.88,0.633],[0.059,0.797,0.878,0.64],[0.063,0.808,0.882,0.638],[0.055,0.789,0.876,0.642],[0.114,0.747,0.312,0.249],[0.108,0.786,0.327,0.254],[0.109,0.8,0.333,0.259],[0.103,0.811,0.337,0.255],[0.099,0.83,0.344,0.254],[0.102,0.828,0.341,0.249],[0.098,0.839,0.347,0.256],[0.107,0.811,0.337,0.256],[0.107,0.755,0.316,0.256],[0.104,0.772,0.323,0.255],[0.109,0.768,0.321,0.257],[0.113,0.767,0.669,0.179],[0.112,0.875,0.705,0.195],[0.115,0.869,0.705,0.19],[0.105,0.818,0.008,0.891],[0.104,0.824,0.01,0.891],[0.086,0.851,0.822,0.58],[0.099,0.849,0.014,0.9],[0.095,0.837,0.824,0.586],[0.095,0.833,0.003,0.902],[0.082,0.719,0.621,0.14],[0.096,0.731,0.618,0.149],[0.088,0.723,0.618,0.138],[0.084,0.738,0.613,0.14],[0.095,0.808,0.589,0.148],[0.08,0.744,0.611,0.138],[0.078,0.738,0.614,0.138],[0.08,0.796,0.592,0.138],[0.078,0.768,0.602,0.136],[0.09,0.829,0.581,0.147],[0.099,0.78,0.6,0.149],[0.102,0.76,0.607,0.151],[0.103,0.777,0.825,0.609],[0.101,0.735,0.616,0.15],[0.074,0.843,0.575,0.139],[0.07,0.824,0.581,0.135],[0.051,0.871,0.563,0.131],[0.06,0.845,0.573,0.131],[0.067,0.813,0.585,0.133],[0.073,0.808,0.587,0.134],[0.074,0.786,0.595,0.134],[0.076,0.798,0.59,0.132],[0.074,0.813,0.585,0.132],[0.075,0.78,0.597,0.132],[0.06,0.759,0.605,0.13],[0.069,0.767,0.602,0.132],[0.068,0.752,0.606,0.133],[0.074,0.72,0.571,0.997],[0.061,0.715,0.576,0.998],[0.095,0.72,0.817,0.629],[0.1,0.792,0.823,0.603],[0.087,0.797,0.816,0.598],[0.084,0.745,0.813,0.617],[0.078,0.749,0.81,0.615],[0.067,0.838,0.812,0.582],[0.069,0.802,0.81,0.594],[0.082,0.848,0.819,0.58],[0.067,0.878,0.817,0.568],[0.086,0.863,0.823,0.576],[0.104,0.797,0.824,0.601],[0.11,0.762,0.828,0.615],[0.094,0.715,0.818,0.631],[0.065,0.783,0.806,0.601],[0.069,0.721,0.619,0.134],[0.1,0.738,0.609,0.171],[0.091,0.736,0.612,0.17],[0.103,0.744,0.607,0.169],[0.108,0.746,0.613,0.766],[0.112,0.757,0.613,0.77],[0.108,0.78,0.614,0.779],[0.107,0.79,0.616,0.784],[0.107,0.751,0.615,0.768],[0.1,0.743,0.613,0.763],[0.113,0.742,0.312,0.259],[0.077,0.753,0.625,0.977],[0.068,0.732,0.632,0.975],[0.068,0.731,0.632,0.974],[0.108,0.869,0.65,0.052],[0.083,0.882,0.64,0.053],[0.097,0.869,0.647,0.054],[0.093,0.879,0.646,0.06],[0.008,0.796,0.458,0.633],[0.009,0.79,0.459,0.631],[-0.0,0.78,0.455,0.628],[0.015,0.805,0.848,0.017],[0.068,0.786,0.651,0.997],[0.064,0.779,0.654,0.996],[0.092,0.844,0.988,0.57],[0.082,0.852,0.987,0.562],[0.02,0.794,0.842,0.019],[0.018,0.799,0.845,0.018],[0.027,0.816,0.851,0.023],[0.021,0.816,0.851,0.021],[0.026,0.808,0.847,0.023],[0.023,0.82,0.465,0.642],[0.016,0.855,0.463,0.654],[0.011,0.873,0.46,0.661],[0.012,0.828,0.461,0.644],[0.015,0.818,0.462,0.641],[0.036,0.811,0.848,0.028],[0.033,0.809,0.847,0.026],[0.03,0.798,0.843,0.024],[0.045,0.83,0.33,0.998],[0.047,0.812,0.323,0.999],[0.046,0.841,0.333,1.0],[0.044,0.862,0.259,0.317],[0.039,0.852,0.262,0.314],[0.028,0.88,0.252,0.312],[0.043,0.848,0.88,0.621],[0.004,0.802,0.435,0.961],[0.009,0.813,0.431,0.96],[0.01,0.845,0.42,0.963],[0.005,0.832,0.424,0.966],[-0.001,0.82,0.428,0.969],[0.013,0.845,0.619,0.974]],"ljy":[[-0.115,0.839,0.296,0.114],[-0.112,0.849,0.291,0.115],[-0.115,0.844,0.292,0.111],[-0.115,0.832,0.296,0.11],[-0.076,0.76,0.927,0.098],[-0.066,0.736,0.933,0.106],[-0.072,0.776,0.928,0.091],[-0.109,0.882,0.549,0.391],[-0.101,0.883,0.552,0.393],[-0.102,0.877,0.554,0.398],[-0.106,0.866,0.546,0.396],[-0.115,0.865,0.867,0.054],[-0.108,0.875,0.861,0.053],[-0.081,0.733,0.961,0.275],[-0.096,0.752,0.54,0.012],[-0.035,0.735,0.952,0.404],[-0.05,0.761,0.944,0.414],[-0.067,0.778,0.743,0.83],[-0.039,0.739,0.949,0.403],[-0.085,0.756,0.597,0.713],[-0.089,0.781,0.047,0.023],[-0.092,0.796,0.672,0.013],[-0.081,0.786,0.777,0.837],[-0.078,0.785,0.604,0.698],[-0.071,0.773,0.598,0.703],[-0.09,0.769,0.604,0.708],[-0.089,0.761,0.601,0.711],[-0.07,0.76,0.593,0.708],[0.055,0.767,0.832,0.011],[0.071,0.776,0.84,0.012],[0.078,0.768,0.581,0.582],[0.077,0.772,0.841,0.015],[0.037,0.736,0.241,0.263],[0.058,0.728,0.762,0.633],[0.052,0.74,0.759,0.638],[0.094,0.737,0.802,0.812],[0.102,0.75,0.026,0.53],[0.106,0.768,0.019,0.528],[0.103,0.732,0.035,0.528],[0.096,0.728,0.06,0.26],[0.081,0.79,0.623,0.328],[0.093,0.805,0.565,0.561],[0.074,0.778,0.56,0.576],[0.081,0.779,0.621,0.323],[0.089,0.758,0.26,0.735],[0.081,0.746,0.265,0.738],[0.078,0.739,0.27,0.74],[0.066,0.738,0.27,0.745],[0.115,0.769,0.973,0.343],[0.114,0.834,0.963,0.383],[0.111,0.861,0.914,0.21],[0.097,0.792,0.325,0.037],[0.093,0.778,0.321,0.04],[0.072,0.763,0.627,0.036],[0.099,0.763,0.315,0.039],[0.108,0.763,0.314,0.036],[0.113,0.754,0.859,0.597],[0.108,0.74,0.305,0.042],[0.102,0.737,0.814,0.811],[0.097,0.763,0.315,0.043],[0.094,0.765,0.316,0.043],[0.083,0.755,0.315,0.05],[0.1,0.753,0.311,0.046],[0.112,0.741,0.303,0.051],[-0.089,0.737,0.311,0.822],[-0.099,0.765,0.323,0.819],[-0.111,0.791,0.471,0.58],[-0.108,0.808,0.478,0.581],[-0.106,0.807,0.809,0.296],[-0.104,0.816,0.481,0.578],[-0.101,0.811,0.478,0.575],[-0.106,0.79,0.47,0.576],[-0.106,0.762,0.459,0.58],[-0.112,0.76,0.459,0.582],[-0.113,0.841,0.813,0.31],[-0.107,0.849,0.807,0.313],[-0.106,0.835,0.807,0.307],[-0.105,0.822,0.808,0.302],[-0.103,0.809,0.807,0.297],[-0.112,0.81,0.812,0.297],[-0.113,0.797,0.812,0.292],[-0.111,0.774,0.809,0.283],[-0.11,0.741,0.807,0.269],[-0.115,0.732,0.965,0.426],[-0.104,0.727,0.976,0.484],[-0.103,0.75,0.978,0.494],[-0.096,0.732,0.972,0.487],[-0.111,0.767,0.983,0.5],[-0.105,0.773,0.981,0.503],[-0.095,0.769,0.975,0.504],[-0.079,0.765,0.967,0.505],[-0.085,0.777,0.78,0.85],[-0.089,0.792,0.775,0.852],[-0.111,0.788,0.986,0.507],[-0.113,0.779,0.986,0.503],[-0.112,0.807,0.99,0.514],[-0.109,0.803,0.649,0.224],[-0.098,0.799,0.52,0.014],[-0.099,0.729,0.622,0.207],[-0.106,0.757,0.633,0.213],[-0.101,0.745,0.873,0.69],[-0.103,0.779,0.638,0.221],[-0.106,0.801,0.647,0.224],[-0.11,0.793,0.65,0.219],[-0.104,0.799,0.647,0.222],[-0.103,0.748,0.63,0.209],[-0.097,0.732,0.623,0.206],[0.069,0.76,0.226,0.27],[0.051,0.759,0.229,0.262],[0.073,0.762,0.228,0.272],[-0.059,0.736,0.799,0.859],[-0.066,0.744,0.796,0.849],[-0.063,0.759,0.792,0.84],[-0.083,0.785,0.779,0.846],[-0.081,0.79,0.778,0.842],[-0.077,0.789,0.679,0.926],[-0.085,0.785,0.775,0.84],[-0.086,0.793,0.776,0.842],[-0.081,0.774,0.782,0.85],[-0.09,0.805,0.863,0.715],[-0.094,0.803,0.77,0.85],[-0.095,0.811,0.766,0.86],[-0.101,0.818,0.762,0.867],[-0.108,0.822,0.761,0.867],[-0.105,0.829,0.874,0.724],[-0.096,0.82,0.762,0.863],[-0.101,0.821,0.761,0.862],[-0.099,0.812,0.765,0.856],[-0.111,0.821,0.541,0.734],[-0.098,0.742,0.534,0.765],[-0.101,0.77,0.869,0.701],[-0.103,0.763,0.876,0.697],[-0.084,0.857,0.861,0.736],[-0.077,0.882,0.859,0.746],[-0.088,0.824,0.862,0.723],[-0.092,0.763,0.863,0.699],[-0.088,0.798,0.862,0.713],[-0.092,0.743,0.863,0.691],[-0.089,0.755,0.037,0.021],[-0.087,0.747,0.034,0.017],[-0.093,0.744,0.031,0.026],[-0.092,0.757,0.037,0.026],[-0.094,0.782,0.046,0.03],[-0.092,0.789,0.049,0.028],[-0.046,0.77,0.947,0.494],[-0.076,0.803,0.685,0.928],[-0.053,0.798,0.949,0.482],[-0.048,0.821,0.967,0.086],[-0.072,0.815,0.944,0.472],[-0.027,0.8,0.959,0.485],[-0.032,0.817,0.456,0.979],[-0.009,0.804,0.968,0.488],[-0.011,0.796,0.965,0.491],[-0.017,0.786,0.961,0.494],[-0.03,0.774,0.954,0.495],[-0.019,0.782,0.96,0.496],[-0.039,0.771,0.951,0.496],[-0.01,0.802,0.968,0.495],[-0.017,0.779,0.959,0.497],[-0.024,0.77,0.955,0.499],[-0.009,0.788,0.963,0.498],[-0.005,0.802,0.969,0.496],[-0.006,0.796,0.966,0.499],[-0.014,0.769,0.959,0.501],[-0.034,0.768,0.951,0.498],[-0.003,0.777,0.967,0.499],[-0.101,0.774,0.53,0.012],[-0.088,0.745,0.953,0.93],[-0.095,0.788,0.525,0.016],[-0.094,0.793,0.52,0.018],[-0.087,0.772,0.525,0.025],[-0.086,0.739,0.546,0.015],[-0.084,0.79,0.706,0.306],[-0.08,0.803,0.684,0.93],[-0.078,0.798,0.707,0.311],[-0.076,0.817,0.701,0.314],[-0.067,0.822,0.692,0.931],[-0.073,0.826,0.698,0.316],[-0.065,0.837,0.694,0.319],[-0.068,0.838,0.695,0.32],[-0.06,0.848,0.693,0.324],[-0.062,0.854,0.691,0.326],[-0.069,0.817,0.691,0.929],[-0.072,0.808,0.704,0.314],[-0.073,0.823,0.705,0.321],[-0.085,0.808,0.71,0.314],[-0.084,0.822,0.71,0.319],[-0.083,0.842,0.711,0.327],[-0.067,0.844,0.704,0.329],[-0.079,0.855,0.71,0.332],[-0.075,0.876,0.71,0.34],[-0.06,0.877,0.704,0.342],[-0.045,0.874,0.697,0.342],[-0.065,0.834,0.702,0.326],[-0.061,0.833,0.7,0.325],[-0.055,0.842,0.698,0.329],[-0.054,0.849,0.699,0.332],[-0.042,0.868,0.695,0.34],[-0.013,0.873,0.684,0.344],[-0.035,0.855,0.69,0.334],[-0.027,0.836,0.685,0.328],[-0.04,0.813,0.687,0.318],[-0.047,0.818,0.69,0.318],[-0.052,0.803,0.691,0.312],[-0.045,0.805,0.688,0.314],[-0.05,0.803,0.69,0.311],[-0.036,0.81,0.685,0.316],[-0.035,0.815,0.334,0.999],[-0.023,0.836,0.683,0.328],[-0.009,0.856,0.68,0.338],[-0.024,0.822,0.681,0.323],[-0.028,0.827,0.684,0.324],[-0.009,0.834,0.677,0.33],[0.009,0.864,0.674,0.343],[0.0,0.847,0.675,0.336],[0.004,0.852,0.674,0.338],[0.015,0.866,0.673,0.345],[0.02,0.863,0.669,0.345],[0.01,0.838,0.669,0.335],[0.018,0.857,0.669,0.343],[-0.001,0.827,0.671,0.329],[0.0,0.819,0.668,0.326],[-0.012,0.813,0.671,0.321],[0.001,0.836,0.673,0.331],[-0.011,0.808,0.669,0.32],[-0.015,0.806,0.67,0.318],[-0.025,0.808,0.674,0.316],[-0.064,0.77,0.741,0.833],[-0.068,0.773,0.744,0.835],[-0.075,0.779,0.746,0.831],[-0.083,0.797,0.754,0.83],[-0.073,0.785,0.747,0.829],[-0.049,0.772,0.736,0.83],[-0.082,0.804,0.685,0.926],[0.05,0.744,0.641,0.034],[0.054,0.769,0.637,0.043],[0.068,0.767,0.63,0.038],[0.073,0.785,0.502,0.105],[0.065,0.755,0.633,0.034],[0.06,0.745,0.636,0.03],[0.065,0.747,0.633,0.031],[0.063,0.74,0.635,0.028],[0.075,0.76,0.626,0.032],[0.079,0.774,0.621,0.037],[0.056,0.738,0.638,0.027],[0.012,0.769,0.654,0.052],[0.003,0.778,0.657,0.059],[0.008,0.787,0.65,0.058],[0.02,0.772,0.65,0.051],[0.031,0.768,0.646,0.047],[0.035,0.767,0.645,0.048],[0.039,0.769,0.643,0.047],[-0.047,0.766,0.948,0.496],[0.002,0.796,0.537,0.111],[0.002,0.802,0.537,0.116],[0.01,0.792,0.532,0.113],[0.011,0.807,0.535,0.118],[0.012,0.799,0.532,0.116],[0.021,0.774,0.525,0.107],[0.023,0.778,0.524,0.109],[0.016,0.785,0.526,0.113],[0.027,0.775,0.521,0.109],[0.052,0.769,0.512,0.104],[0.064,0.77,0.508,0.103],[0.056,0.773,0.51,0.105],[0.06,0.771,0.509,0.107],[0.077,0.781,0.503,0.108],[0.077,0.8,0.498,0.105],[0.082,0.797,0.498,0.107],[0.078,0.787,0.501,0.104],[-0.088,0.8,0.344,0.975],[-0.072,0.821,0.691,0.932],[-0.058,0.865,0.405,0.373],[-0.055,0.876,0.409,0.373],[-0.049,0.884,0.413,0.372],[-0.047,0.827,0.967,0.089],[-0.047,0.841,0.969,0.094],[-0.043,0.846,0.968,0.097],[-0.028,0.841,0.962,0.097],[-0.042,0.851,0.969,0.099],[-0.056,0.863,0.976,0.101],[-0.051,0.876,0.976,0.107],[-0.016,0.86,0.96,0.106],[-0.006,0.818,0.95,0.092],[-0.003,0.805,0.947,0.088],[0.011,0.857,0.949,0.109],[-0.004,0.878,0.42,0.353],[0.018,0.878,0.95,0.118],[0.025,0.874,0.947,0.117],[-0.01,0.882,0.961,0.115],[0.006,0.814,0.133,0.384],[0.031,0.841,0.126,0.371],[0.041,0.851,0.124,0.365],[0.024,0.878,0.111,0.368],[0.047,0.875,0.116,0.359],[0.044,0.883,0.112,0.359],[0.056,0.854,0.125,0.359],[0.058,0.848,0.128,0.36],[0.04,0.847,0.125,0.367],[0.052,0.828,0.891,0.825],[0.063,0.835,0.134,0.359],[0.068,0.823,0.139,0.359],[0.054,0.822,0.137,0.365],[0.074,0.813,0.018,0.21],[0.047,0.817,0.138,0.368],[0.071,0.799,0.149,0.361],[0.027,0.811,0.137,0.376],[0.008,0.798,0.139,0.386],[0.006,0.811,0.134,0.385],[0.051,0.796,0.147,0.37],[0.032,0.869,0.667,0.347],[0.026,0.879,0.671,0.35],[0.051,0.875,0.659,0.354],[0.075,0.86,0.645,0.355],[0.08,0.855,0.641,0.355],[0.079,0.837,0.637,0.347],[0.084,0.828,0.632,0.346],[0.081,0.809,0.628,0.337],[0.086,0.806,0.625,0.338],[0.082,0.804,0.625,0.337],[0.081,0.802,0.625,0.053],[0.086,0.8,0.624,0.051],[0.084,0.779,0.618,0.325],[0.07,0.836,0.641,0.345],[0.061,0.848,0.648,0.347],[0.072,0.823,0.637,0.34],[-0.036,0.817,0.393,0.35],[-0.044,0.823,0.394,0.354],[-0.036,0.851,0.404,0.357],[-0.031,0.822,0.396,0.349],[-0.032,0.819,0.456,0.979],[-0.016,0.879,0.418,0.357],[-0.027,0.879,0.415,0.361],[-0.033,0.884,0.415,0.364],[-0.011,0.83,0.403,0.344],[-0.028,0.821,0.396,0.347],[-0.028,0.814,0.455,0.977],[-0.034,0.806,0.39,0.346],[0.002,0.881,0.423,0.352],[0.011,0.878,0.424,0.348],[0.015,0.879,0.426,0.348],[-0.029,0.822,0.454,0.98],[0.008,0.813,0.661,0.324],[0.114,0.735,0.35,0.016],[0.114,0.752,0.357,0.015],[0.115,0.762,0.035,0.258],[0.099,0.769,0.865,0.59],[0.102,0.778,0.814,0.796],[0.111,0.774,0.868,0.594],[0.111,0.787,0.025,0.259],[0.103,0.781,0.805,0.794],[0.107,0.797,0.878,0.592],[0.104,0.815,0.81,0.781],[0.111,0.821,0.888,0.597],[0.106,0.83,0.894,0.598],[0.099,0.817,0.89,0.591],[0.065,0.743,0.57,0.592],[0.065,0.749,0.56,0.589],[0.068,0.757,0.56,0.585],[0.081,0.785,0.557,0.573],[0.077,0.797,0.56,0.569],[0.092,0.807,0.567,0.563],[0.078,0.776,0.568,0.578],[0.088,0.76,0.586,0.585],[0.096,0.773,0.589,0.579],[0.102,0.797,0.813,0.789],[0.085,0.787,0.587,0.574],[0.089,0.814,0.875,0.426],[0.095,0.813,0.579,0.562],[0.092,0.818,0.864,0.425],[0.097,0.811,0.026,0.264],[0.101,0.816,0.812,0.781],[0.103,0.803,0.018,0.254],[0.085,0.794,0.588,0.572],[0.111,0.767,0.033,0.255],[0.107,0.799,0.02,0.259],[0.103,0.822,0.023,0.27],[0.112,0.779,0.977,0.969],[0.109,0.816,0.793,0.989],[0.097,0.825,0.021,0.267],[0.101,0.833,0.019,0.272],[0.098,0.826,0.98,0.988],[0.107,0.833,0.973,0.991],[0.11,0.811,0.821,0.783],[0.109,0.84,0.971,0.993],[0.111,0.841,0.559,0.239],[0.111,0.835,0.018,0.278],[0.114,0.844,0.968,0.995],[0.113,0.851,0.969,0.997],[0.099,0.785,0.037,0.264],[0.097,0.766,0.782,0.383],[0.099,0.81,0.028,0.267],[0.1,0.806,0.029,0.264],[0.104,0.787,0.037,0.268],[0.102,0.82,0.024,0.269],[0.092,0.821,0.021,0.262],[0.092,0.81,0.026,0.262],[0.087,0.817,0.023,0.26],[0.092,0.829,0.02,0.265],[0.093,0.826,0.02,0.266],[0.096,0.834,0.017,0.27],[0.101,0.838,0.812,0.772],[0.106,0.812,0.027,0.274],[0.111,0.797,0.034,0.275],[0.114,0.81,0.815,0.871],[0.103,0.842,0.015,0.275],[0.114,0.803,0.031,0.277],[0.1,0.73,0.815,0.813],[0.086,0.753,0.777,0.377],[0.077,0.743,0.773,0.372],[0.081,0.766,0.771,0.381],[0.098,0.789,0.779,0.392],[0.095,0.733,0.807,0.814],[0.102,0.774,0.809,0.798],[0.09,0.75,0.799,0.806],[0.083,0.75,0.796,0.807],[0.094,0.789,0.799,0.79],[0.094,0.854,0.801,0.765],[0.102,0.848,0.808,0.768],[0.099,0.881,0.81,0.755],[0.102,0.851,0.81,0.767],[0.105,0.839,0.814,0.772],[0.067,0.82,0.622,0.06],[0.071,0.821,0.621,0.059],[0.075,0.791,0.627,0.328],[0.068,0.829,0.025,0.211],[0.048,0.869,0.044,0.212],[0.057,0.859,0.038,0.21],[0.05,0.875,0.045,0.209],[0.111,0.821,0.55,0.234],[0.102,0.882,0.574,0.246],[0.113,0.873,0.568,0.25],[0.109,0.837,0.859,0.434],[0.012,0.812,0.689,0.516],[0.018,0.812,0.686,0.516],[0.026,0.825,0.682,0.512],[0.035,0.823,0.684,0.509],[0.045,0.825,0.687,0.506],[0.047,0.829,0.684,0.504],[0.023,0.821,0.684,0.514],[0.019,0.821,0.683,0.515],[0.014,0.816,0.684,0.518],[0.013,0.821,0.682,0.517],[0.019,0.835,0.676,0.514],[0.024,0.841,0.675,0.51],[0.02,0.882,0.949,0.12],[0.023,0.83,0.881,0.828],[0.03,0.858,0.887,0.839],[0.029,0.845,0.888,0.832]],"ctrx":[[-0.1,0.737,0.918,0.612],[-0.105,0.718,0.968,0.501],[-0.104,0.721,0.975,0.497],[-0.1,0.716,0.969,0.498],[-0.094,0.731,0.834,0.512],[-0.09,0.732,0.937,0.775],[-0.088,0.723,0.937,0.77],[-0.084,0.725,0.928,0.117],[-0.07,0.701,0.92,0.126],[-0.082,0.724,0.929,0.12],[-0.076,0.72,0.831,0.828],[-0.082,0.721,0.93,0.123],[-0.075,0.708,0.927,0.128],[-0.08,0.717,0.828,0.828],[-0.075,0.704,0.927,0.13],[0.1,0.711,0.825,0.2],[0.073,0.698,0.848,0.104],[0.082,0.697,0.852,0.108],[0.092,0.698,0.439,0.179],[0.088,0.702,0.44,0.177],[0.084,0.696,0.852,0.106],[0.098,0.696,0.857,0.111],[0.099,0.701,0.857,0.108],[0.094,0.7,0.859,0.115],[0.104,0.708,0.826,0.202],[0.097,0.714,0.865,0.114],[0.105,0.718,0.448,0.183],[0.102,0.727,0.871,0.115],[-0.106,0.879,0.402,0.654],[-0.111,0.865,0.407,0.647],[-0.105,0.87,0.404,0.647],[-0.099,0.877,0.4,0.649],[-0.095,0.882,0.398,0.65],[-0.109,0.84,0.778,0.445],[-0.108,0.833,0.776,0.442],[0.11,0.731,0.419,0.027],[0.115,0.738,0.416,0.029],[0.098,0.726,0.451,0.179],[0.101,0.712,0.334,0.273],[0.107,0.736,0.329,0.262],[0.106,0.884,0.057,0.17],[0.113,0.841,0.072,0.186],[0.106,0.845,0.067,0.191],[0.106,0.852,0.066,0.186],[0.098,0.873,0.058,0.183],[0.099,0.863,0.061,0.185],[0.09,0.869,0.951,0.899],[0.089,0.876,0.95,0.903],[0.072,0.885,0.046,0.19],[0.09,0.858,0.058,0.196],[0.101,0.834,0.069,0.198],[0.11,0.821,0.076,0.197],[0.108,0.81,0.079,0.201],[0.107,0.806,0.079,0.204],[0.085,0.848,0.06,0.203],[0.079,0.871,0.052,0.196],[0.066,0.873,0.231,0.082],[0.075,0.859,0.053,0.203],[0.08,0.844,0.512,0.028],[0.084,0.833,0.064,0.207],[0.088,0.823,0.068,0.209],[0.099,0.805,0.077,0.208],[0.09,0.814,0.289,0.547],[0.095,0.8,0.078,0.211],[0.098,0.792,0.082,0.211],[0.109,0.777,0.09,0.21],[0.102,0.782,0.087,0.211],[0.106,0.774,0.091,0.212],[0.11,0.771,0.094,0.211],[0.107,0.874,0.06,0.177],[0.06,0.882,0.043,0.199],[-0.08,0.697,0.937,0.758],[-0.089,0.718,0.936,0.768],[-0.089,0.714,0.825,0.828],[-0.091,0.71,0.387,0.052],[-0.089,0.707,0.823,0.831],[-0.095,0.712,0.972,0.492],[-0.087,0.697,0.38,0.056],[-0.089,0.697,0.381,0.054],[-0.095,0.708,0.821,0.829],[-0.095,0.718,0.391,0.052],[-0.097,0.724,0.395,0.049],[-0.099,0.734,0.399,0.052],[-0.102,0.727,0.836,0.509],[-0.109,0.739,0.821,0.506],[-0.102,0.745,0.403,0.053],[-0.107,0.75,0.406,0.053],[-0.106,0.729,0.935,0.123],[-0.107,0.722,0.833,0.505],[-0.068,0.698,0.944,0.145],[-0.072,0.707,0.831,0.833],[-0.079,0.729,0.831,0.824],[-0.085,0.731,0.828,0.822],[-0.078,0.737,0.831,0.82],[-0.084,0.722,0.945,0.133],[-0.085,0.714,0.826,0.829],[-0.093,0.7,0.82,0.832],[0.016,0.712,0.901,0.663],[0.003,0.709,0.907,0.667],[0.017,0.722,0.901,0.671],[0.028,0.714,0.895,0.669],[0.021,0.735,0.9,0.677],[0.01,0.733,0.903,0.679],[0.009,0.739,0.958,0.054],[0.008,0.742,0.902,0.683],[-0.021,0.732,0.915,0.684],[-0.043,0.718,0.926,0.684],[-0.063,0.715,0.993,0.119],[-0.056,0.736,0.926,0.693],[-0.034,0.751,0.916,0.694],[-0.013,0.748,0.909,0.689],[0.013,0.747,0.899,0.684],[-0.0,0.77,0.899,0.694],[0.014,0.755,0.897,0.686],[0.006,0.764,0.898,0.691],[0.007,0.76,0.895,0.688],[0.008,0.745,0.898,0.682],[-0.05,0.75,0.921,0.697],[-0.058,0.74,0.926,0.695],[-0.053,0.747,0.936,0.909],[-0.062,0.739,0.928,0.695],[-0.063,0.735,0.956,0.135],[-0.064,0.729,0.954,0.136],[-0.066,0.725,0.995,0.123],[-0.072,0.73,0.934,0.694],[-0.115,0.697,0.981,0.073],[-0.115,0.742,0.964,0.062],[-0.112,0.727,0.162,0.969],[-0.113,0.739,0.967,0.06],[-0.112,0.714,0.979,0.063],[-0.109,0.705,0.982,0.061],[-0.108,0.744,0.982,0.506],[-0.104,0.733,0.979,0.5],[-0.099,0.721,0.976,0.495],[-0.097,0.704,0.969,0.492],[-0.105,0.725,0.973,0.501],[-0.107,0.727,0.973,0.502],[-0.114,0.706,0.172,0.969],[-0.11,0.734,0.364,0.532],[-0.114,0.786,0.393,0.523],[-0.114,0.769,0.383,0.524],[-0.111,0.807,0.032,0.242],[-0.089,0.741,0.836,0.518],[-0.083,0.75,0.834,0.522],[-0.078,0.781,0.831,0.535],[-0.072,0.785,0.827,0.535],[-0.079,0.791,0.83,0.539],[-0.076,0.78,0.833,0.535],[-0.074,0.808,0.826,0.546],[-0.069,0.812,0.823,0.547],[-0.074,0.814,0.123,0.187],[-0.076,0.808,0.827,0.547],[-0.069,0.819,0.822,0.55],[-0.069,0.823,0.356,0.932],[-0.078,0.766,0.829,0.527],[-0.085,0.751,0.83,0.52],[-0.095,0.742,0.829,0.514],[-0.1,0.747,0.917,0.605],[-0.108,0.734,0.828,0.507],[-0.104,0.739,0.914,0.607],[-0.115,0.737,0.821,0.503],[-0.112,0.731,0.829,0.505],[-0.091,0.76,0.926,0.605],[-0.084,0.785,0.935,0.598],[-0.081,0.787,0.938,0.599],[-0.095,0.787,0.93,0.594],[-0.107,0.774,0.921,0.594],[-0.114,0.826,0.924,0.569],[-0.11,0.816,0.926,0.577],[-0.111,0.798,0.924,0.584],[-0.097,0.698,0.932,0.137],[-0.101,0.707,0.931,0.132],[-0.096,0.722,0.94,0.129],[-0.098,0.743,0.944,0.123],[-0.075,0.709,0.945,0.14],[-0.084,0.7,0.939,0.14],[-0.06,0.695,0.947,0.148],[-0.072,0.717,0.948,0.138],[-0.061,0.704,0.949,0.145],[-0.056,0.697,0.949,0.148],[-0.059,0.708,0.951,0.144],[-0.072,0.727,0.951,0.135],[-0.077,0.761,0.958,0.123],[-0.073,0.773,0.964,0.121],[-0.075,0.749,0.956,0.127],[-0.064,0.757,0.961,0.127],[-0.064,0.774,0.967,0.122],[-0.07,0.743,0.956,0.13],[-0.061,0.749,0.472,0.021],[-0.072,0.737,0.953,0.132],[-0.062,0.719,0.953,0.139],[-0.058,0.712,0.953,0.142],[-0.047,0.7,0.954,0.149],[-0.048,0.702,0.955,0.148],[-0.037,0.696,0.956,0.153],[-0.05,0.699,0.952,0.149],[-0.112,0.779,0.45,0.874],[-0.105,0.783,0.453,0.877],[-0.095,0.797,0.459,0.879],[-0.092,0.793,0.134,0.192],[-0.109,0.805,0.465,0.873],[-0.11,0.811,0.469,0.872],[-0.091,0.799,0.46,0.881],[-0.084,0.788,0.134,0.188],[-0.084,0.793,0.132,0.189],[-0.08,0.798,0.13,0.187],[-0.077,0.796,0.131,0.185],[-0.063,0.697,0.986,0.116],[-0.076,0.73,0.994,0.129],[-0.075,0.733,0.995,0.131],[-0.055,0.719,0.996,0.118],[-0.069,0.733,0.941,0.918],[-0.061,0.724,0.936,0.922],[-0.046,0.713,0.932,0.931],[-0.053,0.713,0.93,0.927],[-0.047,0.759,0.934,0.904],[-0.057,0.757,0.939,0.906],[-0.051,0.778,0.937,0.897],[-0.058,0.771,0.939,0.9],[-0.06,0.762,0.94,0.904],[-0.045,0.787,0.935,0.894],[-0.043,0.779,0.703,0.025],[-0.036,0.799,0.933,0.889],[-0.041,0.796,0.933,0.891],[-0.036,0.796,0.931,0.89],[-0.038,0.786,0.93,0.894],[-0.043,0.771,0.933,0.899],[-0.038,0.712,0.999,0.11],[-0.057,0.743,0.96,0.134],[-0.069,0.747,0.467,0.013],[-0.062,0.741,0.468,0.019],[-0.067,0.756,0.469,0.01],[-0.065,0.764,0.473,0.01],[-0.067,0.766,0.473,0.007],[-0.06,0.778,0.478,0.006],[-0.063,0.777,0.477,0.005],[-0.055,0.782,0.482,0.006],[-0.028,0.757,0.484,0.021],[-0.039,0.754,0.479,0.019],[-0.01,0.779,0.496,0.018],[-0.026,0.792,0.494,0.01],[-0.019,0.793,0.497,0.011],[-0.032,0.797,0.494,0.006],[-0.061,0.761,0.123,0.984],[-0.055,0.758,0.694,0.021],[-0.056,0.792,0.707,0.018],[-0.06,0.773,0.699,0.017],[-0.042,0.801,0.714,0.024],[-0.039,0.794,0.71,0.026],[-0.04,0.805,0.715,0.025],[-0.049,0.805,0.714,0.021],[-0.055,0.812,0.717,0.021],[-0.057,0.825,0.722,0.017],[-0.053,0.828,0.723,0.018],[-0.05,0.811,0.717,0.022],[-0.049,0.803,0.715,0.023],[-0.084,0.812,0.124,0.192],[-0.09,0.833,0.887,0.247],[-0.101,0.829,0.88,0.246],[-0.103,0.843,0.879,0.24],[-0.107,0.846,0.877,0.238],[-0.078,0.81,0.893,0.258],[-0.082,0.82,0.121,0.192],[-0.077,0.842,0.895,0.245],[-0.077,0.817,0.895,0.256],[-0.087,0.794,0.934,0.593],[-0.081,0.784,0.938,0.6],[-0.098,0.8,0.464,0.879],[-0.007,0.738,0.214,0.433],[-0.018,0.752,0.945,0.057],[-0.015,0.752,0.221,0.431],[-0.027,0.762,0.227,0.433],[-0.026,0.787,0.234,0.426],[-0.036,0.781,0.235,0.43],[-0.021,0.79,0.234,0.423],[-0.013,0.785,0.231,0.422],[-0.004,0.771,0.223,0.423],[-0.002,0.746,0.214,0.428],[-0.016,0.764,0.943,0.053],[-0.011,0.753,0.22,0.429],[-0.009,0.747,0.217,0.431],[-0.006,0.745,0.216,0.43],[0.002,0.736,0.21,0.43],[-0.029,0.768,0.937,0.054],[-0.03,0.793,0.93,0.046],[-0.022,0.79,0.934,0.045],[-0.025,0.817,0.925,0.038],[-0.034,0.82,0.922,0.04],[-0.025,0.849,0.916,0.028],[-0.018,0.825,0.926,0.033],[-0.013,0.814,0.93,0.035],[-0.021,0.826,0.926,0.031],[-0.012,0.808,0.933,0.033],[-0.016,0.821,0.929,0.03],[-0.006,0.802,0.936,0.036],[-0.009,0.782,0.94,0.043],[-0.011,0.763,0.945,0.051],[0.005,0.756,0.951,0.048],[0.005,0.789,0.942,0.035],[0.006,0.79,0.942,0.037],[-0.001,0.801,0.938,0.032],[0.018,0.782,0.947,0.035],[0.025,0.78,0.951,0.035],[0.045,0.78,0.957,0.03],[0.024,0.786,0.948,0.032],[0.037,0.778,0.956,0.033],[0.025,0.77,0.954,0.039],[0.021,0.751,0.958,0.046],[0.026,0.759,0.957,0.042],[0.033,0.765,0.958,0.038],[0.038,0.766,0.959,0.037],[0.034,0.751,0.963,0.042],[0.026,0.74,0.963,0.049],[0.016,0.736,0.961,0.052],[0.004,0.747,0.954,0.053],[0.0,0.742,0.954,0.055],[0.03,0.743,0.967,0.048],[0.03,0.74,0.965,0.048],[0.033,0.746,0.966,0.045],[0.038,0.752,0.965,0.041],[0.042,0.763,0.963,0.037],[0.043,0.773,0.96,0.033],[0.046,0.758,0.965,0.037],[0.042,0.778,0.958,0.031],[0.049,0.779,0.96,0.03],[0.051,0.783,0.959,0.028],[0.053,0.782,0.961,0.028],[-0.049,0.833,0.096,0.99],[-0.05,0.818,0.09,0.99],[-0.049,0.853,0.104,0.988],[-0.047,0.848,0.103,0.99],[-0.025,0.859,0.108,0.999],[-0.035,0.866,0.111,0.993],[-0.029,0.868,0.051,0.075],[-0.025,0.877,0.116,0.996],[-0.038,0.873,0.115,0.99],[-0.033,0.884,0.121,0.99],[-0.04,0.881,0.117,0.988],[-0.042,0.862,0.109,0.99],[-0.001,0.81,0.023,0.082],[0.011,0.798,0.018,0.087],[-0.003,0.816,0.026,0.083],[0.026,0.788,0.013,0.093],[0.037,0.785,0.011,0.097],[0.044,0.786,0.011,0.1],[0.042,0.803,0.018,0.1],[0.053,0.801,0.017,0.105],[0.053,0.793,0.013,0.105],[0.048,0.816,0.023,0.104],[0.053,0.82,0.024,0.106],[0.065,0.802,0.065,0.504],[0.046,0.846,0.035,0.105],[0.037,0.856,0.04,0.102],[0.041,0.826,0.027,0.101],[0.026,0.848,0.037,0.097],[0.03,0.821,0.026,0.096],[0.02,0.82,0.026,0.092],[-0.01,0.832,0.033,0.081],[-0.002,0.85,0.04,0.086],[0.021,0.865,0.045,0.096],[0.025,0.87,0.047,0.099],[0.03,0.874,0.048,0.101],[0.053,0.875,0.048,0.111],[-0.004,0.876,0.052,0.088],[-0.016,0.854,0.043,0.081],[-0.013,0.841,0.037,0.081],[-0.015,0.836,0.034,0.078],[-0.026,0.848,0.04,0.075],[-0.024,0.844,0.04,0.072],[-0.021,0.834,0.035,0.071],[-0.024,0.879,0.054,0.079],[-0.019,0.865,0.047,0.08],[-0.016,0.874,0.052,0.083],[-0.014,0.885,0.058,0.085],[-0.11,0.849,0.834,0.038],[-0.098,0.866,0.829,0.045],[-0.101,0.851,0.829,0.038],[-0.093,0.864,0.827,0.044],[-0.084,0.875,0.824,0.049],[-0.088,0.858,0.823,0.042],[-0.084,0.858,0.82,0.041],[-0.072,0.862,0.813,0.042],[-0.058,0.859,0.34,0.93],[-0.059,0.848,0.805,0.036],[-0.055,0.858,0.803,0.04],[-0.051,0.874,0.804,0.048],[-0.051,0.878,0.805,0.05],[-0.062,0.884,0.811,0.052],[-0.08,0.873,0.821,0.049],[-0.053,0.883,0.807,0.052],[-0.113,0.845,0.219,0.967],[-0.059,0.883,0.214,0.024],[-0.056,0.878,0.218,0.02],[-0.061,0.86,0.226,0.018],[-0.06,0.865,0.1,0.191],[-0.063,0.871,0.099,0.187],[-0.07,0.847,0.11,0.187],[-0.066,0.844,0.111,0.185],[-0.073,0.839,0.113,0.189],[-0.076,0.82,0.12,0.19],[-0.08,0.814,0.123,0.191],[-0.086,0.821,0.121,0.195],[-0.088,0.824,0.118,0.193],[-0.088,0.829,0.116,0.195],[-0.098,0.836,0.116,0.202],[-0.099,0.841,0.115,0.205],[0.068,0.852,0.083,0.516],[0.072,0.84,0.078,0.515],[0.076,0.839,0.076,0.516],[0.069,0.881,0.092,0.525],[0.078,0.821,0.07,0.512],[0.073,0.826,0.94,0.884],[0.071,0.855,0.085,0.515],[0.074,0.839,0.692,0.048],[0.074,0.831,0.942,0.884],[0.072,0.815,0.069,0.509],[0.073,0.807,0.066,0.508],[0.073,0.81,0.07,0.507],[0.064,0.794,0.063,0.503],[0.057,0.792,0.063,0.5],[0.056,0.879,0.53,0.029],[0.06,0.861,0.523,0.025],[0.063,0.871,0.525,0.029],[0.069,0.856,0.518,0.028],[0.069,0.845,0.516,0.023],[0.075,0.824,0.508,0.019],[0.075,0.83,0.249,0.077],[0.073,0.875,0.247,0.249],[-0.083,0.823,0.122,0.197],[-0.094,0.833,0.36,0.921],[-0.048,0.881,0.328,0.923],[0.063,0.798,0.263,0.071],[0.061,0.795,0.265,0.07],[0.082,0.885,0.948,0.908],[0.083,0.867,0.945,0.899],[0.084,0.857,0.947,0.895],[0.083,0.842,0.945,0.889],[0.083,0.852,0.949,0.891],[0.078,0.842,0.943,0.889],[0.065,0.822,0.686,0.042],[0.053,0.811,0.933,0.877],[0.058,0.811,0.935,0.877],[0.111,0.717,0.075,0.588],[0.029,0.703,0.911,0.541],[0.069,0.718,0.926,0.53],[0.046,0.737,0.916,0.525],[0.053,0.767,0.914,0.512],[0.027,0.768,0.903,0.515],[0.029,0.774,0.903,0.512],[0.042,0.791,0.905,0.504],[0.036,0.788,0.903,0.505],[0.049,0.807,0.906,0.496],[0.042,0.799,0.904,0.5],[0.057,0.8,0.91,0.498],[0.053,0.805,0.908,0.496],[0.066,0.796,0.915,0.498],[0.073,0.784,0.919,0.503],[0.077,0.783,0.921,0.502],[0.079,0.772,0.924,0.507],[0.065,0.764,0.919,0.511],[0.079,0.762,0.925,0.511],[0.05,0.757,0.915,0.516],[0.073,0.759,0.924,0.513],[0.089,0.744,0.932,0.517],[0.091,0.755,0.931,0.512],[0.08,0.725,0.93,0.525],[0.086,0.735,0.932,0.521],[0.074,0.721,0.448,0.168],[0.078,0.711,0.931,0.531],[0.085,0.72,0.933,0.527],[0.086,0.724,0.45,0.173],[0.089,0.722,0.934,0.525],[0.109,0.721,0.819,0.202],[0.108,0.716,0.822,0.202],[0.107,0.705,0.826,0.204],[0.106,0.697,0.829,0.206],[0.105,0.703,0.829,0.209],[0.106,0.71,0.256,0.485],[0.097,0.708,0.443,0.18],[0.093,0.711,0.444,0.178],[0.084,0.703,0.44,0.175],[0.083,0.712,0.444,0.173],[0.085,0.715,0.445,0.174],[0.102,0.746,0.459,0.179],[0.096,0.733,0.453,0.178],[0.094,0.738,0.455,0.175],[0.102,0.763,0.466,0.177],[0.095,0.78,0.473,0.172],[0.093,0.791,0.477,0.17],[0.092,0.799,0.48,0.169],[0.094,0.769,0.301,0.626],[0.096,0.763,0.466,0.174],[0.095,0.75,0.46,0.175],[0.084,0.73,0.452,0.172],[0.072,0.718,0.446,0.167],[0.093,0.743,0.459,0.171],[0.09,0.733,0.455,0.17],[0.091,0.764,0.297,0.62],[0.031,0.754,0.048,0.014],[0.03,0.77,0.051,0.02],[0.032,0.781,0.054,0.023],[0.04,0.765,0.053,0.016],[0.04,0.788,0.059,0.024],[0.044,0.794,0.061,0.026],[0.051,0.803,0.066,0.026],[0.064,0.778,0.071,0.015],[0.074,0.771,0.075,0.012],[0.072,0.79,0.074,0.02],[0.074,0.778,0.076,0.015],[0.081,0.774,0.969,0.869],[0.081,0.766,0.079,0.01],[0.046,0.767,0.056,0.015],[0.041,0.75,0.051,0.01],[0.088,0.76,0.571,0.995],[0.077,0.769,0.565,0.995],[0.072,0.775,0.973,0.871],[0.085,0.77,0.967,0.865],[0.09,0.772,0.964,0.865],[0.088,0.78,0.965,0.869],[0.074,0.79,0.97,0.876],[0.082,0.789,0.967,0.874],[0.085,0.795,0.965,0.876],[0.081,0.808,0.965,0.882],[0.066,0.806,0.972,0.883],[0.058,0.847,0.969,0.9],[0.092,0.786,0.309,0.625],[0.086,0.801,0.314,0.622],[0.087,0.811,0.319,0.624],[0.081,0.817,0.321,0.621],[0.097,0.784,0.307,0.628],[0.098,0.767,0.3,0.627],[0.084,0.88,0.707,0.059]]};
FACE_PTS.zjm=[[-0.097,0.688,0.614,0.752],[-0.096,0.681,0.216,0.08],[-0.095,0.698,0.614,0.75],[-0.093,0.706,0.614,0.747],[-0.093,0.708,0.388,0.254],[-0.09,0.688,0.621,0.749],[-0.09,0.719,0.614,0.744],[-0.089,0.691,0.294,0.244],[-0.089,0.722,0.615,0.743],[-0.089,0.73,0.614,0.741],[-0.088,0.738,0.614,0.74],[-0.087,0.708,0.618,0.745],[-0.087,0.709,0.299,0.242],[-0.085,0.714,0.301,0.243],[-0.085,0.757,0.613,0.735],[-0.084,0.683,0.295,0.248],[-0.084,0.683,0.624,0.749],[-0.084,0.722,0.303,0.242],[-0.084,0.769,0.374,0.259],[-0.084,0.887,0.472,0.153],[-0.084,0.887,0.564,0.85],[-0.084,0.888,0.0,0.151],[-0.083,0.73,0.62,0.739],[-0.083,0.767,0.613,0.733],[-0.082,0.701,0.623,0.745],[-0.082,0.787,0.37,0.26],[-0.082,0.898,0.003,0.152],[-0.082,0.898,0.475,0.154],[-0.081,0.779,0.371,0.255],[-0.081,0.779,0.613,0.73],[-0.08,0.888,0.564,0.457],[-0.079,0.808,0.365,0.26],[-0.078,0.691,0.299,0.25],[-0.078,0.691,0.626,0.746],[-0.078,0.708,0.302,0.247],[-0.078,0.708,0.624,0.742],[-0.078,0.724,0.622,0.739],[-0.078,0.766,0.618,0.73],[-0.078,0.791,0.367,0.253],[-0.078,0.791,0.615,0.726],[-0.078,0.807,0.364,0.255],[-0.078,0.828,0.361,0.26],[-0.077,0.892,0.566,0.458],[-0.077,0.896,0.003,0.155],[-0.076,0.689,0.445,0.138],[-0.076,0.808,0.614,0.722],[-0.075,0.847,0.356,0.259],[-0.074,0.687,0.299,0.252],[-0.074,0.735,0.623,0.736],[-0.074,0.761,0.621,0.73],[-0.074,0.834,0.357,0.253],[-0.074,0.865,0.352,0.26],[-0.074,0.886,0.559,0.845],[-0.073,0.782,0.619,0.726],[-0.073,0.829,0.614,0.717],[-0.073,0.888,0.002,0.158],[-0.072,0.819,0.616,0.718],[-0.072,0.842,0.613,0.714],[-0.072,0.89,0.346,0.26],[-0.071,0.686,0.401,0.105],[-0.071,0.695,0.447,0.14],[-0.071,0.704,0.449,0.139],[-0.071,0.871,0.35,0.257],[-0.07,0.695,0.404,0.104],[-0.07,0.863,0.612,0.709],[-0.069,0.727,0.31,0.248],[-0.069,0.727,0.454,0.138],[-0.069,0.744,0.625,0.733],[-0.069,0.847,0.615,0.711],[-0.069,0.881,0.611,0.705],[-0.069,0.888,0.171,0.039],[-0.069,0.888,0.611,0.703],[-0.068,0.706,0.406,0.104],[-0.068,0.706,0.449,0.143],[-0.068,0.718,0.452,0.142],[-0.068,0.725,0.309,0.249],[-0.068,0.725,0.454,0.138],[-0.068,0.796,0.621,0.722],[-0.067,0.741,0.458,0.138],[-0.067,0.766,0.624,0.728],[-0.067,0.897,0.572,0.46],[-0.066,0.812,0.62,0.718],[-0.065,0.712,0.732,0.103],[-0.065,0.72,0.41,0.104],[-0.065,0.72,0.734,0.103],[-0.065,0.727,0.736,0.102],[-0.065,0.732,0.455,0.143],[-0.065,0.751,0.46,0.138],[-0.065,0.751,0.626,0.731],[-0.065,0.787,0.623,0.723],[-0.065,0.801,0.621,0.72],[-0.065,0.888,0.614,0.702],[-0.065,0.888,0.916,0.899],[-0.065,0.899,0.613,0.699],[-0.065,0.899,0.916,0.902],[-0.064,0.689,0.403,0.108],[-0.064,0.742,0.739,0.102],[-0.064,0.775,0.625,0.725],[-0.064,0.835,0.909,0.888],[-0.064,0.848,0.909,0.891],[-0.064,0.867,0.909,0.895],[-0.064,0.87,0.615,0.706],[-0.064,0.871,0.616,0.705],[-0.064,0.871,0.917,0.895],[-0.064,0.893,0.91,0.901],[-0.063,0.685,0.292,0.316],[-0.063,0.75,0.46,0.142],[-0.063,0.75,0.742,0.102],[-0.063,0.754,0.461,0.142],[-0.063,0.765,0.464,0.138],[-0.063,0.765,0.626,0.727],[-0.063,0.801,0.908,0.881],[-0.063,0.819,0.908,0.885],[-0.063,0.832,0.908,0.887],[-0.063,0.844,0.312,0.021],[-0.062,0.7,0.406,0.108],[-0.062,0.7,0.73,0.106],[-0.062,0.789,0.907,0.878],[-0.062,0.804,0.302,0.018],[-0.062,0.817,0.305,0.019],[-0.062,0.822,0.621,0.715],[-0.062,0.83,0.308,0.02],[-0.062,0.833,0.62,0.713],[-0.062,0.841,0.619,0.711],[-0.062,0.851,0.618,0.709],[-0.061,0.685,0.838,0.512],[-0.061,0.695,0.294,0.316],[-0.061,0.755,0.743,0.102],[-0.061,0.762,0.745,0.102],[-0.061,0.78,0.468,0.138],[-0.061,0.784,0.907,0.877],[-0.061,0.795,0.471,0.137],[-0.06,0.705,0.297,0.316],[-0.06,0.712,0.409,0.108],[-0.06,0.772,0.465,0.141],[-0.06,0.773,0.906,0.874],[-0.06,0.794,0.299,0.017],[-0.06,0.835,0.882,0.01],[-0.06,0.854,0.878,0.007],[-0.059,0.685,0.897,0.376],[-0.059,0.761,0.908,0.872],[-0.059,0.779,0.749,0.102],[-0.059,0.784,0.296,0.018],[-0.059,0.806,0.474,0.137],[-0.059,0.813,0.475,0.136],[-0.059,0.815,0.644,0.906],[-0.059,0.828,0.883,0.01],[-0.058,0.681,0.085,0.668],[-0.058,0.718,0.3,0.316],[-0.058,0.787,0.469,0.141],[-0.058,0.787,0.751,0.103],[-0.058,0.821,0.305,0.022],[-0.058,0.821,0.885,0.01],[-0.058,0.882,0.898,0.9],[-0.058,0.882,0.95,0.852],[-0.057,0.682,0.096,0.957],[-0.057,0.694,0.082,0.668],[-0.057,0.727,0.302,0.316],[-0.057,0.727,0.413,0.108],[-0.057,0.807,0.756,0.102],[-0.056,0.74,0.905,0.867],[-0.056,0.769,0.292,0.018],[-0.056,0.81,0.475,0.14],[-0.056,0.81,0.756,0.102],[-0.056,0.853,0.898,0.893],[-0.056,0.853,0.949,0.846],[-0.055,0.697,0.092,0.957],[-0.055,0.707,0.079,0.668],[-0.055,0.716,0.299,0.32],[-0.055,0.737,0.907,0.866],[-0.055,0.743,0.306,0.315],[-0.055,0.752,0.308,0.315],[-0.055,0.753,0.288,0.017],[-0.055,0.793,0.297,0.021],[-0.055,0.805,0.3,0.022],[-0.055,0.805,0.889,0.01],[-0.055,0.826,0.478,0.139],[-0.055,0.826,0.76,0.102],[-0.055,0.838,0.948,0.842],[-0.054,0.702,0.091,0.956],[-0.054,0.713,0.078,0.668],[-0.054,0.724,0.075,0.669],[-0.054,0.729,0.908,0.864],[-0.054,0.739,0.305,0.316],[-0.054,0.78,0.294,0.02],[-0.054,0.785,0.295,0.021],[-0.054,0.799,0.891,0.01],[-0.054,0.821,0.759,0.103],[-0.054,0.823,0.886,0.003],[-0.054,0.823,0.948,0.839],[-0.054,0.882,0.946,0.853],[-0.053,0.685,0.095,0.954],[-0.053,0.708,0.089,0.956],[-0.053,0.715,0.088,0.956],[-0.053,0.747,0.286,0.018],[-0.053,0.754,0.309,0.316],[-0.053,0.755,0.744,0.107],[-0.053,0.765,0.311,0.315],[-0.053,0.765,0.747,0.107],[-0.053,0.778,0.75,0.105],[-0.053,0.787,0.752,0.105],[-0.053,0.814,0.889,0.004],[-0.053,0.814,0.948,0.837],[-0.053,0.829,0.641,0.904],[-0.053,0.863,0.946,0.848],[-0.052,0.686,0.841,0.508],[-0.052,0.686,0.896,0.38],[-0.052,0.719,0.906,0.862],[-0.052,0.732,0.073,0.669],[-0.052,0.764,0.29,0.02],[-0.052,0.777,0.314,0.314],[-0.052,0.788,0.893,0.01],[-0.052,0.793,0.326,0.991],[-0.052,0.799,0.755,0.105],[-0.052,0.828,0.519,0.812],[-0.052,0.837,0.182,0.046],[-0.052,0.837,0.517,0.81],[-0.052,0.837,0.763,0.103],[-0.051,0.7,0.892,0.58],[-0.051,0.717,0.36,0.034],[-0.051,0.729,0.084,0.956],[-0.051,0.74,0.071,0.668],[-0.051,0.792,0.318,0.314],[-0.051,0.826,0.761,0.104],[-0.051,0.842,0.945,0.844],[-0.05,0.695,0.892,0.581],[-0.05,0.711,0.906,0.86],[-0.05,0.714,0.893,0.577],[-0.05,0.733,0.282,0.018],[-0.05,0.733,0.899,0.865],[-0.05,0.74,0.081,0.955],[-0.05,0.753,0.068,0.668],[-0.05,0.758,0.892,0.566],[-0.05,0.781,0.329,0.992],[-0.05,0.785,0.894,0.01],[-0.05,0.802,0.32,0.314],[-0.049,0.681,0.17,0.029],[-0.049,0.686,0.369,0.035],[-0.049,0.691,0.171,0.032],[-0.049,0.691,0.273,0.017],[-0.049,0.708,0.904,0.859],[-0.049,0.728,0.893,0.574],[-0.049,0.747,0.893,0.569],[-0.049,0.755,0.287,0.021],[-0.049,0.769,0.893,0.563],[-0.049,0.778,0.893,0.562],[-0.049,0.809,0.497,0.607],[-0.049,0.809,0.837,0.698],[-0.049,0.813,0.499,0.607],[-0.049,0.813,0.836,0.697],[-0.049,0.825,0.501,0.607],[-0.049,0.825,0.778,0.089],[-0.049,0.825,0.836,0.694],[-0.049,0.873,0.943,0.851],[-0.048,0.687,0.272,0.018],[-0.048,0.687,0.668,0.051],[-0.048,0.709,0.362,0.035],[-0.048,0.716,0.278,0.019],[-0.048,0.765,0.064,0.668],[-0.048,0.771,0.29,0.023],[-0.048,0.787,0.894,0.56],[-0.048,0.793,0.494,0.608],[-0.048,0.793,0.837,0.701],[-0.048,0.804,0.788,0.084],[-0.048,0.855,0.943,0.847],[-0.047,0.698,0.9,0.857],[-0.047,0.7,0.366,0.036],[-0.047,0.725,0.895,0.575],[-0.047,0.784,0.491,0.607],[-0.047,0.784,0.837,0.704],[-0.047,0.83,0.732,0.763],[-0.047,0.835,0.733,0.765],[-0.047,0.876,0.075,0.633],[-0.047,0.876,0.664,0.266],[-0.047,0.889,0.073,0.636],[-0.046,0.774,0.489,0.608],[-0.046,0.778,0.06,0.667],[-0.046,0.778,0.113,0.999],[-0.046,0.788,0.058,0.667],[-0.046,0.794,0.943,0.833],[-0.046,0.803,0.895,0.556],[-0.046,0.803,0.943,0.835],[-0.046,0.818,0.774,0.086],[-0.046,0.866,0.662,0.266],[-0.046,0.895,0.071,0.636],[-0.046,0.895,0.941,0.856],[-0.045,0.706,0.276,0.019],[-0.045,0.754,0.078,0.953],[-0.045,0.797,0.787,0.082],[-0.045,0.809,0.773,0.084],[-0.045,0.816,0.896,0.553],[-0.045,0.82,0.729,0.763],[-0.045,0.84,0.655,0.271],[-0.045,0.84,0.827,0.694],[-0.045,0.854,0.659,0.267],[-0.045,0.885,0.666,0.268],[-0.044,0.704,0.645,0.935],[-0.044,0.716,0.278,0.021],[-0.044,0.781,0.943,0.83],[-0.044,0.789,0.197,0.055],[-0.044,0.847,0.825,0.693],[-0.044,0.875,0.936,0.664],[-0.044,0.882,0.936,0.662],[-0.044,0.895,0.936,0.659],[-0.044,0.896,0.668,0.268],[-0.043,0.685,0.897,0.585],[-0.043,0.693,0.272,0.021],[-0.043,0.703,0.897,0.581],[-0.043,0.729,0.28,0.022],[-0.043,0.769,0.333,0.987],[-0.043,0.772,0.836,0.708],[-0.043,0.808,0.83,0.701],[-0.043,0.811,0.726,0.037],[-0.043,0.825,0.652,0.266],[-0.043,0.829,0.73,0.036],[-0.043,0.834,0.94,0.842],[-0.043,0.848,0.937,0.671],[-0.043,0.858,0.937,0.668],[-0.042,0.775,0.201,0.055],[-0.042,0.809,0.725,0.037],[-0.042,0.814,0.94,0.837],[-0.042,0.822,0.651,0.267],[-0.042,0.826,0.898,0.551],[-0.042,0.838,0.732,0.035],[-0.041,0.683,0.369,0.039],[-0.041,0.739,0.282,0.024],[-0.041,0.742,0.898,0.572],[-0.041,0.752,0.898,0.569],[-0.041,0.764,0.335,0.986],[-0.041,0.766,0.898,0.566],[-0.041,0.768,0.835,0.709],[-0.041,0.78,0.2,0.053],[-0.041,0.78,0.292,0.028],[-0.041,0.786,0.941,0.831],[-0.041,0.792,0.829,0.706],[-0.041,0.794,0.756,0.112],[-0.041,0.794,0.779,0.08],[-0.041,0.794,0.786,0.08],[-0.041,0.796,0.195,0.052],[-0.041,0.799,0.898,0.558],[-0.041,0.81,0.898,0.555],[-0.041,0.816,0.65,0.267],[-0.041,0.84,0.666,0.006],[-0.04,0.683,0.098,0.884],[-0.04,0.683,0.899,0.586],[-0.04,0.707,0.362,0.04],[-0.04,0.707,0.642,0.935],[-0.04,0.756,0.286,0.026],[-0.04,0.767,0.941,0.826],[-0.04,0.785,0.832,0.706],[-0.04,0.799,0.724,0.039],[-0.04,0.799,0.772,0.081],[-0.04,0.814,0.825,0.701],[-0.04,0.821,0.729,0.038],[-0.04,0.825,0.794,0.083],[-0.04,0.839,0.277,0.999],[-0.04,0.852,0.67,0.007],[-0.04,0.862,0.673,0.008],[-0.039,0.683,0.27,0.022],[-0.039,0.683,0.668,0.046],[-0.039,0.683,0.706,0.018],[-0.039,0.689,0.84,0.501],[-0.039,0.689,0.896,0.387],[-0.039,0.693,0.272,0.022],[-0.039,0.694,0.101,0.884],[-0.039,0.694,0.9,0.584],[-0.039,0.697,0.709,0.017],[-0.039,0.729,0.28,0.024],[-0.039,0.729,0.9,0.575],[-0.039,0.761,0.336,0.987],[-0.039,0.761,0.834,0.711],[-0.039,0.776,0.94,0.828],[-0.039,0.806,0.647,0.267],[-0.039,0.806,0.826,0.703],[-0.039,0.806,0.939,0.835],[-0.039,0.832,0.732,0.038],[-0.039,0.838,0.311,0.308],[-0.039,0.838,0.456,0.117],[-0.039,0.839,0.733,0.037],[-0.039,0.869,0.939,0.665],[-0.038,0.684,0.368,1.0],[-0.038,0.695,0.367,0.04],[-0.038,0.7,0.901,0.583],[-0.038,0.717,0.277,0.024],[-0.038,0.789,0.939,0.832],[-0.038,0.847,0.309,0.308],[-0.038,0.875,0.676,0.008],[-0.038,0.875,0.939,0.664],[-0.038,0.887,0.679,0.008],[-0.038,0.887,0.939,0.661],[-0.038,0.893,0.939,0.659],[-0.037,0.689,0.221,0.046],[-0.037,0.692,0.366,1.0],[-0.037,0.695,0.22,0.047],[-0.037,0.706,0.217,0.045],[-0.037,0.706,0.52,0.843],[-0.037,0.71,0.104,0.885],[-0.037,0.71,0.901,0.58],[-0.037,0.749,0.901,0.571],[-0.037,0.757,0.94,0.824],[-0.037,0.759,0.205,0.052],[-0.037,0.762,0.204,0.05],[-0.037,0.767,0.94,0.826],[-0.037,0.781,0.775,0.077],[-0.037,0.783,0.9,0.563],[-0.037,0.787,0.901,0.561],[-0.037,0.788,0.722,0.041],[-0.037,0.866,0.303,0.309],[-0.036,0.718,0.106,0.885],[-0.036,0.718,0.902,0.579],[-0.036,0.77,0.901,0.565],[-0.036,0.797,0.645,0.267],[-0.036,0.817,0.901,0.554],[-0.036,0.849,0.453,0.117],[-0.035,0.689,0.255,0.528],[-0.035,0.691,0.65,0.154],[-0.035,0.729,0.109,0.885],[-0.035,0.729,0.902,0.576],[-0.035,0.817,0.796,0.08],[-0.035,0.849,0.736,0.038],[-0.035,0.861,0.45,0.116],[-0.034,0.695,0.896,0.39],[-0.034,0.703,0.252,0.527],[-0.034,0.705,0.275,0.026],[-0.034,0.733,0.21,0.046],[-0.034,0.741,0.21,0.051],[-0.034,0.78,0.721,0.044],[-0.034,0.882,0.299,0.309],[-0.033,0.683,0.834,0.218],[-0.033,0.692,0.255,0.525],[-0.033,0.717,0.216,0.052],[-0.033,0.718,0.517,0.841],[-0.033,0.742,0.113,0.886],[-0.033,0.863,0.74,0.038],[-0.033,0.868,0.741,0.038],[-0.033,0.875,0.301,0.308],[-0.033,0.875,0.446,0.116],[-0.033,0.898,0.295,0.309],[-0.033,0.898,0.683,0.01],[-0.033,0.898,0.942,0.657],[-0.032,0.682,0.708,0.023],[-0.032,0.685,0.906,0.588],[-0.032,0.693,0.836,0.218],[-0.032,0.706,0.906,0.583],[-0.032,0.753,0.116,0.886],[-0.032,0.756,0.904,0.57],[-0.032,0.77,0.774,0.073],[-0.032,0.871,0.742,0.038],[-0.032,0.881,0.299,0.308],[-0.031,0.762,0.118,0.886],[-0.031,0.885,0.444,0.117],[-0.03,0.685,0.835,0.22],[-0.03,0.694,0.65,0.156],[-0.03,0.694,0.895,0.391],[-0.03,0.727,0.906,0.578],[-0.03,0.745,0.906,0.573],[-0.03,0.758,0.906,0.57],[-0.03,0.768,0.119,0.887],[-0.03,0.768,0.905,0.567],[-0.03,0.78,0.825,0.71],[-0.03,0.791,0.905,0.562],[-0.03,0.81,0.73,0.045],[-0.03,0.86,0.74,0.04],[-0.03,0.884,0.745,0.037],[-0.03,0.889,0.297,0.307],[-0.03,0.894,0.441,0.117],[-0.03,0.895,0.295,0.307],[-0.029,0.771,0.721,0.048],[-0.029,0.777,0.906,0.565],[-0.029,0.796,0.727,0.047],[-0.029,0.899,0.44,0.117],[-0.028,0.808,0.906,0.557],[-0.028,0.898,0.749,0.037],[-0.027,0.681,0.533,0.245],[-0.027,0.681,0.908,0.589],[-0.027,0.723,0.908,0.578],[-0.027,0.76,0.773,0.07],[-0.027,0.763,0.776,0.07],[-0.027,0.809,0.8,0.076],[-0.027,0.851,0.739,0.042],[-0.027,0.866,0.742,0.041],[-0.027,0.873,0.743,0.04],[-0.026,0.691,0.535,0.246],[-0.026,0.691,0.91,0.587],[-0.026,0.709,0.909,0.582],[-0.025,0.687,0.89,0.393],[-0.025,0.704,0.656,0.159],[-0.025,0.783,0.726,0.05],[-0.024,0.835,0.736,0.045],[-0.024,0.892,0.902,0.132],[-0.024,0.892,0.948,0.657],[-0.024,0.899,0.904,0.132],[-0.023,0.8,0.73,0.05],[-0.023,0.9,0.649,0.133],[-0.022,0.876,0.898,0.132],[-0.022,0.876,0.95,0.66],[-0.021,0.755,0.719,0.053],[-0.02,0.715,0.655,0.163],[-0.02,0.748,0.77,0.065],[-0.02,0.868,0.897,0.131],[-0.02,0.868,0.95,0.662],[-0.02,0.885,0.653,0.133],[-0.02,0.885,0.9,0.13],[-0.019,0.737,0.655,0.169],[-0.018,0.695,0.914,0.585],[-0.018,0.719,0.652,0.165],[-0.018,0.735,0.653,0.169],[-0.018,0.735,0.926,0.369],[-0.018,0.739,0.654,0.17],[-0.018,0.739,0.927,0.37],[-0.018,0.741,0.913,0.574],[-0.018,0.75,0.775,0.065],[-0.018,0.778,0.913,0.566],[-0.018,0.788,0.912,0.563],[-0.018,0.873,0.746,0.044],[-0.018,0.887,0.951,0.657],[-0.018,0.895,0.651,0.135],[-0.017,0.704,0.648,0.163],[-0.017,0.704,0.893,0.398],[-0.017,0.853,0.893,0.131],[-0.017,0.854,0.953,0.665],[-0.017,0.859,0.894,0.13],[-0.017,0.86,0.743,0.046],[-0.017,0.865,0.952,0.662],[-0.017,0.867,0.658,0.133],[-0.017,0.89,0.653,0.136],[-0.017,0.9,0.952,0.654],[-0.017,0.9,0.983,0.627],[-0.016,0.682,0.886,0.396],[-0.016,0.709,0.915,0.582],[-0.016,0.735,0.897,0.402],[-0.016,0.763,0.723,0.056],[-0.016,0.787,0.729,0.054],[-0.016,0.871,0.657,0.134],[-0.016,0.885,0.984,0.624],[-0.016,0.892,0.572,0.416],[-0.016,0.899,0.573,0.415],[-0.015,0.686,0.916,0.587],[-0.015,0.696,0.89,0.398],[-0.015,0.721,0.915,0.579],[-0.015,0.742,0.787,0.06],[-0.015,0.743,0.717,0.057],[-0.015,0.752,0.72,0.057],[-0.015,0.757,0.915,0.571],[-0.015,0.832,0.738,0.05],[-0.015,0.849,0.741,0.048],[-0.015,0.877,0.507,0.561],[-0.015,0.877,0.954,0.659],[-0.015,0.877,0.984,0.622],[-0.015,0.885,0.509,0.562],[-0.014,0.77,0.915,0.568],[-0.014,0.805,0.914,0.559],[-0.014,0.84,0.74,0.049],[-0.014,0.845,0.954,0.667],[-0.014,0.85,0.662,0.133],[-0.014,0.876,0.568,0.417],[-0.014,0.884,0.75,0.045],[-0.014,0.899,0.753,0.044],[-0.013,0.738,0.784,0.059],[-0.013,0.801,0.733,0.055],[-0.013,0.815,0.735,0.053],[-0.013,0.842,0.89,0.129],[-0.013,0.845,0.663,0.133],[-0.012,0.734,0.916,0.576],[-0.011,0.717,0.892,0.402],[-0.011,0.866,0.504,0.562],[-0.011,0.869,0.566,0.417],[-0.01,0.734,0.766,0.06],[-0.01,0.832,0.887,0.129],[-0.01,0.832,0.957,0.67],[-0.01,0.867,0.982,0.619],[-0.009,0.734,0.782,0.058],[-0.009,0.735,0.717,0.061],[-0.008,0.726,0.918,0.367],[-0.008,0.745,0.721,0.061],[-0.008,0.831,0.667,0.134],[-0.007,0.732,0.696,0.99],[-0.007,0.77,0.727,0.06],[-0.007,0.855,0.5,0.562],[-0.007,0.855,0.562,0.417],[-0.006,0.725,0.92,0.578],[-0.006,0.728,0.695,0.989],[-0.006,0.74,0.779,0.057],[-0.006,0.762,0.725,0.061],[-0.006,0.782,0.73,0.06],[-0.006,0.788,0.919,0.563],[-0.006,0.791,0.732,0.059],[-0.006,0.877,0.566,0.413],[-0.005,0.723,0.891,0.406],[-0.005,0.723,0.916,0.368],[-0.005,0.729,0.766,0.057],[-0.005,0.775,0.919,0.566],[-0.005,0.802,0.735,0.059],[-0.005,0.846,0.743,0.053],[-0.005,0.848,0.498,0.563],[-0.005,0.876,0.75,0.05],[-0.005,0.899,0.976,0.625],[-0.004,0.68,0.882,0.401],[-0.004,0.694,0.922,0.586],[-0.004,0.725,0.694,0.988],[-0.004,0.74,0.921,0.575],[-0.004,0.741,0.693,0.992],[-0.004,0.742,0.961,0.362],[-0.004,0.847,0.982,0.613],[-0.004,0.848,0.56,0.417],[-0.004,0.87,0.564,0.414],[-0.004,0.888,0.977,0.622],[-0.003,0.755,0.724,0.063],[-0.003,0.768,0.921,0.568],[-0.003,0.793,0.733,0.061],[-0.003,0.842,0.496,0.562],[-0.003,0.842,0.559,0.417],[-0.003,0.843,0.982,0.612],[-0.003,0.854,0.98,0.614],[-0.003,0.864,0.979,0.617],[-0.003,0.867,0.717,0.331],[-0.003,0.878,0.977,0.62],[-0.002,0.703,0.887,0.404],[-0.002,0.708,0.923,0.582],[-0.002,0.712,0.913,0.368],[-0.002,0.729,0.96,0.369],[-0.002,0.736,0.716,0.546],[-0.002,0.736,0.72,0.065],[-0.002,0.806,0.921,0.559],[-0.002,0.814,0.738,0.059],[-0.002,0.826,0.74,0.056],[-0.002,0.86,0.747,0.053],[-0.002,0.87,0.712,0.514],[-0.002,0.873,0.711,0.513],[-0.002,0.873,0.718,0.33],[-0.001,0.682,0.923,0.588],[-0.001,0.696,0.886,0.404],[-0.001,0.726,0.765,0.055],[-0.001,0.726,0.959,0.372],[-0.001,0.772,0.714,0.537],[-0.001,0.801,0.736,0.063],[-0.001,0.847,0.745,0.054],[-0.001,0.886,0.565,0.152],[-0.001,0.886,0.889,0.061],[-0.001,0.887,0.711,0.51],[-0.001,0.887,0.721,0.328],[-0.001,0.895,0.887,0.061],[-0.0,0.713,0.693,0.985],[0.0,0.754,0.716,0.541],[0.0,0.778,0.714,0.536],[0.0,0.801,0.711,0.53],[0.0,0.82,0.713,0.525],[-0.0,0.854,0.713,0.517],[0.0,0.875,0.568,0.152],[0.001,0.7,0.91,0.367],[0.001,0.789,0.713,0.533],[0.001,0.829,0.714,0.523],[0.001,0.834,0.714,0.522],[0.001,0.846,0.979,0.612],[0.001,0.851,0.713,0.332],[0.001,0.897,0.105,0.806],[0.001,0.897,0.564,0.149],[0.001,0.897,0.887,0.059],[0.002,0.683,0.566,0.864],[0.002,0.691,0.566,0.866],[0.002,0.707,0.568,0.869],[0.002,0.738,0.718,0.545],[0.002,0.831,0.981,0.607],[0.002,0.871,0.976,0.617],[0.002,0.889,0.103,0.805],[0.002,0.896,0.15,0.059],[0.003,0.882,0.147,0.061],[0.004,0.719,0.567,0.872],[0.004,0.786,0.979,0.159],[0.004,0.806,0.812,0.064],[0.004,0.806,0.981,0.155],[0.004,0.816,0.741,0.06],[0.004,0.832,0.98,0.607],[0.004,0.845,0.71,0.331],[0.004,0.875,0.1,0.804],[0.004,0.88,0.101,0.804],[0.004,0.88,0.146,0.06],[0.004,0.894,0.888,0.058],[0.005,0.727,0.913,0.375],[0.005,0.754,0.925,0.571],[0.005,0.754,0.978,0.167],[0.005,0.754,0.995,0.319],[0.005,0.77,0.979,0.163],[0.005,0.778,0.979,0.162],[0.005,0.867,0.572,0.15],[0.005,0.89,0.148,0.059],[0.006,0.73,0.927,0.577],[0.006,0.73,0.996,0.314],[0.006,0.746,0.995,0.318],[0.006,0.761,0.718,0.539],[0.006,0.849,0.576,0.153],[0.007,0.689,0.928,0.586],[0.007,0.69,0.996,0.304],[0.007,0.694,0.928,0.585],[0.007,0.694,0.996,0.305],[0.007,0.703,0.996,0.307],[0.007,0.718,0.996,0.311],[0.007,0.725,0.927,0.578],[0.007,0.747,0.994,0.318],[0.007,0.758,0.994,0.32],[0.007,0.774,0.98,0.162],[0.007,0.836,0.708,0.331],[0.007,0.836,0.976,0.605],[0.007,0.843,0.578,0.153],[0.007,0.852,0.575,0.152],[0.008,0.682,0.882,0.406],[0.008,0.726,0.566,0.875],[0.008,0.729,0.994,0.314],[0.008,0.739,0.954,0.365],[0.008,0.774,0.719,0.536],[0.008,0.824,0.718,0.524],[0.008,0.824,0.979,0.604],[0.008,0.835,0.718,0.522],[0.008,0.856,0.713,0.327],[0.009,0.694,0.563,0.868],[0.009,0.713,0.564,0.872],[0.009,0.787,0.719,0.533],[0.009,0.85,0.718,0.518],[0.009,0.866,0.096,0.804],[0.009,0.866,0.142,0.059],[0.009,0.884,0.717,0.51],[0.01,0.689,0.562,0.867],[0.01,0.726,0.911,0.377],[0.01,0.731,0.912,0.377],[0.01,0.734,0.686,0.987],[0.01,0.766,0.981,0.165],[0.01,0.777,0.982,0.162],[0.01,0.792,0.983,0.159],[0.01,0.807,0.984,0.155],[0.01,0.81,0.718,0.527],[0.01,0.831,0.706,0.33],[0.01,0.851,0.975,0.61],[0.01,0.881,0.099,0.807],[0.01,0.881,0.892,0.056],[0.01,0.882,0.145,0.057],[0.011,0.737,0.953,0.37],[0.011,0.744,0.685,0.99],[0.011,0.753,0.981,0.168],[0.011,0.898,0.889,0.054],[0.012,0.729,0.564,0.876],[0.012,0.738,0.915,0.38],[0.012,0.755,0.722,0.54],[0.013,0.695,0.885,0.408],[0.013,0.807,0.947,0.331],[0.013,0.857,0.093,0.803],[0.013,0.857,0.139,0.057],[0.013,0.898,0.718,0.507],[0.014,0.752,0.682,0.99],[0.014,0.752,0.952,0.355],[0.014,0.763,0.991,0.322],[0.014,0.863,0.72,0.515],[0.014,0.883,0.893,0.054],[0.015,0.746,0.725,0.542],[0.015,0.749,0.983,0.169],[0.015,0.898,0.147,0.053],[0.016,0.734,0.913,0.382],[0.016,0.876,0.143,0.054],[0.016,0.898,0.256,0.14],[0.017,0.694,0.191,0.554],[0.017,0.776,0.723,0.535],[0.017,0.87,0.897,0.054],[0.017,0.891,0.254,0.141],[0.018,0.738,0.559,0.881],[0.018,0.897,0.254,0.137],[0.019,0.683,0.188,0.552],[0.019,0.683,0.558,0.866],[0.019,0.696,0.989,0.306],[0.019,0.702,0.193,0.557],[0.019,0.707,0.989,0.308],[0.019,0.708,0.555,0.875],[0.019,0.721,0.556,0.878],[0.019,0.74,0.917,0.386],[0.019,0.826,0.723,0.523],[0.019,0.865,0.898,0.053],[0.019,0.866,0.722,0.514],[0.019,0.87,0.141,0.053],[0.019,0.884,0.722,0.51],[0.02,0.721,0.988,0.311],[0.02,0.733,0.988,0.314],[0.02,0.764,0.986,0.166],[0.02,0.803,0.724,0.528],[0.02,0.813,0.724,0.526],[0.02,0.853,0.09,0.806],[0.02,0.853,0.902,0.053],[0.02,0.859,0.091,0.807],[0.02,0.878,0.723,0.511],[0.02,0.895,0.254,0.138],[0.021,0.705,0.194,0.559],[0.021,0.752,0.987,0.319],[0.021,0.757,0.986,0.168],[0.021,0.767,0.726,0.537],[0.021,0.795,0.989,0.159],[0.021,0.807,0.943,0.334],[0.021,0.807,0.991,0.156],[0.021,0.849,0.136,0.054],[0.021,0.859,0.138,0.053],[0.021,0.859,0.902,0.05],[0.021,0.878,0.251,0.141],[0.021,0.88,0.895,0.05],[0.021,0.892,0.252,0.138],[0.022,0.689,0.988,0.304],[0.022,0.741,0.987,0.316],[0.022,0.752,0.946,0.368],[0.022,0.778,0.988,0.163],[0.022,0.797,0.725,0.53],[0.022,0.842,0.725,0.519],[0.022,0.854,0.725,0.517],[0.023,0.76,0.728,0.538],[0.023,0.845,0.134,0.053],[0.024,0.785,0.727,0.532],[0.024,0.844,0.086,0.806],[0.024,0.844,0.906,0.051],[0.024,0.893,0.893,0.048],[0.025,0.884,0.049,0.837],[0.026,0.866,0.247,0.141],[0.026,0.9,0.892,0.046],[0.027,0.77,0.941,0.37],[0.027,0.779,0.783,0.564],[0.027,0.779,0.94,0.372],[0.027,0.89,0.052,0.962],[0.027,0.893,0.937,0.39],[0.028,0.777,0.497,0.261],[0.028,0.777,0.795,0.494],[0.028,0.81,0.994,0.155],[0.029,0.704,0.205,0.996],[0.029,0.765,0.493,0.263],[0.029,0.867,0.045,0.836],[0.029,0.873,0.046,0.836],[0.03,0.688,0.201,0.995],[0.03,0.756,0.49,0.263],[0.03,0.771,0.839,0.653],[0.03,0.778,0.837,0.652],[0.03,0.793,0.549,0.964],[0.03,0.793,0.834,0.65],[0.03,0.811,0.554,0.964],[0.03,0.813,0.939,0.337],[0.03,0.878,0.048,0.962],[0.031,0.685,0.936,0.977],[0.031,0.69,0.187,0.559],[0.031,0.697,0.19,0.562],[0.031,0.713,0.982,0.31],[0.031,0.72,0.982,0.311],[0.031,0.739,0.981,0.317],[0.031,0.745,0.486,0.264],[0.031,0.752,0.488,0.264],[0.031,0.752,0.98,0.32],[0.031,0.763,0.492,0.264],[0.031,0.763,0.841,0.653],[0.031,0.785,0.785,0.566],[0.031,0.785,0.937,0.371],[0.031,0.787,0.786,0.565],[0.031,0.789,0.731,0.531],[0.031,0.812,0.555,0.964],[0.031,0.85,0.73,0.517],[0.031,0.857,0.903,0.046],[0.031,0.859,0.042,0.837],[0.031,0.865,0.729,0.514],[0.031,0.881,0.934,0.391],[0.032,0.681,0.199,0.996],[0.032,0.686,0.003,0.314],[0.032,0.691,0.936,0.976],[0.032,0.694,0.202,0.997],[0.032,0.706,0.205,0.997],[0.032,0.706,0.835,0.266],[0.032,0.712,0.935,0.97],[0.032,0.719,0.935,0.968],[0.032,0.727,0.933,0.966],[0.032,0.757,0.302,0.683],[0.032,0.757,0.843,0.653],[0.032,0.802,0.552,0.965],[0.032,0.802,0.996,0.157],[0.032,0.803,0.731,0.528],[0.032,0.853,0.241,0.14],[0.032,0.861,0.902,0.045],[0.032,0.871,0.046,0.963],[0.032,0.871,0.73,0.512],[0.032,0.873,0.045,0.834],[0.033,0.694,0.005,0.314],[0.033,0.695,0.833,0.266],[0.033,0.72,0.011,0.312],[0.033,0.727,0.481,0.265],[0.033,0.727,0.98,0.314],[0.033,0.728,0.013,0.311],[0.033,0.739,0.015,0.311],[0.033,0.739,0.934,0.963],[0.033,0.771,0.94,0.364],[0.033,0.78,0.796,0.492],[0.033,0.782,0.392,0.059],[0.033,0.789,0.394,0.06],[0.033,0.789,0.794,0.49],[0.033,0.791,0.549,0.965],[0.033,0.791,0.834,0.649],[0.033,0.813,0.938,0.338],[0.033,0.855,0.241,0.139],[0.033,0.871,0.9,0.043],[0.033,0.884,0.897,0.042],[0.033,0.884,0.936,0.395],[0.033,0.896,0.894,0.042],[0.034,0.682,0.83,0.266],[0.034,0.691,0.586,0.609],[0.034,0.706,0.98,0.309],[0.034,0.709,0.008,0.313],[0.034,0.719,0.478,0.265],[0.034,0.719,0.98,0.312],[0.034,0.736,0.297,0.683],[0.034,0.744,0.299,0.683],[0.034,0.749,0.3,0.683],[0.034,0.754,0.492,0.642],[0.034,0.754,0.718,1.0],[0.034,0.754,0.801,0.496],[0.034,0.776,0.838,0.65],[0.034,0.79,0.936,0.369],[0.034,0.796,0.802,0.286],[0.034,0.815,0.732,0.525],[0.034,0.856,0.04,0.836],[0.034,0.864,0.929,0.391],[0.034,0.869,0.044,0.961],[0.035,0.685,0.585,0.609],[0.035,0.697,0.979,0.307],[0.035,0.702,0.474,0.265],[0.035,0.709,0.475,0.265],[0.035,0.803,0.79,0.564],[0.035,0.838,0.732,0.52],[0.036,0.68,0.979,0.303],[0.036,0.706,0.591,0.607],[0.036,0.718,0.293,0.683],[0.036,0.752,0.018,0.312],[0.036,0.752,0.938,0.961],[0.036,0.763,0.489,0.642],[0.036,0.763,0.8,0.494],[0.036,0.795,0.544,0.933],[0.036,0.801,0.8,0.287],[0.036,0.818,0.541,0.939],[0.036,0.856,0.927,0.391],[0.037,0.68,0.587,0.882],[0.037,0.71,0.291,0.683],[0.037,0.802,0.543,0.935],[0.037,0.803,0.932,0.368],[0.037,0.804,0.396,0.063],[0.037,0.81,0.792,0.564],[0.038,0.684,0.468,0.267],[0.038,0.696,0.583,0.872],[0.038,0.701,0.289,0.683],[0.038,0.749,0.844,0.649],[0.038,0.769,0.935,0.956],[0.038,0.781,0.485,0.645],[0.038,0.785,0.545,0.931],[0.038,0.785,0.936,0.952],[0.038,0.793,0.269,0.998],[0.038,0.793,0.482,0.645],[0.038,0.857,0.041,0.961],[0.038,0.897,0.416,0.07],[0.039,0.688,0.119,0.084],[0.039,0.706,0.984,0.199],[0.039,0.724,0.579,0.879],[0.039,0.763,0.722,1.0],[0.039,0.769,0.023,0.312],[0.039,0.789,0.935,0.951],[0.039,0.803,0.272,0.998],[0.039,0.812,0.397,0.065],[0.039,0.814,0.797,0.286],[0.039,0.821,0.539,0.939],[0.039,0.831,0.735,0.521],[0.039,0.846,0.404,0.064],[0.039,0.846,0.924,0.391],[0.039,0.851,0.406,0.066],[0.039,0.882,0.413,0.07],[0.04,0.696,0.987,0.196],[0.04,0.702,0.725,0.149],[0.04,0.751,0.576,0.885],[0.04,0.785,0.027,0.311],[0.04,0.795,0.718,0.286],[0.04,0.802,0.48,0.643],[0.04,0.828,0.401,0.066],[0.04,0.828,0.793,0.286],[0.04,0.862,0.408,0.068],[0.04,0.873,0.411,0.069],[0.04,0.873,0.901,0.039],[0.041,0.702,0.58,0.873],[0.041,0.708,0.578,0.875],[0.041,0.713,0.728,0.15],[0.041,0.743,0.576,0.883],[0.041,0.79,0.028,0.311],[0.041,0.799,0.717,0.285],[0.041,0.803,0.796,0.485],[0.041,0.808,0.539,0.935],[0.041,0.834,0.792,0.287],[0.041,0.849,0.789,0.287],[0.041,0.858,0.787,0.286],[0.042,0.683,0.584,0.883],[0.042,0.697,0.583,0.886],[0.042,0.712,0.292,0.688],[0.042,0.729,0.577,0.88],[0.042,0.766,0.488,0.648],[0.042,0.766,0.724,0.999],[0.042,0.766,0.805,0.491],[0.042,0.771,0.574,0.89],[0.042,0.771,0.84,0.645],[0.042,0.781,0.484,0.648],[0.042,0.788,0.482,0.648],[0.042,0.8,0.798,0.485],[0.042,0.802,0.716,0.284],[0.042,0.834,0.402,0.068],[0.042,0.845,0.79,0.289],[0.042,0.852,0.788,0.285],[0.042,0.898,0.416,0.073],[0.043,0.698,0.289,0.688],[0.043,0.698,0.578,0.873],[0.043,0.706,0.578,0.874],[0.043,0.707,0.726,0.15],[0.043,0.764,0.022,0.316],[0.043,0.78,0.838,0.643],[0.043,0.789,0.059,0.381],[0.043,0.798,0.03,0.313],[0.043,0.801,0.031,0.313],[0.043,0.801,0.928,0.946],[0.043,0.801,0.932,0.361],[0.043,0.802,0.478,0.649],[0.043,0.818,0.537,0.937],[0.043,0.822,0.753,0.152],[0.043,0.822,0.794,0.481],[0.044,0.703,0.986,0.199],[0.044,0.722,0.73,0.152],[0.044,0.725,0.012,0.318],[0.044,0.736,0.015,0.318],[0.044,0.761,0.573,0.887],[0.044,0.761,0.843,0.644],[0.044,0.777,0.025,0.315],[0.044,0.783,0.058,0.381],[0.044,0.794,0.476,0.676],[0.044,0.794,0.719,0.283],[0.044,0.794,0.933,0.35],[0.044,0.799,0.539,0.933],[0.044,0.809,0.75,0.153],[0.044,0.887,0.769,0.152],[0.045,0.686,0.286,0.688],[0.045,0.686,0.578,0.87],[0.045,0.696,0.587,0.602],[0.045,0.696,0.876,0.066],[0.045,0.696,0.99,0.197],[0.045,0.701,0.725,0.152],[0.045,0.723,0.575,0.878],[0.045,0.75,0.573,0.885],[0.045,0.796,0.8,0.485],[0.045,0.861,0.407,0.072],[0.045,0.861,0.762,0.153],[0.046,0.682,0.584,0.602],[0.046,0.682,0.665,0.138],[0.046,0.688,0.877,0.065],[0.046,0.737,0.733,0.153],[0.046,0.769,0.054,0.381],[0.046,0.808,0.473,0.674],[0.046,0.832,0.4,0.069],[0.046,0.832,0.756,0.153],[0.046,0.852,0.405,0.071],[0.046,0.852,0.76,0.153],[0.047,0.75,0.019,0.319],[0.047,0.75,0.736,0.155],[0.047,0.752,0.05,0.381],[0.047,0.777,0.806,0.487],[0.047,0.795,0.537,0.932],[0.048,0.685,0.18,0.566],[0.048,0.767,0.483,0.675],[0.048,0.775,0.481,0.675],[0.048,0.81,0.716,0.279],[0.048,0.827,0.713,0.278],[0.049,0.716,0.995,0.2],[0.049,0.741,0.047,0.382],[0.049,0.759,0.021,0.319],[0.049,0.759,0.738,0.156],[0.049,0.829,0.928,0.938],[0.05,0.732,0.044,0.382],[0.05,0.742,0.963,0.254],[0.05,0.756,0.486,0.675],[0.05,0.775,0.724,0.28],[0.05,0.843,0.757,0.157],[0.051,0.722,0.042,0.382],[0.051,0.729,0.996,0.203],[0.051,0.735,0.963,0.256],[0.051,0.748,0.488,0.674],[0.051,0.76,0.728,0.28],[0.051,0.766,0.727,0.28],[0.051,0.769,0.74,0.158],[0.052,0.725,0.963,0.258],[0.053,0.71,0.04,0.382],[0.053,0.735,0.491,0.675],[0.053,0.75,0.731,0.279],[0.053,0.777,0.741,0.16],[0.053,0.786,0.743,0.161],[0.054,0.696,0.037,0.382],[0.054,0.713,0.963,0.261],[0.054,0.736,0.128,0.211],[0.054,0.877,0.765,0.16],[0.055,0.687,0.127,0.081],[0.055,0.687,0.179,0.57],[0.055,0.706,0.963,0.263],[0.055,0.729,0.492,0.671],[0.055,0.729,0.968,0.256],[0.055,0.733,0.735,0.279],[0.055,0.738,0.128,0.217],[0.055,0.738,0.99,0.209],[0.055,0.749,0.735,0.16],[0.055,0.795,0.627,0.325],[0.055,0.795,0.721,0.276],[0.055,0.795,0.745,0.162],[0.055,0.81,0.035,0.319],[0.055,0.81,0.805,0.478],[0.055,0.815,0.632,0.326],[0.055,0.815,0.716,0.276],[0.055,0.816,0.75,0.164],[0.055,0.823,0.633,0.327],[0.055,0.898,0.769,0.163],[0.056,0.683,0.034,0.381],[0.056,0.683,0.571,0.869],[0.056,0.696,0.963,0.265],[0.056,0.714,0.967,0.26],[0.056,0.738,0.734,0.279],[0.056,0.751,0.995,0.21],[0.056,0.805,0.629,0.326],[0.056,0.839,0.756,0.162],[0.056,0.893,0.14,0.603],[0.056,0.893,0.768,0.164],[0.057,0.751,0.132,0.216],[0.057,0.757,0.736,0.162],[0.057,0.775,0.74,0.163],[0.057,0.78,0.623,0.325],[0.057,0.78,0.724,0.276],[0.057,0.829,0.753,0.165],[0.057,0.867,0.762,0.164],[0.057,0.897,0.14,0.603],[0.058,0.683,0.963,0.269],[0.058,0.722,0.493,0.67],[0.058,0.722,0.738,0.278],[0.058,0.722,0.969,0.258],[0.058,0.762,0.134,0.215],[0.058,0.772,0.621,0.325],[0.058,0.772,0.726,0.276],[0.058,0.808,0.748,0.165],[0.058,0.815,0.837,0.094],[0.058,0.877,0.763,0.166],[0.058,0.885,0.595,0.7],[0.058,0.89,0.328,0.565],[0.059,0.77,0.872,0.737],[0.059,0.852,0.757,0.167],[0.06,0.705,0.742,0.278],[0.06,0.754,0.617,0.325],[0.06,0.754,0.731,0.276],[0.06,0.779,0.138,0.215],[0.06,0.779,0.871,0.735],[0.06,0.825,0.294,0.854],[0.06,0.825,0.835,0.093],[0.06,0.895,0.072,0.235],[0.06,0.9,0.043,0.344],[0.061,0.712,0.74,0.277],[0.061,0.74,0.613,0.325],[0.061,0.789,0.871,0.733],[0.061,0.809,0.871,0.728],[0.061,0.838,0.291,0.855],[0.061,0.838,0.832,0.091],[0.061,0.884,0.039,0.346],[0.061,0.897,0.431,0.502],[0.061,0.897,0.781,0.087],[0.062,0.685,0.747,0.278],[0.062,0.696,0.744,0.278],[0.062,0.73,0.611,0.325],[0.062,0.813,0.873,0.727],[0.062,0.854,0.288,0.856],[0.062,0.854,0.829,0.089],[0.062,0.865,0.285,0.857],[0.062,0.865,0.827,0.088],[0.062,0.879,0.145,0.603],[0.062,0.879,0.598,0.699],[0.062,0.887,0.074,0.235],[0.062,0.892,0.43,0.502],[0.062,0.892,0.783,0.087],[0.063,0.874,0.283,0.858],[0.063,0.874,0.545,0.369],[0.063,0.874,0.825,0.087],[0.064,0.723,0.609,0.325],[0.064,0.794,0.842,0.093],[0.065,0.712,0.606,0.325],[0.065,0.866,0.547,0.368],[0.065,0.872,0.601,0.7],[0.065,0.882,0.544,0.367],[0.065,0.882,0.837,0.472],[0.066,0.703,0.604,0.325],[0.066,0.703,0.743,0.275],[0.066,0.703,0.971,0.264],[0.066,0.728,0.975,0.258],[0.066,0.744,0.615,0.33],[0.066,0.815,0.838,0.09],[0.066,0.841,0.833,0.088],[0.066,0.857,0.549,0.368],[0.066,0.857,0.829,0.086],[0.066,0.876,0.078,0.234],[0.066,0.876,0.426,0.503],[0.066,0.882,0.786,0.088],[0.067,0.72,0.973,0.26],[0.067,0.729,0.857,0.097],[0.067,0.753,0.851,0.095],[0.067,0.802,0.841,0.091],[0.067,0.826,0.836,0.088],[0.067,0.865,0.081,0.235],[0.067,0.865,0.15,0.602],[0.067,0.865,0.603,0.699],[0.067,0.871,0.148,0.601],[0.068,0.687,0.971,0.268],[0.068,0.699,0.971,0.265],[0.068,0.716,0.976,0.261],[0.068,0.769,0.62,0.332],[0.068,0.769,0.848,0.094],[0.068,0.785,0.845,0.092],[0.068,0.844,0.553,0.368],[0.068,0.869,0.424,0.503],[0.068,0.87,0.547,0.365],[0.068,0.87,0.835,0.469],[0.068,0.877,0.335,0.563],[0.068,0.877,0.788,0.088],[0.068,0.88,0.036,0.344],[0.069,0.735,0.613,0.331],[0.069,0.831,0.556,0.368],[0.069,0.865,0.604,0.701],[0.069,0.88,0.833,0.471],[0.07,0.789,0.845,0.091],[0.07,0.852,0.834,0.465],[0.07,0.882,0.036,0.343],[0.071,0.818,0.559,0.368],[0.072,0.694,0.865,0.098],[0.072,0.806,0.562,0.369],[0.072,0.838,0.834,0.461],[0.072,0.854,0.085,0.234],[0.072,0.854,0.607,0.7],[0.072,0.857,0.42,0.503],[0.073,0.706,0.862,0.097],[0.073,0.798,0.564,0.369],[0.073,0.824,0.833,0.458],[0.073,0.87,0.339,0.563],[0.074,0.814,0.833,0.455],[0.075,0.741,0.856,0.093],[0.075,0.781,0.568,0.369],[0.076,0.772,0.57,0.369],[0.076,0.797,0.833,0.452],[0.077,0.805,0.83,0.453],[0.077,0.867,0.342,0.563],[0.077,0.867,0.795,0.087],[0.078,0.685,0.868,0.096],[0.079,0.738,0.857,0.091],[0.079,0.756,0.574,0.37],[0.079,0.793,0.83,0.45],[0.079,0.869,0.795,0.086],[0.079,0.87,0.029,0.342],[0.08,0.716,0.862,0.092],[0.08,0.749,0.576,0.37],[0.08,0.776,0.832,0.446],[0.081,0.737,0.858,0.09],[0.081,0.767,0.573,0.366],[0.081,0.767,0.831,0.444],[0.082,0.7,0.866,0.093],[0.082,0.732,0.58,0.37],[0.083,0.726,0.581,0.37],[0.083,0.752,0.831,0.44],[0.085,0.681,0.87,0.093],[0.086,0.713,0.584,0.37],[0.086,0.744,0.531,0.022],[0.087,0.729,0.582,0.365],[0.088,0.698,0.588,0.371],[0.088,0.734,0.528,0.022],[0.089,0.69,0.59,0.371],[0.09,0.715,0.586,0.365],[0.091,0.683,0.592,0.371],[0.093,0.694,0.59,0.367],[0.093,0.707,0.588,0.365],[0.093,0.709,0.522,0.023],[0.094,0.702,0.52,0.022],[0.098,0.683,0.515,0.023]];
const FACE_ANCHOR={znyx:0.79,cyjg:0.795,ljy:0.805,ctrx:0.79,zjm:0.79}; // 眼睛y(校准点实测)
function faceStampColor(expr,x,y,eyeY,onlyBlush){ // onlyBlush(五人统一,用户定):脸部只加淡腮红,眉/眼线/嘴/泪/怒气筋全不画,免印章点落刘海成黑斑
  const ax=Math.abs(x), sgn=x<0?-1:1;
  const eyeX=0.042, browY=eyeY+0.034, mouthY=eyeY-0.066;
  const segDist=(x1,y1,x2,y2)=>{ const dx=x2-x1,dy=y2-y1,L=dx*dx+dy*dy||1e-9;
    let t=((x-x1)*dx+(y-y1)*dy)/L; t=Math.max(0,Math.min(1,t));
    return Math.hypot(x-(x1+dx*t),y-(y1+dy*t)); };
  const line='rgba(70,40,50,0.72)';
  // 腮红(椭圆柔边)
  const blushA=(onlyBlush?{hap:.20,shy:.34,sur:.08,ann:.13,irr:.05,dis:.04,cry:.17}
                          :{hap:.5,shy:.85,sur:.22,ann:.35,irr:.12,dis:.1,cry:.45})[expr]||0;
  if (blushA){ const d=onlyBlush?Math.hypot((ax-0.052)/0.028,(y-(eyeY-0.034))/0.014)
                                :Math.hypot((ax-0.068)/0.030,(y-(eyeY-0.036))/0.016);
    if (d<1) return onlyBlush?`rgba(255,150,165,${(blushA*(1-d)*0.6).toFixed(3)})`
                             :`rgba(255,120,150,${(blushA*(1-d)*0.85).toFixed(3)})`; }
  if (onlyBlush) return null; // 其余妆容全清
  // 眉形
  const browCfg={hap:[0.010,0.016],shy:[0.006,0.012],sur:[0.020,0.022],ann:[-0.004,-0.020],
                 irr:[0.002,0.006],dis:[0.000,0.004],cry:[0.014,-0.002]}[expr];
  if (browCfg && ax>0.012 && ax<0.075){
    const t=(ax-0.012)/0.063; // 内->外
    const by=browY+browCfg[0]+(browCfg[1]-browCfg[0])*t;
    if (Math.abs(y-by)<0.0028) return line;
  }
  // 眼睑:开心/害羞/哭闭眼弧(肤色盖眼+弧线),生气/嫌弃半垂眼线
  // 不盖原眼睛(肤色盖眼会斑驳),开心/害羞/哭靠腮红眉嘴+气泡姿势
  if ((expr==='ann'||expr==='dis'||expr==='irr') && ax>0.02 && ax<0.065 &&
      Math.abs(y-(eyeY+0.011))<0.0028) return line;
  // 嘴
  if (expr==='hap'){ if (Math.hypot(x/0.013,(y-(mouthY-0.004))/0.011)<1 && y<mouthY+0.004)
    return 'rgba(160,75,90,0.92)'; }
  else if (expr==='sur'){ if (Math.abs(Math.hypot(x/0.007,(y-mouthY)/0.010)-1)<0.28) return line; }
  else if (expr==='shy'){ if (segDist(-0.010,mouthY+0.002,0,mouthY-0.004)<0.0028 ||
                             segDist(0,mouthY-0.004,0.010,mouthY+0.002)<0.0028) return line; }
  else if (expr==='ann'){ if (segDist(-0.011,mouthY-0.003,0,mouthY+0.003)<0.0028 ||
                             segDist(0,mouthY+0.003,0.011,mouthY-0.003)<0.0028) return line; }
  else if (expr==='irr'||expr==='dis'){ if (segDist(-0.011,mouthY+0.003,0.011,mouthY-0.003)<0.0028) return line; }
  else if (expr==='cry'){ if (Math.abs(y-(mouthY+Math.sin(x*420)*0.003))<0.0028 && ax<0.013) return line; }
  // 泪滴/汗滴/怒气筋
  if (expr==='cry' && Math.hypot((ax-eyeX)/0.007,(y-(eyeY-0.030))/0.016)<1)
    return 'rgba(110,185,255,0.75)';
  if (expr==='irr' && Math.hypot((x+0.088)/0.007,(y-(eyeY+0.018))/0.013)<1)
    return 'rgba(120,190,255,0.8)';
  if (expr==='ann' && (segDist(0.064,browY+0.026,0.078,browY+0.026)<0.003 ||
                       segDist(0.071,browY+0.019,0.071,browY+0.033)<0.003))
    return 'rgba(224,64,80,0.9)';
  return null;
}
function applyFaceTex(o){
  if (!o.faceMats || !o.baseMap) return;
  const expr=(talkingTo===o.ch.id && prefs.charMode!=='sprite')? o.emoExpr : 'nrm';
  let tex=o.baseMap;
  if (expr && expr!=='nrm' && FACE_PTS[o.ch.id]){
    o.faceTexCache=o.faceTexCache||{};
    if (!o.faceTexCache[expr]){
      const S=1024, c=document.createElement('canvas'); c.width=c.height=S;
      const g=c.getContext('2d');
      try{ g.drawImage(o.baseMap.image,0,0,S,S); }catch(e){ return; }
      const eyeY=FACE_ANCHOR[o.ch.id]||0.795;
      const onlyBlush=true; // 五人统一只加淡腮红
      // 腮红只画非头发像素:蓝/紫发(b-r大)与黑发眼睛(r低)跳过,不染发丝不盖眼
      let px=null; if (onlyBlush){ try{ px=g.getImageData(0,0,S,S).data; }catch(e){} }
      for (const [x,y,u,v] of FACE_PTS[o.ch.id]){
        const col=faceStampColor(expr,x,y,eyeY,onlyBlush);
        if (!col) continue;
        if (px){ const i=((Math.min(S-1,Math.max(0,(v*S)|0))*S)+Math.min(S-1,Math.max(0,(u*S)|0)))*4;
          const r=px[i],gg=px[i+1],bb=px[i+2];
          if (bb-r>25 || r<110) continue; } // 只挡蓝/紫发与黑发眼睛
        g.fillStyle=col;
        g.beginPath(); g.arc(u*S,v*S,onlyBlush?2.6:3.4,0,Math.PI*2); g.fill();
      }
      const t=new THREE.CanvasTexture(c);
      t.colorSpace=o.baseMap.colorSpace; t.flipY=o.baseMap.flipY;
      t.wrapS=o.baseMap.wrapS; t.wrapT=o.baseMap.wrapT; t.anisotropy=8;
      o.faceTexCache[expr]=t;
    }
    tex=o.faceTexCache[expr];
  }
  for (const m of o.faceMats){ if (m.map!==tex){ m.map=tex; m.emissiveMap=tex; m.needsUpdate=true; } }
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
// GPT优化2:蒙皮网格恢复视锥剔除(背后的人/动物不提交绘制+蒙皮),包围球保守放大防头发裙摆边缘消失
function enableSkinnedCulling(root){
 root.traverse(n=>{ if(!n.isSkinnedMesh) return;
  try{ n.computeBoundingSphere();
   if(n.boundingSphere&&isFinite(n.boundingSphere.radius)&&n.boundingSphere.radius>0){
    n.boundingSphere.radius=n.boundingSphere.radius*1.45+(n.boundingSphere.radius>10?40:0.4);
    n.frustumCulled=true; return; }
  }catch(e){}
  n.frustumCulled=false; });
}
// GPT优化5:模型分批加载队列(并发4,人物/建筑先行代码序即优先),首屏不被162请求挤爆,后台陆续到位
const _loadQ=[]; let _loadActive=0;
window.__loadQueue={queued:0,active:0,done:0};
const _rawGltfLoad=gltfLoader.load.bind(gltfLoader);
gltfLoader.load=function(url,onLoad,onProgress,onError){
 _loadQ.push([url,onLoad,onProgress,onError]);
 window.__loadQueue.queued=_loadQ.length;
 const pump=()=>{ while(_loadActive<4&&_loadQ.length){ const [u,ok,prog,err]=_loadQ.shift(); _loadActive++;
   window.__loadQueue.queued=_loadQ.length; window.__loadQueue.active=_loadActive;
   _rawGltfLoad(u,g=>{ _loadActive--; window.__loadQueue.active=_loadActive; window.__loadQueue.done++;
     try{ ok&&ok(g); }finally{ pump(); } },
    prog,e=>{ _loadActive--; window.__loadQueue.active=_loadActive; window.__loadQueue.done++;
     try{ err&&err(e); }finally{ pump(); } }); } };
 pump();
};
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
zjm:{
 hap:{headP:4,headR:5,spineP:5,bounce:0.7}, // 开心合手浅笑,小跳轻
 shy:{headP:23,headY:10,spineP:10,sway:1.2}, // 害羞低头捏流苏
 ann:{headP:3,headY:0,headR:0,spineP:6,raise:-9,out:29,bend:60,yaw:7}, // 生气鼓脸叉腰(没什么威慑力)
 irr:{headP:8,headY:-10,headR:8}, // 烦躁托腮叹气,照通用单侧
 dis:{headP:-5,headY:-12,headR:5}, // 嫌弃半垂眼摆手,照通用
 cry:{headP:26,spineP:12,shake:1.1}, // 哭低头攥袖口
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
   if (m.map){ m.emissiveMap=m.map; m.emissive=new THREE.Color(0xffffff);
     o.faceMats=o.faceMats||[]; if(!o.faceMats.includes(m)) o.faceMats.push(m);
     if(!o.baseMap) o.baseMap=m.map; }
   if (m.color) m.color.setRGB(MODEL_BRIGHT.colorMul,MODEL_BRIGHT.colorMul,MODEL_BRIGHT.colorMul);
   if ('roughness' in m) m.roughness=Math.min(m.roughness??1,MODEL_BRIGHT.roughnessMax);
   if ('metalness' in m) m.metalness=0;
   patchAnimeMaterial(m,true); modelMats.push(m); }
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
o.model=model; enableSkinnedCulling(model);
applyModelBright(); // 补光在人物shader里(uCharFill),无每人PointLight
o.mixer=new THREE.AnimationMixer(model);
o.actions={};
const pick=(...names)=>{ for (const n of names){ const c=gltf.animations.find(a=>a.name===n); if(c) return c; } return null; };
const ownIdle=pick('Idle_3','Idle_15','Idle_9')||gltf.animations.find(a=>/^Idle/.test(a.name))||null;
o.hasOwnIdle=!!ownIdle;
o.idleSource=ownIdle?'own':'talk-fallback'; // 无待机者先说话兜底，捐赠待机到位后 ensureRetargetedIdle 替换
const clips={ idle:ownIdle||pick('Talk_with_Hands_Open'), talk:pick('Talk_with_Hands_Open'),
walk:pick('Walking_Woman','Walking'), run:pick('Running','run_fast_5_inplace'), jump:pick('Happy_jump_f','Regular_Jump') };
for (const k in clips) if (clips[k]){ o.actions[k]=o.mixer.clipAction(clips[k]); o.actions[k].timeScale=MODEL_ANIM_SPEED[k]||1; }
o.curAnim=null;
playModelAnim(o,'idle');
if (ownIdle && ownIdle.name==='Idle_3' && !donorIdle){ // 捐赠待机只认张宁远 Idle_3，常一江 Idle_9 自用不当捐赠源
donorIdle={clip:ownIdle, hipsY:o.hipsRestY};
for (const c2 of CHARACTERS) ensureRetargetedIdle(charObjs[c2.id]);
} else ensureRetargetedIdle(o);
// 模型到位后按人物表现开关决定显模型还是立绘（加载失败则一直立绘兜底）
o.modelReady=true;
applyCharMode(); applyFaceTex(o);
}, undefined, err=>{ console.warn('模型加载失败，保留立绘', ch.id, err); });
}


/* ================= 街道道具：常家豆浆铺门口桌椅 ================= */
// 豆浆铺真模型在 +x 侧 z=0.5（常一江家,loadBuilding soyhouse），桌椅摆门口
const _cv=new THREE.Vector3();
function registerCollider(obj,label){
obj.updateWorldMatrix(true,true);
let minX=1e9,maxX=-1e9,minZ=1e9,maxZ=-1e9,found=false;
obj.traverse(n=>{ if(!n.isMesh||!n.geometry||!n.geometry.attributes.position) return;
const pos=n.geometry.attributes.position, step=Math.max(1,Math.floor(pos.count/6000));
for(let i=0;i<pos.count;i+=step){ _cv.fromBufferAttribute(pos,i).applyMatrix4(n.matrixWorld);
if(_cv.y<-0.15||_cv.y>2.0) continue; // 只算玩家身高内占地
found=true;
if(_cv.x<minX)minX=_cv.x; if(_cv.x>maxX)maxX=_cv.x;
if(_cv.z<minZ)minZ=_cv.z; if(_cv.z>maxZ)maxZ=_cv.z; } });
if(found&&maxX>minX&&maxZ>minZ) COLLIDERS.push({minX,maxX,minZ,maxZ,label:label||''});
return found?{minX,maxX,minZ,maxZ}:null;
}
window.__colliders=COLLIDERS;
const CULLABLES=[]; // {obj,x,z,r} 距离裁剪:超距隐藏(不画不投阴影),tick里4Hz检查带迟滞
// GPT优化4:静态物件冻结局部矩阵(建筑/道具/灯/树),每帧不再重算,画面零变化;父级动(摇树)时matrixWorld仍随父级更新
function freezeStatic(root){ root.updateMatrixWorld(true);
 root.traverse(n=>{ n.updateMatrix(); n.matrixAutoUpdate=false; }); }
function registerCull(obj,x,z,r){ CULLABLES.push({obj,x,z,r}); }
let _cullT=0;
function updateCulling(dt){ _cullT-=dt; if(_cullT>0) return; _cullT=0.25;
const px=camera.position.x,pz=camera.position.z;
for(const c of CULLABLES){ const d=Math.hypot(px-c.x,pz-c.z);
 if(c.obj.visible&&d>c.r+6) c.obj.visible=false;
 else if(!c.obj.visible&&d<c.r) c.obj.visible=true; } }
const PROP_OBSTACLES=[[7.55,-1.3],[7.55,2.3],[7.85,-16],[-7.8,-24],[-7.55,24],[-7.55,-33],[-7.85,-36],[0,54],
[-6.0,-33],[-6.0,-21],[-6.0,-9],[-6.0,3],[-6.0,15],[-6.0,27],
[6.0,-33],[6.0,-21],[6.0,-9],[6.0,15],[6.0,27]]; // 溜达选点避让(豆浆铺门口桌椅/售货机/自行车/长椅/书店学习角/广场大樱花/街边小树,豆浆铺门口树已去)
// 道具模型归一：按目标高度缩放、XZ 居中、脚底落人行道面 y=0.14，投/收阴影
function loadProp(url,targetH,spots,opts){
gltfLoader.load(url,gltf=>{
const proto=gltf.scene;
proto.traverse(n=>{ if(n.isMesh){ n.castShadow=true; n.receiveShadow=true; } });
const box=new THREE.Box3().setFromObject(proto);
const size=box.getSize(new THREE.Vector3()), center=box.getCenter(new THREE.Vector3());
const sc=targetH/Math.max(size.y,0.001);
for (const [x,z,ry,yb] of spots){
const m=new THREE.Group(); const pivot=new THREE.Group(); const innerP=proto.clone(true);
pivot.position.set(-center.x,-box.min.y,-center.z); pivot.add(innerP); m.add(pivot);
// 接触影贴地（真实投影之外保贴地感）
const blob=new THREE.Mesh(new THREE.CircleGeometry(Math.max(size.x,size.z)*sc*0.62,24),
new THREE.MeshBasicMaterial({map:blobShadowTex,transparent:true,opacity:0.32,depthWrite:false}));
blob.rotation.x=-Math.PI/2; blob.position.set(x,(yb??0.14)+0.015,z); scene.add(blob);
m.scale.setScalar(sc);
m.position.set(x,yb??0.14,z);
m.rotation.y=ry||0;
scene.add(m); registerCull(m,x,z,46);
if(!opts||opts.collide!==false) registerCollider(m,url); // 道具碰撞=模型占地包围盒
freezeStatic(m); freezeStatic(blob);
}
window.__propsReady=(window.__propsReady||0)+1;
},undefined,err=>console.warn('道具模型加载失败',url,err));
}
// 真模型建筑:正面(+Z)朝街,左排ry=PI/2面朝+X/右排ry=-PI/2面朝-X,门面贴人行道外缘x=±8.28
function loadBuilding(url,targetH,spots){
gltfLoader.load(url,gltf=>{
const proto=gltf.scene;
proto.traverse(n=>{ if(n.isMesh){ n.castShadow=true; n.receiveShadow=true; } });
const box=new THREE.Box3().setFromObject(proto);
const size=box.getSize(new THREE.Vector3()), center=box.getCenter(new THREE.Vector3());
const sc=targetH/Math.max(size.y,0.001), depth=size.z*sc;
for (const [side,z,w] of spots){
const m=new THREE.Group(); const pivot=new THREE.Group(); const inner=proto.clone(true);
pivot.position.set(-center.x,-box.min.y,-center.z); pivot.add(inner); m.add(pivot);
m.scale.set(w?w/Math.max(size.x,0.001):sc,sc,sc); // 沿街向拉伸到段宽,枢轴居中不偏位
m.rotation.y=side<0?Math.PI/2:-Math.PI/2;
m.position.set(side*(8.28+depth/2), 0.02, z);
scene.add(m); registerCull(m,side*8.28,z,64); (window.__buildingObjs=window.__buildingObjs||[]).push(m);
registerCollider(m,url); // 建筑碰撞=门面占地包围盒,不多挡人行道
freezeStatic(m);
}
window.__buildingsReady=(window.__buildingsReady||0)+1;
},undefined,err=>console.warn('建筑模型加载失败',url,err));
}
const BLD_FILE={cream:'cream-building'};
for (const k of Object.keys(BLD)){
const spots=BUILDING_ROW.filter(b=>b.k===k).map(b=>[b.side,b.z,b.w]);
if (spots.length) loadBuilding('assets/models/'+(BLD_FILE[k]||k)+'.glb',BLD[k].h,spots);
}
// 真模型路灯:臂朝马路(模型臂伸向本地-X,左排转PI),高5.2m,灯泡光晕开关保留
gltfLoader.load('assets/models/streetlamp.glb',gltf=>{
const proto=gltf.scene;
proto.traverse(n=>{ if(n.isMesh){ n.castShadow=true; n.receiveShadow=true; } });
lampShadeGlow(proto,-0.33,-0.16,0.60,0.88,false); // 街边灯罩区(臂伸-X)贴图自发光
const box=new THREE.Box3().setFromObject(proto);
const size=box.getSize(new THREE.Vector3()), center=box.getCenter(new THREE.Vector3());
const sc=5.2/Math.max(size.y,0.001);
for (const {g,s} of streetLampGroups){
const inner=proto.clone(true);
inner.position.set(-0.21,-box.min.y,-center.z); // 灯杆本体对齐灯位
const wrap=new THREE.Group(); wrap.add(inner); wrap.scale.setScalar(sc);
wrap.rotation.y=s<0?Math.PI:0;
g.add(wrap); registerCull(wrap,g.position.x,g.position.z,52); registerCollider(g,'streetlamp'); freezeStatic(wrap); // 灯杆底座包围盒
}
window.__streetLampsReady=true;
},undefined,err=>console.warn('路灯模型加载失败',err));
// 真模型庭院灯:广场4盏双头,高3.6m,双头轴向切线
gltfLoader.load('assets/models/gardenlamp.glb',gltf=>{
const proto=gltf.scene;
proto.traverse(n=>{ if(n.isMesh){ n.castShadow=true; n.receiveShadow=true; } });
lampShadeGlow(proto,0.22,0.43,0.48,0.80,true); // 庭院灯双头灯罩区(|x|双侧)贴图自发光
const box=new THREE.Box3().setFromObject(proto);
const size=box.getSize(new THREE.Vector3()), center=box.getCenter(new THREE.Vector3());
const sc=3.6/Math.max(size.y,0.001);
for (const {g,a} of plazaLampGroups){
const inner=proto.clone(true);
inner.position.set(-center.x,-box.min.y,-center.z);
const wrap=new THREE.Group(); wrap.add(inner); wrap.scale.setScalar(sc);
wrap.rotation.y=-a;
g.add(wrap); registerCollider(g,'gardenlamp'); freezeStatic(wrap);
}
window.__gardenLampsReady=true;
},undefined,err=>console.warn('庭院灯模型加载失败',err));
// 两组：一桌配三凳（靠店面一侧不放凳，免得堵门），贴店面摆不挡溜达带
// 凳子用无豆浆的普通凳(soy-stool模型自带豆浆碗,每凳一碗太怪);豆浆碗只在桌上放一碗
// 两组全在豆浆铺门口成组(z=-1.3/2.3,店门z=0.5留空;旧位在邻店/文具店门口已撤,门口树与路灯已去不挡)
loadProp('assets/models/breakfast-table.glb',0.78,[[7.55,-1.3,0.3],[7.55,2.3,-0.2]]);
loadProp('assets/models/stool.glb',0.45,[
[7.55,-2.05,0],[7.55,-0.55,2.8],[6.85,-1.3,1.2],
[7.55,1.55,0.5],[7.55,3.05,3.1],[6.85,2.3,-1.0]],{collide:false}); // 凳子可坐,不设碰撞弹人
for (const tz of [-1.3,2.3]){ // 每桌一碗豆浆:白瓷碗+奶白豆浆面+蓝边
const bowl=new THREE.Group();
const cup=new THREE.Mesh(new THREE.CylinderGeometry(0.085,0.05,0.055,20,1,true),
new THREE.MeshStandardMaterial({color:0xf6f2ea,roughness:0.35,side:THREE.DoubleSide}));
cup.position.y=0.028; cup.castShadow=true; bowl.add(cup);
const rim=new THREE.Mesh(new THREE.TorusGeometry(0.085,0.006,8,24),
new THREE.MeshStandardMaterial({color:0x4a6fb5,roughness:0.4}));
rim.rotation.x=Math.PI/2; rim.position.y=0.055; bowl.add(rim);
const soy=new THREE.Mesh(new THREE.CircleGeometry(0.078,20),
new THREE.MeshStandardMaterial({color:0xf3e5c8,roughness:0.25}));
soy.rotation.x=-Math.PI/2; soy.position.y=0.05; bowl.add(soy);
const foot=new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.05,0.012,16),
new THREE.MeshStandardMaterial({color:0xe8e2d4,roughness:0.4}));
foot.position.y=0.006; bowl.add(foot);
bowl.position.set(7.42,0.14+0.78,tz+0.12); scene.add(bowl);
}
// 售货机摆街边（豆浆铺同侧往南，贴店面朝马路）
loadProp('assets/models/vending.glb',1.85,[[7.85,-16,-Math.PI/2]]);
// 售货机发光面：夜晚橱窗透光（光晕+点光源，applyEnv 按路灯量调）
const vendingGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:steamTex,color:0xbfe3ff,transparent:true,opacity:0,depthWrite:false}));
vendingGlow.scale.set(2.2,2.6,1); vendingGlow.position.set(7.35,1.15,-16); scene.add(vendingGlow);
const vendingLight=new THREE.PointLight(0xbfe3ff,0,7,1.6); // 只作灯池候选源,不进scene(GPT优化1:常驻真光源=路灯池3+枪口1)
vendingLight.position.set(7.1,1.2,-16); vendingLight.userData.mul=9/26; lampLights.push(vendingLight);
window.__vendingGlow=vendingGlow; window.__vendingLight=vendingLight;
// 樱花树改程序化(原Drive模型树干发黑、花团尖刺太丑):弯曲分枝+粉色花球簇,提亮粉+微自发光
// makeSakura(h):总高约h,花球用InstancedMesh三色分档,枝干圆柱拼,投阴影
function makeSakura(h,green){ // green=true普通绿树(街边),false樱花(只广场大树)
const g=new THREE.Group(); const k=h/3.6;
const barkMat=new THREE.MeshStandardMaterial({color:0x6b4a3a,roughness:0.95});
const barkMat2=new THREE.MeshStandardMaterial({color:0x7d5844,roughness:0.95});
function branch(from,dir,len,r0,r1,mat){
const geo=new THREE.CylinderGeometry(r1,r0,len,7);
const m=new THREE.Mesh(geo,mat||barkMat);
const d=dir.clone().normalize();
m.position.copy(from).addScaledVector(d,len/2);
m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d);
m.castShadow=true; g.add(m);
return from.clone().addScaledVector(d,len);
}
// 主干两段微弯+根部膨大
const base=new THREE.Vector3(0,0,0);
const flare=new THREE.Mesh(new THREE.CylinderGeometry(0.30*k,0.48*k,0.5*k,9),barkMat2);
flare.position.y=0.25*k; flare.castShadow=true; g.add(flare);
const mid=branch(base,new THREE.Vector3(0.10,1,0.04),1.5*k,0.30*k,0.21*k);
const top=branch(mid,new THREE.Vector3(-0.06,1,-0.03),1.05*k,0.21*k,0.13*k);
const tips=[top];
// 五条主枝向外上扬
for (let i=0;i<5;i++){
const ang=i/5*Math.PI*2+0.5;
const dir=new THREE.Vector3(Math.cos(ang)*0.95,0.78,Math.sin(ang)*0.95);
const t1=branch(i%2?mid:top,dir,1.05*k,0.11*k,0.06*k,barkMat2);
tips.push(t1);
const dir2=new THREE.Vector3(Math.cos(ang+0.7)*0.8,0.95,Math.sin(ang+0.7)*0.8);
tips.push(branch(t1,dir2,0.75*k,0.055*k,0.03*k,barkMat2));
}
// 花球簇:绕枝梢+冠层椭球壳,三档粉
const pinks=green?[0x5d8a4c,0x6f9a55,0x4e7a45]:[0xffb7d5,0xffc9e0,0xff9ec4];
const dummy=new THREE.Object3D(); const perColor=[[],[],[]];
const crownC=new THREE.Vector3(0,2.95*k,0);
const N=Math.round(150*k);
for (let i=0;i<N;i++){
let pos;
if (i%2===0){ const tip=tips[(Math.random()*tips.length)|0];
pos=tip.clone().add(new THREE.Vector3((Math.random()-.5)*1.7*k,(Math.random()-.5)*0.9*k+0.3*k,(Math.random()-.5)*1.7*k)); }
else { const th=Math.random()*Math.PI*2, ph=Math.acos(2*Math.random()-1), rr=0.72+Math.random()*0.34;
pos=new THREE.Vector3(crownC.x+Math.sin(ph)*Math.cos(th)*1.70*k*rr,
crownC.y+Math.cos(ph)*0.95*k*rr, crownC.z+Math.sin(ph)*Math.sin(th)*1.70*k*rr); }
if (pos.y<1.9*k) pos.y=1.9*k+Math.random()*0.3*k;
perColor[i%3].push(pos);
}
perColor.forEach((list,ci)=>{
const mat=new THREE.MeshStandardMaterial({color:pinks[ci],roughness:0.9,flatShading:true,
emissive:green?0x2e5a2e:0xff8fb8,emissiveIntensity:green?0.12:0.22});
const inst=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.34*k,1),mat,list.length);
list.forEach((pos,i)=>{ dummy.position.copy(pos);
dummy.rotation.set(Math.random()*3,Math.random()*3,Math.random()*3);
const sc=0.75+Math.random()*0.75; dummy.scale.set(sc,sc*0.82,sc);
dummy.updateMatrix(); inst.setMatrixAt(i,dummy.matrix); });
inst.castShadow=true; g.add(inst);
});
return g;
}
// 路边都是普通绿树,樱花只在广场大树(用户纠正):全部换真模型街边小树,摇树落绿叶
{
const spots=[];
// 两侧对称等距:每侧6棵、间距12m、z=-33..27,x=±6.0(冠半径约2.1,最远8.1<建筑门面8.28不穿墙;距最近路灯3.45m不穿灯)
for (const sd of [-1,1]) for (const z of [-33,-21,-9,3,15,27]){ if(sd>0&&z===3) continue; spots.push([sd*6.0,z]); } // 豆浆铺门口树去掉(右侧z=3正对店门)
const groups=spots.map(([x,z],i)=>{
const g=new THREE.Group(); g.position.set(x,0.14,z);
g.userData={x,z,shake:0,r:0.35,kind:'green'};
const blob=new THREE.Mesh(new THREE.CircleGeometry(1.15,24),
new THREE.MeshBasicMaterial({map:blobShadowTex,transparent:true,opacity:0.30,depthWrite:false}));
blob.rotation.x=-Math.PI/2; blob.position.y=0.015; g.add(blob);
scene.add(g); treeGroups.push(g); return g;
});
gltfLoader.load('assets/models/street-tree.glb',gltf=>{
const proto=gltf.scene;
proto.traverse(n=>{ if(n.isMesh){ n.castShadow=true; n.receiveShadow=true; } });
const box=new THREE.Box3().setFromObject(proto);
const size=box.getSize(new THREE.Vector3()), center=box.getCenter(new THREE.Vector3());
const sc=4.4/Math.max(size.y,0.001); // 高4.4m,冠宽约4.2m,x=±6.0冠最远约8.1<建筑门面8.28不穿墙
groups.forEach((g,i)=>{
const inner=proto.clone(true);
inner.position.set(-center.x,-box.min.y,-center.z);
const wrap=new THREE.Group(); wrap.add(inner); wrap.scale.setScalar(sc);
wrap.rotation.y=(i%2?0.6:-0.6)+(i%3)*0.15;
g.add(wrap); registerCull(wrap,g.position.x,g.position.z,48); registerCollider(wrap,'street-tree'); freezeStatic(wrap); // 只登记树模型,接触影不算碰撞
});
window.__streetTreesReady=true;
},undefined,err=>{ console.warn('街边小树模型加载失败,回退程序化绿树',err);
groups.forEach(g=>{ g.add(makeSakura(3.6,true)); const r=g.userData.r; COLLIDERS.push({minX:g.position.x-r,maxX:g.position.x+r,minZ:g.position.z-r,maxZ:g.position.z+r,label:'street-tree-fallback'}); }); window.__streetTreesReady=true; });
}
window.__sakuraReady=true;
// 长椅:左侧人行道两张,靠店面朝马路(ry=PI/2 椅长沿街),可坐
const BENCH_SPOTS=[[-7.55,24],[-7.55,-33]];
loadProp('assets/models/bench.glb',0.9,BENCH_SPOTS.map(([x,z])=>[x,z,Math.PI/2]),{collide:false});
// 学习角(书柜):书店门口对位(左侧z=-36书店中心,贴店面朝马路,E翻书;旧位在宠物店对面已挪回)
loadProp('assets/models/study-corner.glb',1.9,[[-7.85,-36,Math.PI/2]]);

/* ================= 樱花广场:街北端圆形广场,大樱花居中 ================= */
const PLAZA={x:0,z:54,r:13};
{
const plazaTex=canvasTex(2048,2048,(g,w,h)=>{ // 高清地砖:2048覆盖26m圆盘,扇形铺装逐块色差+深缝+石纹噪点
const cx=1024,cy=1024;
g.fillStyle='#8f7d99'; g.fillRect(0,0,w,h);
const rings=[0,150,300,455,615,780,950,1024];
for(let ri=0;ri<rings.length-1;ri++){
const r0=rings[ri],r1=rings[ri+1],segs=ri<2?12:24;
for(let si=0;si<segs;si++){
const a0=si/segs*Math.PI*2,a1=(si+1)/segs*Math.PI*2;
const l=58+((ri*7+si*13)%9)-4; // 逐块明度微差
g.fillStyle=`hsl(${272+((ri+si)%5)*4},${10+((ri*3+si)%4)*2}%,${l}%)`;
g.beginPath(); g.arc(cx,cy,r1,a0,a1); g.arc(cx,cy,r0,a1,a0,true); g.closePath(); g.fill();
}}
for(let i=0;i<26000;i++){ const a=Math.random()*Math.PI*2,rr=Math.sqrt(Math.random())*1020;
g.fillStyle=Math.random()<0.5?`rgba(60,45,80,${Math.random()*.18})`:`rgba(255,240,250,${Math.random()*.14})`;
g.fillRect(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr,2.4,2.4); }
g.strokeStyle='rgba(52,40,68,.75)'; g.lineWidth=5;
for(const rr of rings.slice(1)){ g.beginPath(); g.arc(cx,cy,rr,0,Math.PI*2); g.stroke(); }
for(let i=0;i<24;i++){ const a=i/24*Math.PI*2; g.beginPath();
g.moveTo(cx+Math.cos(a)*150,cy+Math.sin(a)*150); g.lineTo(cx+Math.cos(a)*1024,cy+Math.sin(a)*1024); g.stroke(); }
g.strokeStyle='rgba(255,158,196,.9)'; g.lineWidth=26;
g.beginPath(); g.arc(cx,cy,955,0,Math.PI*2); g.stroke();
g.strokeStyle='rgba(255,183,213,.65)'; g.lineWidth=14;
g.beginPath(); g.arc(cx,cy,425,0,Math.PI*2); g.stroke();
});
plazaTex.anisotropy=renderer.capabilities.getMaxAnisotropy();
// 石砖凹凸:砖缝凹陷的 bump 图(同心环+放射缝),粗糙度用同图变化,光下有石面质感不一片纯色
const plazaBump=canvasTex(1024,1024,(g)=>{
g.fillStyle='#808080'; g.fillRect(0,0,1024,1024);
for(let i=0;i<9000;i++){ const a=Math.random()*Math.PI*2,rr=Math.sqrt(Math.random())*510;
const v=110+Math.random()*40|0; g.fillStyle=`rgb(${v},${v},${v})`;
g.fillRect(512+Math.cos(a)*rr,512+Math.sin(a)*rr,2,2); }
g.strokeStyle='#202020'; g.lineWidth=4;
for(const rr of [75,150,227,307,390,475,512]){ g.beginPath(); g.arc(512,512,rr,0,Math.PI*2); g.stroke(); }
for(let i=0;i<24;i++){ const a=i/24*Math.PI*2; g.beginPath();
g.moveTo(512+Math.cos(a)*75,512+Math.sin(a)*75); g.lineTo(512+Math.cos(a)*512,512+Math.sin(a)*512); g.stroke(); }
});
plazaBump.anisotropy=renderer.capabilities.getMaxAnisotropy();
// 地面层级(防z-fighting抽搐):马路0 / 人行道顶0.14 / 广场顶0.18,三层错开不共面;
// 旧版广场顶与人行道同为0.14且圆盘压进街道13m,重叠区整片闪烁。圆盘底沉到-0.02避开与马路共面
const PLAZA_Y=0.18;
const stoneSideTex=canvasTex(512,128,(g,w,h)=>{ // 广场侧边/入口台阶立面石砖(不再纯色)
g.fillStyle='#8d7a96'; g.fillRect(0,0,w,h);
for(let r=0;r<2;r++) for(let c=0;c<8;c++){ const x=c*64+(r%2)*32-32,y=r*64;
g.fillStyle=`hsl(${272+((r+c)%4)*4},12%,${52+((r*3+c)%5)*2}%)`; g.fillRect(x+2,y+2,60,60); }
for(let i=0;i<2600;i++){ g.fillStyle=`rgba(50,40,70,${Math.random()*.18})`;
g.fillRect(Math.random()*w,Math.random()*h,2,2); }
g.strokeStyle='rgba(52,40,68,.8)'; g.lineWidth=3;
for(let i=0;i<=8;i++){ g.beginPath();g.moveTo(i*64,0);g.lineTo(i*64,h);g.stroke(); }
g.beginPath();g.moveTo(0,64);g.lineTo(w,64);g.stroke();
},28,1);
const disc=new THREE.Mesh(new THREE.CylinderGeometry(PLAZA.r,PLAZA.r,0.20,64),
[new THREE.MeshStandardMaterial({map:stoneSideTex,bumpMap:stoneSideTex,bumpScale:0.2,roughness:.95}),
 new THREE.MeshStandardMaterial({map:plazaTex,bumpMap:plazaBump,bumpScale:0.35,roughnessMap:plazaBump,roughness:.92,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),
 new THREE.MeshStandardMaterial({color:0x8d7a96,roughness:.95})]);
disc.position.set(PLAZA.x,PLAZA_Y-0.10,PLAZA.z); disc.receiveShadow=true; scene.add(disc);
/* ---- 广场边缘:石圈+花边+地灯(入口南向留口)+入口三级弧形石阶+花瓣堆 ---- */
{
const SOUTH=-Math.PI/2; // 入口朝街道方向(角度制:x=cos a, z=54+sin a)
const angDiff=a=>Math.atan2(Math.sin(a-SOUTH),Math.cos(a-SOUTH));
const edgeDummy=new THREE.Object3D();
const rimStoneMat=new THREE.MeshStandardMaterial({color:0x9a8fa8,roughness:.9,flatShading:true});
// 石圈:沿圆周一圈石块压住圆盘边缘,入口扇区(|diff|<0.52)留口走石阶
const rimAngles=[];
for(let i=0;i<96;i++){ const a=i/96*Math.PI*2; if(Math.abs(angDiff(a))<0.52) continue; rimAngles.push(a); }
const rim=new THREE.InstancedMesh(new THREE.BoxGeometry(0.80,0.27,0.36),
new THREE.MeshStandardMaterial({color:0xffffff,roughness:.9,flatShading:true}),rimAngles.length);
rimAngles.forEach((a,i)=>{
edgeDummy.position.set(PLAZA.x+Math.cos(a)*13.08,0.135,PLAZA.z+Math.sin(a)*13.08);
edgeDummy.rotation.set(0,-a+Math.PI/2,0);
edgeDummy.scale.set(1,0.92+((i*37)%10)*0.016,1); edgeDummy.updateMatrix();
rim.setMatrixAt(i,edgeDummy.matrix);
rim.setColorAt(i,new THREE.Color().setHSL(0.76,0.10,0.58+((i*53)%10)*0.014));
});
rim.castShadow=true; rim.receiveShadow=true; scene.add(rim);
// 花边:石圈内侧一圈小花球(粉/白/黄/紫轮换),入口留口
const borderCols=[0xff9ec4,0xffffff,0xffd166,0xc39bff,0xffb7d5];
const borderPts=[];
for(let i=0;i<150;i++){ const a=i/150*Math.PI*2+0.02; if(Math.abs(angDiff(a))<0.50) continue;
borderPts.push([a,12.60+((i*29)%10)*0.012]); }
const border=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.105,0),
new THREE.MeshStandardMaterial({color:0xffffff,roughness:.8,emissive:0xffffff,emissiveIntensity:0.10}),borderPts.length);
borderPts.forEach(([a,rr],i)=>{
edgeDummy.position.set(PLAZA.x+Math.cos(a)*rr,PLAZA_Y+0.075,PLAZA.z+Math.sin(a)*rr);
edgeDummy.rotation.set(i*1.3,i*2.1,0);
const sc=0.85+((i*41)%10)*0.05; edgeDummy.scale.set(sc,sc*0.85,sc); edgeDummy.updateMatrix();
border.setMatrixAt(i,edgeDummy.matrix);
border.setColorAt(i,new THREE.Color(borderCols[i%borderCols.length]));
});
border.castShadow=true; scene.add(border);
// 地灯:花边内侧每15°一盏小地灯(暖光圆顶+光晕,昼夜跟路灯同步),入口留口
const edgeBaseMat=new THREE.MeshStandardMaterial({color:0x3a3448,roughness:.6,metalness:.5});
const edgeDomeMat=new THREE.MeshStandardMaterial({color:0xffe2ae,emissive:0xffc98a,emissiveIntensity:0.9,roughness:.4}); window.__edgeDomeMat=edgeDomeMat; applyEnv({ambient:false});
for(let i=0;i<24;i++){ const a=i/24*Math.PI*2+Math.PI/24; if(Math.abs(angDiff(a))<0.60) continue;
const lx=PLAZA.x+Math.cos(a)*12.28, lz=PLAZA.z+Math.sin(a)*12.28;
const base=new THREE.Mesh(new THREE.CylinderGeometry(0.10,0.12,0.09,10),edgeBaseMat);
base.position.set(lx,PLAZA_Y+0.045,lz); base.castShadow=true; scene.add(base);
const dome=new THREE.Mesh(new THREE.SphereGeometry(0.075,12,8,0,Math.PI*2,0,Math.PI/2),edgeDomeMat);
dome.position.set(lx,PLAZA_Y+0.09,lz); scene.add(dome);
const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:lampGlowTex,transparent:true,opacity:0,depthWrite:false}));
glow.scale.set(0.6,0.6,1); glow.position.set(lx,PLAZA_Y+0.16,lz); scene.add(glow); edgeGlows.push(glow);
}
// 入口三级弧形石阶:扇形台阶从马路0逐级抬到广场0.18,两侧人行道0.14自然并入;
// 台阶顶高0.07/0.125/0.20(门槛唇)与马路/人行道/广场顶全错开,底沉-0.03防共面
// 入口石砖材质:错缝铺装+深缝+石纹噪点,顶面/立面/引道共用一套与广场扇形石砖衔接(旧版三级台阶纯色)
function entranceStoneTex(rx,ry){ return canvasTex(512,512,(g,w,h)=>{
g.fillStyle='#8f7d99'; g.fillRect(0,0,w,h);
const rows=6, rh=h/rows;
for(let r=0;r<rows;r++){ const cols=4, cw=w/cols, off=(r%2)*cw/2;
for(let c=-1;c<cols;c++){ const x=c*cw+off, y=r*rh;
g.fillStyle=`hsl(${270+((r+c+8)%5)*4},${11+((r+c+8)%3)*2}%,${56+((r*5+c+8)%7)}%)`;
g.fillRect(x+3,y+3,cw-6,rh-6); } }
for(let i=0;i<12000;i++){ g.fillStyle=Math.random()<0.5?`rgba(60,45,80,${Math.random()*.18})`:`rgba(255,240,250,${Math.random()*.13})`;
g.fillRect(Math.random()*w,Math.random()*h,2.2,2.2); }
g.strokeStyle='rgba(52,40,68,.8)'; g.lineWidth=5;
for(let r=0;r<=rows;r++){ g.beginPath();g.moveTo(0,r*rh);g.lineTo(w,r*rh);g.stroke(); }
for(let r=0;r<rows;r++){ const cw=w/4, off=(r%2)*cw/2;
for(let c=0;c<=4;c++){ g.beginPath();g.moveTo(c*cw+off,r*rh);g.lineTo(c*cw+off,(r+1)*rh);g.stroke(); } }
},rx,ry); }
const stepTopTex=entranceStoneTex(7,7); stepTopTex.anisotropy=renderer.capabilities.getMaxAnisotropy();
const stepDefs=[[14.15,0.07,0xa79ab2],[13.75,0.125,0xb3a3ba],[13.35,0.165,0xc4a9bc]]; // 最高级低于广场顶面0.18,扇形顶面不侵入广场
for(const [sr,top,col] of stepDefs){
const step=new THREE.Mesh(
new THREE.CylinderGeometry(sr,sr,top+0.03,48,1,false,Math.PI-0.52,1.04),
[new THREE.MeshStandardMaterial({map:stoneSideTex,bumpMap:stoneSideTex,bumpScale:0.2,roughness:.92}),
 new THREE.MeshStandardMaterial({map:stepTopTex,bumpMap:stepTopTex,bumpScale:0.25,color:col,roughness:.92,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),
 new THREE.MeshStandardMaterial({color:0x8d7a96,roughness:.95})]);
step.position.set(PLAZA.x,(top-0.03)/2,PLAZA.z); step.receiveShadow=true; step.castShadow=true; scene.add(step);
}
// 入口引道:石砖铺装从马路衔接到石阶(盖住路口纯色路面,两侧与人行道齐平过渡)
const apronTex=entranceStoneTex(5,3); apronTex.anisotropy=renderer.capabilities.getMaxAnisotropy();
const apron=new THREE.Mesh(new THREE.BoxGeometry(13.6,0.05,8.2),
[new THREE.MeshStandardMaterial({map:stoneSideTex,roughness:.95}),
 new THREE.MeshStandardMaterial({map:stoneSideTex,roughness:.95}),
 new THREE.MeshStandardMaterial({map:apronTex,bumpMap:apronTex,bumpScale:0.25,roughness:.92,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),
 new THREE.MeshStandardMaterial({color:0x8d7a96,roughness:.95}),
 new THREE.MeshStandardMaterial({map:stoneSideTex,roughness:.95}),
 new THREE.MeshStandardMaterial({map:stoneSideTex,roughness:.95})]);
apron.position.set(0,0.0,37.6); apron.receiveShadow=true; scene.add(apron); // 顶面0.025,北缘41.7压到石阶脚下
window.__plazaEntrance={steps:stepDefs.length,apron:true};
// 石阶边缘粉/白小石条(虚线式收边,走路不绊视觉)
for(const [rr,yy,col] of [[13.25,0.182,0xff9ec4],[14.05,0.087,0xf2ead8]]){
const stripMat=new THREE.MeshStandardMaterial({color:col,roughness:.8,emissive:col,emissiveIntensity:0.12});
for(let i=0;i<=12;i++){ const a=SOUTH-0.50+i*(1.0/12);
const st=new THREE.Mesh(new THREE.BoxGeometry(0.52,0.035,0.16),stripMat);
st.position.set(PLAZA.x+Math.cos(a)*rr,yy,PLAZA.z+Math.sin(a)*rr);
st.rotation.y=-a+Math.PI/2; st.receiveShadow=true; scene.add(st); }
}
// 入口两侧花坛墩:石墩+土+花球,框住入口
for(const sgn of [-1,1]){ const a=SOUTH+sgn*0.58;
const px=PLAZA.x+Math.cos(a)*13.15, pz=PLAZA.z+Math.sin(a)*13.15;
const pier=new THREE.Mesh(new THREE.BoxGeometry(1.0,0.54,1.0),rimStoneMat);
pier.position.set(px,0.27,pz); pier.rotation.y=-a+Math.PI/2;
pier.castShadow=true; pier.receiveShadow=true; scene.add(pier);
const psoil=new THREE.Mesh(new THREE.BoxGeometry(0.86,0.10,0.86),
new THREE.MeshStandardMaterial({color:0x5a4234,roughness:1}));
psoil.position.set(px,0.57,pz); psoil.rotation.y=pier.rotation.y; scene.add(psoil);
for(let i=0;i<16;i++){ const fa=Math.random()*Math.PI*2, fr=Math.random()*0.34;
const fl=new THREE.Mesh(new THREE.IcosahedronGeometry(0.09+Math.random()*0.04,0),
new THREE.MeshStandardMaterial({color:borderCols[(Math.random()*borderCols.length)|0],roughness:.8,emissive:0xff9ec4,emissiveIntensity:0.08}));
fl.position.set(px+Math.cos(fa)*fr,0.66+Math.random()*0.08,pz+Math.sin(fa)*fr);
fl.castShadow=true; scene.add(fl); }
}
// 花瓣堆:扁平粉色小堆散在石圈内侧/入口石阶/大树下,落地花瓣攒堆感
const pilePts=[];
for(let i=0;i<95;i++){ const a=Math.random()*Math.PI*2; if(Math.abs(angDiff(a))<0.45) continue;
const rr=11.7+Math.random()*0.75; pilePts.push([PLAZA.x+Math.cos(a)*rr,PLAZA_Y+0.015,PLAZA.z+Math.sin(a)*rr]); }
for(let i=0;i<55;i++){ const a=SOUTH+(Math.random()-0.5)*1.0, rr=13.35+Math.random()*0.95;
const yy=rr<13.55?0.18:(rr<13.95?0.14:0.085);
pilePts.push([PLAZA.x+Math.cos(a)*rr,yy,PLAZA.z+Math.sin(a)*rr]); }
for(let i=0;i<65;i++){ const a=Math.random()*Math.PI*2, rr=3.25+Math.random()*2.4;
pilePts.push([PLAZA.x+Math.cos(a)*rr,PLAZA_Y+0.015,PLAZA.z+Math.sin(a)*rr]); }
const pileCols=[0xffb7d5,0xff9ec4,0xffd3e6,0xffffff];
const piles=new THREE.InstancedMesh(new THREE.SphereGeometry(0.16,10,7),
new THREE.MeshStandardMaterial({color:0xffffff,roughness:.95,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),pilePts.length);
pilePts.forEach(([px,py,pz],i)=>{
edgeDummy.position.set(px,py,pz);
edgeDummy.rotation.set(0,i*2.39,0);
const sc=0.5+((i*31)%10)*0.07; edgeDummy.scale.set(sc,sc*0.18,sc*0.8); edgeDummy.updateMatrix();
piles.setMatrixAt(i,edgeDummy.matrix);
piles.setColorAt(i,new THREE.Color(pileCols[i%pileCols.length]));
});
piles.receiveShadow=true; scene.add(piles);
window.__plazaEdge={rim:rimAngles.length,border:borderPts.length,piles:pilePts.length,glows:edgeGlows.length,plazaY:PLAZA_Y};
}
// 大樱花:街边小树2.6倍,高约9.4m
const big=new THREE.Group(); big.position.set(PLAZA.x,PLAZA_Y,PLAZA.z);
big.userData={x:PLAZA.x,z:PLAZA.z,shake:0,r:2.75,kind:'sakura'};
const blob=new THREE.Mesh(new THREE.CircleGeometry(3.4,32),
new THREE.MeshBasicMaterial({map:blobShadowTex,transparent:true,opacity:0.30,depthWrite:false}));
blob.rotation.x=-Math.PI/2; blob.position.y=0.015; big.add(blob);
scene.add(big); treeGroups.push(big); window.__plazaSakura=big;
// 广场大樱花换真模型(新樱花树GLB粉花团,高10.4m冠宽约11.7m),加载失败回退程序化粉花球
gltfLoader.load('assets/models/sakura-big.glb',gltf=>{
const m=gltf.scene;
m.traverse(n=>{ if(n.isMesh){ n.castShadow=true; n.receiveShadow=true; } });
const box=new THREE.Box3().setFromObject(m);
const size=box.getSize(new THREE.Vector3()), center=box.getCenter(new THREE.Vector3());
const sc=10.4/Math.max(size.y,0.001);
m.scale.setScalar(sc);
m.position.set(-center.x*sc,-box.min.y*sc-0.12,-center.z*sc); // 根部埋进花坛土里
big.add(m); freezeStatic(m); window.__plazaSakuraReady=true;
},undefined,err=>{ console.warn('广场樱花模型加载失败,回退程序化',err);
big.add(makeSakura(9.4)); window.__plazaSakuraReady=true; });
// 花坛围边:石圈+土+小花
const soil=new THREE.Mesh(new THREE.CylinderGeometry(2.75,2.85,0.34,36),
new THREE.MeshStandardMaterial({color:0x5a4234,roughness:1}));
soil.position.set(PLAZA.x,PLAZA_Y+0.17,PLAZA.z); soil.receiveShadow=true; soil.castShadow=true; scene.add(soil);
const stoneMat=new THREE.MeshStandardMaterial({color:0x9a8fa8,roughness:.9,flatShading:true});
for(let i=0;i<28;i++){ const a=i/28*Math.PI*2;
const st=new THREE.Mesh(new THREE.BoxGeometry(0.62,0.42,0.34),stoneMat);
st.position.set(PLAZA.x+Math.cos(a)*2.85,PLAZA_Y+0.21,PLAZA.z+Math.sin(a)*2.85);
st.rotation.y=-a+Math.PI/2; st.castShadow=true; st.receiveShadow=true; scene.add(st); }
const flowerCols=[0xff9ec4,0xffffff,0xffd166,0xc39bff];
const dummy=new THREE.Object3D();
flowerCols.forEach((col,ci)=>{
const inst=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09,0),
new THREE.MeshStandardMaterial({color:col,roughness:.8,emissive:col,emissiveIntensity:0.18}),42);
for(let i=0;i<42;i++){ const a=Math.random()*Math.PI*2, rr=1.15+Math.random()*1.45;
dummy.position.set(PLAZA.x+Math.cos(a)*rr,PLAZA_Y+0.38+Math.random()*0.10,PLAZA.z+Math.sin(a)*rr);
dummy.rotation.set(Math.random()*3,Math.random()*3,0);
const sc=0.8+Math.random()*0.7; dummy.scale.set(sc,sc,sc);
dummy.updateMatrix(); inst.setMatrixAt(i,dummy.matrix); }
scene.add(inst);
});
// 广场长椅4张换模型长椅(bench.glb)朝向大树,可坐(登记BENCH_SPOTS带坐点)
const ironMat=new THREE.MeshStandardMaterial({color:0x3a3448,roughness:.6,metalness:.5});
{
const spots=[];
for (const deg of [35,125,215,305]){
const a=deg*Math.PI/180, bx=PLAZA.x+Math.cos(a)*6.6, bz=PLAZA.z+Math.sin(a)*6.6;
spots.push([bx,bz,Math.atan2(PLAZA.x-bx,PLAZA.z-bz),PLAZA_Y]); // 椅面朝大树
BENCH_SPOTS.push([bx,bz,bx-Math.cos(a)*0.1,bz-Math.sin(a)*0.1]);
}
loadProp('assets/models/bench.glb',0.9,spots,{collide:false});
}
// 广场路灯4盏(登记lampSpots可开关)
for (const deg of [45,135,225,315]){ // 对角放灯,不挡广场入口
const a=deg*Math.PI/180, lx=PLAZA.x+Math.cos(a)*9.6, lz=PLAZA.z+Math.sin(a)*9.6;
const g=new THREE.Group(); g.position.set(lx,PLAZA_Y,lz); // 灯杆换真模型庭院灯,灯泡/光晕保留
plazaLampGroups.push({g,a});
// 旧光球已删(原在双头中间悬空):两团光晕分别对准双灯罩(罩心±0.58m沿径向、高2.95m,实测模型)
const glows=[];
for (const sgn of [-1,1]){
const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:lampGlowTex,transparent:true,depthWrite:false}));
glow.scale.set(0.8,0.8,1); glow.userData.baseScale=0.72; glow.userData.opacityMul=0.36; glow.position.set(sgn*0.58*Math.cos(a),2.98,sgn*0.58*Math.sin(a)); // 光晕小淡对准灯罩,亮靠灯罩贴图自发光
g.add(glow); lampGlows.push(glow); glows.push(glow);
}
scene.add(g); lampSpots.push({x:lx,z:lz,glow:glows[0],glows}); // 无手动开关,随昼夜自动亮灭
}
// 密花瓣
const count=800,pos=new Float32Array(count*3);
for(let i=0;i<count;i++){ const ang=Math.random()*Math.PI*2, rr=Math.sqrt(Math.random())*5.4;
pos[i*3]=PLAZA.x+Math.cos(ang)*rr; pos[i*3+1]=Math.random()*(9.7-Math.pow(rr/5.85,2)*3.1); pos[i*3+2]=PLAZA.z+Math.sin(ang)*rr; }
const geo=new THREE.BufferGeometry();
geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
plazaPetals=new THREE.Points(geo,new THREE.PointsMaterial({size:0.17,map:steamTex,color:0xffb7d5,transparent:true,opacity:0.95,depthWrite:false}));
plazaPetals.frustumCulled=false; scene.add(plazaPetals);
window.__plazaReady=true;
}




/* ================= 南端街道尽头封口:建筑+绿篱+路牌+光幕雾墙樱花风暴墙 ================= */
{
const END_Z=-47.6; // 特效墙面(玩家南界-44,墙在前方3.6m外,建筑再后)
// 校门牌楼:横跨街口,保安室在右侧成组(模型下方加载),校门后教学楼粗模立面封口不露虚空
{
const pillarMat=new THREE.MeshStandardMaterial({color:0x8a4a4a,roughness:.8});
const beamMat=new THREE.MeshStandardMaterial({color:0x5e3a4a,roughness:.85});
const tileMat=new THREE.MeshStandardMaterial({color:0x3e4a66,roughness:.9,flatShading:true});
for (const px of [-4.6,4.6]){
const pillar=new THREE.Mesh(new THREE.CylinderGeometry(.34,.40,6.4,14),pillarMat);
pillar.position.set(px,3.2,END_Z); pillar.castShadow=true; scene.add(pillar);
const base=new THREE.Mesh(new THREE.BoxGeometry(1.1,0.7,1.1),new THREE.MeshStandardMaterial({color:0x9a8fa8,roughness:.95}));
base.position.set(px,0.35,END_Z); base.castShadow=true; scene.add(base);
const lantern=new THREE.Mesh(new THREE.SphereGeometry(.30,14,12),
new THREE.MeshStandardMaterial({color:0xd84a4a,emissive:0xa02020,emissiveIntensity:.55,roughness:.6}));
lantern.scale.y=0.85; lantern.position.set(px*0.82,4.55,END_Z+0.25); scene.add(lantern);
}
for (const [by,bh] of [[5.55,0.55],[6.45,0.45]]){
const beam=new THREE.Mesh(new THREE.BoxGeometry(11.6,bh,0.55),beamMat);
beam.position.set(0,by,END_Z); beam.castShadow=true; scene.add(beam);
}
for (const sgn of [-1,1]){ // 牌楼瓦顶两坡
const roof=new THREE.Mesh(new THREE.BoxGeometry(12.4,0.16,1.35),tileMat);
roof.position.set(0,7.02,END_Z+sgn*0.52); roof.rotation.x=sgn*0.42; roof.castShadow=true; scene.add(roof);
}
const ridge=new THREE.Mesh(new THREE.BoxGeometry(12.4,0.22,0.34),tileMat);
ridge.position.set(0,7.32,END_Z); scene.add(ridge);
const gateSignTex=canvasTex(1536,192,(g,w,h)=>{
g.fillStyle='#3a2a4e'; g.fillRect(0,0,w,h);
g.strokeStyle='rgba(255,214,150,.95)'; g.lineWidth=8; g.strokeRect(12,12,w-24,h-24);
g.fillStyle='#ffeec9'; g.font='bold 104px "PingFang SC","Microsoft YaHei",sans-serif';
g.textAlign='center'; g.textBaseline='middle'; g.fillText('清华附中学院路学校',w/2,h/2+6);
});
const gateSign=new THREE.Mesh(new THREE.PlaneGeometry(8.2,1.02),
new THREE.MeshBasicMaterial({map:gateSignTex}));
gateSign.position.set(0,6.0,END_Z+0.30); scene.add(gateSign);
window.__schoolGate=true;
}

// 教学楼粗模立面:校门后正对街道,宽46m高15m封住南端虚空(旧立面找回)
{
const facadeTex=canvasTex(1536,512,(g,w,h)=>{
g.fillStyle='#c9ae97'; g.fillRect(0,0,w,h);
for(let i=0;i<2600;i++){ g.fillStyle=`rgba(90,60,45,${Math.random()*.10})`; g.fillRect(Math.random()*w,Math.random()*h,3,2); }
g.fillStyle='#a87f63'; g.fillRect(0,0,w,26); g.fillRect(0,h-34,w,34);
for(const fy of [118,226,334]){ g.fillStyle='rgba(255,240,220,.55)'; g.fillRect(0,fy,w,7); }
// 窗格:4层x15列,中央底层留大门
for(let r=0;r<4;r++) for(let c=0;c<15;c++){
const x=52+c*96, y=44+r*108;
if(r===3&&c>=6&&c<=8) continue;
g.fillStyle='#5e4a42'; g.fillRect(x-5,y-5,64,76);
const lit=Math.random()<0.42;
g.fillStyle=lit?'#ffd98f':'#46506e'; g.fillRect(x,y,54,66);
g.fillStyle='rgba(255,255,255,.28)'; g.fillRect(x,y,54,10);
g.strokeStyle='rgba(40,30,40,.65)'; g.lineWidth=3;
g.beginPath(); g.moveTo(x+27,y); g.lineTo(x+27,y+66); g.moveTo(x,y+33); g.lineTo(x+54,y+33); g.stroke();
}
// 中央大门+门楣
g.fillStyle='#4a3448'; g.fillRect(w/2-118,h-150,236,150);
g.fillStyle='#7fb2c9'; g.fillRect(w/2-104,h-138,92,138); g.fillRect(w/2+12,h-138,92,138);
g.fillStyle='rgba(255,255,255,.30)'; g.fillRect(w/2-104,h-138,92,16); g.fillRect(w/2+12,h-138,92,16);
g.fillStyle='#8a4a4a'; g.fillRect(w/2-150,h-172,300,22);
});
const sideMat=new THREE.MeshStandardMaterial({color:0xb99a80,roughness:.95});
const frontMat=new THREE.MeshStandardMaterial({map:facadeTex,roughness:.92});
const roofMat=new THREE.MeshStandardMaterial({color:0x5e4a5e,roughness:.95,flatShading:true});
const hall=new THREE.Mesh(new THREE.BoxGeometry(46,15,5),[sideMat,sideMat,roofMat,sideMat,frontMat,sideMat]);
hall.position.set(0,7.5,-58.5); hall.castShadow=true; hall.receiveShadow=true; scene.add(hall);
const parapet=new THREE.Mesh(new THREE.BoxGeometry(46.8,0.8,5.8),roofMat);
parapet.position.set(0,15.35,-58.5); parapet.castShadow=true; scene.add(parapet);
const cornice=new THREE.Mesh(new THREE.BoxGeometry(46.5,0.45,5.5),
new THREE.MeshStandardMaterial({color:0xe3cdb2,roughness:.9}));
cornice.position.set(0,14.75,-58.5); scene.add(cornice);
// 门廊:台阶+柱+雨棚,正对校门中轴
for(let i=0;i<3;i++){
const step=new THREE.Mesh(new THREE.BoxGeometry(7.6-i*0.7,0.18,0.75),
new THREE.MeshStandardMaterial({color:0x9a8fa8,roughness:.95}));
step.position.set(0,0.09+i*0.17,-54.75+i*0.55); step.receiveShadow=true; scene.add(step);
}
for(const px of [-3.1,3.1]){
const col=new THREE.Mesh(new THREE.CylinderGeometry(.24,.28,4.6,12),
new THREE.MeshStandardMaterial({color:0xe8dcc8,roughness:.85}));
col.position.set(px,2.65,-55.15); col.castShadow=true; scene.add(col);
}
const canopy=new THREE.Mesh(new THREE.BoxGeometry(8.2,0.32,2.1),
new THREE.MeshStandardMaterial({color:0x8a4a4a,roughness:.85}));
canopy.position.set(0,5.05,-55.45); canopy.castShadow=true; scene.add(canopy);
// 教学楼牌匾(大门上方)
const hallSignTex=canvasTex(1536,192,(g,w,h)=>{
g.fillStyle='#3a2a4e'; g.fillRect(0,0,w,h);
g.strokeStyle='rgba(255,214,150,.95)'; g.lineWidth=8; g.strokeRect(12,12,w-24,h-24);
g.fillStyle='#ffeec9'; g.font='bold 104px "PingFang SC","Microsoft YaHei",sans-serif';
g.textAlign='center'; g.textBaseline='middle'; g.fillText('清华附中学院路学校',w/2,h/2+6);
});
const hallSign=new THREE.Mesh(new THREE.PlaneGeometry(11.5,1.44),
new THREE.MeshBasicMaterial({map:hallSignTex}));
hallSign.position.set(0,12.9,-55.94); scene.add(hallSign);
// 校内前庭地面:校门到教学楼石板地+中轴路,不露虚空/草皮断层
const court=new THREE.Mesh(new THREE.BoxGeometry(34,0.10,9.5),
new THREE.MeshStandardMaterial({color:0x8f8296,roughness:.97}));
court.position.set(0,0.02,-52.2); court.receiveShadow=true; scene.add(court);
const courtPath=new THREE.Mesh(new THREE.BoxGeometry(5.6,0.06,9.5),
new THREE.MeshStandardMaterial({color:0xb8a8b4,roughness:.95}));
courtPath.position.set(0,0.10,-52.2); courtPath.receiveShadow=true; scene.add(courtPath);
window.__teachingHall=true;
}
// 保安室真模型:校门右侧成组,正面朝北对街道;伸缩门在模型西端,摆右边正对校门开口,不穿便利店
{
const pad=new THREE.Mesh(new THREE.BoxGeometry(5.9,0.15,3.9),
new THREE.MeshStandardMaterial({color:0xa79cae,roughness:.95}));
pad.position.set(6.75,0.075,-49.65); pad.receiveShadow=true; scene.add(pad);
}
gltfLoader.load('assets/models/guardhouse.glb',gltf=>{
const m=gltf.scene;
m.traverse(n=>{ if(n.isMesh){ n.castShadow=true; n.receiveShadow=true; } });
const box=new THREE.Box3().setFromObject(m);
const size=box.getSize(new THREE.Vector3()), center=box.getCenter(new THREE.Vector3());
const sc=4.6/Math.max(size.y,0.001);
m.scale.setScalar(sc);
m.position.set(6.75-center.x*sc,0.15-box.min.y*sc,-49.65-center.z*sc); // 中心x=6.75:伸缩门西端x≈4.2对齐右门柱4.6;北面z≈-48.05在街排南端以南,不穿东侧便利店
scene.add(m); registerCollider(m,'guardhouse'); freezeStatic(m); window.__guardhouseReady=true; window.__guardhousePos=[6.75,-49.65];
},undefined,err=>console.warn('门卫室模型加载失败',err));
// 绿篱花坛:两侧封口,中间留光幕门洞
const hedgeMat=new THREE.MeshStandardMaterial({color:0x4e7a45,roughness:1,flatShading:true});
const hedgeMat2=new THREE.MeshStandardMaterial({color:0x5d8a4c,roughness:1,flatShading:true});
const planterMat=new THREE.MeshStandardMaterial({color:0x9a8fa8,roughness:.9,flatShading:true});
for (const sgn of [-1]){ // 右侧是保安室,只留左侧绿篱
const planter=new THREE.Mesh(new THREE.BoxGeometry(6.0,0.42,0.95),planterMat);
planter.position.set(sgn*5.6,0.35,-46.9); planter.castShadow=true; planter.receiveShadow=true; scene.add(planter);
const hedge=new THREE.Mesh(new THREE.BoxGeometry(5.9,0.85,0.78),sgn<0?hedgeMat:hedgeMat2);
hedge.position.set(sgn*5.6,0.98,-46.9); hedge.castShadow=true; hedge.receiveShadow=true; scene.add(hedge);
for(let i=0;i<26;i++){ // 篱顶叶球+小花
const bx=sgn*5.6+(Math.random()-0.5)*5.6;
const ball=new THREE.Mesh(new THREE.IcosahedronGeometry(0.16+Math.random()*0.12,0),
Math.random()<0.3?new THREE.MeshStandardMaterial({color:[0xff9ec4,0xffd166,0xffffff][(Math.random()*3)|0],roughness:.8,emissive:0xff9ec4,emissiveIntensity:0.08})
:(Math.random()<0.5?hedgeMat:hedgeMat2));
ball.position.set(bx,1.44+Math.random()*0.12,-46.9+(Math.random()-0.5)*0.55);
scene.add(ball); }
}
// 左侧守门树:用Drive真模型街边小树(旧程序化绿球粗模已换掉;右侧保安室不挡)
for (const sgn of [-1]){
const gt=new THREE.Group(); gt.position.set(sgn*6.0,0.14,-45.9);
gt.userData={x:sgn*6.0,z:-45.9,shake:0,kind:'green'};
scene.add(gt); treeGroups.push(gt);
gltfLoader.load('assets/models/street-tree.glb',gltf=>{
const proto=gltf.scene;
proto.traverse(n=>{ if(n.isMesh){ n.castShadow=true; n.receiveShadow=true; } });
const box=new THREE.Box3().setFromObject(proto);
const size=box.getSize(new THREE.Vector3()), center=box.getCenter(new THREE.Vector3());
const sc=4.4/Math.max(size.y,0.001);
const inner=proto.clone(true); inner.position.set(-center.x,-box.min.y,-center.z);
const wrap=new THREE.Group(); wrap.add(inner); wrap.scale.setScalar(sc); wrap.rotation.y=0.4;
gt.add(wrap); registerCollider(gt,'street-tree-guard'); freezeStatic(wrap);
window.__guardTreeReady=true;
},undefined,err=>{ console.warn('守门小树模型加载失败,回退程序化',err); gt.add(makeSakura(3.6,true)); });
}
// 路牌:指向樱花广场/学院路
{
const pole=new THREE.Mesh(new THREE.CylinderGeometry(.05,.06,2.7,8),
new THREE.MeshStandardMaterial({color:0x2e2a3a,roughness:.6,metalness:.5}));
pole.position.set(-7.55,0.14+1.35,-44.9); pole.castShadow=true; pole.receiveShadow=true; scene.add(pole); // 路牌移左侧,不挡右侧保安室
const boardDefs=[['樱花广场 ↑','#8a3b5e',2.55],['学院路 · 南','#31556e',2.02]];
for (const [txt,bg,by] of boardDefs){
const bt=canvasTex(512,112,(g,w,h)=>{
g.fillStyle=bg; g.fillRect(0,0,w,h);
g.strokeStyle='rgba(255,238,201,.9)'; g.lineWidth=5; g.strokeRect(7,7,w-14,h-14);
g.fillStyle='#ffeec9'; g.font='bold 56px "PingFang SC","Microsoft YaHei",sans-serif';
g.textAlign='center'; g.textBaseline='middle'; g.fillText(txt,w/2,h/2+2);
});
const board=new THREE.Mesh(new THREE.PlaneGeometry(1.9,0.42),
new THREE.MeshBasicMaterial({map:bt,side:THREE.DoubleSide}));
board.rotation.y=-0.35; board.position.set(-7.55+Math.sin(-0.35)*0.065,by,-44.9+Math.cos(-0.35)*0.065); scene.add(board);
}
}
// 地面光带:光幕脚下一条粉色光线横贯街口(马路段/人行道段分高,防共面)
const stripMat=new THREE.MeshStandardMaterial({color:0xff9ec4,emissive:0xff6fae,emissiveIntensity:1.4,roughness:.4});
const stripC=new THREE.Mesh(new THREE.BoxGeometry(8.8,0.05,0.20),stripMat);
stripC.position.set(0,0.035,END_Z+0.35); scene.add(stripC);
for (const sgn of [-1,1]){
const stripS=new THREE.Mesh(new THREE.BoxGeometry(4.0,0.05,0.20),stripMat);
stripS.position.set(sgn*6.4,0.175,END_Z+0.35); scene.add(stripS);
}
// 光幕:动画流光幕布(紫粉青渐变+竖向光纹流动),加色混合半透明
southCurtainMat=new THREE.ShaderMaterial({
transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
uniforms:{uTime:{value:0}},
vertexShader:'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
fragmentShader:`
uniform float uTime; varying vec2 vUv;
void main(){
float x=vUv.x, y=vUv.y;
float edge=smoothstep(0.0,0.16,x)*(1.0-smoothstep(0.84,1.0,x))*smoothstep(0.0,0.10,y)*(1.0-smoothstep(0.62,1.0,y));
float flow=0.5+0.5*sin((x*22.0-uTime*1.6)+sin(y*7.0+uTime*0.9)*1.6);
float flow2=0.5+0.5*sin(x*47.0+uTime*2.6+y*12.0);
float bands=pow(flow,2.2)*0.75+pow(flow2,3.0)*0.45;
vec3 col=mix(vec3(0.45,0.30,0.95),vec3(1.0,0.45,0.75),y);
col=mix(col,vec3(0.35,0.85,1.0),pow(flow2,2.0)*0.45);
float a=edge*(0.06+bands*0.17)*(0.55+0.45*sin(uTime*0.8+x*6.2831)*0.5+0.225);
gl_FragColor=vec4(col*(0.75+bands),a);
}`});
const curtain=new THREE.Mesh(new THREE.PlaneGeometry(17.5,9.5),southCurtainMat);
curtain.position.set(0,4.4,END_Z); scene.add(curtain);
// 雾墙:大团软雾精灵贴地漂移
for(let i=0;i<30;i++){
const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:steamTex,color:0xe8d8ff,transparent:true,opacity:0.16,depthWrite:false}));
const u={x:(Math.random()-0.5)*16,y:0.5+Math.random()*2.6,phase:Math.random()*6.28,op:0.10+Math.random()*0.13};
sp.userData=u; sp.position.set(u.x,u.y,END_Z+0.5+Math.random()*0.9);
const sc=3.2+Math.random()*3.4; sp.scale.set(sc,sc*0.55,1);
scene.add(sp); southMist.push(sp);
}
// 樱花风暴墙:900片花瓣在幕前旋落横飞
{
const count=900,pos=new Float32Array(count*3);
for(let i=0;i<count;i++){ pos[i*3]=(Math.random()-0.5)*17.2;
pos[i*3+1]=Math.random()*8.6; pos[i*3+2]=END_Z+0.25+Math.random()*1.1; }
const geo=new THREE.BufferGeometry();
geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
southStorm=new THREE.Points(geo,new THREE.PointsMaterial({size:0.19,map:steamTex,color:0xffb7d5,transparent:true,opacity:0.95,depthWrite:false}));
southStorm.frustumCulled=false; scene.add(southStorm);
}
window.__southEnd={curtain:true,mist:southMist.length,storm:900};
}

/* ================= 自行车：靠墙停放，E 骑行加速 + B 铃铛 ================= */
const bike={group:new THREE.Group(),pos:[-7.8,-24],ready:false};
let riding=false;
bike.group.position.set(bike.pos[0],0.14,bike.pos[1]);
bike.group.rotation.y=-Math.PI/2; // 车头(花篮端,模型本地-X)朝-Z沿街贴墙停放,不挡人行道
scene.add(bike.group);
{
const blob=new THREE.Mesh(new THREE.CircleGeometry(0.95,24),
new THREE.MeshBasicMaterial({map:blobShadowTex,transparent:true,opacity:0.32,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
blob.rotation.order='YXZ'; blob.rotation.x=-Math.PI/2; blob.scale.set(1,0.32,1);
bike.shadow=blob; scene.add(blob);
}
gltfLoader.load('assets/models/bicycle.glb',gltf=>{
const m=gltf.scene;
m.traverse(n=>{ if(n.isMesh){ n.castShadow=true; n.receiveShadow=true; } });
const box=new THREE.Box3().setFromObject(m);
const size=box.getSize(new THREE.Vector3()), center=box.getCenter(new THREE.Vector3());
const sc=1.08/Math.max(size.y,0.001); // 车高约1.08m
m.scale.setScalar(sc);
m.position.set(-center.x*sc,-box.min.y*sc,-center.z*sc);
bike.group.add(m); bike.model=m; bike.ready=true; window.__bikeReady=true;
},undefined,err=>console.warn('自行车模型加载失败',err));
let bellCtx=null;
function ringBell(){ // 高质量自行车铃:金属非谐泛音列+敲击噪声+双击+街道短混响(合成,无文件)
if (!prefs.sfxOn || !(prefs.sfxVol>0)) return;
try{
bellCtx=bellCtx||new (window.AudioContext||window.webkitAudioContext)();
if (bellCtx.state==='suspended') bellCtx.resume();
const ctx=bellCtx, t0=ctx.currentTime+0.01, vol=prefs.sfxVol;
// 主输出:干声+反馈延迟混响尾巴,像街道回声
const master=ctx.createGain(); master.gain.value=vol;
const comp=ctx.createDynamicsCompressor(); comp.threshold.value=-16; comp.ratio.value=5;
master.connect(comp); comp.connect(ctx.destination);
const dly=ctx.createDelay(0.5); dly.delayTime.value=0.11;
const fb=ctx.createGain(); fb.gain.value=0.28;
const wet=ctx.createGain(); wet.gain.value=0.18;
const lp=ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=5200;
master.connect(dly); dly.connect(lp); lp.connect(fb); fb.connect(dly); lp.connect(wet); wet.connect(comp);
// 铃碗泛音:基频+非整数倍泛音,高频衰减快低频拖尾长
const partials=[[1,0.30,1.15],[2.02,0.16,0.75],[2.74,0.11,0.48],[3.76,0.07,0.32],[5.43,0.045,0.20],[7.91,0.025,0.12]];
for (const [strike,base] of [[0,2637],[0.16,2960]]){ // 叮-铃双击,第二击略高
 for (const [ratio,amp,dec] of partials){
  const o=ctx.createOscillator(), g=ctx.createGain();
  o.type='sine'; o.frequency.value=base*ratio*(1+(Math.random()-0.5)*0.0015);
  const ts=t0+strike;
  g.gain.setValueAtTime(0,ts);
  g.gain.linearRampToValueAtTime(amp,ts+0.003);
  g.gain.exponentialRampToValueAtTime(0.0001,ts+dec);
  o.connect(g).connect(master); o.start(ts); o.stop(ts+dec+0.05);
 }
 // 敲击瞬态:短促金属噪声
 const nb=ctx.createBuffer(1,ctx.sampleRate*0.03,ctx.sampleRate), nd=nb.getChannelData(0);
 for(let i=0;i<nd.length;i++) nd[i]=(Math.random()*2-1)*Math.pow(1-i/nd.length,2);
 const ns=ctx.createBufferSource(); ns.buffer=nb;
 const hp=ctx.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=3800;
 const ng=ctx.createGain(); ng.gain.value=0.10;
 ns.connect(hp).connect(ng).connect(master); ns.start(t0+strike);
}
}catch(e){}
}
function updateBike(){
if (!bike.ready) return;
if (riding){
bike.pos=[player.pos.x,player.pos.z];
bike.group.position.set(player.pos.x,groundY(player.pos.x,player.pos.z),player.pos.z);
bike.group.rotation.y=player.yaw-Math.PI/2; // 车头朝移动方向(模型车头在本地-X,旧+PI/2是倒着骑)
bike.group.rotation.z=Math.sin(performance.now()*0.008)*0.012; // 骑行轻晃
} else bike.group.rotation.z=0.045; // 停放微靠墙倾斜
if(bike.shadow){ bike.shadow.visible=bike.group.visible;
bike.shadow.position.set(bike.group.position.x,bike.group.position.y+0.012,bike.group.position.z);
bike.shadow.rotation.y=bike.group.rotation.y; }
}

/* ================= 骑车撞人/猫:快速撞飞(抛物线翻滚落地爬起),慢速推开吓一跳,轻喜剧不血腥 ================= */
let crashSlowT=0, crashShakeT=0; // 撞上后车速骤降+镜头小震
function crashTimeLabel(){ const tod={day:'白天',dusk:'黄昏',night:'夜晚'}[typeof envTod!=='undefined'?envTod:'dusk']||'黄昏';
const d=new Date(); return tod+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');}
function recordCrash(name,kind,affDelta,guiltDelta,charId,animal){
guilt=Math.min(100,guilt+guiltDelta);
const rec={name,kind,affDelta,guiltDelta,guilt:Math.round(guilt),when:crashTimeLabel(),t:Date.now()};
crashLog.push(rec); if(crashLog.length>30) crashLog=crashLog.slice(-30);
const actLog=kind==='gun'?`玩家举枪吓唬${name}`:kind==='shot'?`玩家开枪打中${name}`:`玩家骑车${kind==='fly'?'撞飞':kind==='startle'?'慢速蹭到':'撞到'}${name}`;
pushLog('旁白',`💥 ${rec.when}，${actLog}，好感${affDelta}，罪恶值+${guiltDelta}（现 ${rec.guilt}/100）`);
const actNote=kind==='gun'?'举着手枪吓唬你':kind==='shot'?'开枪打中了你':kind==='fly'?'骑车把'+name+'撞飞了':kind==='startle'?'骑车慢速蹭到'+name+'把她吓一跳':'骑车撞到了'+name;
const note=`（被撞记录：${rec.when}，玩家${actNote}，${name}好感${affDelta}。玩家当前罪恶值 ${rec.guilt}/100。之后对话里要自然地提起这件事，态度按罪恶值变差，别当没发生）`;
if(kind==='fly'||kind==='startle'){ if(charId) damageChar(charId,5); else if(animal) damageAnimal(animal,5); } // 撞一下HP-5
if(charId&&histories[charId]) histories[charId].push({role:'user',content:note});
else for(const k in histories) histories[k].push({role:'user',content:note});
recordBehavior(actLog,charId?[charId]:[],kind);
saveGuilt(); saveState(); renderAff();
if(guilt>=100&&!mobActive) startMob();
}
function startMob(){ if(mobAttackersAlive()<=0){ guilt=Math.min(guilt,55); saveGuilt(); renderAff(); return; } // 全倒了不触发围殴
mobActive=true; mobT=0; mobHitT=0; mobPunchT=0; if(typeof sfxMobStart==='function') sfxMobStart();
if(talkingTo) closeDialog();
toast('😡 罪恶值满了！所有人和动物都围过来揍你了！');
pushLog('旁白','😡 罪恶值满 100，所有人和动物围殴玩家！');
for(const ch of CHARACTERS){ addAff(ch.id,-3); const o=charObjs[ch.id];
if(o){ setExpr(ch.id,'ann'); showCrashBubble(o,'💢',3000); o.exprResetT=8;}}
for(const c of cats){ c.aff=Math.max(0,c.aff-2); localStorage.setItem(c.affKey,c.aff); c.fleeT=0;}
renderAff(); playSfx('land',1,0.6);
}
function deathReset(){ // 先演出:全场停手冻结,镜头倒地渐黑心跳,再结算重置(旧版瞬间黑屏太草率)
if(deathSeqT>=0) return;
deathSeqT=0; deathBeatStage=0; mobActive=false; mobT=mobHitT=mobPunchT=0; crashShakeT=0;
if(talkingTo) closeDialog(); stopVoice();
deathCam={x:player.pos.x,z:player.pos.z,yaw:player.yaw,pitch:player.pitch,eye:camera.position.y};
let fade=document.getElementById('deathFade');
if(!fade){ fade=document.createElement('div'); fade.id='deathFade';
fade.style.cssText='position:fixed;inset:0;z-index:79;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,rgba(60,0,10,.25) 30%,rgba(0,0,0,.96) 78%)';
document.body.appendChild(fade); }
fade.style.opacity='0';
if(typeof sfxDeathFall==='function') sfxDeathFall();
toast('💀 你被围殴打倒了…');
}
function doDeathReset(){
deathSeqT=-1; deathCam=null;
const fade=document.getElementById('deathFade'); if(fade) fade.style.opacity='0';
mobActive=false; mobT=mobHitT=0; guilt=0; behaviorLog=[]; saveBehavior(); followId=null; npcChat=null; groupChat=null; playerHp=100; renderPlayerHp(); crashLog=[]; logEntries=[]; giftBag=[]; riding=false; crashSlowT=crashShakeT=0; bike.pos=[-7.8,-24]; bike.group.position.set(-7.8,0.14,-24); bike.group.rotation.set(0,-Math.PI/2,0.045); equipped='hand'; try{localStorage.setItem('xyl3d_equipped','hand');}catch(e){} dlgFrameAnim=null; stopVoice(); saveGiftBag();
try{ localStorage.removeItem('xyl3d_gunTaken'); if(gunPickup) gunPickup.visible=true;
for(const k in charObjs){ charObjs[k].hp=100; charObjs[k].down=false; charObjs[k].group.rotation.x=0; }
for(const c of cats){ c.hp=50; c.down=false; if(c.group)c.group.rotation.z=0; }
equipped='hand'; renderEquipBar(); }catch(e){}
for(const ch of CHARACTERS){ aff[ch.id]={znyx:10,cyjg:15,ljy:10,ctrx:10,zjm:10}[ch.id]; histories[ch.id]=[];}
localStorage.setItem('xyl3d_aff',JSON.stringify(aff));
for(const c of cats){ c.aff=0; c.crashCount=0; localStorage.setItem(c.affKey,0);
try{localStorage.removeItem(c.affKey+'_crash');}catch(e){}}
started=false; document.body.classList.remove('started');
player.pos.set(0,1.62,16); player.yaw=0.12; player.pitch=-0.04;
saveGuilt(); renderAff(); saveState();
let mask=document.getElementById('deathMask');
if(!mask){ mask=document.createElement('div'); mask.id='deathMask';
mask.style.cssText='position:fixed;inset:0;z-index:80;background:#000;color:#e8dcff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;opacity:0;transition:opacity 1.2s';
document.body.appendChild(mask);}
mask.innerHTML=`<div style="font-size:clamp(30px,6vw,52px);letter-spacing:10px;font-weight:800">${dynT('💀 被围殴打死了')}</div>
<div style="margin-top:18px;line-height:2;color:#cbb8ee">${dynT('罪恶值满 100，学院路全员 + 猫狗鸽子一起动手。')}<br>${dynT('结算：好感度重置 · 罪恶值清零 · 对话记录清空')}<br>${dynT('下次骑车看路。')}</div>
<button id="btnDeathBack" style="margin-top:30px;background:linear-gradient(90deg,#7b4fd0,#c05fd0);border:none;color:#fff;font-size:18px;font-weight:700;letter-spacing:4px;border-radius:999px;padding:13px 48px;cursor:pointer">${dynT('回 到 开 始')}</button>`;
mask.style.display='flex'; requestAnimationFrame(()=>mask.style.opacity='1');
document.getElementById('btnDeathBack').onclick=()=>{ mask.style.opacity='0';
setTimeout(()=>{ mask.style.display='none';
document.getElementById('startMask').style.display='flex';},450);};
}
window.__guilt=()=>({guilt:Math.round(guilt*10)/10,mob:mobActive,log:crashLog.slice(-5)});
const CRASH_LINES={znyx:'张宁远爬起来拍拍灰：「……报错了。肇事者是你。」',
cyjg:'常一江爬起来叉腰：「……无语！骑车不看路啊你！」',
ljy:'李佳瑜爬起来眼睛发亮：「哇——被撞飞了！这可是大新闻！」',
ctrx:'陈天睿爬起来炸毛：「不许拒绝！导演命令你道歉！」',zjm:'临云初晓爬起来理了理裙摆：「……晨光正好，就是有点晕。」'};
function showCrashBubble(o,sym,ms){ if(!o.bubble) return;
o.bubble.textContent=sym; o.bubble.classList.remove('on'); void o.bubble.offsetWidth;
o.bubble.classList.add('on'); o.bubbleUntil=performance.now()+ms; o.bubbleExpr=null; }
function crashDir(vx,vz,rx,rz){ const sp=Math.hypot(vx,vz)||1;
let dx=vx/sp, dz=vz/sp; const side=Math.sign(dx*rz-dz*rx)||1;
dx+=-dz*side*0.28; dz+=dx*side*0.28; const l=Math.hypot(dx,dz)||1;
return {x:dx/l,z:dz/l}; }
function launchChar(o,ch,vx,vz,sp){
const d=crashDir(vx,vz,ch.pos[0]-player.pos.x,ch.pos[1]-player.pos.z);
const dist=Math.min(5,3.0+(sp-4.5)*0.55);
o.crash={phase:'fly',t:0,dur:0.82,fromX:ch.pos[0],fromZ:ch.pos[1],
toX:THREE.MathUtils.clamp(ch.pos[0]+d.x*dist,-7.4,7.4),
toZ:THREE.MathUtils.clamp(ch.pos[1]+d.z*dist,-42,42),
peak:1.5+Math.min(0.6,(sp-4.5)*0.15),axis:new THREE.Vector3(-d.z,0,d.x)};
o.crashCd=5; o.crashY=0; o.exprResetT=0;
if(o.blobShadow) o.blobShadow.visible=false; // 飞起来时接触影别跟着翻
if(o.roam){ o.roam.state='pause'; o.roam.t=5; o.roam.target=null; }
setExpr(ch.id,'sur'); showCrashBubble(o,'❗',1500);
addAff(ch.id,-2); recordCrash(ch.name,'fly',-2,18,ch.id); ringBell(); playSfx('land',1,0.65);
toast(`💥 撞飞${ch.name}了！她飞出去摔在地上…好感-2`);
crashSlowT=0.9; crashShakeT=0.45;
}
function startleChar(o,ch,vx,vz){
const d=crashDir(vx,vz,ch.pos[0]-player.pos.x,ch.pos[1]-player.pos.z);
ch.pos[0]=THREE.MathUtils.clamp(ch.pos[0]+d.x*0.85,-7.4,7.4);
ch.pos[1]=THREE.MathUtils.clamp(ch.pos[1]+d.z*0.85,-42,42);
o.startleT=0.5; o.crashCd=3;
if(o.roam){ o.roam.state='pause'; o.roam.t=Math.max(o.roam.t,2); o.roam.target=null; }
setExpr(ch.id,'sur'); showCrashBubble(o,'❗',1300);
addAff(ch.id,-1); recordCrash(ch.name,'startle',-1,7,ch.id); ringBell();
toast(`🚲 慢速蹭到${ch.name}，把她吓一跳推开了…好感-1`);
crashSlowT=Math.max(crashSlowT,0.45); crashShakeT=Math.max(crashShakeT,0.25);
}
function updateCharCrash(o,ch,dt){
const c=o.crash; c.t+=dt; let angle=0;
if(c.phase==='fly'){ const k=Math.min(1,c.t/c.dur), e=1-(1-k)*(1-k);
ch.pos[0]=c.fromX+(c.toX-c.fromX)*e; ch.pos[1]=c.fromZ+(c.toZ-c.fromZ)*e;
o.crashY=4*c.peak*k*(1-k); angle=-Math.PI*1.5*Math.pow(k,1.15); // 抛物线+后空翻
if(k>=1){ c.phase='down'; c.t=0; o.crashY=0; playSfx('land',0.95,0.8);
setExpr(ch.id,'cry'); showCrashBubble(o,'💫',1500); } }
else if(c.phase==='down'){ angle=-Math.PI*1.5; o.crashY=0; // 躺地上缓一缓
if(c.t>=0.95){ c.phase='up'; c.t=0; } }
else { const k=Math.min(1,c.t/0.7), e=1-Math.pow(1-k,3); // 爬起来
angle=-Math.PI*1.5-Math.PI*0.5*e; o.crashY=Math.sin(k*Math.PI)*0.06;
if(k>=1){ o.crash=null; o.crashY=0; o.group.quaternion.identity();
if(o.blobShadow) o.blobShadow.visible=true;
if(o.roam){ o.roam.state='pause'; o.roam.t=2.5+Math.random()*2;
o.roam.yaw=Math.atan2(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]); }
setExpr(ch.id,'ann'); showCrashBubble(o,'💢',2200); o.exprResetT=2.6;
toast(CRASH_LINES[ch.id]||`${ch.name}爬起来了`); return; } }
o.group.quaternion.setFromAxisAngle(c.axis,angle);
}
function launchCat(c,vx,vz,fast){
const d=crashDir(vx,vz,c.pos[0]-player.pos.x,c.pos[1]-player.pos.z);
const dist=fast?2.3:0.95;
c.crash={phase:'fly',t:0,dur:fast?0.72:0.45,fast,fromX:c.pos[0],fromZ:c.pos[1],
toX:THREE.MathUtils.clamp(c.pos[0]+d.x*dist,-7.4,7.4),
toZ:THREE.MathUtils.clamp(c.pos[1]+d.z*dist,-42,42),
peak:fast?0.95:0.35,axis:new THREE.Vector3(-d.z,0,d.x),away:d};
c.state='crash'; c.crashCd=4; c.crashY=0;
playSfx('cat',1,1.45); ringBell();
c.crashCount=(c.crashCount||0)+1; try{localStorage.setItem(c.affKey+'_crash',c.crashCount);}catch(e){}
recordCrash(c.name,fast?'fly':'startle',fast?-1:0,fast?12:5,null,c);
if(fast){ c.aff=Math.max(0,c.aff-1); if(c===cat)catAff=c.aff;
localStorage.setItem(c.affKey,c.aff); renderAff();
toast(`💥 撞飞${c.name}了！它翻个跟头落地…好感-1`);
crashSlowT=0.8; crashShakeT=0.4; }
else{ toast(`🚲 慢速蹭到${c.name}，它吓得跳开了`);
crashSlowT=Math.max(crashSlowT,0.4); crashShakeT=Math.max(crashShakeT,0.22); }
}
function updateCatCrash(c,dt){
const cr=c.crash; cr.t+=dt; let angle=0;
if(cr.phase==='fly'){ const k=Math.min(1,cr.t/cr.dur), e=1-(1-k)*(1-k);
c.pos[0]=cr.fromX+(cr.toX-cr.fromX)*e; c.pos[1]=cr.fromZ+(cr.toZ-cr.fromZ)*e;
c.crashY=4*cr.peak*k*(1-k); angle=cr.fast? -Math.PI*1.5*Math.pow(k,1.15) : -Math.PI*0.5*Math.sin(k*Math.PI);
if(k>=1){ cr.phase='down'; cr.t=0; c.crashY=0; if(cr.fast) playSfx('land',0.6,1.2); } }
else if(cr.phase==='down'){ angle=cr.fast? -Math.PI*1.5 : 0; c.crashY=0;
if(cr.t>=(cr.fast?0.7:0.15)){ cr.phase='up'; cr.t=0; } }
else { const k=Math.min(1,cr.t/(cr.fast?0.55:0.3)), e=1-Math.pow(1-k,3);
angle=cr.fast? -Math.PI*1.5-Math.PI*0.5*e : 0; c.crashY=Math.sin(k*Math.PI)*0.04;
if(k>=1){ c.crash=null; c.crashY=0; c.group.quaternion.identity();
c.state='walk'; c.t=7; c.fleeT=6; // 爬起来赶紧溜远点,几秒内不蹭人
c.target=[THREE.MathUtils.clamp(c.pos[0]+cr.away.x*4,-7.2,7.2),
THREE.MathUtils.clamp(c.pos[1]+cr.away.z*4,-40,40)];
catPlay(c,'Walking'); playSfx('cat',0.8,1.2);
c.group.position.set(c.pos[0],catGroundY(c),c.pos[1]); return; } }
c.group.quaternion.setFromAxisAngle(cr.axis,angle);
c.group.position.set(c.pos[0],catGroundY(c)+(c.crashY||0)+(c.downLift||0)*Math.abs(Math.sin(angle)),c.pos[1]); // 躺地抬高:柴犬实测不抬最低点-0.34半身埋地,抬0.48侧躺贴地
}
function bikeCrashCheck(vx,vz){ // 只在骑车时:走路撞人仍是原来的推开玩家
if(!riding||!started) return;
const sp=Math.hypot(vx,vz); if(sp<1.4) return; // 蹭行速度不算撞
for(const ch of CHARACTERS){ const o=charObjs[ch.id];
if(!o||o.crash||o.crashCd>0||talkingTo===ch.id) continue;
const rx=ch.pos[0]-player.pos.x, rz=ch.pos[1]-player.pos.z, d=Math.hypot(rx,rz);
if(d>0.98) continue;
if((rx*vx+rz*vz)/Math.max(d,0.01) < sp*0.25) continue; // 没朝她开过去不算
if(sp>=4.5) launchChar(o,ch,vx,vz,sp); else startleChar(o,ch,vx,vz);
return; }
for(const c of cats){ if(!c.ready||c.crash||c.crashCd>0) continue;
const rx=c.pos[0]-player.pos.x, rz=c.pos[1]-player.pos.z, d=Math.hypot(rx,rz);
if(d>0.8) continue;
if((rx*vx+rz*vz)/Math.max(d,0.01) < sp*0.25) continue;
launchCat(c,vx,vz,sp>=4.5); return; }
}

/* ================= 街道猫咪:橘猫 + 豆皮(布偶猫,模型待用户传 doupi.glb) ================= */
function makeCat(id,name,pos,modelUrl,affKey,yawOff,lift,liftByClip,opts={}){
  // yawOff:身体轴线(头-胯)与移动方向的偏差(橘猫-19°/豆皮-71°),整猫转 yawOff 让身体朝前;
  // 但模型脸本来就朝模型前方,整猫转完脸就歪向侧面(豆皮歪71°),所以再把头颈骨反转 -yawOff(见 updateOneCat)
  // lift/liftByClip:各动画蒙皮最低点不同(实测:走路脚低、趴睡整身抬高,豆皮趴睡比走路高0.14),
  // 用同一个 lift 不是走路陷地就是趴着悬空,必须分姿势高度,切换时平滑过渡
  const c={id,name,group:new THREE.Group(),pos,state:'idle',t:3+Math.random()*4,target:null,yaw:0,
    mixer:null,actions:{},cur:null,ready:false,petT:0,meowT:0,heartT:0,modelUrl,yawOff:yawOff||0,lift:lift||0,
    liftByClip:liftByClip||{},baseY:0,neckBones:[],headFix:-(yawOff||0),headFixCur:0,
    aff:+(localStorage.getItem(affKey)||0),affKey,crashCount:+(localStorage.getItem(affKey+'_crash')||0),emoji:opts.emoji||'🐱',sound:opts.sound||'cat',height:opts.height||0.34,speedMul:opts.speedMul||1,color:opts.color||'#f0a35e',downLift:opts.downLift||0};
  c.heart=new THREE.Sprite(new THREE.SpriteMaterial({map:canvasTex(128,128,g=>{g.font='92px serif';g.textAlign='center';g.fillText('💗',64,96);}),transparent:true,opacity:0,depthWrite:false}));
  c.heart.scale.set(0.42,0.42,1); scene.add(c.heart);
  c.group.position.set(pos[0],0.14,pos[1]); c.group.visible=false; scene.add(c.group);
  const blob=new THREE.Mesh(new THREE.CircleGeometry(c.height,24),
    new THREE.MeshBasicMaterial({map:blobShadowTex,transparent:true,opacity:0.32,depthWrite:false}));
  blob.rotation.x=-Math.PI/2; blob.position.set(pos[0],0.155,pos[1]); blob.visible=false; c.blobShadow=blob; scene.add(blob); // 阴影贴地,不跟身体翻滚
  gltfLoader.load(modelUrl,gltf=>{
    const m=gltf.scene;
    m.traverse(n=>{ if(n.isMesh){ n.castShadow=true; n.receiveShadow=true; } });
    const box=new THREE.Box3().setFromObject(m);
    const size=box.getSize(new THREE.Vector3());
    const sc=c.height/Math.max(size.y,0.001);
    m.scale.setScalar(sc);
    c.baseY=-box.min.y*sc+0.015;
    m.position.y=c.baseY+c.lift; // 抬到脚掌贴地,别陷进地面
    m.rotation.y=c.yaw+c.yawOff;
    c.group.add(m); c.model=m; enableSkinnedCulling(m);
    c.neckBones=['neck1','neck2','head'].map(n=>m.getObjectByName(n)).filter(Boolean);
    c.mixer=new THREE.AnimationMixer(m);
    for (const clip of gltf.animations) c.actions[clip.name]=c.mixer.clipAction(clip);
    c.ready=true; c.group.visible=true; catPlay(c,'cat_idle');
    window['__'+id+'Ready']=true;
  },undefined,err=>console.warn(name+'模型未到/加载失败(预留逻辑)',modelUrl));
  return c;
}
const cat=makeCat('cat','小猫',[5.9,13],'assets/models/cat.glb','xyl3d_cat_aff',19*Math.PI/180,0.11,
  {Walking:0.11,Running:0.105,cat_idle:0.105,cat_idle1:0.115,cat_sajiao:0.10,cat_shuijiao:0.066});
const doupi=makeCat('doupi','豆皮',[-5.9,-9],'assets/models/doupi.glb','xyl3d_doupi_aff',71*Math.PI/180,0.28,
  {Walking:0.28,Running:0.27,cat_idle:0.26,cat_sajiao:0.255,cat_shuijiao:0.137});
// 柴犬 lift 实测(蒙皮顶点逐帧最低点,人行道地面0.14):原 lift=0 时各动画最低点-0.15~-0.22,
// 脚骨在地面下约0.25m、整条腿陷地只剩身子贴地。分姿势抬到脚掌贴地(取典型接触帧,不取极端帧免悬空):
// 待机/摇尾-0.146→0.29,走路中位-0.137→0.29,蹲坐-0.147→0.295,被摸-0.154→0.295,跑步有腾空相→0.28
const shiba=makeCat('shiba','柴犬',[5.9,-20],'assets/models/shiba.glb','xyl3d_shiba_aff',0,0.29,
  {Walking:0.29,Running:0.28,dog_idle:0.29,dog_yaoweiba:0.29,dog_dog_petting:0.295,dog_dog_squat:0.295,
   dog_beifumo:0.335,dog_chigouliang:0.28,dog_dog_over:0.295},
  {emoji:'🐶',sound:'dog',height:0.5,speedMul:1.5,color:'#e8a04c',downLift:0.48});
const cats=[cat,doupi,shiba];
let catAff=cat.aff; // 兼容旧引用,真值在 cat.aff
const _catQ1=new THREE.Quaternion(),_catQ2=new THREE.Quaternion(),_catQ3=new THREE.Quaternion(),_catUp=new THREE.Vector3(0,1,0); // GPT优化4零分配
function canInteractCat(c){ return !!(c&&c.ready&&c.group.visible&&!c.down&&!c.crash&&c.state!=='feed'&&c.state!=='pet'&&!mobActive); }
function nearestCat(maxDist){
  let best=null,bd=maxDist;
  for (const c of cats){ if(!canInteractCat(c)) continue;
    const d=Math.hypot(player.pos.x-c.pos[0],player.pos.z-c.pos[1]);
    if (d<bd){ bd=d; best=c; } }
  return best;
}
function catPlay(c,name){
if (c.id==='shiba') name={Walking:'Walking',Running:'Running',cat_idle:'dog_idle',cat_idle1:'dog_yaoweiba',
  cat_sajiao:'dog_dog_petting',cat_shuijiao:'dog_beifumo'}[name]||name;
if (!c.actions[name]){ // 豆皮等新模型动画名兜底:按关键词匹配
  const keys={Walking:['walk'],cat_idle:['idle','sit','stand'],cat_idle1:['idle1','idle','sit'],
    cat_sajiao:['sajiao','stretch','lazy','roll'],cat_shuijiao:['shuijiao','sleep','lie','rest']}[name]||[];
  const found=Object.keys(c.actions).find(k=>keys.some(w=>k.toLowerCase().includes(w)));
  if (!found) return; name=found;
}
if (c.cur===name) return;
const next=c.actions[name];
if (c.cur&&c.actions[c.cur]) c.actions[c.cur].fadeOut(0.35);
next.reset().fadeIn(0.35).play(); c.cur=name;
}
function catGroundY(c){ return groundY(c.pos[0],c.pos[1]); } // 跟玩家同口径:广场0.18,旧写法只看x,动物跟进广场会陷0.14
function catObstacles(){
const obs=[...PROP_OBSTACLES];
for (const g of treeGroups) obs.push([g.userData.x,g.userData.z]);
for (const l of lampSpots) obs.push([l.x,l.z]);
for (const ch of CHARACTERS) obs.push(ch.pos);
return obs;
}
function catAvoid(c){ // 推出桌椅/售货机/树/路灯/人物,防穿物体
const obs=catObstacles();
for (const [ox,oz] of obs){ const dx=c.pos[0]-ox,dz=c.pos[1]-oz,d=Math.hypot(dx,dz);
if (d<0.55&&d>0.001){ c.pos[0]=ox+dx/d*0.55; c.pos[1]=oz+dz/d*0.55; } }
c.pos[0]=THREE.MathUtils.clamp(c.pos[0],-7.5,7.5);
c.pos[1]=THREE.MathUtils.clamp(c.pos[1],-42,42);
}
// 卡死检测+动画同步:走路/蹭人时量实际位移,1秒几乎没动=被障碍推回卡住,转方向绕开;
// Walking 动画速度按实际位移缩放,不再原地踏步走
function catStuckCheck(c,dt,prev){
const dist=Math.hypot(c.pos[0]-prev[0],c.pos[1]-prev[1]);
const act=c.actions&&c.actions['Walking'];
if (act&&c.cur==='Walking'){
const nominal=(c.state==='come'?0.85:0.55)*c.speedMul;
const target=THREE.MathUtils.clamp((dist/Math.max(dt,0.001))/nominal,0,1.5);
act.timeScale+=(target-act.timeScale)*Math.min(1,dt*6);
}
if (c.state!=='walk'&&c.state!=='come'){ c.stuckT=0; c.stuckDist=0; return; }
c.stuckT=(c.stuckT||0)+dt; c.stuckDist=(c.stuckDist||0)+dist;
if (c.stuckT>=1.0){
if (c.stuckDist<0.07){ // 卡住:朝侧前方设绕行点,转方向绕开障碍
const side=Math.random()<0.5?-1:1;
c.avoidSide=side; c.avoidT=1.8;
const detourYaw=c.yaw+side*1.9;
c.yaw=detourYaw;
if (c.state==='walk'){ c.target=[THREE.MathUtils.clamp(c.pos[0]+Math.sin(detourYaw)*2.6,-7.2,7.2),
THREE.MathUtils.clamp(c.pos[1]+Math.cos(detourYaw)*2.6,-40,40)]; c.t=Math.max(c.t,4); }
}
c.stuckT=0; c.stuckDist=0;
}
}
// 探头避障:前方0.85m有障碍就提前转向绕,不直撞上去被推回
function catSteer(c,dt){
for (const [ox,oz] of catObstacles()){
const px=c.pos[0]+Math.sin(c.yaw)*0.85, pz=c.pos[1]+Math.cos(c.yaw)*0.85;
if (Math.hypot(px-ox,pz-oz)<0.62){
const cross=Math.sin(c.yaw)*(oz-c.pos[1])-Math.cos(c.yaw)*(ox-c.pos[0]);
c.yaw+=(cross>0?-1:1)*dt*3.2; return;
}}
}
function updateOneCat(c,dt){
if (!c.ready) return;
const prevPos=[c.pos[0],c.pos[1]];
if(c.avoidT>0)c.avoidT-=dt;
if(c.mixer&&!c.down)c.mixer.update(dt); // 倒地动画停,不躺着还扑腾
if(c.crashCd>0)c.crashCd-=dt;
if(c.crash){ updateCatCrash(c,dt); return; } // 被撞飞期间不溜达不蹭人
if(c.down){ c.group.position.set(c.pos[0],catGroundY(c),c.pos[1]); if(c.heart)c.heart.material.opacity=0; return; } // 倒地不动
// 分姿势高度:目标 lift 按当前动画,平滑过渡(走路不陷/趴睡不悬)
if (c.model){
const targetY=c.baseY+(c.liftByClip[c.cur]??c.lift);
c.model.position.y+=(targetY-c.model.position.y)*Math.min(1,dt*4);
}
// 头正朝前:头颈骨反转 -yawOff 分摊到 neck1/neck2/head(世界Y轴),抵消整猫转角把脸转歪;
// 趴睡姿势头已贴地朝侧面,不叠加(平滑收回),免得扭脖子。动画每帧覆盖头颈四元数,叠加不累积
const fixTarget=c.cur==='cat_shuijiao'?0:c.headFix;
c.headFixCur+=(fixTarget-c.headFixCur)*Math.min(1,dt*4);
if (c.neckBones.length&&Math.abs(c.headFixCur)>0.001){
const part=c.headFixCur/c.neckBones.length;
for (const bone of c.neckBones){
c.model.updateMatrixWorld(true);
const parentQ=_catQ1; bone.parent.getWorldQuaternion(parentQ);
const worldQ=_catQ2; bone.getWorldQuaternion(worldQ);
const rotQ=_catQ3.setFromAxisAngle(_catUp,part);
bone.quaternion.copy(parentQ.invert().multiply(rotQ.multiply(worldQ)));
}
}
if (c.heartT>0){ c.heartT=Math.max(0,c.heartT-dt); const hk=1-c.heartT/1.6;
c.heart.position.set(c.pos[0],catGroundY(c)+c.height+0.24+(1-(1-hk)*(1-hk))*0.4,c.pos[1]);
c.heart.material.opacity=Math.min(1,hk*8,c.heartT*2.2); } else c.heart.material.opacity=0;
// 主角走近:看你/蹭过来/撒娇/叫唤(睡觉不吵醒,除非摸它)
const dpCat=started?Math.hypot(player.pos.x-c.pos[0],player.pos.z-c.pos[1]):99;
if(c.fleeT>0)c.fleeT-=dt;
if(started&&mobActive){
const idx=cats.indexOf(c), ang=idx/3*Math.PI*2+2.2+mobT*0.25;
const tx=THREE.MathUtils.clamp(player.pos.x+Math.cos(ang)*1.15,-7.4,7.4);
const tz=THREE.MathUtils.clamp(player.pos.z+Math.sin(ang)*1.15,-42,54);
const dx=tx-c.pos[0],dz=tz-c.pos[1],d=Math.hypot(dx,dz);
c.yaw=Math.atan2(player.pos.x-c.pos[0],player.pos.z-c.pos[1]);
if(d>0.15){ c.pos[0]+=dx/d*Math.min(d,2.6*c.speedMul*dt); c.pos[1]+=dz/d*Math.min(d,2.6*c.speedMul*dt); catPlay(c,'Running');}
else catPlay(c,'cat_sajiao');
c.group.position.set(c.pos[0],catGroundY(c)+Math.abs(Math.sin(mobT*7+idx*2))*0.16,c.pos[1]);
if(c.model) c.model.rotation.y=c.yaw+c.yawOff;
return;}
const fearR=2.0+Math.min(3.2,(c.crashCount||0)*0.55)+(c.aff<8?1.6:c.aff<18?0.8:0)+guilt*0.03;
if(started&&c.state!=='sleep'&&c.state!=='pet'&&c.state!=='feed'&&((c.crashCount||0)>=2||c.aff<8||guilt>=45)&&dpCat<fearR){
const away=Math.atan2(c.pos[0]-player.pos.x,c.pos[1]-player.pos.z);
let dy=away-c.yaw; dy=Math.atan2(Math.sin(dy),Math.cos(dy));
c.yaw+=dy*Math.min(1,dt*7); catSteer(c,dt);
const sp=(1.7+Math.min(1.1,(c.crashCount||0)*0.18))*c.speedMul;
c.pos[0]+=Math.sin(c.yaw)*sp*dt; c.pos[1]+=Math.cos(c.yaw)*sp*dt;
c.state='walk'; c.fleeT=Math.max(c.fleeT||0,2.5); c.t=Math.max(c.t,3);
c.target=[(c.pos[0]<0?-1:1)*6.9,THREE.MathUtils.clamp(c.pos[1]+Math.cos(c.yaw)*6,-40,40)];
catPlay(c,'Running');
catAvoid(c); c.group.position.set(c.pos[0],catGroundY(c),c.pos[1]);
if(c.model) c.model.rotation.y=c.yaw+c.yawOff;
return;}
if (started && dpCat<3.4 && c.state!=='sleep' && !(c.fleeT>0)){
const want=Math.atan2(player.pos.x-c.pos[0],player.pos.z-c.pos[1]);
let dy=want-c.yaw; dy=Math.atan2(Math.sin(dy),Math.cos(dy));
c.yaw+=dy*Math.min(1,dt*5); // 转头看你
c.meowT-=dt;
if (dpCat>0.95 && c.state!=='pet' && c.state!=='feed'){
c.state='come'; catPlay(c,'Walking'); catSteer(c,dt);
const moveYaw=c.yaw+((c.avoidT>0)?(c.avoidSide||1)*1.1:0);
c.pos[0]+=Math.sin(moveYaw)*0.85*c.speedMul*dt; c.pos[1]+=Math.cos(moveYaw)*0.85*c.speedMul*dt; // 蹭过来(卡住时侧绕)
} else if (c.state==='come'){ c.state='sajiao'; c.t=3; catPlay(c,'cat_sajiao');
playSfx(c.sound,0.8,1.05); }
if (c.meowT<=0 && dpCat<2.2){ c.meowT=4+Math.random()*5; playSfx(c.sound,0.55,0.98+Math.random()*0.15); }
catAvoid(c); catStuckCheck(c,dt,prevPos); c.group.position.set(c.pos[0],catGroundY(c),c.pos[1]);
if (c.model) c.model.rotation.y=c.yaw+c.yawOff; // 头正朝移动方向
if (c.state==='pet'||c.state==='feed'){ c.t-=dt; if(c.t<=0){c.state='sajiao';c.t=3;catPlay(c,'cat_sajiao');} }
return;
}
if(c.state==='come'){ c.state='idle'; c.target=null; c.t=1+Math.random()*2; catPlay(c,'cat_idle'); }
c.t-=dt;
if (c.state==='walk'&&c.target){
const dx=c.target[0]-c.pos[0],dz=c.target[1]-c.pos[1],d=Math.hypot(dx,dz);
if (d<0.2||c.t<=0){ c.target=null; c.state='idle'; c.t=2+Math.random()*5; catPlay(c,Math.random()<0.5?'cat_idle':'cat_idle1'); }
else{
const want=Math.atan2(dx,dz); let dy=want-c.yaw; dy=Math.atan2(Math.sin(dy),Math.cos(dy));
c.yaw+=dy*Math.min(1,dt*4); catSteer(c,dt);
const sp=0.55*c.speedMul*Math.max(0.3,Math.cos(dy));
c.pos[0]+=Math.sin(c.yaw)*sp*dt; c.pos[1]+=Math.cos(c.yaw)*sp*dt;
}
} else if (c.t<=0){
const roll=Math.random();
if (roll<0.3){ c.state='walk';
c.target=[(Math.random()<0.5?-1:1)*(4.6+Math.random()*1.8),
THREE.MathUtils.clamp(c.pos[1]+(Math.random()*2-1)*14,-30,30)];
catPlay(c,'Walking'); c.t=20;
} else if (roll<0.48){ c.state='sleep'; catPlay(c,'cat_shuijiao'); c.t=8+Math.random()*10; }
else if (roll<0.63){ c.state='sajiao'; catPlay(c,'cat_sajiao'); c.t=3+Math.random()*3; }
else if (roll<0.76){ c.state='meow'; catPlay(c,'cat_idle1'); c.t=2+Math.random()*2;
const dp=Math.hypot(player.pos.x-c.pos[0],player.pos.z-c.pos[1]);
if (started&&dp<18) playSfx(c.sound,Math.max(0.12,0.85-dp*0.04),0.95+Math.random()*0.12);
} else { c.state='idle'; catPlay(c,Math.random()<0.5?'cat_idle':'cat_idle1'); c.t=3+Math.random()*7; }
}
catAvoid(c); catStuckCheck(c,dt,prevPos); c.group.position.set(c.pos[0],catGroundY(c),c.pos[1]);
if (c.model) c.model.rotation.y=c.yaw+c.yawOff; // 头正朝移动方向
}

/* ================= 白鸽:静态模型手动拆翅膀绑骨骼(身体/左翅/右翅三段,翅膀绕身体轴拍动) ================= */
const pigeons=[]; let pigeonReady=false;
function splitPigeon(src){
  // 按三角形重心 x 分三段:|x|<=0.2 身体,两侧翅膀;翅膀段几何平移到枢轴原点,group 旋转即拍翅
  // 必须先把节点世界矩阵烘进几何:原始几何单位巨大、靠节点缩放归一,丢了缩放鸽子会藏到地下/天上不见
  const raw=src.geometry.clone(); raw.applyMatrix4(src.matrixWorld);
  const g=raw.index?raw.toNonIndexed():raw;
  const pos=g.attributes.position, parts={body:[],left:[],right:[]};
  const attrs=Object.keys(g.attributes);
  for (let i=0;i<pos.count;i+=3){
    const cx=(pos.getX(i)+pos.getX(i+1)+pos.getX(i+2))/3;
    const part=cx<-0.2?'left':cx>0.2?'right':'body';
    for (const a of attrs){ const at=g.attributes[a];
      for (let v=0;v<3;v++) for (let k=0;k<at.itemSize;k++) parts[part].push({a,val:at.array[(i+v)*at.itemSize+k]}); }
  }
  const out={};
  for (const part of ['body','left','right']){
    const geo=new THREE.BufferGeometry(); const byAttr={};
    for (const item of parts[part]) (byAttr[item.a]=byAttr[item.a]||[]).push(item.val);
    for (const a of attrs) geo.setAttribute(a,new THREE.BufferAttribute(new Float32Array(byAttr[a]),g.attributes[a].itemSize));
    const pivotX=part==='left'?-0.2:part==='right'?0.2:0;
    if (pivotX) geo.translate(-pivotX,0,0);
    const mesh=new THREE.Mesh(geo,src.material); mesh.castShadow=true; geo.computeBoundingSphere(); if(geo.boundingSphere) geo.boundingSphere.radius*=1.8; mesh.frustumCulled=true;
    const grp=new THREE.Group(); grp.position.x=pivotX; grp.add(mesh); out[part]=grp;
  }
  return out;
}
gltfLoader.load('assets/models/pigeon.glb',gltf=>{
  let src=null; gltf.scene.traverse(n=>{ if(n.isMesh&&!src) src=n; });
  if (!src) return;
  const box=new THREE.Box3().setFromObject(gltf.scene), size=box.getSize(new THREE.Vector3());
  const sc=0.42/Math.max(size.y,0.001);
  const spots=[[3.2,49.5],[-3.6,50.5],[4.6,56.5],[-2.8,57.5],[0.8,47.8]]; // 5只在广场地面啄食
  for (let i=0;i<spots.length;i++){
    const parts=splitPigeon(src);
    const inner=new THREE.Group(); inner.add(parts.body,parts.left,parts.right);
    inner.scale.setScalar(sc); inner.position.y=-box.min.y*sc;
    const group=new THREE.Group(); group.add(inner);
    const blob=new THREE.Mesh(new THREE.CircleGeometry(0.22,20),
      new THREE.MeshBasicMaterial({map:blobShadowTex,transparent:true,opacity:0.3,depthWrite:false}));
    blob.rotation.x=-Math.PI/2; blob.position.set(spots[i][0],0.192,spots[i][1]); blob.frustumCulled=false; scene.add(blob); group.visible=true; // 阴影贴广场地面,不悬空
    const pg={group,inner,left:parts.left,right:parts.right,blob,pos:[...spots[i]],yaw:Math.random()*6.28,
      state:'peck',t:2+Math.random()*4,flyT:0,baseY:inner.position.y,from:null,to:null,phase:Math.random()*6.28};
    group.position.set(pg.pos[0],0.18,pg.pos[1]); scene.add(group); pigeons.push(pg);
  }
  pigeonReady=true; window.__pigeonReady=true;
},undefined,err=>console.warn('白鸽模型加载失败',err));
function updatePigeons(dt,t){
for (const pg of pigeons){
if(!isFinite(pg.pos[0])||!isFinite(pg.pos[1])||(!(started&&mobActive)&&(Math.hypot(pg.pos[0],pg.pos[1]-54)>16||(pg.state==='fly'&&pg.flyT>2)))){
pg.state='peck'; pg.t=3; pg.pos=[(Math.random()-0.5)*7,49+Math.random()*8];
pg.group.position.set(pg.pos[0],0.18,pg.pos[1]); pg.group.visible=true;
pg.left.rotation.z=pg.right.rotation.z=0; pg.inner.rotation.x=0;}
pg.group.visible=true;
if(started&&mobActive){
const ang=t*2.4+pg.phase, tx=player.pos.x+Math.cos(ang)*1.3, tz=player.pos.z+Math.sin(ang)*1.3;
pg.yaw=Math.atan2(tx-pg.pos[0],tz-pg.pos[1]); pg.pos[0]+=(tx-pg.pos[0])*Math.min(1,dt*3); pg.pos[1]+=(tz-pg.pos[1])*Math.min(1,dt*3);
pg.group.position.set(pg.pos[0],1.15+Math.sin(t*9+pg.phase)*0.35,pg.pos[1]);
const flap=Math.sin(t*24+pg.phase)*0.9; pg.left.rotation.z=flap; pg.right.rotation.z=-flap;
pg.group.rotation.y=pg.yaw; syncPigeonShadow(pg); continue;}
    const dp=started?Math.hypot(player.pos.x-pg.pos[0],player.pos.z-pg.pos[1]):99;
    if (pg.state!=='fly'&&dp<2.1){ // 人走近惊飞,盘旋一圈落到别处
      pg.state='fly'; pg.flyT=0; pg.from=[pg.pos[0],0.18,pg.pos[1]];
      const ang=Math.random()*Math.PI*2, rr=3+Math.random()*6;
      pg.to=[Math.cos(ang)*rr,0.18,54+Math.sin(ang)*rr]; // 盘旋落回广场地面
      if(performance.now()-(updatePigeons.lastSfx||0)>240){ updatePigeons.lastSfx=performance.now(); if(typeof sfxFlutter==='function') sfxFlutter(0.16); if(typeof sfxCoo==='function') sfxCoo(0.06); }
    }
    if (pg.state==='fly'){
      pg.flyT+=dt/3.2; const k=Math.min(1,pg.flyT), e=k*k*(3-2*k);
      const x=pg.from[0]+(pg.to[0]-pg.from[0])*e+Math.sin(k*Math.PI*2+pg.phase)*1.2*Math.pow(Math.sin(k*Math.PI),2); // 起降横移归零不瞬移
      const z=pg.from[2]+(pg.to[2]-pg.from[2])*e;
      const y=0.18+Math.sin(k*Math.PI)*3.4;
      pg.yaw=Math.atan2(x-pg.pos[0],z-pg.pos[1]); pg.pos[0]=x; pg.pos[1]=z;
      pg.group.position.set(x,y,z);
      const flap=Math.sin(t*22+pg.phase)*0.85;
      pg.left.rotation.z=flap; pg.right.rotation.z=-flap;
      pg.inner.rotation.x=-0.25*Math.sin(k*Math.PI);
      
      if (k>=1){ pg.state='peck'; pg.t=3+Math.random()*4; pg.group.position.y=0.18;
        pg.left.rotation.z=pg.right.rotation.z=0; pg.inner.rotation.x=0; }
    } else {
      pg.t-=dt;
      if (pg.t<=0){ pg.state=Math.random()<0.55?'peck':'walk'; pg.t=2+Math.random()*4;
        if (pg.state==='walk') pg.yaw=Math.random()*6.28; }
      if (pg.state==='walk'){
        pg.pos[0]+=Math.sin(pg.yaw)*0.32*dt; pg.pos[1]+=Math.cos(pg.yaw)*0.32*dt;
        const dc=Math.hypot(pg.pos[0],pg.pos[1]-54); // 不走出广场
        if (dc>10.5){ pg.yaw=Math.atan2(-pg.pos[0],54-pg.pos[1]);
          pg.pos[0]*=10.5/dc; pg.pos[1]=54+(pg.pos[1]-54)*10.5/dc; }
        pg.inner.position.y=pg.baseY+Math.abs(Math.sin(t*9+pg.phase))*0.012; // 走路小颠
        pg.inner.rotation.x=Math.sin(t*9+pg.phase)*0.06; // 点头
      } else { // 啄食
        const peck=Math.max(0,Math.sin(t*3.2+pg.phase));
        pg.inner.rotation.x=peck*peck*0.5;
      }
      const fold=Math.sin(t*1.7+pg.phase)*0.04;
      pg.left.rotation.z=fold; pg.right.rotation.z=-fold;
      pg.group.position.set(pg.pos[0],0.18,pg.pos[1]); // 广场地面高0.18,不藏地下
    }
    pg.group.rotation.y=pg.yaw; syncPigeonShadow(pg);
  }
}
function syncPigeonShadow(pg){ if(!pg.blob) return;
const gy=groundY(pg.group.position.x,pg.group.position.z);
const h=Math.max(0,pg.group.position.y-gy);
pg.blob.visible=pg.group.visible;
pg.blob.position.set(pg.group.position.x,gy+0.012,pg.group.position.z);
pg.blob.material.opacity=0.30/(1+h*1.45);
const spread=1+Math.min(h,3.5)*0.24; pg.blob.scale.set(spread,spread,1); }
function updateCat(dt){ for (const c of cats){ updateOneCat(c,dt);
const blob=c.blobShadow; if(!blob) continue;
blob.visible=c.ready&&c.group.visible; if(!blob.visible) continue;
const gy=catGroundY(c), h=Math.max(0,c.group.position.y-gy);
blob.position.set(c.pos[0],gy+0.012,c.pos[1]);
blob.material.opacity=0.32/(1+h*3.5);
const spread=1+Math.min(h,1.5)*0.32; blob.scale.set(spread,spread,1); } }
/* ================= 第一人称眼高（无主角小人、无视角切换） ================= */
const viewMode='first';
// 主角身高自由设置(默认男170/女155cm)；眼高=身高-10cm(眼睛不在头顶,同身高平视,旧版眼高=身高视角偏高)
// 设置里拖滑杆即热改变眼高，保存后与档案一致（关设置未保存会还原）
let EYE_H=profile.heightCm/100-0.10;
function applyEyeHeight(heightCm){
EYE_H=clampHeightCm(heightCm,profile.gender)/100-0.10;
}
// 地面高:马路0/人行道0.14/广场0.18;进广场在石阶带(距广场心14.3→12.7)平滑爬升,不再z>44硬跳0.14抽搐
function groundY(x,z){
const base=Math.abs(x)>4.0?0.14:0;
if (z===undefined) return base;
const d=Math.hypot(x,z-54);
if (d>=14.3) return base;
if (d<=12.7) return 0.18;
const t=(14.3-d)/1.6, s=t*t*(3-2*t);
return base+(0.18-base)*s;
}

/* ================= 玩家移动与视角 ================= */
const player = { pos:new THREE.Vector3(0,1.62,16), yaw:0.12, pitch:-0.04, vel:new THREE.Vector3()};
if (savedPos && isFinite(savedPos.x) && isFinite(savedPos.z)){
player.pos.x=THREE.MathUtils.clamp(savedPos.x,-11.5,11.5);
player.pos.z=THREE.MathUtils.clamp(savedPos.z,-44,64);
if (isFinite(savedPos.yaw)) player.yaw=savedPos.yaw;
if (isFinite(savedPos.pitch)) player.pitch=THREE.MathUtils.clamp(savedPos.pitch,-0.9,0.9);
}
// 移动动作状态：跳跃/蹲下/奔跑体力
let jumpY=0, jumpVy=0, grounded=true;
let crouchToggle=false, crouchAmt=0; // crouchAmt 0..1 平滑过渡
let stamina=100, exhausted=false, lastRunAt=0;
let touchRun=false;
function tryJump(){
if (!started || !grounded || riding) return;
grounded=false; jumpVy=4.6; if(typeof sfxJump==='function')sfxJump();
}
/* ---- 环境音效：Kenney CC0 / OpenGameArt CC0·CC-BY，文件在 assets/audio ---- */
const SFX={};
const activeSfx=new Set();
function playSfx(name,vol=1,rate=1){
if (!prefs.sfxOn || !(prefs.sfxVol>0) || activeSfx.size>=10) return;
try{
const a=(SFX[name]||(SFX[name]=new Audio('assets/audio/'+name+'.mp3'))).cloneNode();
a.volume=Math.min(1,prefs.sfxVol*vol); a.playbackRate=rate;
const rel=()=>{activeSfx.delete(a); a.onended=a.onerror=null;};
a.onended=a.onerror=rel; activeSfx.add(a); a.play().catch(rel);
}catch(e){}
}

/* ---- 合成音效层(WebAudio,无新文件):分路面脚步/互动/动物/车链条/环境层,音量都压低不吵 ---- */
let sfxCtx=null, sfxNoiseBuf=null, sfxMaster=null;
function sfxDest(ctx){ // 总线:增益->压缩器->输出,枪声/围殴叠加不爆音不刺耳
if(!sfxMaster||sfxMaster.context!==ctx){ const comp=ctx.createDynamicsCompressor();
comp.threshold.value=-18; comp.knee.value=18; comp.ratio.value=6; comp.attack.value=0.003; comp.release.value=0.24;
sfxMaster=ctx.createGain(); sfxMaster.gain.value=0.92; sfxMaster.connect(comp); comp.connect(ctx.destination);
 try{ const dly=ctx.createDelay(0.6); dly.delayTime.value=0.13; const fb=ctx.createGain(); fb.gain.value=0.22;
 const wet=ctx.createGain(); wet.gain.value=0.10; const lp=ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=4200;
 sfxMaster.connect(dly); dly.connect(lp); lp.connect(fb); fb.connect(dly); lp.connect(wet); wet.connect(comp); }catch(e){} } // 街道短混响,音效不干
return sfxMaster; }
function ensureSfxCtx(){ try{ sfxCtx=sfxCtx||bellCtx||ambientCtx||new (window.AudioContext||window.webkitAudioContext)();
bellCtx=bellCtx||sfxCtx; if(sfxCtx.state==='suspended') sfxCtx.resume(); sfxDest(sfxCtx);
if(!sfxNoiseBuf){ sfxNoiseBuf=sfxCtx.createBuffer(1,sfxCtx.sampleRate*2,sfxCtx.sampleRate);
const d=sfxNoiseBuf.getChannelData(0); let last=0;
for(let i=0;i<d.length;i++){ const w=Math.random()*2-1; last=(last+0.02*w)/1.02; d[i]=(w*0.55+last*2.2)*0.6; } }
return sfxCtx; }catch(e){ return null; } }
function synthNoise(dur,vol,freq,type='bandpass',q=0.8,delay=0,pan=0){ if(!prefs.sfxOn||!(prefs.sfxVol>0))return;
const ctx=ensureSfxCtx(); if(!ctx)return; const t0=ctx.currentTime+delay;
const src=ctx.createBufferSource(); src.buffer=sfxNoiseBuf; src.loop=true; src.playbackRate.value=0.85+Math.random()*0.3;
const f=ctx.createBiquadFilter(); f.type=type; f.frequency.value=freq; f.Q.value=q;
const g=ctx.createGain(); g.gain.setValueAtTime(0,t0);
g.gain.linearRampToValueAtTime(prefs.sfxVol*vol,t0+Math.min(0.03,dur*0.3));
g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
let out=g; if(pan&&ctx.createStereoPanner){ const pn=ctx.createStereoPanner(); pn.pan.value=Math.max(-1,Math.min(1,pan)); g.connect(pn); out=pn; }
src.connect(f).connect(g); out.connect(sfxDest(ctx)); src.start(t0,Math.random()*1.5); src.stop(t0+dur+0.05); }
function synthTone(freq,dur,vol,type='sine',delay=0,slideTo=0,pan=0){ if(!prefs.sfxOn||!(prefs.sfxVol>0))return;
const ctx=ensureSfxCtx(); if(!ctx)return; const t0=ctx.currentTime+delay;
const o=ctx.createOscillator(),g=ctx.createGain(); o.type=type; o.frequency.setValueAtTime(freq,t0);
if(slideTo) o.frequency.exponentialRampToValueAtTime(slideTo,t0+dur);
g.gain.setValueAtTime(prefs.sfxVol*vol,t0); g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
let out=g; if(pan&&ctx.createStereoPanner){ const pn=ctx.createStereoPanner(); pn.pan.value=Math.max(-1,Math.min(1,pan)); g.connect(pn); out=pn; }
o.connect(g); out.connect(sfxDest(ctx)); o.start(t0); o.stop(t0+dur+0.05); }
function sfxSpatial(x,z){ const dx=x-player.pos.x,dz=z-player.pos.z,d=Math.hypot(dx,dz)||1;
const rightX=Math.cos(player.yaw),rightZ=-Math.sin(player.yaw);
return {vol:Math.max(0.08,1-d/26),pan:Math.max(-0.85,Math.min(0.85,(dx*rightX+dz*rightZ)/d))}; }
// ---- 补齐音效库(全合成,无新文件):UI/互动/枪械/死亡/动物 ----
const sfxUiOpen=()=>{ synthTone(880,0.09,0.07,'sine',0,1320); synthNoise(0.06,0.03,3600,'highpass',0.7); };
const sfxUiClose=()=>{ synthTone(1046,0.09,0.06,'sine',0,784); };
const sfxEquip=()=>{ synthNoise(0.05,0.14,2600,'highpass',0.8); synthNoise(0.06,0.12,1500,'bandpass',2,0.06); };
const sfxPickup=()=>{ synthTone(784,0.10,0.09,'triangle',0,1175); synthTone(1568,0.14,0.06,'sine',0.08); };
const sfxBuy=()=>{ sfxCoin(); synthNoise(0.14,0.08,900,'bandpass',0.7,0.05); };
const sfxGift=()=>{ sfxChime(); synthTone(1568,0.35,0.06,'sine',0.22); };
const sfxDrink=()=>{ for(let i=0;i<3;i++) synthTone(320-i*40,0.13,0.10,'sine',i*0.16,180); synthNoise(0.3,0.05,2400,'highpass',0.6,0.05); };
const sfxSit=()=>{ synthNoise(0.18,0.08,600,'lowpass',0.8); synthTone(220,0.12,0.04,'triangle',0.02,180); };
const sfxStand=()=>{ synthNoise(0.12,0.06,900,'bandpass',0.7); };
const sfxBikeOn=()=>{ synthNoise(0.16,0.09,1800,'bandpass',1); synthTone(1568,0.18,0.05,'sine',0.1); };
const sfxBikeOff=()=>{ synthNoise(0.14,0.08,700,'lowpass',0.8); playSfx('land',0.4,0.9); };
const sfxJump=()=>{ synthNoise(0.16,0.06,1200,'bandpass',0.6); };
const sfxPant=()=>{ for(let i=0;i<3;i++) synthNoise(0.16,0.09,900,'bandpass',0.5,i*0.24); };
const sfxHit=(kill)=>{ synthTone(kill?1568:1175,0.07,0.12,'square'); if(kill) synthTone(2093,0.12,0.10,'square',0.06); };
const sfxDown=()=>{ synthNoise(0.3,0.22,420,'lowpass',0.6,0.08); synthTone(196,0.4,0.12,'triangle',0.05,98); };
const sfxGetUp=()=>{ synthNoise(0.2,0.07,800,'bandpass',0.6); synthTone(523,0.16,0.05,'sine',0.08,784); };
const sfxHurt=()=>{ synthTone(660,0.14,0.10,'triangle',0,440); synthNoise(0.1,0.10,1400,'bandpass',0.8); };
const sfxMobStart=()=>{ synthTone(110,0.7,0.16,'sawtooth',0,82); synthNoise(0.6,0.10,500,'lowpass',0.6); };
const sfxMobHit=()=>{ const pan=Math.random()*1.4-0.7; synthNoise(0.13,0.30,520,'lowpass',0.6,0,pan); synthTone(98,0.16,0.18,'sine',0,61,pan); };
const sfxHeartbeat=()=>{ synthTone(58,0.16,0.34,'sine',0,44); synthTone(52,0.14,0.24,'sine',0.22,40); };
const sfxDeathFall=()=>{ synthNoise(0.5,0.28,380,'lowpass',0.5); synthTone(220,1.6,0.10,'triangle',0.1,55); sfxHeartbeat(); };
const sfxRicochet=()=>{ synthTone(2400,0.22,0.06,'sine',0.05,900,Math.random()-0.5); };
const sfxShell=()=>{ synthNoise(0.05,0.10,4200,'highpass',1.2,0.32,0.5); synthNoise(0.04,0.07,3400,'highpass',1.2,0.48,0.55); };
const sfxRustle=(v=0.16)=>{ synthNoise(0.7,v,2600,'bandpass',0.5); synthNoise(0.5,v*0.7,4200,'highpass',0.7,0.12); };
const sfxPage=()=>{ synthNoise(0.22,0.14,1800,'bandpass',0.6); synthNoise(0.18,0.10,2400,'bandpass',0.6,0.16); };
const sfxChime=()=>{ synthTone(1318,0.5,0.10); synthTone(1760,0.6,0.08,'sine',0.09); synthTone(2637,0.5,0.04,'sine',0.18); };
const sfxCoin=()=>{ synthTone(2093,0.12,0.10,'square'); synthTone(2637,0.28,0.08,'square',0.07); };
const sfxCoo=(v=0.10)=>{ synthTone(420,0.28,v,'sine',0,340); synthTone(460,0.34,v*0.9,'sine',0.32,350); };
const sfxFlutter=(v=0.14)=>{ for(let i=0;i<5;i++) synthNoise(0.09,v,900,'bandpass',0.7,i*0.09); };
const sfxPurr=()=>{ for(let i=0;i<6;i++) synthTone(52,0.16,0.10,'triangle',i*0.14,46); };
function surfaceAt(x,z){ if(Math.hypot(x,z-54)<12.7) return 'plaza';
if(Math.abs(x)>4.0) return 'tile'; return 'road'; }
function playStep(running,crouching){ // 分路面:广场石面脆/人行道砖清/马路沥青闷;雨天水花雪天咯吱
const surf=surfaceAt(player.pos.x,player.pos.z);
const base=crouching?0.16:(running?0.62:0.46);
const rate=surf==='plaza'?1.22+Math.random()*0.12:surf==='tile'?1.05+Math.random()*0.12:0.82+Math.random()*0.10;
playSfx(Math.random()<0.5?'step1':'step2',base*(surf==='road'?0.85:1),rate);
if(prefs.weather==='rain') synthNoise(0.14,0.10,3200,'highpass',0.7);
else if(prefs.weather==='snow') synthNoise(0.16,0.12,700,'lowpass',0.8);
else if(surf==='plaza') synthNoise(0.06,0.035,3400,'highpass',0.8); }
/* 环境层:风/雨/广场水声,循环噪声+滤波,增益随昼夜天气位置平滑变 */
const ambLayers={};
function makeAmbLayer(freq,type,q){ const ctx=ensureSfxCtx(); if(!ctx)return null;
const src=ctx.createBufferSource(); src.buffer=sfxNoiseBuf; src.loop=true;
const f=ctx.createBiquadFilter(); f.type=type; f.frequency.value=freq; f.Q.value=q;
const g=ctx.createGain(); g.gain.value=0; src.connect(f).connect(g).connect(sfxDest(ctx)); src.start();
return {src,f,g}; }
function startAmbLayers(){ if(ambLayers.wind) return;
ambLayers.wind=makeAmbLayer(420,'lowpass',0.6);
ambLayers.rain=makeAmbLayer(2100,'bandpass',0.35);
ambLayers.water=makeAmbLayer(950,'bandpass',0.5);
if(ambLayers.wind){ const lfo=sfxCtx.createOscillator(),lg=sfxCtx.createGain(); // 风声缓涨落
lfo.frequency.value=0.07; lg.gain.value=140; lfo.connect(lg).connect(ambLayers.wind.f.frequency); lfo.start(); }
setInterval(updateAmbLayers,600); updateAmbLayers(); }
function ambGain(layer,v){ if(!layer||!sfxCtx)return; const t=sfxCtx.currentTime;
layer.g.gain.cancelScheduledValues(t); layer.g.gain.setValueAtTime(layer.g.gain.value,t);
layer.g.gain.linearRampToValueAtTime(Math.max(0,v),t+1.2); }
function updateAmbLayers(){ if(!ambLayers.wind) return;
const on=prefs.sfxOn?prefs.sfxVol:0, tod=prefs.timeOfDay, w=prefs.weather;
const plazaD=Math.hypot(player.pos.x,player.pos.z-54);
const plazaK=THREE.MathUtils.clamp(1-(plazaD-8)/22,0,1); // 越近广场水声风声越明显
ambGain(ambLayers.wind,on*(w==='rain'?0.045:w==='snow'?0.030:tod==='night'?0.020:0.026)*(1+plazaK*0.7));
ambGain(ambLayers.rain,on*(w==='rain'?0.075:0));
ambGain(ambLayers.water,on*plazaK*(w==='rain'?0.012:0.030)); }
let birdsAudio=null, ambientTimer=null, ambientCtx=null, ambientGain=null, ambientBuf=null, ambientOn=false;
const AMBIENT_XFADE=2.5; // 环境音循环交叉淡化秒数:MP3原生loop在接缝处有编码间隙+电平跳变,会突然断一下
function ambientTargetVol(){ if(!prefs.sfxOn)return 0; const todK={day:1,dusk:0.65,night:0.05}[prefs.timeOfDay]??0.65;
const wK={clear:1,rain:0.22,snow:0.38}[prefs.weather]??1; return prefs.sfxVol*0.30*todK*wK; }
function syncAmbientVol(){ // 音量平滑渐变,不硬跳
const v=ambientTargetVol();
if (ambientGain&&ambientCtx){ const t=ambientCtx.currentTime;
ambientGain.gain.cancelScheduledValues(t);
ambientGain.gain.setValueAtTime(ambientGain.gain.value,t);
ambientGain.gain.linearRampToValueAtTime(v,t+0.4); }
else if (birdsAudio) birdsAudio.volume=v;
updateAmbLayers();
}
function playAmbientSegment(when,first){ // 双源交叠:新一段提前XFADE秒淡入,旧一段同时淡出,接缝无断点
if (!ambientCtx||!ambientBuf||!ambientGain) return;
const dur=ambientBuf.duration, now=ambientCtx.currentTime;
when=Math.max(when,now+0.05);
const fade=first?1.2:Math.min(AMBIENT_XFADE,Math.max(0.3,dur/3));
const src=ambientCtx.createBufferSource(); src.buffer=ambientBuf;
const g=ambientCtx.createGain();
g.gain.setValueAtTime(0,when);
g.gain.linearRampToValueAtTime(1,when+fade);
g.gain.setValueAtTime(1,Math.max(when+fade,when+dur-AMBIENT_XFADE));
g.gain.linearRampToValueAtTime(0,when+dur);
src.connect(g).connect(ambientGain);
src.start(when); src.stop(when+dur+0.1);
const nextWhen=when+dur-AMBIENT_XFADE;
setTimeout(()=>playAmbientSegment(nextWhen,false),Math.max(0,(nextWhen-ambientCtx.currentTime-1)*1000));
}
async function startAmbient(){
if (ambientOn) return; ambientOn=true;
const animal=()=>{ // 猫/狗/鸽叫:按真实距离衰减,近的才听得清;夜里偶有虫鸣合成
if (started && prefs.sfxOn){ const cands=[];
for(const c of cats) if(c.ready) cands.push({kind:c.sound,d:Math.hypot(player.pos.x-c.pos[0],player.pos.z-c.pos[1])});
for(const pg of pigeons) if(pg.state!=='fly') cands.push({kind:'coo',d:Math.hypot(player.pos.x-pg.pos[0],player.pos.z-pg.pos[1])});
cands.sort((a,b)=>a.d-b.d); const near=cands[0];
if(near&&near.d<26){ const v=THREE.MathUtils.clamp(0.55-near.d*0.02,0.06,0.5);
if(near.kind==='coo') sfxCoo(v*0.35); else playSfx(near.kind,v,0.94+Math.random()*0.12); }
if(prefs.timeOfDay==='night'&&prefs.weather==='clear'&&Math.random()<0.6)
for(let i=0;i<4;i++) synthTone(4200+Math.random()*600,0.07,0.012,'sine',i*0.16); }
ambientTimer=setTimeout(animal,26000+Math.random()*42000);
};
ambientTimer=setTimeout(animal,18000+Math.random()*22000);
startAmbLayers();
try{ // WebAudio解码后双源crossfade无缝循环;对话/语音/音效走各自声道,永不暂停或压低环境音
ambientCtx=bellCtx||new (window.AudioContext||window.webkitAudioContext)(); bellCtx=ambientCtx;
if (ambientCtx.state==='suspended') await ambientCtx.resume();
ambientGain=ambientCtx.createGain(); ambientGain.gain.value=0;
ambientGain.connect(sfxDest(ambientCtx));
const resp=await fetch('assets/audio/birds.mp3');
ambientBuf=await ambientCtx.decodeAudioData(await resp.arrayBuffer());
playAmbientSegment(ambientCtx.currentTime+0.05,true);
syncAmbientVol(); // 从0平滑淡入到目标音量
document.addEventListener('pointerdown',()=>{ if (ambientCtx&&ambientCtx.state==='suspended') ambientCtx.resume(); });
}catch(e){ // 兜底:解码失败才退回HTMLAudio原生循环
birdsAudio=new Audio('assets/audio/birds.mp3'); birdsAudio.loop=true;
birdsAudio.volume=ambientTargetVol();
birdsAudio.play().catch(()=>{});
}
}
document.addEventListener('click',e=>{ if (e.target.closest&&e.target.closest('button')) playSfx('click',0.7); });
const keys = {};
addEventListener('keydown',e=>{
if (e.target.tagName==='INPUT' || e.target.tagName==='SELECT' || e.target.tagName==='TEXTAREA') return;
// 游戏按键全拦默认行为,防蹲下(Ctrl兼容)+移动触发浏览器快捷键/滚动/查找等
// 注:Ctrl+W等系统级快捷键浏览器不给拦,所以潜行主推C键,Ctrl仅兼容
if (started && ['KeyW','KeyA','KeyS','KeyD','KeyE','KeyF','KeyC','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','ControlLeft','ControlRight'].includes(e.code)) e.preventDefault();
keys[e.code]=true;
if (e.code==='Space'){ e.preventDefault(); if (!e.repeat) tryJump(); }
if (e.code==='KeyC' && started && !e.repeat && !riding){ crouchToggle=!crouchToggle; document.getElementById('btnCrouch')?.classList.toggle('on',crouchToggle); }
if (e.code==='KeyB' && started && riding && !e.repeat) ringBell();
if (e.code==='KeyE' && started &&!talkingTo && !e.repeat) doInteract();
if (e.code==='KeyF' && started && !e.repeat) useEquipped();
if (started && !e.repeat && ['Digit1','Digit2','Digit3','Digit4','Digit5'].includes(e.code))
equipItem(['hand','gun','sausage','drink','gift'][+e.code.slice(-1)-1]);
if (e.code==='KeyQ' && started && !e.repeat) cycleEquip();
if (e.code==='KeyH' && started && !e.repeat) toggleAff();
if (e.code==='Escape' && talkingTo) closeDialog();
});
addEventListener('keyup',e=>keys[e.code]=false);

let dragging=false, dragId=null, dragMoved=0, lastX=0, lastY=0, downAt=0;
let pendingYaw=0,pendingPitch=0; // GPT优化6:触控位移先累积,tick帧内统一消费,转角与帧率/事件率解耦
renderer.domElement.addEventListener('pointerdown',e=>{
if (dragging) return; // 已有手指在拖视角，其他手指（摇杆等）不许抢
dragging=true; dragId=e.pointerId; dragMoved=0; lastX=e.clientX; lastY=e.clientY; downAt=performance.now();
});
addEventListener('pointermove',e=>{
if(!dragging || e.pointerId!==dragId ||!started || pointerLocked()) return;
const dx=e.clientX-lastX, dy=e.clientY-lastY;
dragMoved+=Math.abs(dx)+Math.abs(dy);
pendingYaw -= dx*0.0042*prefs.sens;
pendingPitch -= dy*0.0035*prefs.sens;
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
addEventListener('blur',()=>{ dragging=false; dragId=null; pendingYaw=pendingPitch=0; for(const k in keys) keys[k]=false; });
document.addEventListener('visibilitychange',()=>{ if(document.hidden){ dragging=false; dragId=null; pendingYaw=pendingPitch=0; for(const k in keys) keys[k]=false; } });
/* 指针锁定（桌面端）：点击画面锁定鼠标隐藏光标，移动转视角，Esc 释放 */
const isCoarsePointer=matchMedia('(pointer:coarse)').matches;
const gunCrosshair=document.createElement('div');
gunCrosshair.innerHTML='<i class="ch t"></i><i class="ch b"></i><i class="ch l"></i><i class="ch r"></i><i class="ch dot"></i>';
gunCrosshair.style.cssText='position:fixed;left:50%;top:50%;width:0;height:0;pointer-events:none;display:none;z-index:6;--gap:7px';
const _chStyle=document.createElement('style');
_chStyle.textContent='#gunCrosshair .ch{position:absolute;background:rgba(255,255,255,.92);box-shadow:0 0 3px #000,0 0 1px #000;border-radius:1px}'
+'#gunCrosshair .t{width:2px;height:9px;left:-1px;bottom:var(--gap)}#gunCrosshair .b{width:2px;height:9px;left:-1px;top:var(--gap)}'
+'#gunCrosshair .l{height:2px;width:9px;top:-1px;right:var(--gap)}#gunCrosshair .r{height:2px;width:9px;top:-1px;left:var(--gap)}'
+'#gunCrosshair .dot{width:3px;height:3px;left:-1.5px;top:-1.5px;border-radius:50%;background:#ffd76a}';
document.head.appendChild(_chStyle); gunCrosshair.id='gunCrosshair';
document.body.appendChild(gunCrosshair);
const hitMarker=document.createElement('div');
hitMarker.textContent='✕';
hitMarker.style.cssText='position:fixed;left:50%;top:50%;transform:translate(-50%,-50%) scale(1.4);color:#fff;font-size:26px;font-weight:900;pointer-events:none;display:none;z-index:7;text-shadow:0 0 6px #000';
document.body.appendChild(hitMarker);
let hitMarkerT=0;
function showHitMarker(kill){ hitMarker.style.color=kill?'#ff4757':'#ffffff'; hitMarker.style.display='block'; hitMarkerT=0.22; sfxHit(kill); }
const hitVignette=document.createElement('div');
hitVignette.style.cssText='position:fixed;inset:0;z-index:6;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,transparent 52%,rgba(200,20,30,.55) 100%)';
document.body.appendChild(hitVignette);
function flashHitVignette(){ hitVignette.style.transition='none'; hitVignette.style.opacity='1';
requestAnimationFrame(()=>{ hitVignette.style.transition='opacity .45s'; hitVignette.style.opacity='0'; }); }
const pointerLocked=()=>document.pointerLockElement===renderer.domElement;
// 手机开枪按钮:装备手枪时右下动作区上方出现,点它开枪(拖屏转视角不误触);准心装备枪就显示,不再只限鼠标锁定
const btnFire=document.createElement('button');
btnFire.style.cssText='position:fixed;right:calc(166px + env(safe-area-inset-right));bottom:calc(22px + env(safe-area-inset-bottom));z-index:26;width:74px;height:74px;border-radius:50%;border:2px solid rgba(255,150,120,.8);background:rgba(120,24,32,.72);color:#ffe9e4;font-size:14px;font-weight:700;cursor:pointer;backdrop-filter:blur(5px);touch-action:none;-webkit-user-select:none;user-select:none;display:none';
document.body.appendChild(btnFire);
btnFire.addEventListener('pointerdown',e=>{ e.preventDefault(); e.stopPropagation();
if (started&&!talkingTo&&equipped==='gun'&&hasGun()) shootGun(); });
function lockPointer(){
if (isCoarsePointer || touchUiOn() || !started || talkingTo) return;
if (document.getElementById('settingsMask').style.display==='flex') return;
try{ const r=renderer.domElement.requestPointerLock({unadjustedMovement:true});
if (r && r.catch) r.catch(()=>{ try{renderer.domElement.requestPointerLock();}catch(e){} });
}catch(e){ try{renderer.domElement.requestPointerLock();}catch(e2){} }
}
function unlockPointer(){ if (pointerLocked()) document.exitPointerLock(); }
addEventListener('mousemove',e=>{
if (!pointerLocked() || !started || talkingTo) return;
pendingYaw -= e.movementX*0.0021*prefs.sens;
pendingPitch -= e.movementY*0.0018*prefs.sens;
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
if (!touchUiOn()) lockPointer(); // 触控UI开着时拖动转视角+点按键，不锁鼠标
});

// 虚拟摇杆
const joyVec={x:0,y:0};
{
const joy=document.getElementById('joy'), knob=document.getElementById('joyKnob');
let jid=null;
joy.addEventListener('pointerdown',e=>{ if(jid!==null) return; jid=e.pointerId; try{joy.setPointerCapture(jid)}catch(e){} move(e);});
joy.addEventListener('pointermove',e=>{ if(e.pointerId===jid) move(e);});
const end=e=>{ if(e.pointerId===jid){ jid=null; joyVec.x=joyVec.y=0;
knob.style.transform='translate(-50%,-50%)';}};
joy.addEventListener('pointerup',end); joy.addEventListener('pointercancel',end);
joy.addEventListener('lostpointercapture',end);
document.addEventListener('visibilitychange',()=>{ if(document.hidden&&jid!==null){ jid=null; joyVec.x=joyVec.y=0; knob.style.transform='translate(-50%,-50%)'; } });
function move(e){
const r=joy.getBoundingClientRect();
let dx=(e.clientX-(r.left+r.width/2))/(r.width/2);
let dy=(e.clientY-(r.top+r.height/2))/(r.height/2);
const len=Math.hypot(dx,dy); if(len>1){dx/=len;dy/=len;}
// GPT优化6:12%死区+非线性曲线,轻推慢走贴近人物好停,推满仍全速;旋钮视觉跟手指原位
const dz=0.12, cl=Math.min(1,len);
if(cl<=dz){ joyVec.x=joyVec.y=0; }
else{ const mag=Math.pow((cl-dz)/(1-dz),1.45), inv=mag/Math.max(cl,0.001);
 joyVec.x=dx*inv; joyVec.y=dy*inv; }
knob.style.transform=`translate(calc(-50% + ${dx*34}px),calc(-50% + ${dy*34}px))`;
}
}
// 显示角色名称开关（设置里选，默认显示，存 prefs 即时生效；关掉只隐藏头顶名字牌，情绪气泡保留）
function applyNpcHp(){ const on=prefs.npcHpOn===true;
for (const id in charObjs){ const o=charObjs[id]; const el=o&&o.plate&&o.plate.querySelector('.npchp');
if(el) el.style.display=on?'block':'none'; } }
function applyNameplates(){
const on=prefs.nameOn!==false;
for (const id in charObjs){ const o=charObjs[id]; if (o&&o.plate) o.plate.style.display=on?'':'none'; }
}
// 虚拟摇杆开关（所有设备都能开/关：默认手机开、电脑关，设置里改即时生效并记住）
// 开=全套触控UI（摇杆+互动/跳/跑/蹲/香肠/开枪按键），电脑手动开也一样，不再只有光杆
function touchUiOn(){ return prefs.joyOn!==false; }
function applyJoy(){
const on=touchUiOn();
document.body.classList.toggle('touch-ui',on);
if (on) unlockPointer(); // 触控UI要用鼠标点按键/拖视角，不能锁指针把光标藏了
document.getElementById('joy').style.display=(started&&on)?'block':'none';
if (!on){ joyVec.x=joyVec.y=0;
document.getElementById('joyKnob').style.transform='translate(-50%,-50%)'; }
}
// 对话框位置(设置里选上/中/下,默认上方别挡脸,存 prefs 即时生效)
function applyDlgPos(){
const pos=['top','mid','bottom'].includes(prefs.dlgPos)?prefs.dlgPos:'top';
const d=document.getElementById('dialog');
d.classList.remove('pos-top','pos-mid','pos-bottom'); d.classList.add('pos-'+pos);
document.body.classList.remove('dlgpos-top','dlgpos-mid','dlgpos-bottom');
document.body.classList.add('dlgpos-'+pos);
// 对话中改位置:俯仰跟着重新取景,全身避开新位置的框
if (typeof talkingTo!=='undefined' && talkingTo && typeof frameDialog==='function'){
const ch=CHARACTERS.find(c=>c.id===talkingTo); if (ch) frameDialog(ch,true);
}
}
applyDlgPos();
function nearestChar(maxDist){
let best=null, bd=maxDist;
for (const ch of CHARACTERS){ if(charObjs[ch.id]&&charObjs[ch.id].down) continue;
const d = Math.hypot(player.pos.x-ch.pos[0], player.pos.z-ch.pos[1]);
if (d<bd){ bd=d; best=ch.id;}
}
return best;
}
const raycaster = new THREE.Raycaster();
function clickChar(cx,cy){
const ndc = new THREE.Vector2(cx/innerWidth*2-1, -(cy/innerHeight)*2+1);
raycaster.setFromCamera(ndc, camera);
for (const c of cats){ if (c.model && raycaster.intersectObject(c.model,true)[0]){
if (Math.hypot(player.pos.x-c.pos[0],player.pos.z-c.pos[1])<=2.6) petCat(c);
else toast(`走近一点再摸${c.name}吧`); return; } }
const planes = CHARACTERS.flatMap(c=>{ const o=charObjs[c.id]; return o.model? [o.plane,o.model] : [o.plane]; });
const hit = raycaster.intersectObjects(planes,true)[0];
if (!hit) return;
const id = hit.object.userData.charId;
const ch = CHARACTERS.find(c=>c.id===id);
const d = Math.hypot(player.pos.x-ch.pos[0], player.pos.z-ch.pos[1]);
if (d<=4.6){ if(talkingTo!==id){ if(npcChat&&(npcChat.a===id||npcChat.b===id)) openDialog(id,[npcChat.a,npcChat.b]); else openDialog(id);}}
else if(d<=20) shoutName(id); // 离太远喊名字:气泡+语音回应,不进对话
else toast(`走近一点再喊${ch.name}吧`);
}
let toastTimer=null;
function toast(msg){
const el=document.getElementById('toast');
el.textContent=dynT(msg); el.style.display='block';
clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.style.display='none',2400);
}
/* ================= 场景互动:E键提示/摸猫喂猫/售货机/坐下/摇树/路灯/进店买礼物 ================= */
let sitting=null;
let giftBag=lsJSON('xyl3d_giftbag',[]); if(!Array.isArray(giftBag)) giftBag=[];
const _oldGift=lsJSON('xyl3d_gift',null);
if (_oldGift){ giftBag.push(_oldGift); try{ localStorage.removeItem('xyl3d_gift'); }catch(e){} lsSet('xyl3d_giftbag',JSON.stringify(giftBag)); }
function saveGiftBag(){ if(resetting) return; lsSet('xyl3d_giftbag',JSON.stringify(giftBag)); }
const interactTip=document.createElement('div');
interactTip.style.cssText='position:fixed;left:50%;bottom:110px;transform:translateX(-50%);background:rgba(24,16,42,.78);border:1px solid rgba(255,190,90,.6);color:#ffe9c4;border-radius:999px;padding:7px 18px;font-size:14px;z-index:18;display:none;pointer-events:none;white-space:nowrap';
document.body.appendChild(interactTip);
const drinkCan=new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.045,0.13,14),
new THREE.MeshStandardMaterial({color:0xe04a5a,roughness:0.35,metalness:0.5}));
drinkCan.visible=false; drinkCan.castShadow=true; scene.add(drinkCan); let canT=0;
const STOOL_SPOTS=[[7.55,-2.05],[7.55,-0.55],[6.85,-1.3],[7.55,1.55],[7.55,3.05],[6.85,2.3]]; // 豆浆铺门口两组凳
const SHOP_ITEMS={'学院路书店':'一本新漫画','奶茶店':'一杯珍珠奶茶','面包房':'一个奶油面包','文具店':'一支可爱钢笔','花店':'一束小雏菊','便利店':'一盒巧克力','面馆':'一碗热汤面','眼镜店':'一副新眼镜框','照相馆':'一张拍立得','常家豆浆铺':'一杯冰豆浆','宠物店':'一包猫条','商店':'一瓶冰可乐'};

/* ---- 送礼可选特定礼物:进店选礼物列表→选人送→好感按喜好加 ---- */
const SHOP_CATALOG={
'学院路书店':[['📖','一本新漫画','最新一期,班里都在追',['漫画']],['💻','编程入门书','代码和AI,她看得懂',['编程','书']],['🌸','古风诗集','梅花与晨光的诗',['古风','书','安静']],['🎭','戏剧剧本','排戏用的经典剧本',['戏剧','书']]],
'文具店':[['🖋️','一支可爱钢笔','写字顺滑,颜值在线',['钢笔']],['🔮','紫水晶挂坠','紫色小水晶,亮晶晶',['紫水晶','紫色']],['🐰','兔子发夹','白兔子造型,软乎乎',['兔子']],['🌺','梅花书签','深红梅花,垂着流苏',['梅花','古风']]],
'宠物店':[['🐱','一包猫条','小猫们的最爱',['猫']],['🧸','兔子玩偶','抱着睡正好',['兔子','玩偶']],['🐟','小鱼干','喂猫神器',['猫']],['🪮','宠物梳子','给长毛猫梳毛',['猫']]],
'商店':[['🥤','一瓶冰可乐','冰镇的,气泡十足',['冰饮']],['🍫','一盒巧克力','甜甜的',['甜']],['🎧','一副耳机','挂脖子的那种',['耳机']],['🎩','红色贝雷帽','大一号,导演同款',['贝雷帽','红']],['🌶️','一包辣条','辣得过瘾',['辣']],['🔫','一把手枪','沉甸甸的,是真家伙…',['手枪']],['🌭','一根香肠','喂猫喂人都行',['香肠']]],
'常家豆浆铺':[['🥛','一杯冰豆浆','常家招牌,冰镇的',['冰豆浆','冰饮']],['🍵','一杯热豆浆','刚磨的,暖乎乎',['豆浆']],['🫘','豆沙包','甜甜的豆沙馅',['甜','面包']],['🥖','一根油条','酥脆配豆浆',['面包']]],
'奶茶店':[['🧋','一杯珍珠奶茶','珍珠Q弹,三分糖',['奶茶','甜']],['🍵','一杯抹茶','微苦回甘',['茶','苦']],['🍓','草莓奶昔','粉粉的,甜甜的',['甜']],['🍋','冰柠檬茶','清爽解腻',['茶','冰饮']]],
'面包房':[['🍞','一个奶油面包','刚出炉的',['面包','甜']],['🍰','草莓蛋糕','小小一块,很精致',['甜']],['☕','咖啡面包','带一点苦味',['苦','咖啡','面包']],['🫘','红豆包','红豆馅满满',['甜','红']]],
'花店':[['🌼','一束小雏菊','清清爽爽',['花']],['🌺','一枝梅花','深红梅花,带清香',['梅花','花','古风']],['🌻','向日葵','热热闹闹的黄',['花','热闹']],['💜','紫罗兰','紫色小花',['花','紫色']]],
'便利店':[['🍫','一盒巧克力','甜甜的',['甜']],['🥤','一瓶冰可乐','冰镇的',['冰饮']],['🐰','兔子软糖','兔子形状的软糖',['兔子','甜']],['🌶️','一包辣条','辣得过瘾',['辣']]],
'面馆':[['🍜','一碗热汤面','热气腾腾',['面']],['🌶️','辣味拌面','红油拌的',['辣','面']],['🍶','甜酒酿','甜甜的,带酒香',['甜']],['🥚','茶叶蛋','茶香入味',['茶']]],
'眼镜店':[['👓','一副新眼镜框','细框的,很斯文',['眼镜']],['💜','紫色镜框','紫色细框',['紫色','眼镜']],['🐰','兔子眼镜盒','白兔子图案',['兔子']],['🌺','梅花镜布','梅花刺绣',['梅花']]],
'照相馆':[['📸','一张拍立得','当场出片',['热闹']],['🌸','樱花相框','粉色樱花边',['花','安静']],['🎭','戏剧海报','经典剧目海报',['戏剧']],['🐰','兔子相册','兔子封面的相册',['兔子']]],
};
const GIFT_PREFS={ // 喜好:超喜欢+6/喜欢+4/普通+2/不合口味+1
znyx:{love:['兔子','编程','耳机','紫水晶'],like:['紫色','安静','漫画','钢笔','书'],dislike:['辣','热闹','手枪']},
cyjg:{love:['冰豆浆','甜','戏剧'],like:['冰饮','奶茶','面包','豆浆'],dislike:['苦','咖啡','手枪']},
ljy:{love:['漫画','奶茶','热闹'],like:['甜','钢笔','花','眼镜'],dislike:['苦','手枪']},
ctrx:{love:['戏剧','贝雷帽','玩偶','红'],like:['甜','漫画','花'],dislike:['苦','辣','手枪']},
zjm:{love:['梅花','茶','古风','花'],like:['安静','书','甜'],dislike:['辣','热闹','手枪']},
};
function giftScore(id,g){
const pref=GIFT_PREFS[id]||{love:[],like:[],dislike:[]}, tags=(g&&g.tags)||[];
if (tags.some(t=>pref.love.includes(t))) return {aff:6,level:'love',react:'眼睛一下子亮了,这是她超喜欢的!'};
if (tags.some(t=>pref.like.includes(t))) return {aff:4,level:'like',react:'看起来很喜欢,笑得很开心'};
if (tags.some(t=>pref.dislike.includes(t))) return {aff:1,level:'dislike',react:'礼貌地收下了,好像不太合口味…'};
return {aff:2,level:'normal',react:'开心地收下了'};
}
const giftPanel=document.createElement('div');
giftPanel.style.cssText='position:fixed;inset:0;z-index:40;display:none;align-items:center;justify-content:center;background:rgba(16,10,28,.55)';
document.body.appendChild(giftPanel);
function closeGiftPanel(){ giftPanel.style.display='none'; giftPanel.innerHTML=''; }
function giftCard(title,sub,rows,cancelLabel){
giftPanel.innerHTML='';
const card=document.createElement('div');
card.style.cssText='width:min(440px,92vw);max-height:86vh;overflow:auto;background:rgba(30,20,48,.96);border:1px solid rgba(255,190,90,.55);border-radius:18px;padding:18px;color:#ffe9c4;box-shadow:0 18px 50px rgba(0,0,0,.5)';
const h=document.createElement('div'); h.style.cssText='font-size:19px;font-weight:700;margin-bottom:4px'; h.textContent=dynT(title); card.appendChild(h);
const s2=document.createElement('div'); s2.style.cssText='font-size:13px;opacity:.75;margin-bottom:12px'; s2.textContent=dynT(sub); card.appendChild(s2);
for (const r of rows){
const b=document.createElement('button');
b.style.cssText='display:flex;align-items:center;gap:12px;width:100%;text-align:left;margin:7px 0;padding:8px 14px;border-radius:12px;border:1px solid rgba(255,214,150,.35);background:rgba(255,240,220,.07);color:#ffe9c4;cursor:pointer;font-size:15px';
b.innerHTML=`<span style="font-size:21px">${r.icon}</span><span style="flex:1"><b>${dynT(r.name)}</b>${r.desc?`<br><small style="opacity:.7">${dynT(r.desc)}</small>`:''}</span>${r.right?`<span style="opacity:.85;font-size:13px">${dynT(r.right)}</span>`:''}`;
b.onclick=r.onClick; card.appendChild(b);
}
const cancel=document.createElement('button');
cancel.style.cssText='width:100%;margin-top:10px;padding:10px;border-radius:12px;border:1px solid rgba(255,214,150,.3);background:transparent;color:#ffe9c4;cursor:pointer;font-size:14px';
cancel.textContent=dynT(cancelLabel||'先不买了'); cancel.onclick=()=>{ playSfx('click',0.7); closeGiftPanel(); };
card.appendChild(cancel);
giftPanel.appendChild(card); giftPanel.style.display='flex';
}
function deliverGift(id,g){
const ch=CHARACTERS.find(c=>c.id===id); if(!ch||!g) return null;
const sc=giftScore(id,g);
addAff(id,sc.aff); setExpr(id,sc.level==='dislike'?'shy':'hap');
const o=charObjs[id];
if (o&&o.bubble){ o.bubble.textContent=sc.level==='love'?'💖':(sc.level==='dislike'?'💦':'❤️');
o.bubble.classList.remove('on'); void o.bubble.offsetWidth; o.bubble.classList.add('on');
o.bubbleUntil=performance.now()+3200; o.bubbleExpr='hap'; }
pushLog(profile.name,'（送给'+ch.name+g.item+'）');
recordBehavior('玩家送给'+ch.name+g.item+'（'+sc.react+'）',[id],'gift');
checkWitnesses('gift',id,'当面送给'+ch.name+g.item);
histories[id].push({role:'user',content:`（玩家刚刚送了你${g.item}。${sc.react}。下次说话时自然地提一下这份礼物）`});
sfxGift();
toast(`🎁 送给${ch.name}${g.item}，${sc.react} 好感+${sc.aff}`);
return sc;
}
function openShop(shopName){
unlockPointer();
const items=SHOP_CATALOG[shopName]||[[ '🎁',SHOP_ITEMS[shopName]||'一份小礼物','',[] ]];
giftCard('🎁 '+shopName,'选一件买下收进背包，聊天时当面送给她',items.map(([icon,name,desc,tags])=>({icon,name,desc,right:'买下',onClick:()=>{
sfxBuy();
if (tags.includes('香肠')){ bagItems.sausage++; saveBagItems(); renderEquipBar(); closeGiftPanel();
toast('🌭 买了香肠收进背包（共'+bagItems.sausage+'根）'); return; }
giftBag.push({item:name,icon,shop:shopName,tags,desc}); saveGiftBag(); renderEquipBar();
closeGiftPanel();
toast('🎒 买了'+name+'收进背包（共'+giftBag.length+'件），聊天时点「送礼物」当面送');
}})));
}
function openGiftBag(){ // 聊天当面送:背包列表选一件送当前对话的人
if (!talkingTo) return;
const id=talkingTo,ch=CHARACTERS.find(c=>c.id===id);
if (!giftBag.length){ toast(touchUiOn()?'🎒 背包里没礼物，去书店/奶茶店门口点互动键买':'🎒 背包里没礼物，去书店/奶茶店门口按 E 买'); return; }
unlockPointer();
const rows=[];
if (giftBag.some(g=>g.tags&&g.tags.includes('手枪'))){
rows.push({icon:'🔫',name:'举枪吓她',desc:'把枪口对着她…罪恶+15 好感-3',right:'吓唬',onClick:()=>{ closeGiftPanel(); scareWithGun(id); }});
rows.push({icon:'💥',name:'开枪打她',desc:'造成25伤害…罪恶+35 好感-10',right:'开枪',onClick:()=>{ closeGiftPanel(); shootGun(id); }});
}
giftCard('🎒 背包礼物','选一件送给'+ch.name+'（好感按她的喜好加）',
rows.concat(giftBag.map((g,i)=>({icon:g.icon||'🎁',name:g.item,desc:(g.shop?g.shop+' · ':'')+(g.desc||''),right:'送给她',onClick:()=>{
playSfx('click',0.9);
giftBag.splice(i,1); saveGiftBag(); closeGiftPanel();
const sc=deliverGift(id,g);
if(!busy) askAI(id,'（玩家刚刚当面送了你'+g.item+'。'+(sc?sc.react:'开心地收下')+'。自然地回应这份礼物）');
}}))),'先不送了');
}
window.__giftSystem={catalog:SHOP_CATALOG,prefs:GIFT_PREFS,score:giftScore,openShop,openGiftBag,deliver:deliverGift,get bag(){return giftBag;}};
/* ================= 背包/装备栏/手枪/血量(人物100HP 动物50HP 不显示血量) ================= */
let bagItems=lsJSON('xyl3d_bagitems',null); if(!bagItems||typeof bagItems!=='object'||Array.isArray(bagItems)) bagItems={sausage:3,drink:0};
for (const k of ['sausage','drink']){ const v=+bagItems[k]; bagItems[k]=isFinite(v)&&v>0?Math.floor(v):0; }
function saveBagItems(){ if(resetting) return; lsSet('xyl3d_bagitems',JSON.stringify(bagItems)); }
let equipped=lsRaw('xyl3d_equipped')||'hand';
function hasGun(){ return giftBag.some(g=>g.tags&&g.tags.includes('手枪')); }
function buildGunMesh(){
const g=new THREE.Group();
const metal=new THREE.MeshStandardMaterial({color:0x2b2e36,roughness:0.35,metalness:0.85});
const gripM=new THREE.MeshStandardMaterial({color:0x4a3423,roughness:0.8});
const slide=new THREE.Mesh(new THREE.BoxGeometry(0.035,0.045,0.21),metal); slide.position.set(0,0.02,-0.03); g.add(slide);
const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.011,0.011,0.05,10),metal);
barrel.rotation.x=Math.PI/2; barrel.position.set(0,0.022,-0.16); g.add(barrel);
const grip=new THREE.Mesh(new THREE.BoxGeometry(0.032,0.11,0.045),gripM);
grip.position.set(0,-0.05,0.045); grip.rotation.x=0.28; g.add(grip);
const guard=new THREE.Mesh(new THREE.TorusGeometry(0.022,0.005,8,16),metal);
guard.position.set(0,-0.018,-0.01); g.add(guard);
g.traverse(m=>{ if(m.isMesh) m.castShadow=true; });
return g;
}
// 街道隐蔽处的手枪:售货机侧边贴墙角落(7.85,-16 旁),地上躺着,走近才有微光
const gunPickup=buildGunMesh();
gunPickup.position.set(8.25,0.05,-17.35); gunPickup.rotation.set(0,0.7,Math.PI/2*0.92);
gunPickup.visible=!localStorage.getItem('xyl3d_gunTaken');
scene.add(gunPickup);
const gunGlint=new THREE.Sprite(new THREE.SpriteMaterial({map:steamTex,color:0xfff2c0,transparent:true,opacity:0,depthWrite:false}));
gunGlint.scale.set(0.35,0.35,1); gunGlint.position.set(8.25,0.16,-17.35); scene.add(gunGlint);
function pickupGun(){
if (hasGun()){ toast('🔫 背包里已经有一把手枪了'); return; }
giftBag.push({item:'一把手枪',icon:'🔫',shop:'街道角落',tags:['手枪'],desc:'沉甸甸的,是真家伙…'});
saveGiftBag(); gunPickup.visible=false; gunGlint.material.opacity=0;
localStorage.setItem('xyl3d_gunTaken','1');
sfxPickup(); gunCockSfx();
toast('🔫 捡到一把手枪，收进背包…装备栏按 2 拿在手上');
renderEquipBar();
}
// 手持模型(第一人称右下角)
scene.add(camera);
const vmGroup=new THREE.Group(); vmGroup.position.set(0.24,-0.26,-0.5); camera.add(vmGroup);
const vmGun=buildGunMesh(); vmGun.rotation.y=0.06; vmGroup.add(vmGun);
const vmSausage=new THREE.Group();
const sausBody=new THREE.Mesh(new THREE.CapsuleGeometry(0.022,0.11,4,10),
new THREE.MeshStandardMaterial({color:0xc96a4a,roughness:0.55}));
sausBody.rotation.z=0.5; vmSausage.add(sausBody); vmGroup.add(vmSausage);
const vmDrink=new THREE.Group();
const canBody=new THREE.Mesh(new THREE.CylinderGeometry(0.032,0.032,0.11,16),
new THREE.MeshStandardMaterial({color:0xe04a5a,roughness:0.3,metalness:0.6}));
vmDrink.add(canBody); vmGroup.add(vmDrink);
const vmGift=new THREE.Group();
const giftBox=new THREE.Mesh(new THREE.BoxGeometry(0.11,0.09,0.11),
new THREE.MeshStandardMaterial({color:0x7a5fd0,roughness:0.5}));
vmGift.add(giftBox);
const ribbon=new THREE.Mesh(new THREE.BoxGeometry(0.115,0.02,0.03),
new THREE.MeshStandardMaterial({color:0xffd76a,roughness:0.4}));
ribbon.position.y=0.045; vmGift.add(ribbon); vmGroup.add(vmGift);
const muzzleFlash=new THREE.Sprite(new THREE.SpriteMaterial({map:steamTex,color:0xffc860,transparent:true,opacity:0,depthWrite:false}));
muzzleFlash.scale.set(0.3,0.3,1); muzzleFlash.position.set(0,0.02,-0.22); vmGun.add(muzzleFlash);
let gunRaiseT=0, gunRecoilT=0, gunCdT=0, gunSpread=0, gunFovT=0;
const muzzleLight=new THREE.PointLight(0xffb060,0,9,2); muzzleLight.position.set(0,0.05,-0.3); vmGun.add(muzzleLight);
const tracerMat=new THREE.LineBasicMaterial({color:0xffd98a,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false});
const tracerGeo=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3()]);
const tracer=new THREE.Line(tracerGeo,tracerMat); tracer.frustumCulled=false; scene.add(tracer);
let tracerT=0;
function fireTracer(to){ const from=new THREE.Vector3(); muzzleFlash.getWorldPosition(from);
const pos=tracerGeo.attributes.position; pos.setXYZ(0,from.x,from.y,from.z); pos.setXYZ(1,to.x,to.y,to.z); pos.needsUpdate=true;
tracerMat.opacity=0.9; tracerT=0.07; }
// 玩家血条:左下体力条上方常驻显示
const playerHpEl=document.createElement('div');
playerHpEl.style.cssText='position:fixed;left:14px;bottom:calc(52px + env(safe-area-inset-bottom));z-index:20;width:150px;display:none;pointer-events:none';
playerHpEl.innerHTML='<div style="font-size:11px;letter-spacing:2px;color:#ffb3c2;text-shadow:0 1px 2px #000;margin-bottom:3px">❤️ 血量 <span id="playerHpVal">100</span></div><div style="height:8px;background:rgba(255,255,255,.18);border:1px solid rgba(255,170,190,.45);border-radius:4px;overflow:hidden"><div id="playerHpBar" style="height:100%;width:100%;background:linear-gradient(90deg,#ff5f8f,#ff3040);border-radius:4px;transition:width .2s"></div></div>';
document.body.appendChild(playerHpEl);
function renderPlayerHp(){ playerHpEl.style.display=started?'block':'none';
const v=Math.max(0,Math.min(100,Math.round(playerHp)));
const bar=document.getElementById('playerHpBar'), val=document.getElementById('playerHpVal');
if(bar) bar.style.width=v+'%'; if(val) val.textContent=v;
playerHpEl.style.opacity=v>=100?0.55:1; }
// 装备栏 UI
const equipBar=document.createElement('div');
equipBar.style.cssText='position:fixed;left:50%;bottom:14px;transform:translateX(-50%);display:none;gap:6px;z-index:19';
document.body.appendChild(equipBar);
const EQUIP_DEFS=[['hand','✋','空手'],['gun','🔫','手枪'],['sausage','🌭','香肠'],['drink','🥤','饮料'],['gift','🎁','礼物']];
function equipCount(k){
if(k==='gun') return hasGun()?1:0;
if(k==='sausage') return bagItems.sausage;
if(k==='drink') return bagItems.drink;
if(k==='gift') return giftBag.filter(g=>!(g.tags&&g.tags.includes('手枪'))).length;
return 1;
}
function renderEquipBar(){
equipBar.style.display=started?'flex':'none';
equipBar.innerHTML='';
EQUIP_DEFS.forEach(([k,icon,name],i)=>{
const n=equipCount(k), b=document.createElement('button');
b.style.cssText='width:52px;height:52px;border-radius:12px;border:2px solid '+(equipped===k?'#ffd76a':'rgba(255,255,255,.25)')+
';background:rgba(24,16,42,'+(equipped===k?'0.9':'0.62')+');color:#ffe9c4;cursor:pointer;font-size:20px;position:relative;opacity:'+(n>0||k==='hand'?'1':'0.4');
b.innerHTML=icon+'<span style="position:absolute;right:3px;bottom:1px;font-size:11px">'+(k==='hand'?'':('×'+n))+'</span>'+
'<span style="position:absolute;left:4px;top:1px;font-size:10px;opacity:.7">'+(i+1)+'</span>';
b.title=name; b.style.touchAction='none'; b.style.userSelect='none'; b.style.webkitUserSelect='none';
// pointerdown 而非 onclick:摇杆按住移动时第二根手指的 click 会被多指触控吞掉,移动中切不了物品栏
b.addEventListener('pointerdown',e=>{ e.preventDefault(); e.stopPropagation(); equipItem(k); });
equipBar.appendChild(b);
});
}
function equipItem(k){
if (k!=='hand'&&equipCount(k)<=0){
toast(k==='gun'?'🔫 还没有手枪…商店有卖，街道角落好像也藏着一把':
k==='sausage'?'🌭 背包里没香肠了，去商店买':k==='drink'?'🥤 背包里没饮料，售货机买一罐':'🎁 背包里没礼物，去店里买');
return; }
equipped=k; localStorage.setItem('xyl3d_equipped',k);
if (k==='gun'&&touchUiOn()) toast('🔫 点右下开枪按钮开枪，拖屏瞄准');
sfxEquip(); if(k==='gun') gunCockSfx(); renderEquipBar();
}
function cycleEquip(){
const order=EQUIP_DEFS.map(d=>d[0]).filter(k=>k==='hand'||equipCount(k)>0);
equipItem(order[(order.indexOf(equipped)+1)%order.length]);
}
function useEquipped(){ // F键按当前装备用
if (equipped==='gun'){ if(talkingTo) scareWithGun(talkingTo); else shootGun(); return; }
if (equipped==='drink'){
if (bagItems.drink<=0){ toast('🥤 没饮料了'); return; }
bagItems.drink--; saveBagItems(); stamina=Math.min(100,stamina+45); playerHp=Math.min(100,playerHp+20); renderPlayerHp(); exhausted=false;
sfxDrink(); toast('🥤 咕咚咕咚喝完，体力恢复了'); renderEquipBar(); return; }
if (talkingTo){ if(equipped==='gift') openGiftBag(); else feedSausage(); return; }
feedCat();
}
addEventListener('pointerdown',e=>{
if (!started||talkingTo||equipped!=='gun'||!hasGun()) return;
if (document.pointerLockElement!==renderer.domElement) return; // 第一下是锁鼠标,不开枪
shootGun();
});
// 背包面板按钮
const btnBag=document.createElement('button');
btnBag.textContent=dynT('🎒 背包');
btnBag.style.cssText='position:fixed;left:12px;top:104px;touch-action:none;z-index:19;background:rgba(24,16,42,.78);border:1px solid rgba(255,190,90,.6);color:#ffe9c4;border-radius:999px;padding:7px 16px;font-size:14px;cursor:pointer;display:none';
document.body.appendChild(btnBag);
btnBag.addEventListener('pointerdown',e=>{ e.preventDefault(); e.stopPropagation();
sfxUiOpen(); unlockPointer();
const rows=EQUIP_DEFS.slice(1).map(([k,icon,name])=>({icon,name:name+' ×'+equipCount(k),
desc:k==='gun'?'装备后左键开枪 · 聊天可举枪吓人':k==='sausage'?'装备后 F 喂猫/喂她':k==='drink'?'装备后 F 喝,回体力':'聊天时点「送礼物」选一件当面送',
right:equipped===k?'手持中':'装备',onClick:()=>{ equipItem(k); closeGiftPanel(); }}));
for (const g of giftBag) rows.push({icon:g.icon||'🎁',name:g.item,desc:(g.shop||'')+(g.desc?' · '+g.desc:''),right:'',onClick:()=>{}});
giftCard('🎒 背包','礼物 / 手枪 / 香肠 / 饮料都在这,点装备切换手持（数字键 1-5 / Q 也行）',rows,'关上背包');
});
// 血量:人物100 动物50,不显示;受伤反应+倒地
function damageChar(id,dmg){
const o=charObjs[id]; if(!o||o.down) return;
o.hp=(o.hp===undefined?100:o.hp)-dmg;
sfxHurt();
o.startleT=0.5; setExpr(id,o.hp<=0?'cry':'sur'); showCrashBubble(o,o.hp<=0?'💀':'💥',2200); o.exprResetT=3;
if (o.hp<=0){ o.down=true; o.downT=60; o.downFallT=0; sfxDown(); if(mobActive&&mobAttackersAlive()<=0) stopMobNoAttackers();
const ch=CHARACTERS.find(c=>c.id===id);
toast('💀 '+ch.name+'倒下了…');
pushLog('旁白','💀 '+ch.name+'受伤倒地，起不来了');
if (talkingTo===id) closeDialog();
}
}
function damageAnimal(c,dmg){
if(!c||c.down) return;
c.hp=(c.hp===undefined?50:c.hp)-dmg;
playSfx(c.sound,0.9,1.35); sfxHurt();
c.fleeT=3; c.heartT=0;
if (c.hp<=0){ c.down=true; c.downT=45; c.downFallT=0; c.state='down'; sfxDown(); if(mobActive&&mobAttackersAlive()<=0) stopMobNoAttackers();
toast('💀 '+c.name+'倒下了…');
pushLog('旁白','💀 '+c.name+'受伤倒地');
} else toast('💥 '+c.name+'受伤了，吓得逃开！');
}
function gunCockSfx(){ synthNoise(0.05,0.25,3200,'highpass',0.8); synthNoise(0.06,0.3,1800,'bandpass',2,0.09); }
function gunShotSfx(){ // 分层:击发脆响+枪口爆轰+低频胸腔感+街道回声+弹壳落地
synthNoise(0.045,0.55,5200,'highpass',0.7);
synthNoise(0.16,1.0,1600,'bandpass',0.45);
synthNoise(0.34,0.85,420,'lowpass',0.5,0.01);
synthTone(72,0.22,0.5,'sine',0,44);
synthNoise(0.45,0.16,700,'bandpass',0.6,0.14,-0.35);
synthNoise(0.4,0.10,520,'bandpass',0.6,0.30,0.4);
sfxShell();
}
function scareWithGun(id){
if (!hasGun()||busy) return;
const ch=CHARACTERS.find(c=>c.id===id); if(!ch) return;
equipped='gun'; renderEquipBar(); gunRaiseT=1.8; gunCockSfx();
setExpr(id,'sur'); const o=charObjs[id];
if(o) showCrashBubble(o,'😱',2600);
addAff(id,-3);
recordCrash(ch.name,'gun',-3,15,id); // 罪恶+15,进对话上下文
toast('🔫 你举枪对着'+ch.name+'，她吓得脸都白了！罪恶+15');
if (talkingTo===id&&!mobActive)
askAI(id,'（玩家突然掏出一把手枪，枪口正对着你。你吓坏了，声音发抖，害怕又不敢乱动，自然地反应）');
}
function shootGun(targetId){
if (!hasGun()||gunCdT>0||deathSeqT>=0) return;
gunCdT=0.30; gunSpread=Math.min(1,gunSpread+0.75); gunFovT=1;
equipped='gun'; renderEquipBar(); gunRaiseT=1.2; gunRecoilT=1; gunShotSfx();
muzzleFlash.material.opacity=0.95; muzzleFlash.material.rotation=Math.random()*6.28;
const _fs=0.42+Math.random()*0.22; muzzleFlash.scale.set(_fs,_fs,1); muzzleLight.intensity=26;
player.pitch=Math.min(0.9,player.pitch+0.020); player.yaw+=(Math.random()-0.5)*0.007; // 镜头上跳
crashShakeT=Math.max(crashShakeT,0.22);
// 判定命中:对话中打当前人;街上打准星方向最近的人/动物(14m内)
let hitChar=null,hitAnimal=null;
if (targetId) hitChar=targetId;
else if (talkingTo) hitChar=talkingTo;
else {
const fx=-Math.sin(player.yaw),fz=-Math.cos(player.yaw);
let best=0.86; // cos夹角
for (const ch of CHARACTERS){ const o=charObjs[ch.id]; if(o&&o.down) continue;
const dx=ch.pos[0]-player.pos.x,dz=ch.pos[1]-player.pos.z,d=Math.hypot(dx,dz);
if(d<14&&d>0.1){ const dot=(dx*fx+dz*fz)/d; if(dot>best){best=dot;hitChar=ch.id;hitAnimal=null;} } }
for (const c of cats){ if(!c.ready||c.down) continue;
const dx=c.pos[0]-player.pos.x,dz=c.pos[1]-player.pos.z,d=Math.hypot(dx,dz);
if(d<14&&d>0.1){ const dot=(dx*fx+dz*fz)/d; if(dot>best){best=dot;hitAnimal=c;hitChar=null;} } }
}
const _fwd=new THREE.Vector3(-Math.sin(player.yaw)*Math.cos(player.pitch),Math.sin(player.pitch),-Math.cos(player.yaw)*Math.cos(player.pitch));
if (hitChar){
const ch=CHARACTERS.find(c=>c.id===hitChar);
fireTracer(new THREE.Vector3(ch.pos[0],1.05,ch.pos[1]));
ch.pos[0]+= _fwd.x*0.22; ch.pos[1]+= _fwd.z*0.22; // 击退
addAff(hitChar,-10);
damageChar(hitChar,25); showHitMarker(!!(charObjs[hitChar]&&charObjs[hitChar].down)); // 手枪25伤害+命中标记
recordCrash(ch.name,'shot',-10,35,hitChar); // 罪恶大涨,满了围殴
toast('💥 你开枪打中了'+ch.name+'！罪恶+35');
for (const c2 of CHARACTERS) if(c2.id!==hitChar&&charObjs[c2.id]&&!charObjs[c2.id].down){
setExpr(c2.id,'sur'); showCrashBubble(charObjs[c2.id],'😱',2400); }
if (talkingTo===hitChar&&!mobActive&&!(charObjs[hitChar]&&charObjs[hitChar].down))
askAI(hitChar,'（玩家刚刚开枪打中了你，你受伤了，又疼又怕，声音发抖，自然地反应）');
} else if (hitAnimal){
fireTracer(new THREE.Vector3(hitAnimal.pos[0],0.35,hitAnimal.pos[1]));
hitAnimal.pos[0]+=_fwd.x*0.3; hitAnimal.pos[1]+=_fwd.z*0.3;
hitAnimal.aff=Math.max(0,hitAnimal.aff-5); localStorage.setItem(hitAnimal.affKey,hitAnimal.aff);
damageAnimal(hitAnimal,25); showHitMarker(!!hitAnimal.down);
recordCrash(hitAnimal.name,'shot',-5,25,null,hitAnimal);
toast('💥 你开枪打中了'+hitAnimal.name+'！罪恶+25');
renderAff();
} else { fireTracer(camera.position.clone().add(_fwd.multiplyScalar(16))); sfxRicochet();
toast('💥 砰！子弹打空了，街上的人都吓了一跳'); }
}
function updateEquip(dt,t){
btnBag.style.display=started?'block':'none'; if(playerHpEl.style.display===(started?'none':'block')||!started) renderPlayerHp();
if (equipBar.style.display==='none'&&started) renderEquipBar();
vmGun.visible=equipped==='gun'&&hasGun();
vmSausage.visible=equipped==='sausage'&&bagItems.sausage>0;
vmDrink.visible=equipped==='drink'&&bagItems.drink>0;
vmGift.visible=equipped==='gift'&&equipCount('gift')>0;
vmGroup.visible=started&&(vmGun.visible||vmSausage.visible||vmDrink.visible||vmGift.visible);
// 准心:装备手枪就显示;开枪按钮跟触控UI走(电脑开摇杆也出)
const gunOut=started&&equipped==='gun'&&hasGun();
const chDisp=gunOut&&!talkingTo?'block':'none';
if (gunCrosshair.style.display!==chDisp) gunCrosshair.style.display=chDisp;
const fireDisp=gunOut&&touchUiOn()&&!talkingTo?'block':'none';
if (btnFire.style.display!==fireDisp){ btnFire.style.display=fireDisp;
btnFire.innerHTML='🔫<br>'+dynT('开枪'); }
if (gunRaiseT>0) gunRaiseT-=dt;
if (gunCdT>0) gunCdT-=dt;
if (gunRecoilT>0) gunRecoilT=Math.max(0,gunRecoilT-dt*4.6); // 后坐回正更慢,有重量
gunSpread=Math.max(0,gunSpread-dt*2.6);
if (gunFovT>0) gunFovT=Math.max(0,gunFovT-dt*5);
if (hitMarkerT>0){ hitMarkerT-=dt; hitMarker.style.transform=`translate(-50%,-50%) scale(${1.4-hitMarkerT*1.8})`;
if(hitMarkerT<=0) hitMarker.style.display='none'; }
if (tracerT>0){ tracerT-=dt; tracerMat.opacity=Math.max(0,tracerT/0.07)*0.9; }
if (muzzleLight.intensity>0) muzzleLight.intensity=Math.max(0,muzzleLight.intensity-dt*260);
const moveSpread=(typeof actualSpeed!=='undefined'?Math.min(0.5,actualSpeed*0.05):0);
gunCrosshair.style.setProperty('--gap',(6+gunSpread*17+moveSpread*12).toFixed(1)+'px'); // 准心随移动/连射扩散
const raise=gunRaiseT>0?1:0;
const rec=gunRecoilT*gunRecoilT; // 快出慢回
vmGroup.position.y+=(((raise?-0.14:-0.26)+Math.sin(t*1.7)*0.004+rec*0.035)-vmGroup.position.y)*Math.min(1,dt*14);
vmGroup.position.z=-0.5+rec*0.11;
vmGroup.rotation.x=rec*0.58+(raise?0:0.12);
vmGroup.rotation.z=rec*0.06;
if (muzzleFlash.material.opacity>0) muzzleFlash.material.opacity=Math.max(0,muzzleFlash.material.opacity-dt*14);
if (gunPickup.visible){
const d=Math.hypot(player.pos.x-8.25,player.pos.z+17.35);
gunGlint.material.opacity=d<4?(0.25+0.2*Math.sin(t*4)):0;
}
// 动物倒地/爬起
for (const c of cats){
if (c.down){ c.downT-=dt; c.downFallT=Math.min(1,(c.downFallT||0)+dt*1.8);
const fk=c.downFallT, fe=fk<0.72?(fk/0.72)*(fk/0.72):1+Math.sin((fk-0.72)/0.28*Math.PI)*0.05;
if(c.group) c.group.rotation.z=1.5*fe;
if(c.downT<=0){ c.down=false; c.hp=25; c.state='idle'; c.downFallT=0;
if(c.group)c.group.rotation.z=0; if(typeof sfxGetUp==='function')sfxGetUp(); toast('💫 '+c.name+'摇摇晃晃爬起来了…'); } }
}
}
vmGun.visible=vmSausage.visible=vmDrink.visible=vmGift.visible=false; vmGroup.visible=false; // 初始全藏,updateEquip 按装备显示,防四件叠一起闪现
renderEquipBar();

function nearestInteract(){
if (!started||talkingTo) return null;
if (riding) return {kind:'bikeOff',d:0,label:'E 下车🚲 · B 按铃铛🔔'};
if (sitting) return {kind:'sit',x:sitting.x,z:sitting.z,d:0,label:'E 站起来'}; // 坐下后起身优先,不被旁人抢键
const cands=[];
const dBike=Math.hypot(player.pos.x-bike.pos[0],player.pos.z-bike.pos[1]);
if (bike.ready&&dBike<2.4) cands.push({kind:'bike',d:dBike*0.7,label:'E 骑自行车🚲'});
const near=nearestChar(3.4);
if (near){ const ch=CHARACTERS.find(c=>c.id===near);
const inChat=npcChat&&(npcChat.a===near||npcChat.b===near);
cands.push({kind:'char',id:near,d:Math.hypot(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]),
label:inChat?`E 加入${CHARACTERS.find(c=>c.id===npcChat.a).name}和${CHARACTERS.find(c=>c.id===npcChat.b).name}的群聊💬`:`E 和${ch.name}说话`}); }
for (const c of cats){ if(!canInteractCat(c)) continue;
  const dCat=Math.hypot(player.pos.x-c.pos[0],player.pos.z-c.pos[1]);
  if (dCat<2.4) cands.push({kind:'cat',cat:c,d:dCat*0.8,label:`E 摸${c.name} · F 喂香肠🌭`}); }
if (gunPickup&&gunPickup.visible){ const dGun=Math.hypot(player.pos.x-8.25,player.pos.z+17.35);
if (dGun<1.7) cands.push({kind:'gun',d:dGun*0.5,label:'E 拾取地上的东西🔫'}); }
const dVend=Math.hypot(player.pos.x-7.85,player.pos.z+16);
if (dVend<2.4) cands.push({kind:'vending',d:dVend,label:'E 售货机买饮料🥤'});
for (const [x,z] of STOOL_SPOTS){ const d=Math.hypot(player.pos.x-x,player.pos.z-z);
if (d<1.5) cands.push({kind:'sit',x,z,d:d+0.4,label:sitting?'E 站起来':'E 坐在豆浆凳子上'}); }
for (const [x,z,sx,sz] of BENCH_SPOTS){ const d=Math.hypot(player.pos.x-x,player.pos.z-z);
if (d<1.9) cands.push({kind:'sit',x:sx!==undefined?sx:x+0.25,z:sz!==undefined?sz:z,bench:true,d:d+0.4,label:sitting?'E 站起来':'E 坐在长椅上'}); }
const dStudy=Math.hypot(player.pos.x+7.85,player.pos.z+36); // 学习角在书店门口(-7.85,-36)
if (dStudy<2.2) cands.push({kind:'study',d:dStudy+0.3,label:'E 翻翻学习角的书📚'});
for (const g of treeGroups){ const d=Math.hypot(player.pos.x-g.userData.x,player.pos.z-g.userData.z);
if (d<Math.max(1.9,(g.userData.r||0)+1.3)) cands.push({kind:'tree',g,d:d+0.6,label:g.userData.kind==='sakura'?'E 摇一摇大樱花🌸':'E 摇一摇树🌳'}); }
for (const sp of shopSpots){ const d=Math.hypot(player.pos.x-sp.x,player.pos.z-sp.z);
if (d<2.3&&SHOP_ITEMS[sp.name]) cands.push({kind:'shop',sp,d:d+0.5,label:`E 进${sp.name}选礼物🎁`}); }
cands.sort((a,b)=>a.d-b.d); return cands[0]||null;
}
let lastTipLabel=null;
// 手机互动键(=E)/香肠键(=F,骑车时变铃铛=B):靠近可互动物时高亮+按钮字随目标变,点按触发
const btnInteract=document.getElementById('btnInteract'), btnFeedCat=document.getElementById('btnFeedCat');
const INTERACT_BTN_LABEL={char:'💬<br>说话',cat:'🐱<br>摸猫',vending:'🥤<br>买饮料',sit:'🪑<br>坐下',
tree:'🌳<br>摇树',shop:'🎁<br>进店',bike:'🚲<br>上车',bikeOff:'🚲<br>下车',study:'📚<br>翻书',gun:'🔫<br>拾取'};
let lastBtnState='';
function updateTouchBtns(it){
const feedReady=riding||(started&&!talkingTo&&!feedState&&bagItems.sausage>0&&!!nearestCat(2.6));
const state=(it?it.kind+(it.cat?it.cat.id:'')+(it.kind==='sit'&&sitting?'-stand':''):'none')+'|'+(riding?'bell':feedReady?'feed':'dim');
if (state===lastBtnState) return; lastBtnState=state; // 只在变化时写DOM
btnInteract.innerHTML=it?(it.kind==='cat'?`${it.cat.emoji}<br>${t('摸')}${it.cat.name}`:it.kind==='sit'&&sitting?'🧍<br>'+t('站起'):t(INTERACT_BTN_LABEL[it.kind]||'互动')):t('互动');
btnInteract.classList.toggle('ready',!!it);
btnFeedCat.innerHTML=riding?'🔔<br>'+t('铃铛'):'🌭<br>'+t('香肠');
btnFeedCat.classList.toggle('ready',feedReady);
}
function updateInteractTip(){
const it=nearestInteract();
let label=it?dynT(it.label):null;
if (label&&touchUiOn()) label=label.replace(/^E /,'').replace(' · F ',' · ').replace(' · B ',' · ');
if (label!==lastTipLabel){ lastTipLabel=label; // 只在变化时写DOM,免每帧布局
interactTip.style.display=label?'block':'none';
if (label) interactTip.textContent=label; }
updateTouchBtns(it);
window.__interact=it?it.kind:null;
}
function petCat(c){
c=c||nearestCat(2.6); if(!canInteractCat(c)) return;
c.state='pet'; c.t=2.6; catPlay(c,'cat_sajiao'); c.heartT=1.6;
c.aff++; if(c===cat)catAff=c.aff; localStorage.setItem(c.affKey,c.aff); renderAff();
playSfx(c.sound,0.9,1.12); setTimeout(()=>playSfx(c.sound,0.6,1.25),500); if(c.sound==='cat') sfxPurr();
recordBehavior('玩家摸了摸'+c.name+'（'+c.emoji+'）',[],'pet');
toast(`${c.emoji} 你摸了摸${c.name}，它蹭你的手心，好感 ${c.aff}`);
}
function feedCat(){
if (!started||talkingTo||feedState) return;
if (bagItems.sausage<=0){ toast('🌭 背包里没香肠了，去商店买一根吧'); return; }
const c=nearestCat(2.6);
if (!c){ toast('走近小动物再喂香肠吧'); return; }
bagItems.sausage--; saveBagItems(); renderEquipBar();
feedState={id:c.id,cat:c,t0:performance.now()}; c.state='feed'; c.t=3.2; catPlay(c,'cat_idle1'); c.heartT=1.6;
c.aff+=2; if(c===cat)catAff=c.aff; localStorage.setItem(c.affKey,c.aff); renderAff();
[700,1250,1800].forEach(ms=>setTimeout(()=>playSfx('chew',0.8,1.15+Math.random()*0.2),ms));
recordBehavior('玩家喂'+c.name+'吃香肠',[],'feedcat');
toast(`🌭 ${c.name}叼走香肠吃得香喷喷，好感 ${c.aff}`);
}
function doInteract(){
const it=nearestInteract(); if(!it) return;
if (it.kind==='char'){ if(npcChat&&(npcChat.a===it.id||npcChat.b===it.id)) openDialog(it.id,[npcChat.a,npcChat.b]); else openDialog(it.id);}
else if (it.kind==='gun') pickupGun();
else if (it.kind==='cat') petCat(it.cat);
else if (it.kind==='vending'){ sfxCoin(); playSfx('vending',1); canT=1.6; drinkCan.visible=true;
drinkCan.position.set(7.0,0.85,-16); setTimeout(()=>playSfx('land',0.7,0.8),500);
bagItems.drink++; saveBagItems(); renderEquipBar();
recordBehavior('玩家在售货机买了饮料',[],'vending'); toast('🥤 售货机哐当一声，饮料收进背包（共'+bagItems.drink+'罐），装备后按 F 喝'); }
else if (it.kind==='sit'){ if (sitting){ sitting=null; sfxStand(); toast('你站了起来'); }
else { sitting={x:it.x,z:it.z}; player.pos.x=it.x; player.pos.z=it.z;
recordBehavior('玩家在'+(it.bench?'长椅':'豆浆铺凳子')+'上坐下歇着',[],'sit'); toast(it.bench?'🪑 你在长椅上坐下，看樱花慢慢落':'🪑 你在豆浆铺门口坐下，歇一会儿'); sfxSit(); } }
else if (it.kind==='study'){ sfxPage(); setTimeout(sfxPage,420);
recordBehavior('玩家在学习角翻书',[],'study'); toast('📚 学习角摆着漫画和习题集，你随手翻了几页'); }
else if (it.kind==='tree'){ it.g.userData.shake=1.2; sfxRustle(it.g.userData.kind==='sakura'?0.20:0.15);
const a=sakuraPts.geometry.attributes.position; // 摇落一蓬:绿树落绿叶,广场大樱花落樱花
const isSakura=it.g.userData.kind==='sakura';
sakuraPts.material.color.setHex(isSakura?0xff9ec4:0x7ab35c);
sakuraBurstUntil=performance.now()+6000;
const tr=it.g.userData.r||0.35;
// 全部粒子从被摇那棵的树冠生成(绿树冠半径约2.1/顶4.4m,大樱花冠半径5.4/顶9.7m),不在空中凭空冒
const bc=isSakura?{x:it.g.userData.x,z:it.g.userData.z,r:5.4,top:9.7,drop:3.1}
:{x:it.g.userData.x,z:it.g.userData.z,r:1.9,top:4.3,drop:1.5};
window.__burstCrown=bc;
for(let i=0;i<a.count;i++){ const ang=Math.random()*Math.PI*2, rr=Math.sqrt(Math.random())*bc.r;
a.setXYZ(i,bc.x+Math.cos(ang)*rr,bc.top-Math.pow(rr/bc.r,2)*bc.drop+Math.random()*0.4,bc.z+Math.sin(ang)*rr); }
a.needsUpdate=true; toast(isSakura?'🌸 哗啦啦，樱花落了你一头':'🌳 哗啦啦，绿叶落了你一头'); }
else if (it.kind==='bike'){ recordBehavior('玩家骑上了自行车',[],'bike'); riding=true; sitting=null; crouchToggle=false; sfxBikeOn(); ringBell();
toast(touchUiOn()?'🚲 骑上自行车！移动加速，点铃铛键按铃，点互动键下车':'🚲 骑上自行车！移动加速，B 按铃铛，E 下车'); }
else if (it.kind==='bikeOff'){ riding=false;
bike.pos=[player.pos.x+Math.cos(player.yaw)*0.9,player.pos.z-Math.sin(player.yaw)*0.9];
bike.group.position.set(bike.pos[0],groundY(bike.pos[0],bike.pos[1]),bike.pos[1]);
bike.group.rotation.y=player.yaw-Math.PI/2; // 车头朝移动方向(模型车头在本地-X,旧+PI/2是倒着骑)
sfxBikeOff(); toast('🚲 下车了，自行车停在这儿'); }
else if (it.kind==='shop'){ recordBehavior('玩家进了'+it.sp.name+'选礼物',[],'shop'); openShop(it.sp.name); } // 进店选礼物列表→选人送,好感按喜好
updateInteractTip(); // 立刻刷新提示/手机按钮字(上车变下车/铃铛),不等下一帧
}
function updateInteractAnims(dt){
for (const g of treeGroups) if (g.userData.shake>0){ g.userData.shake-=dt;
g.rotation.z=Math.sin(g.userData.shake*22)*0.03*Math.max(0,g.userData.shake); }
else g.rotation.z=0;
if (canT>0){ canT-=dt; // 饮料罐掉出弹跳
const k=1.6-canT; drinkCan.position.y=k<0.5? 0.85-k*1.3 : 0.2+Math.abs(Math.sin((k-0.5)*9))*0.12*Math.max(0,1.1-k);
drinkCan.rotation.z=k*4; if(canT<=0) drinkCan.visible=false; }
// 喂猫香肠动画(角色版在人物循环里)
if (feedState&&feedState.cat){
const fc=feedState.cat;
const ft=(performance.now()-feedState.t0)/1000;
if (ft>3.4){ feedState=null; sausage.visible=false; }
else{ sausage.visible=true;
const mouth=new THREE.Vector3(fc.pos[0]+Math.sin(fc.yaw)*0.22,0.32,fc.pos[1]+Math.cos(fc.yaw)*0.22);
const hand=camera.position.clone(); hand.y-=0.28;
const k=ft<0.7?ft/0.7:ft>2.7?Math.max(0,1-(ft-2.7)/0.7):1, ease=k*k*(3-2*k);
sausage.position.lerpVectors(hand,mouth,ease);
if (ft>=0.7&&ft<=2.7) sausage.position.y+=Math.abs(Math.sin(ft*9))*0.01;
sausage.lookAt(mouth.x+Math.sin(fc.yaw),mouth.y,mouth.z+Math.cos(fc.yaw)); sausage.rotateX(Math.PI/2); }
}
}

let bobT=0, smoothGy=null, moveVX=0, moveVZ=0, actualSpeed=0, bobAmp=0, prevRiding=false; // GPT手感:加减速/FOV/bob // smoothGy=平滑后的脚下地面高(镜头用)
function updatePlayer(dt){
if (!started) return;
if (deathSeqT>=0){ // 死亡演出:镜头倒地侧倾+渐黑+心跳,全场已冻结,2.9秒后结算
deathSeqT+=dt; const k=Math.min(1,deathSeqT/2.3), e=k*k*(3-2*k);
camera.rotation.order='YXZ';
camera.position.set(deathCam.x,deathCam.eye+(0.34-deathCam.eye)*e,deathCam.z);
camera.rotation.y=deathCam.yaw+e*0.25; camera.rotation.x=deathCam.pitch-e*0.55; camera.rotation.z=e*0.85;
const fade=document.getElementById('deathFade'); if(fade) fade.style.opacity=String(Math.min(1,Math.max(0,(deathSeqT-0.55)/2.1)));
const stage=deathSeqT>1.9?2:deathSeqT>1.0?1:0;
if(stage>deathBeatStage){ deathBeatStage=stage; sfxHeartbeat(); }
if(deathSeqT>=2.9) doDeathReset();
return; }
let f=0,s=0;
if (keys.KeyW||keys.ArrowUp) f+=1;
if (keys.KeyS||keys.ArrowDown) f-=1;
if (keys.KeyA||keys.ArrowLeft) s-=1;
if (keys.KeyD||keys.ArrowRight) s+=1;
f += -joyVec.y; s += joyVec.x;
const len=Math.hypot(f,s); if(len>1){f/=len;s/=len;}
const moving = Math.abs(f)+Math.abs(s)>0.05;
// 对话取景动画(拉远平视):玩家自己走动就取消,不抢控制
if (typeof dlgFrameAnim!=='undefined' && dlgFrameAnim){
if (moving || !talkingTo) dlgFrameAnim=null;
else{
const k=Math.min(1,(performance.now()-dlgFrameAnim.t0)/dlgFrameAnim.dur);
const e=1-Math.pow(1-k,3);
player.pos.x=dlgFrameAnim.fromX+(dlgFrameAnim.toX-dlgFrameAnim.fromX)*e;
player.pos.z=dlgFrameAnim.fromZ+(dlgFrameAnim.toZ-dlgFrameAnim.fromZ)*e;
player.yaw=dlgFrameAnim.fromYaw+(dlgFrameAnim.toYaw-dlgFrameAnim.fromYaw)*e;
player.pitch=dlgFrameAnim.fromPitch+(dlgFrameAnim.toPitch-dlgFrameAnim.fromPitch)*e;
if (k>=1) dlgFrameAnim=null;
}
}
// 蹲下(潜行)：C 切换为主推 / Ctrl 按住兼容(Ctrl+W拦不住,说明里已提示) / 手机按钮切换
const crouching = crouchToggle || keys.ControlLeft || keys.ControlRight;
crouchAmt += ((crouching?1:0)-crouchAmt)*Math.min(1,dt*10);
// 奔跑与体力
const wantRun = !riding && (keys.ShiftLeft||keys.ShiftRight||touchRun) && moving && !crouching && grounded;
let running=false;
if (wantRun && !exhausted && stamina>0){
running=true; stamina=Math.max(0,stamina-22*dt); lastRunAt=performance.now();
if (stamina<=0){ exhausted=true; sfxPant(); toast('没体力了，喘口气…'); }
} else if (performance.now()-lastRunAt>800){
stamina=Math.min(100,stamina+14*dt);
if (exhausted && stamina>25) exhausted=false;
}
const stamEl=document.getElementById('stamina');
const _stamUI=Math.round(stamina*10);
if(_stamUI!==window.__lastStamUI){ window.__lastStamUI=_stamUI;
 const _sb=document.getElementById('staminaBar'); _sb.style.width='100%'; _sb.style.transformOrigin='left center';
 _sb.style.transform=`scaleX(${_stamUI/1000})`; }
stamEl.classList.toggle('tired',exhausted);
stamEl.style.opacity=(stamina>=99.95&&!running)?0.28:1;
let speed=riding?10.2:(crouching?1.7:(running?7.2:3.6)); // GPT手感:骑车10.2拉开与跑步差距
const crashed=crashSlowT>0;
if(crashed){ crashSlowT-=dt; speed*=0.35; }
if(riding!==prevRiding){ moveVX=moveVZ=0; prevRiding=riding; }
const sin=Math.sin(player.yaw), cos=Math.cos(player.yaw);
const tvx=(-sin*f + cos*s)*speed, tvz=(-cos*f - sin*s)*speed;
const reversing=moveVX*tvx+moveVZ*tvz<0;
const resp=crashed?32:riding?(reversing?12:moving?4.8:8.5):(reversing?28:moving?16:24);
const _mk=1-Math.exp(-resp*dt);
moveVX+=(tvx-moveVX)*_mk; moveVZ+=(tvz-moveVZ)*_mk;
if(!moving&&Math.hypot(moveVX,moveVZ)<0.035) moveVX=moveVZ=0;
if((sitting||talkingTo)&&!moving) moveVX=moveVZ=0;
const vx=moveVX, vz=moveVZ, moveStartX=player.pos.x, moveStartZ=player.pos.z;
const moveSteps=Math.max(1,Math.ceil(Math.hypot(vx,vz)*dt/0.16)); // 高速/低帧率分子步,防穿墙漏撞
const subDt=dt/moveSteps;
for(let moveStep=0;moveStep<moveSteps;moveStep++){
  player.pos.x += vx*subDt; player.pos.z += vz*subDt;
  // 边界与碰撞
  player.pos.z = THREE.MathUtils.clamp(player.pos.z,-44,64);
  // 建筑碰撞只贴门面(x=±8.28):玩家能走到7.95贴店门口,整条人行道可走(旧钳7.6,贴店一侧0.68m走不到像被红圈挡住)
  const maxX = player.pos.z>48?11.5:7.95; // 进广场后横向放宽
  player.pos.x = THREE.MathUtils.clamp(player.pos.x,-maxX,maxX);
  // 碰撞1:1贴合模型包围盒(建筑门面/道具/树干/灯杆):玩家半径0.32,沿最小穿透轴推出,不多挡不少挡
  if (!sitting) for (const c of COLLIDERS){
  const r=0.32;
  if (player.pos.x>c.minX-r&&player.pos.x<c.maxX+r&&player.pos.z>c.minZ-r&&player.pos.z<c.maxZ+r){
  const pushL=player.pos.x-(c.minX-r), pushR=(c.maxX+r)-player.pos.x;
  const pushB=player.pos.z-(c.minZ-r), pushF=(c.maxZ+r)-player.pos.z;
  const m=Math.min(pushL,pushR,pushB,pushF);
  if (m===pushL) player.pos.x=c.minX-r; else if (m===pushR) player.pos.x=c.maxX+r;
  else if (m===pushB) player.pos.z=c.minZ-r; else player.pos.z=c.maxZ+r;
  } }
  if (player.pos.z>44){ // 广场圆形边界+大樱花花坛碰撞
  const pdx=player.pos.x-0, pdz=player.pos.z-54, pd=Math.hypot(pdx,pdz);
  if (pd>12.2){ player.pos.x=pdx/pd*12.2; player.pos.z=54+pdz/pd*12.2; }
  if (pd<3.15&&pd>0.001){ player.pos.x=pdx/pd*3.15; player.pos.z=54+pdz/pd*3.15; }
  }
  bikeCrashCheck(vx,vz);
}
actualSpeed=Math.min(Math.hypot(vx,vz),Math.hypot(player.pos.x-moveStartX,player.pos.z-moveStartZ)/Math.max(dt,0.001));
for (const ch of CHARACTERS){
if(charObjs[ch.id]&&charObjs[ch.id].crash) continue; // 正飞着,别把玩家弹开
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
const gyTarget=groundY(player.pos.x,player.pos.z);
if (smoothGy===null||Math.abs(gyTarget-smoothGy)>0.6) smoothGy=gyTarget; // 传送/对话取景大跳直接到位
else smoothGy+=(gyTarget-smoothGy)*Math.min(1,dt*7); // 上下路缘/石阶镜头平滑,不抽搐
const gy=smoothGy;
if (sitting && moving){ sitting=null; toast('你站了起来'); }
const eyeY=sitting? 0.14+0.98 : gy + (EYE_H-0.57*crouchAmt) + jumpY + (riding?0.28:0);
const bobPrev=bobT;
const locomoting=grounded&&actualSpeed>0.18&&!sitting;
bobT += dt*(locomoting?actualSpeed*(riding?1.25:1.7):0);
if (!riding&&locomoting&&started&&Math.floor(bobPrev/Math.PI)!==Math.floor(bobT/Math.PI))
playStep(running,crouching);
if (riding&&locomoting&&started&&Math.floor(bobPrev/(Math.PI/2))!==Math.floor(bobT/(Math.PI/2))){
synthNoise(0.05,0.045,5200,'highpass',0.8); // 链条咔哒
if(prefs.weather==='rain') synthNoise(0.18,0.05,2800,'highpass',0.7); } // 雨天轮胎水声
const targetAmp=locomoting?(riding?0.004:crouching?0.007:running?0.025:0.016):0;
bobAmp+=(targetAmp-bobAmp)*(1-Math.exp(-15*dt));
const bob=Math.sin(bobT)*bobAmp;
const motionT=THREE.MathUtils.smoothstep(actualSpeed,3.6,riding?10.2:7.2);
const targetFov=(talkingTo?66:66+motionT*(riding?7:4))+(typeof gunFovT!=='undefined'?gunFovT*2.2:0);
if(Math.abs(camera.fov-targetFov)>0.01){ camera.fov+=(targetFov-camera.fov)*(1-Math.exp(-8*dt)); camera.updateProjectionMatrix(); }
// 固定第一人称：相机就在玩家眼睛位置，蹲下 eyeY 已降低
camera.rotation.order='YXZ';
camera.position.set(player.pos.x, eyeY+bob, player.pos.z);
camera.rotation.y=player.yaw; camera.rotation.x=player.pitch; camera.rotation.z=0;
if(crashShakeT>0){ crashShakeT-=dt; const sh=Math.max(0,crashShakeT)*0.09;
camera.rotation.x+=(Math.random()-0.5)*sh; camera.rotation.z=(Math.random()-0.5)*sh*0.8; }
// 聊着聊着走远了，自动结束对话
if (talkingTo){
const ch=CHARACTERS.find(c=>c.id===talkingTo);
if (Math.hypot(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1])>5.2){
const wasGroup=groupChat; closeDialog();
toast(wasGroup?'你走开了,她们继续聊她们的…':`你走开了，${ch.name}目送你离开…`);
recordBehavior('玩家聊到一半走开了'+(wasGroup?'(群聊)':''),wasGroup||[ch.id],'leave');
}
}
}

/* ================= 好感度面板 ================= */
// 展开/收起:默认收起成小条不挡视野,点标题或按 H 切换,记住上次状态
let affOpen=lsRaw('xyl3d_affOpen')==='1';
function applyAffOpen(){
const p=document.getElementById('affPanel'); if(!p) return;
p.classList.toggle('collapsed',!affOpen);
const a=document.getElementById('affArrow'); if(a) a.textContent=affOpen?'▾':'▸';
}
function toggleAff(){ affOpen=!affOpen; lsSet('xyl3d_affOpen',affOpen?'1':'0'); applyAffOpen(); if(affOpen)sfxUiOpen(); else sfxUiClose(); }
document.getElementById('affToggle')?.addEventListener('click',toggleAff);
applyAffOpen();
function renderAff(changedId, delta){
const rows=document.getElementById('affRows');
rows.innerHTML='';
const secH=txt=>{ const d=document.createElement('div'); d.className='affSec'; d.textContent=dynT(txt); rows.appendChild(d); };
secH('人物');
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
// 罪恶值与好感拆开:单独左上角边角小条,不进好感面板
const gp=document.getElementById('guiltPanel');
if (gp) gp.innerHTML=`<span>😡 ${dynT('罪恶值')}</span><span class="bar"><i style="width:${Math.round(guilt)}%"></i></span><span class="val">${Math.round(guilt)}</span>`;
const div=document.createElement('div'); div.className='affDiv'; rows.appendChild(div);
secH('动物');
for (const c of cats){
const crow=document.createElement('div'); crow.className='affRow';
crow.innerHTML=`<span class="dot" style="background:${c.color}"></span><span class="who">${c.name}</span><span>${c.emoji}</span><span class="bar"><i style="width:${Math.min(100,c.aff*4)}%"></i></span><span class="val">${c.aff}</span>`;
rows.appendChild(crow); }
}
function addAff(id, delta){
delta = Math.round(THREE.MathUtils.clamp(delta||0,-5,8));
if (!delta) return;
aff[id]=THREE.MathUtils.clamp(aff[id]+delta,0,100);
lsSet('xyl3d_aff',JSON.stringify(aff));
renderAff(id,delta);
}
renderAff();

/* ================= AI 语音（只用 AI 语音，不用浏览器合成） ================= */
const VOICE_STYLE={
znyx:{rate:0.96,pitch:0.98,openai:'nova',instruction:'清冷慵懒的少女声，带一点困意和鼻音，语速偏慢但有起伏，嘴上疏离、亲近时句尾放软，像 galgame 配音演员在演，不要平读'},
cyjg:{rate:1.06,pitch:1.04,openai:'shimmer',instruction:'元气傲娇的少女声，清亮有劲，语速稍快，嘴硬不服气，害羞时声音明显小下去，像 galgame 配音演员在演，不要平读'},
ljy:{rate:1.1,pitch:1.07,openai:'alloy',instruction:'活泼八卦的少女声，音调偏高、语速快、嗓门亮，笑声爽朗，惊讶和兴奋时语调明显上扬，像 galgame 配音演员在演，不要平读'},
ctrx:{rate:1.06,pitch:1.14,openai:'shimmer',instruction:'稚气软糯的小女孩声，声音细小、咬字圆润，认真时一本正经、尾音微微上扬，像 galgame 配音演员在演，不要平读'},
zjm:{rate:0.95,pitch:1.02,openai:'nova',instruction:'轻柔空灵的少女声，语速偏慢，吐字清晰，语气清冷温柔，句尾轻收、留一点呼吸感，像 galgame 配音演员在演，不要平读'},
};
/* 每句表情 -> 情感演绎参数：之前只有每人一套固定 rate/pitch/instruction，
   表情再怎么变声音都不变，这就是「没情感」的主因。现在 instruction 带本句情感，
   语速/音调/音量随表情走，MiniMax 直接传 emotion 枚举。 */
const EMO_VOICE={
nrm:{rate:1,pitch:1,vol:52,minimax:'calm',instruction:'自然聊天，有呼吸感和轻微语调起伏，句尾不要平直落下'},
hap:{rate:1.08,pitch:1.06,vol:64,minimax:'happy',instruction:'明显开心兴奋，带笑意，语调上扬，节奏轻快，尾音明亮'},
shy:{rate:0.9,pitch:1.04,vol:38,minimax:'calm',instruction:'害羞，声音放轻放软，略带犹豫和停顿，句尾收小，像不好意思说出口'},
sur:{rate:1.1,pitch:1.12,vol:62,minimax:'surprised',instruction:'惊讶，起音短促上扬，有倒吸一口气的感觉，语速稍快'},
ann:{rate:1.06,pitch:0.96,vol:68,minimax:'angry',instruction:'生气但克制，咬字加重，语气冲，停顿短促，不要大喊大叫'},
irr:{rate:1.08,pitch:0.94,vol:58,minimax:'disgusted',instruction:'烦躁不耐烦，带叹气感，语速偏快，尾音下沉，像被惹毛了'},
dis:{rate:0.94,pitch:0.92,vol:52,minimax:'disgusted',instruction:'嫌弃，尾音拖长一点，语调下沉，带冷笑和不屑'},
cry:{rate:0.84,pitch:1.02,vol:40,minimax:'sad',instruction:'难过哽咽，声音发颤放慢，停顿多，句尾弱下去，像快哭了'},
};
/* 台词文本韵律加工：标点就是 TTS 的停顿/重音谱。括号里的动作提示以前直接删掉，
   笑/叹气/哽咽这类声音线索也跟着没了——现在转成发声词保留。
   再按表情补句末标点、拉长省略号，让合成有停顿和起伏，不再一句平读到底。 */
function prosodyText(raw, expr, lang){
let text=String(raw||'');
const cues=[];
text=text.replace(/[（(]([^）)]*)[）)]/g,(m,inner)=>{
if (/笑|ふふ|呵呵|嘻嘻/.test(inner)) cues.push('laugh');
else if (/叹|はぁ|唉/.test(inner)) cues.push('sigh');
else if (/哭|哽咽|抽泣|泣/.test(inner)) cues.push('sob');
else if (/咳/.test(inner)) cues.push('cough');
return '';
}).replace(/\s+/g,' ').trim();
if (!text) return '';
text=text.replace(/\.{3,}/g,'…').replace(/。{2,}/g,'…').replace(/([！？!?])\1{2,}/g,'$1$1');
const VOCAL={ja:{laugh:'ふふ…、',sigh:'はぁ…、',sob:'うぅ…、',cough:'こほん、'},
zh:{laugh:'呵呵…',sigh:'唉…',sob:'呜…',cough:'咳咳，'},
en:{laugh:'Hehe… ',sigh:'*sigh* ',sob:'*sniff* ',cough:''},
ko:{laugh:'후후… ',sigh:'하아… ',sob:'흑… ',cough:''}};
const voc=(VOCAL[lang]||VOCAL.zh)[cues[0]];
if (voc && !text.startsWith(voc.trim())) text=voc+text;
// 开头语气词后补停顿：えっ / あの / 嗯 / 诶 这种起音停一下才有戏
text=text.replace(/^(えっ|あっ|あの|うん|ねえ|嗯|诶|哎|啊|喂)(?=[^、，,…！？!?。\s])/,'$1、');
// 害羞/哭/嫌弃：省略号拉长、第一个逗号换成犹豫停顿
if (expr==='shy'||expr==='cry'||expr==='dis'){
text=text.replace(/…/g,'……').replace(/([、，])/, '…$1');
}
// 句末标点按表情补：兴奋/惊讶/生气没感叹号就补，害羞/哭句号换成拖尾
if (['hap','sur','ann'].includes(expr) && !/[！？!?…]$/.test(text))
text=text.replace(/[。．.]$/,'')+'！';
if ((expr==='shy'||expr==='cry') && /[。．.]$/.test(text))
text=text.replace(/[。．.]$/,'…');
return text;
}
/* 标点强度微调：感叹/疑问多、短句喊出来，参数再推一档；省略号多则放慢放轻 */
function emoParams(style, expr, text){
const emo=EMO_VOICE[expr]||EMO_VOICE.nrm;
const bang=(text.match(/[！!]/g)||[]).length, ques=(text.match(/[？?]/g)||[]).length;
const dots=(text.match(/…/g)||[]).length;
let rate=style.rate*emo.rate, pitch=style.pitch*emo.pitch, vol=emo.vol;
if (bang){ rate*=1+Math.min(bang,2)*0.03; pitch*=1+Math.min(bang,2)*0.02; vol+=Math.min(bang,2)*4; }
if (ques){ pitch*=1.03; }
if (dots>=2){ rate*=0.96; vol-=4; }
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
return {emo, rate:clamp(rate,0.6,1.6), pitch:clamp(pitch,0.7,1.45), vol:clamp(Math.round(vol),20,90)};
}
let voiceAudio=null, voiceToken=0, voiceWarned={}, activeVoiceBlobUrl=null;
function releaseVoiceAudio(){ const a=voiceAudio; voiceAudio=null;
if(a){ a.onended=null; a.onerror=null; try{a.pause(); a.removeAttribute('src'); a.load();}catch(e){} }
if(activeVoiceBlobUrl){ URL.revokeObjectURL(activeVoiceBlobUrl); activeVoiceBlobUrl=null; } }
function stopVoice(){ voiceToken++; releaseVoiceAudio(); }
let voiceFailToastSuppress=0; // 整轮gate重试期间先不报失败,最终成败以gate计数为准(重试成功还先弹失败toast就是误报)
function voiceFail(kind,msg){
console.warn('[voice]',kind,msg);
if (voiceFailToastSuppress>0) return;
if (!voiceWarned[kind]){ voiceWarned[kind]=true; toast('语音没播出来：'+msg); }
}
function fetchT(url,opts,ms=25000){ // 语音接口超时保护：卡住的请求会让整轮语音一直「生成中」
const c=new AbortController(); const tm=setTimeout(()=>c.abort(),ms);
return fetch(url,Object.assign({},opts,{signal:c.signal})).finally(()=>clearTimeout(tm));
}
async function fetchTtsUrl(line){
if(line) line._ttsSkip=false; // 本次是否"主动不出声"(缺译文/没音色等),与真生成失败分开计数
reloadPrefs();
if (!prefs.voiceOn || !line || line.who==='narrate') return null;
const ch=CHARACTERS.find(c=>c.id===line.who);
if (!ch) return null;
const style=VOICE_STYLE[ch.id]||{rate:1,pitch:1,openai:'nova',instruction:''};
// 显示/语音语言严格分离：不一致时只读 AI 附带的 tts 译文，且必须真的是语音语言。
// 缺译文或译文语言不对（旧语言残留/字段写反）就宁可这句不出声，也绝不拿外语腔硬读显示文本——那正是诡异音的来源。
const vLang=langOf(prefs.voiceLang), tLang=langOf(prefs.textLang);
let altText=line.tts||(vLang==='ja'?line.ja:''); // 旧 ja 字段只在语音语言=日语时才认，别的语言认了会把日语文本喂给英/韩合成
if (altText && !langMatches(altText,vLang)) altText='';
const useAlt=vLang!==tLang && altText;
if (vLang!==tLang && !altText){ if (!voiceWarned.nottstext){ voiceWarned.nottstext=true;
line._ttsSkip=true; toast('AI 这句没给合格的'+LANGS[vLang].name+'版语音文本，这句先不出声（不拿'+LANGS[tLang].name+'硬读），下一轮会自动要求它补'); }
return null; }
const rawText=String((useAlt?altText:line.text)||'').trim();
if (!rawText){ line._ttsSkip=true; return null; }
// 合成语言按文本实际文字系统走：AI 万一没切过来，提示参数也跟着文本走，不会错配出怪腔
const synthLang=detectLang(rawText)||vLang;
// 本句表情决定情感演绎：韵律加工后的文本 + 情感参数（语速/音调/音量/instruction）
const expr=EXPRS.includes(line.expr)?line.expr:'nrm';
const text=prosodyText(rawText,expr,synthLang);
if (!text){ line._ttsSkip=true; return null; }
const ep=emoParams(style,expr,text);
const instruction=style.instruction+'。本句情感：'+ep.emo.instruction
+'。像真人面对面说话一样演出来，有呼吸感、停顿和重音，不要平读、不要播音腔'
+(synthLang!=='zh'?'，用自然的'+LANGS[synthLang].name+'语调说':'');
const key=cleanApiKey(prefs.ttsKey)||cfg.key;
try{
let audioUrl=null;
if (prefs.ttsProvider==='openai'){
const base=(prefs.ttsBase&&prefs.ttsBase.includes('dashscope'))?cfg.base:(prefs.ttsBase||cfg.base);
const model=(prefs.ttsModel&&!prefs.ttsModel.startsWith('cosyvoice'))?prefs.ttsModel:'tts-1';
const voice=prefs.voices[ch.id]||style.openai;
window.__ttsLast={provider:'openai',url:base.replace(/\/+$/,'')+'/audio/speech',model,voice,text,expr,textLang:tLang,voiceLang:vLang,synthLang};
// speed 全模型通用；instructions 只有 gpt-4o 系列 TTS 认，老 tts-1 传了会报错，按模型名分流
const oaiBody={model,voice,input:text,speed:Math.round(ep.rate*100)/100};
if (/gpt-4o|instruct/i.test(model)) oaiBody.instructions=instruction;
const resp=await fetchT(window.__ttsLast.url,{method:'POST',
headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},
body:JSON.stringify(oaiBody)});
if (!resp.ok){ const t=await resp.text().catch(()=>'');
throw new Error('返回 '+resp.status+(resp.status===401?'（语音 Key 不对）':'')+(t?'：'+String(t).slice(0,140):'')); }
audioUrl=await resp.blob(); if(!audioUrl.size) throw new Error('语音接口返回了空音频');
} else {
const ttsModel=prefs.ttsModel||'cosyvoice-v3.5-flash';
const isMiniMax=/^MiniMax\//i.test(ttsModel);
const isQwen=/^qwen-audio/i.test(ttsModel);
let voice=prefs.voices[ch.id];
if (!voice && isMiniMax) voice='female-shaonv'; // MiniMax 系统音色兜底
if (!voice && isQwen) voice='longanhuan_v3.1'; // Qwen-Audio 系统预置音色兜底
if (!voice){ line._ttsSkip=true; voiceFail('novoice','还没填'+ch.name+'的音色 ID，去 AI 设置里填了她就能开口'); return null; }
if (!key){ line._ttsSkip=true; voiceFail('nokey','语音 Key 没填'); return null; }
if (isMiniMax && /^cosyvoice-/i.test(voice)){
line._ttsSkip=true; voiceFail('voicemismatch',ch.name+'填的是 CosyVoice 音色 ID，和 MiniMax 模型不通用，换 MiniMax 音色（如 female-shaonv）或把模型改回 CosyVoice'); return null; }
if (isQwen && /^cosyvoice-/i.test(voice)){
line._ttsSkip=true; voiceFail('voicemismatch',ch.name+'填的是 CosyVoice 复刻音色 ID，和 Qwen-Audio 模型不通用，换系统预置音色（如 longanhuan_v3.1）或把模型改回 CosyVoice'); return null; }
if (!isQwen && !isMiniMax && /_v3\.1$/i.test(voice)){
line._ttsSkip=true; voiceFail('voicemismatch',ch.name+'填的是 Qwen-Audio 预置音色（如 longanhuan_v3.1），和当前模型不通用，把语音模型改成 qwen-audio-3.1-tts-flash 或换回对应音色'); return null; }
const base=(prefs.ttsBase||'https://dashscope.aliyuncs.com').replace(/\/+$/,'')
.replace(/\/(compatible-mode\/v1|api\/v1)$/,''); // 用户从百炼 API Key 页复制的 Base 带 compatible-mode 后缀，语音接口要域名根
if (isMiniMax){
// 百炼第三方 MiniMax：走 multimodal-generation，voice_setting.voice_id，output_format=url
const url=base+'/api/v1/services/aigc/multimodal-generation/generation';
// MiniMax 2.8 支持 <#秒#> 停顿标记和 (laughs)/(sighs) 等语气词标签，把省略号停顿显式化
let mmText=text;
if (/speech-2\.8/i.test(ttsModel)){
mmText=mmText.replace(/……/g,'<#0.45#>').replace(/…/g,'<#0.3#>');
const tag={hap:'(chuckle) ',sur:'(gasps) ',irr:'(sighs) ',dis:'(snorts) ',cry:'(sniffs) '}[expr];
if (tag && /[！？!?]/.test(text) && !mmText.startsWith('(')) mmText=tag+mmText;
}
const body={model:ttsModel,input:{text:mmText,
voice_setting:{voice_id:voice,speed:Math.round(ep.rate*100)/100,vol:Math.round(ep.vol/50*100)/100,
pitch:Math.max(-12,Math.min(12,Math.round(12*Math.log2(ep.pitch)))),emotion:ep.emo.minimax},
audio_setting:{sample_rate:32000,bitrate:128000,format:'mp3',channel:1},
language_boost:LANGS[synthLang].boost,output_format:'url'}};
window.__ttsLast={provider:'bailian-minimax',url,model:body.model,voice,text:mmText,expr,emotion:ep.emo.minimax,textLang:tLang,voiceLang:vLang,synthLang};
const resp=await fetchT(url,{method:'POST',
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
audioUrl=/^https?:\/\//.test(audio)?audio:new Blob(
[Uint8Array.from(audio.match(/../g).map(h=>parseInt(h,16)))],{type:'audio/mpeg'});
} else {
const url=base+'/api/v1/services/audio/tts/SpeechSynthesizer';
const body={model:prefs.ttsModel||'cosyvoice-v3.5-flash',
input:{text,voice,format:'mp3',sample_rate:24000,
rate:Math.round(ep.rate*100)/100,pitch:Math.round(ep.pitch*100)/100,volume:ep.vol,
instruction,language_hints:[LANGS[synthLang].hint]}};
window.__ttsLast={provider:'bailian',url,model:body.model,voice,text,expr,instruction,rate:ep.rate,pitch:ep.pitch,volume:ep.vol,textLang:tLang,voiceLang:vLang,synthLang};
const resp=await fetchT(url,{method:'POST',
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
if (e&&e.name==='AbortError') voiceFail('timeout','语音接口 25 秒没有响应，这句先只出字');
else if (e instanceof TypeError) voiceFail('cors','连不上语音接口（网络不通或跨域被拦），检查语音 Base');
else voiceFail('api',String(e&&e.message||e));
return null;
}
}
/* 语音缓存+预生成：台词对象 -> Promise<audioUrl|null>，推进时无缝播放 */
const ttsCache=new WeakMap();
function ttsPromise(line){
if (!line || line.who==='narrate') return Promise.resolve(null);
reloadPrefs(); if(!prefs.voiceOn) return Promise.resolve(null);
// 缓存键带语言签名：中途改显示/语音语言后，同一句台词也要按新语言重新合成，不吃旧语言缓存
const sig=[langOf(prefs.textLang),langOf(prefs.voiceLang),prefs.ttsProvider,prefs.ttsBase,prefs.ttsModel,
(prefs.voices||{})[line.who]||'',line.text||'',line.tts||'',line.ja||'',line.expr||''].join('|');
const hit=ttsCache.get(line);
if (hit && hit.sig===sig) return hit.p;
const p=fetchTtsUrl(line).catch(()=>null).then(src=>{ if(!src&&ttsCache.get(line)?.p===p) ttsCache.delete(line); return src; });
ttsCache.set(line,{sig,p});
return p;
}
function prefetchVoice(lines){ (lines||[]).slice(0,2).forEach(l=>{ reloadPrefs(); if (prefs.voiceOn) ttsPromise(l); }); }
async function speakLine(line){
stopVoice(); const token=voiceToken;
const source=await ttsPromise(line);
if (!source || token!==voiceToken || !prefs.voiceOn) return;
try{
const url=source instanceof Blob?(activeVoiceBlobUrl=URL.createObjectURL(source)):source;
const audio=new Audio(); voiceAudio=audio;
audio.onended=()=>{ if(token===voiceToken&&voiceAudio===audio) releaseVoiceAudio(); };
audio.onerror=()=>{ if(token===voiceToken&&voiceAudio===audio){ releaseVoiceAudio(); voiceFail('decode','音频解码失败，这句先只出字'); } };
audio.src=url; await audio.play();
}catch(e){ if(token!==voiceToken||!voiceAudio) return; releaseVoiceAudio();
if(e.name!=='AbortError') voiceFail('play',e.name==='NotAllowedError'?'浏览器拦下了自动播放，点一下画面再试':'语音播放失败，这句先只出字'); }
}

/* ================= 对话系统 ================= */
const dlg=document.getElementById('dialog'), dlgName=document.getElementById('dlgName'),
dlgText=document.getElementById('dlgText'), dlgNext=document.getElementById('dlgNext'),
optsBox=document.getElementById('options'), dlgInput=document.getElementById('dlgInput');
let lineQueue=[], currentOptions=null, typing=false, typeTimer=null, fullLine='';

// 对话取景:平滑拉远到全身入镜的距离,平视看脸(不再仰头偏上)。
// 距离按身高缩放(四人身高差看得出来),俯仰按对话框位置微调让全身避开框:
// 框在上方略抬头把人让到框下半屏,框在下方低头把人让到框上半屏,中间近乎平视。
let dlgFrameAnim=null;
function frameDialog(ch, pitchOnly){
let dx=player.pos.x-ch.pos[0], dz=player.pos.z-ch.pos[1];
let d=Math.hypot(dx,dz);
if (d<0.01){ dx=-Math.sign(ch.pos[0])||1; dz=0; d=1; }
dx/=d; dz/=d;
const dist=1.95*(ch.height||1.6)+0.35; // 陈天睿≈3.04m … 李佳瑜≈3.67m
let tx=ch.pos[0]+dx*dist, tz=ch.pos[1]+dz*dist;
// 拉远别撞墙/出街:横向超界就改从马路侧看她
if (tx>6.3||tx<-6.3){ tx=ch.pos[0]-Math.sign(ch.pos[0])*dist*0.82; tz=ch.pos[1]+(dz>=0?1:-1)*dist*0.57; }
tx=THREE.MathUtils.clamp(tx,-7.4,7.4); tz=THREE.MathUtils.clamp(tz,-43,43);
const pitch=prefs.dlgPos==='bottom'? -0.34 : prefs.dlgPos==='mid'? -0.05 : 0.09;
const yaw=pitchOnly?player.yaw:Math.atan2(-(ch.pos[0]-tx),-(ch.pos[1]-tz));
let dyaw=yaw-player.yaw; dyaw=Math.atan2(Math.sin(dyaw),Math.cos(dyaw));
dlgFrameAnim={t0:performance.now(),dur:pitchOnly?280:650,
fromX:player.pos.x,fromZ:player.pos.z,fromYaw:player.yaw,fromPitch:player.pitch,
toX:pitchOnly?player.pos.x:tx,toZ:pitchOnly?player.pos.z:tz,
toYaw:player.yaw+dyaw,toPitch:pitch};
}


/* NPC互相对话:AI生成不预设,设置开关 prefs.npcChatOn;玩家走近可加入群聊 */
let _npcSocialT=0;
function endNpcChat(why){ if(!npcChat) return; npcChat=null;}
async function npcChatAI(a,b){
const A=CHARACTERS.find(c=>c.id===a), B=CHARACTERS.find(c=>c.id===b);
reloadPrefs(); const tLang=langOf(prefs.textLang), vLang=langOf(prefs.voiceLang), needAlt=vLang!==tLang;
const sys=langDirective()+'\n你写 galgame《学院路物语》里两个女生在街边偶遇闲聊的台词,只输出JSON。'
+'\n'+A.name+':'+A.persona+'\n'+B.name+':'+B.persona
+'\n场景:'+zoneName(A.pos[0],A.pos[1])+',时段'+({day:'白天',dusk:'黄昏',night:'夜晚'}[prefs.timeOfDay]||'黄昏')
+',天气'+({clear:'晴',rain:'下雨',snow:'下雪'}[prefs.weather]||'晴')
+'\n'+A.name+'正在'+activityText(a)+';'+B.name+'正在'+activityText(b)+'。'
+'\n玩家「'+profile.name+'」在附近:'+playerDetailText(a)+'。她们可能聊到玩家,也可能聊自己的事。'
+(behaviorMemoryText(a)?'\n'+behaviorMemoryText(a):'')
+'\n输出:{"lines":[{"who":"'+a+'","text":"台词"'+(needAlt?',"tts":"语音语言版"':'')+',"expr":"nrm","action":"stay"}]}'
+'\n- 4-6句,两人交替,who只能是"'+a+'"或"'+b+'",expr从nrm/hap/shy/sur/ann/irr/dis/cry选。'
+'\n- action是这句说完身体立刻做的动作,必须和台词对应:说走/去/拜拜就"walk",说看/指就"point",打招呼"wave",道歉/谢谢"bow",站着聊"stay",看对方"face"。台词和动作不许对不上。'
+'\n- 台词口语带语气词停顿,像真人闲聊;全部用'+LANGS[tLang].name+'写。'
+(needAlt?'\n- 每句带tts字段:'+LANGS[vLang].name+'自然口语版。':'');
const resp=await fetch(cfg.base.replace(/\/+$/,'')+'/chat/completions',{method:'POST',
headers:{'Content-Type':'application/json','Authorization':'Bearer '+cfg.key},
body:JSON.stringify({model:cfg.model,temperature:.9,max_tokens:needAlt?1200:800,
messages:[{role:'system',content:sys},{role:'user',content:'（'+A.name+'和'+B.name+'在街边碰上了,自然地聊起来）'}]})});
if(!resp.ok) throw new Error('HTTP '+resp.status);
const data=await resp.json();
const raw=data.choices?.[0]?.message?.content||'';
const turn=parseTurnJSON(raw);
return turn.lines.filter(l=>l.who===a||l.who===b).map((l,i)=>{
const src=(JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1)).lines||[])[i]||{};
return {...l,action:src.action||'stay'};});
}
async function startNpcChat(a,b){
if(npcChat||!cfg.key||prefs.npcChatOn===false) return;
npcChat={a,b,busy:true,speaker:null,until:performance.now()+40000};
const A=CHARACTERS.find(c=>c.id===a),B=CHARACTERS.find(c=>c.id===b);
pushLog('旁白',A.name+'和'+B.name+'在街边聊了起来');
try{
const lines=await npcChatAI(a,b);
if(!npcChat||npcChat.a!==a) return;
npcChat.busy=false;
for(const line of lines){
if(!npcChat||groupChat||talkingTo) break; // 玩家加入/开对话就停,转群聊
const ch=CHARACTERS.find(c=>c.id===line.who);
const d=Math.hypot(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]);
if(d>22) break; // 玩家走远了不演了
npcChat.speaker=line.who; setExpr(line.who,line.expr||'nrm');
charObjs[line.who].exprResetT=3;
showSpeechBubble(line.who,line.text,3400);
pushLog(ch.name,line.text);
if(d<15) speakLine(line); // 近了听得见语音,远了只看气泡
executeAction(line.who,line.action,line.who===a?b:a);
await new Promise(r=>setTimeout(r,3000));
if(npcChat) npcChat.speaker=null;
}
}catch(e){ /* AI失败就散了,不预设台词兜底 */}
if(npcChat&&npcChat.a===a) npcChat=null;
npcChatCooldowns[a+'-'+b]=Date.now()+90000;
}
function updateNpcSocial(dt){
_npcSocialT-=dt; if(_npcSocialT>0) return; _npcSocialT=1.2;
if(!started||talkingTo||groupChat||mobActive||deathSeqT>=0||prefs.npcChatOn===false||!cfg.key) return;
if(npcChat){ if(performance.now()>npcChat.until) npcChat=null; return;}
for(let i=0;i<CHARACTERS.length;i++)for(let j=i+1;j<CHARACTERS.length;j++){
const A=CHARACTERS[i],B=CHARACTERS[j];
const oa=charObjs[A.id],ob=charObjs[B.id];
if(!oa||!ob||oa.down||ob.down||oa.crash||ob.crash) continue;
if(followId===A.id||followId===B.id) continue;
const d=Math.hypot(A.pos[0]-B.pos[0],A.pos[1]-B.pos[1]);
const pd=Math.min(Math.hypot(player.pos.x-A.pos[0],player.pos.z-A.pos[1]),
Math.hypot(player.pos.x-B.pos[0],player.pos.z-B.pos[1]));
if(d<2.6&&pd<20&&Date.now()>(npcChatCooldowns[A.id+'-'+B.id]||0)&&Math.random()<0.55){
startNpcChat(A.id,B.id); return;}
}
}
/* 邀请同行 */
function syncInviteBtn(){ const b=document.getElementById('btnInvite'); if(!b) return;
b.textContent=followId&&followId===talkingTo?'🚶 结束同行':'🚶 邀请同行';}
function toggleInvite(){
if(!talkingTo||busy) return;
const id=talkingTo, ch=CHARACTERS.find(c=>c.id===id);
if(followId===id){ followId=null; syncInviteBtn();
recordBehavior('玩家结束了和'+ch.name+'的同行散步',[id],'invite');
toast('🚶 '+ch.name+'停下脚步,回去忙自己的事了');
if(!busy) askAI(id,'（玩家说先散步到这里,你停下脚步道别,自然地回应）');
return;}
const prev=followId;
const accept=guilt<60&&(aff[id]>=18||Math.random()<0.65);
if(!accept){ recordBehavior('玩家邀请'+ch.name+'同行散步,被拒绝了',[id],'invite');
toast('🚶 '+ch.name+'摇了摇头,现在不太想散步…');
askAI(id,'（玩家邀请你一起散步同行,你现在不太想去,婉拒他,说清原因,自然地回应）');
return;}
followId=id; followSince=Date.now(); syncInviteBtn();
recordBehavior('玩家邀请'+ch.name+'同行散步,'+ch.name+'答应了'+(prev?'（之前陪着的是'+(CHARACTERS.find(c=>c.id===prev)?.name||'')+'）':''),[id],'invite');
addAff(id,2);
checkWitnesses('invite',id,'邀请'+ch.name+'同行散步');
toast('🚶 '+ch.name+'答应同行了!关掉对话带她逛逛吧,好感+2');
askAI(id,'（玩家邀请你一起散步同行,你答应了,开心地回应,说说想去哪逛。之后你会跟在他身边走）');
}
/* 离太远喊名字:气泡+语音回应,不进对话 */
let shoutBusy=false;
async function shoutName(id){
const ch=CHARACTERS.find(c=>c.id===id); if(!ch||shoutBusy) return;
if(!cfg.key){ toast('先填好 API Key 才能喊她'); return;}
shoutBusy=true;
toast('📣 你喊了一声「'+ch.name+'!」');
recordBehavior('玩家在远处喊了'+ch.name+'的名字',[id],'shout');
const o=charObjs[id]; if(o&&o.roam) o.roam.yaw=Math.atan2(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]);
setExpr(id,'sur'); if(o)o.exprResetT=2.5;
try{
reloadPrefs(); const tLang=langOf(prefs.textLang),vLang=langOf(prefs.voiceLang),needAlt=vLang!==tLang;
const resp=await fetch(cfg.base.replace(/\/+$/,'')+'/chat/completions',{method:'POST',
headers:{'Content-Type':'application/json','Authorization':'Bearer '+cfg.key},
body:JSON.stringify({model:cfg.model,temperature:.9,max_tokens:400,
messages:[{role:'system',content:langDirective()+'\n你扮演'+ch.name+':'+ch.persona
+'\n玩家「'+profile.name+'」在远处喊你的名字,你回头大声回应一句,只输出JSON:{"lines":[{"who":"'+id+'","text":"回应"'
+(needAlt?',"tts":"语音语言版"':'')+',"expr":"sur","action":"wave"}]}'
+'\n你正在'+activityText(id)+';玩家:'+playerDetailText(id)+'。回应要像隔着街道喊话,短、响亮、带情绪,action和台词对应(wave挥手/walk走过去/stay站着喊)。text用'+LANGS[tLang].name+'写。'},
{role:'user',content:'（玩家在远处喊:「'+ch.name+'!」）'}]})});
if(!resp.ok) throw new Error('HTTP '+resp.status);
const data=await resp.json(); const raw=data.choices?.[0]?.message?.content||'';
const turn=parseTurnJSON(raw); const line=turn.lines[0];
if(line){ line.who=id; setExpr(id,line.expr||'sur');
showSpeechBubble(id,line.text,3800); pushLog(ch.name,line.text);
speakLine(line);
const src=(JSON.parse(raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1)).lines||[])[0]||{};
executeAction(id,src.action||'wave');
if(src.action==='walk'&&o&&o.roam){ o.roam.target=[player.pos.x+1,player.pos.z+1]; o.roam.state='walk'; o.roam.activity='朝玩家走过去';}
}
}catch(e){ toast('📣 '+ch.name+'好像没听清…');}
shoutBusy=false;
}

function openDialog(id,groupIds){
sfxUiOpen();
if(charObjs[id]&&charObjs[id].down){ toast('💫 她倒在地上起不来，没法说话…'); return; }
unlockPointer();
if (!cfg.key){ toast('先填好 API Key 才能和她们对话'); openSettings(true); return; }
talkingTo=id; playSfx('dialog',0.8);
groupChat=(groupIds&&groupIds.length>1)?groupIds.slice():null;
if(groupChat){ npcChat=null; syncInviteBtn();
recordBehavior('玩家加入了'+groupChat.map(x=>CHARACTERS.find(c=>c.id===x)?.name).join('和')+'的群聊',groupChat,'group');}
document.body.classList.add('talking'); // 收起手机动作按钮组,别挡对话框
dlg.style.display='block';
const ch=CHARACTERS.find(c=>c.id===id);
dlgSpeakerId=id;
for(const pid of (groupChat||[id])){ const pc=CHARACTERS.find(c=>c.id===pid); if(pc) preloadAvatar(pc); }
renderDlgAvatars(); applyFaceTex(charObjs[id]);
// 拉远平视取景:全身入镜+脸看得清
frameDialog(ch);
syncInviteBtn();
const first = histories[id].length===0;
if(groupChat){ askAI(id,'（玩家走过来加入了你和'+groupChat.filter(x=>x!==id).map(x=>CHARACTERS.find(c=>c.id===x)?.name).join('、')+'的聊天,三个人一起聊。你们自然地把玩家拉进话题,两人都要说话）');}
else askAI(id, first
? `（这是玩家第一次走近你。当前好感度 ${aff[id]}/100。主动打个招呼、自我介绍一下，开启一个话题）`
: `（玩家又走回来找你了。当前好感度 ${aff[id]}/100。接着刚才的话题自然地打个招呼）`);
}
function closeDialog(){
sfxUiClose();
if (aiAbort){ aiAbort.__closed=true; try{aiAbort.abort();}catch(e){} }
dlgFrameAnim=null; clearInterval(typeTimer); typeTimer=null; typing=false;
lineSeq++; waitingVoice=false; currentPresent=null;
stopVoice();
const _prevTalk=talkingTo; talkingTo=null; groupChat=null; lineQueue=[]; currentOptions=null;
document.body.classList.remove('talking');
if (_prevTalk && charObjs[_prevTalk]) applyFaceTex(charObjs[_prevTalk]);
dlg.style.display='none'; optsBox.style.display='none';
hideDlgAvatars();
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
if (bagItems.sausage<=0){ toast('🌭 背包里没香肠了，去商店买一根吧'); return; }
bagItems.sausage--; saveBagItems(); renderEquipBar();
const id=talkingTo, ch=CHARACTERS.find(c=>c.id===id);
feedState={id,t0:performance.now()};
setExpr(id,'hap'); // 开心表情+面部面片
addAff(id,2);
recordBehavior('玩家喂'+ch.name+'吃了一根香肠',[id],'feed');
checkWitnesses('feed',id,'喂'+ch.name+'吃香肠');
pushLog(profile.name,'（喂'+ch.name+'吃了一根香肠）');
toast('🌭 喂'+ch.name+'吃香肠，好感+2');
const _feedId=id; [700,1250,1800].forEach(ms=>setTimeout(()=>{ if(talkingTo===_feedId) playSfx('chew',0.9,0.9+Math.random()*0.25); },ms));
setTimeout(()=>{ // 嚼完再让 AI 回应，喂食事件进上下文
if (talkingTo===id && !busy)
askAI(id,'（玩家刚刚喂你吃了一根香肠，你开心地嚼着，嘴里还有吃的。自然地回应这一口，带点被投喂的反应）');
else if (talkingTo===id) histories[id].push({role:'user',content:'（玩家喂你吃了一根香肠，你开心地吃掉了）'});
},2800);
}
document.getElementById('btnFeed').onclick=feedSausage;
document.getElementById('btnGift').onclick=openGiftBag;
document.getElementById('btnInvite').onclick=toggleInvite;

let lineSeq=0, waitingVoice=false, currentPresent=null;
let aiAbort=null; // 进行中的 AI 请求，离开对话时中止，避免 busy 卡死
function showLine(line){
const seq=++lineSeq;
const ch=CHARACTERS.find(c=>c.id===line.who);
if (line.who==='narrate'){ dlgName.textContent=dynT('旁白'); dlgName.style.background='#5a5470';
dlgSpeakerId=null; if(groupChat) renderDlgAvatars(); else hideDlgAvatars(); // 群聊旁白两人立绘都保留(不分高亮),单聊维持旧版隐藏
for (const c of CHARACTERS){ const o=charObjs[c.id]; if (o.bubble){ clearTimeout(o.bubbleTimer); o.bubble.classList.remove('on'); } }}
else if (ch){ dlgName.textContent=ch.name;
dlgName.style.background=`linear-gradient(90deg,${ch.color},#a06be0)`;
dlgSpeakerId=ch.id; // 先定说话人再刷立绘,群聊第二人高亮自己的槽、第一人变暗
if (line.expr) setExpr(ch.id,line.expr); renderDlgAvatars();
if(line.action) executeAction(ch.id,line.action,talkingTo);}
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
dlgNext.textContent=t('▼ 点击继续'); startType(); return; }
// 语音开启：等音频生成好再声画同步呈现，最多等约3秒，超时先出字、声音好了再播
stopVoice(); const token=voiceToken;
waitingVoice=true; typing=false; dlgText.textContent='';
dlgNext.className=''; dlgNext.textContent=t('🎙 语音生成中…');
let presented=false;
const playUrl=url=>{ if (url && seq===lineSeq && token===voiceToken && !voiceAudio){
const src=url instanceof Blob?(activeVoiceBlobUrl=URL.createObjectURL(url)):url;
voiceAudio=new Audio(src);
voiceAudio.onended=()=>{ if(token===voiceToken) releaseVoiceAudio(); };
voiceAudio.onerror=()=>{ if(token===voiceToken){ releaseVoiceAudio(); voiceFail('decode','音频解码失败，这句先只出字'); } };
voiceAudio.play().catch(e=>voiceFail('play','浏览器拦下了自动播放，点一下画面再试')); } };
const present=url=>{ if (presented || seq!==lineSeq) return; presented=true;
waitingVoice=false; currentPresent=null;
dlgNext.textContent=t('▼ 点击继续'); startType(); playUrl(url); };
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
// 下一句按钮（右下拇指区）：对话框默认在上方时够不到框，点它推进台词。
// 选项已弹出/AI 思考中/语音生成中/没在对话时藏起，防误触选项；打字中点=补全本句，同点对话框。
const btnDlgNext=document.getElementById('btnDlgNext');
function syncDlgNextBtn(){
const show=!!talkingTo && !busy && !waitingVoice && dlg.style.display==='block'
&& optsBox.style.display!=='flex'
&& (typing || lineQueue.length>0 || !!currentOptions);
btnDlgNext.classList.toggle('on',show);
btnDlgNext.classList.toggle('ready',show && !typing);
}
setInterval(syncDlgNextBtn,150);
btnDlgNext.addEventListener('pointerdown',e=>{
e.preventDefault(); e.stopPropagation();
if (!talkingTo || busy || waitingVoice || optsBox.style.display==='flex') return;
advance(); syncDlgNextBtn();
});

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
dlgText.textContent=''; dlgNext.className=''; dlgNext.textContent=t('🎙 语音生成中 ')+'0/'+voiceLines.length+'…';
/* 并发限2+失败自动重试一次再计数:旧版整轮5条同时打接口,被限流的先记失败,
   推进时重试又成功播出来,于是"全生成了却报2条失败"。主动不出声(_ttsSkip)不算失败。 */
let _vi=0;
await Promise.all(Array.from({length:Math.min(2,voiceLines.length)},async()=>{
while(_vi<voiceLines.length){ const l=voiceLines[_vi++];
voiceFailToastSuppress++;
let url; try{ url=await ttsPromise(l);
if(!url && !l._ttsSkip){ await new Promise(r=>setTimeout(r,700)); url=await ttsPromise(l); }
}finally{ voiceFailToastSuppress--; }
done++; if(!url && !l._ttsSkip) failed++;
if (gateSeq===lineSeq) dlgNext.textContent=t('🎙 语音生成中 ')+done+'/'+voiceLines.length+'…';
}}));
if (gateSeq!==lineSeq || talkingTo!==id) return; // 等待期间已离开对话
waitingVoice=false;
if (failed) toast(failed+' 句语音生成失败，这几句只出字');
}
dlgNext.textContent=t('▼ 点击继续');
if (lineQueue.length) showLine(lineQueue.shift());
else if (currentOptions){ showOptions(currentOptions); currentOptions=null;}
}
function showOptions(options){
optsBox.innerHTML=''; optsBox.style.display='flex';
// 刚点完「下一句」/对话框的手指别顺势误触选项：弹出后短暂不接点击
optsBox.style.pointerEvents='none';
setTimeout(()=>{ optsBox.style.pointerEvents=''; },400);
syncDlgNextBtn();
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
return `${langDirective()}

你正在扮演 galgame《学院路物语》里的角色，和玩家对话。只输出一个 JSON 对象，不要任何其他文字、不要 markdown 代码块。

放学后，清华附中学院路学校门口的街道。黄昏，路灯刚亮。${ch.name}站在街边，${others}也在附近。玩家叫「${profile.name}」，是刚转学来的${profile.gender==='f'?'女生':'男生'}转校生，身高${profile.heightCm}cm，站在你面前和你说话，也可能随时走开。称呼玩家时自然地用名字「${profile.name}」（还不熟时也可以叫同学），台词里涉及玩家性别时按${profile.gender==='f'?'女生':'男生'}来，千万别搞错。你对玩家当前的好感度是 ${aff[id]}/100，态度亲疏按这个来：低时客气疏离，高时亲近放松、会主动找话题。
玩家当前罪恶值 ${Math.round(guilt)}/100（${guiltLabel()}）：撞人撞动物会涨，慢慢降。${guilt>=60?'你对玩家明显反感戒备：语气冷、带刺、保持距离，affection 增量很难为正，玩家道歉也要将信将疑。':guilt>=30?'你对玩家有点警惕不满：语气比平时冷淡，会提起他骑车撞人的事，affection 增量偏保守。':guilt>=1?'你知道玩家骑车撞过人/动物，有点介意，合适时自然提一句提醒他小心。':'玩家清清白白，正常态度。'}
${behaviorMemoryText(id)}
你现在:${activityText(id)}。${followId===id?'你正陪玩家同行散步,边走边聊,提到路过的店/樱花/猫时自然带一句。':''}${groupChat?'群聊:现在是三个人一起聊:'+groupChat.map(x=>{const c=CHARACTERS.find(y=>y.id===x);return c?c.name+'('+c.persona+')':'';}).join(' / ')+'。lines里who可以是'+groupChat.map(x=>'"'+x+'"').join('或')+',两人交替说话、会互相接话吐槽,也回应玩家;affection可以给两人分别增减。':''}
玩家此刻的细节:${playerDetailText(id)}。台词要和这些细节对应:他骑车/蹲着/拿着枪/坐着/淋雨/带着别人同行,你都要看得见并自然反应,不许装看不见。
行为标签:每句台词带"action"字段,是你说这句时身体立刻做的动作,必须和台词对应:说走/去/拜拜="walk"(你会真的走开),站着聊="stay",挥手="wave",指东西="point",鞠躬道歉="bow",看玩家="face"。台词和动作对不上是重大错误。
${crashLog.length?'被撞记录：'+crashLog.slice(-5).map(r=>`${r.when} 玩家${r.kind==='fly'?'撞飞':'蹭到'}${r.name}（好感${r.affDelta}，罪恶+${r.guiltDelta}）`).join('；')+'。对话里要自然提起相关记录（尤其撞的是你本人时），别当没发生。':''}

${ch.persona}
性格和说话方式严格按上面来，不要变成客服腔，不要提自己是 AI。


{"lines":[{"who":"${id}","text":"台词"${needAlt?',"tts":"台词的语音语言版"':''},"expr":"nrm","action":"stay"}],"options":["选项1","选项2","选项3"],"affection":{"${id}":0}}
- lines ${groupChat?'2-6':'1-4'} 句，who 只能是 ${groupChat?groupChat.map(x=>'"'+x+'"').join('、'):'"'+id+'"'} 或 "narrate"（旁白），expr 从 nrm/hap/shy/sur/ann/irr/dis/cry 里选贴合情绪的，同一回合情绪有变化就逐句换 expr，不要全程 nrm。
- 台词要像配音稿一样写出声音：短句、口语碎片、语气词（诶/嗯/啊/那个…）、停顿省略号…、感叹号！、疑问上扬？、重复和拖尾（「等等、等一下！」「才、才不是呢…」），情绪越强标点和语气词越明显；平静时也别写成书面陈述句。但别每句都堆满，强弱有对比才有情感。动作描写不要写进台词（括号里的会被删掉不出声），笑/叹气/哽咽直接写成发声词。
- 台词 text、旁白和 options 全部用${LANGS[tLang].name}写（显示语言）。${needAlt?`
- 每句角色台词必须额外带 "tts" 字段：同一句台词的自然${LANGS[vLang].name}版，text 仍是${LANGS[tLang].name}；旁白可以不带 tts。tts 不是直译，是配音演员的台本：按 expr 的情绪写${LANGS[vLang].name}口语，带该语言的语气词和停顿标点（如日语的「えっ、」「あの…」「ふふ」「はぁ」「〜！」），让语音合成能演出来，不要写成平直的书面句。`:''}
- options 给玩家 2-4 个回应选项，短句，口语化，带一点 galgame 的心动/搞笑感，不要全是正经话。
- affection 是本回合好感增量，整数 -3 到 +5：聊得投机、被夸、被关心就加；无聊、冒犯、踩雷就减；平常 0 或 +1。
- 台词自然口语，像真人聊天，别写小说腔，别重复玩家的话。
${langDirective()}`;
}
function parseTurnJSON(raw){
reloadPrefs();
const tLang=langOf(prefs.textLang), vLang=langOf(prefs.voiceLang), needAlt=vLang!==tLang;
let s=String(raw||'').replace(/```(?:json)?/gi,'').trim();
const a=s.indexOf('{'), b=s.lastIndexOf('}');
if (a<0||b<=a) throw new Error('no json');
const obj=JSON.parse(s.slice(a,b+1));
if (!Array.isArray(obj.lines)||!obj.lines.length) throw new Error('no lines');
obj.lines=obj.lines.filter(l=>l&&l.text).map(l=>{
let text=String(l.text);
// 旧 ja 字段只在语音语言=日语时才当 tts 用；语音改英/韩后还认 ja，就会把日语文本喂给英/韩合成出怪音
let tts=l.tts?String(l.tts):(vLang==='ja'&&l.ja?String(l.ja):'');
// text/tts 写反是切语言后最常见的翻车：text 像语音语言、tts 像显示语言时直接对调回来
if (needAlt && tts && !langMatches(text,tLang) && langMatches(text,vLang)
&& langMatches(tts,tLang) && !langMatches(tts,vLang)){ const tmp=text; text=tts; tts=tmp; }
return { who:['znyx','cyjg','ljy','ctrx','zjm','narrate'].includes(l.who)?l.who:'narrate',
text, ja:l.ja?String(l.ja):'', tts, expr:EXPRS.includes(l.expr)?l.expr:'nrm', action:typeof l.action==='string'?l.action:'stay' };
});
obj.options=Array.isArray(obj.options)?obj.options.filter(o=>typeof o==='string'&&o.trim()).slice(0,4):[];
if (!obj.options.length) obj.options=FALLBACK_OPTIONS[tLang].slice();
obj.affection=(obj.affection&&typeof obj.affection==='object')?obj.affection:{};
return obj;
}
/* 校验 AI 返回语言是否真的切过来了；有问题返回纠正说明，askAI 自动重问一轮 */
function validateTurnLang(turn){
reloadPrefs();
const tLang=langOf(prefs.textLang), vLang=langOf(prefs.voiceLang), needAlt=vLang!==tLang;
const probs=[];
if (turn.lines.some(l=>!langMatches(l.text,tLang)))
probs.push('lines 的 text/旁白没有全部用'+LANGS[tLang].name+'写');
if (turn.options.some(o=>!langMatches(o,tLang)))
probs.push('options 没有全部用'+LANGS[tLang].name+'写');
if (needAlt && turn.lines.some(l=>l.who!=='narrate' && (!l.tts || !langMatches(l.tts,vLang))))
probs.push('有角色台词缺 tts，或 tts 不是'+LANGS[vLang].name);
return probs;
}
async function askAI(id, playerText){
if (busy) return;
busy=true;
const ctrl=new AbortController(); aiAbort=ctrl; let aiTimer=null;
optsBox.style.display='none';
const ch=CHARACTERS.find(c=>c.id===id);
dlgName.textContent=ch.name;
dlgName.style.background=`linear-gradient(90deg,${ch.color},#a06be0)`;
dlgNext.textContent='';
setExpr(id,'nrm');
// 思考中指示
let dots=0;
dlgText.textContent=dynT('思考中');
const thinkTimer=setInterval(()=>{ dots=(dots+1)%4; dlgText.textContent=dynT('思考中')+'·'.repeat(dots); },350);
const stopThink=()=>clearInterval(thinkTimer);
const hist=histories[id];
hist.push({role:'user',content:playerText});
try{
// 最多两轮：第一轮语言校验不过（没切过来/tts 缺失或语言不对）就带纠正说明重问一轮，
// 不再递归调用 askAI（旧写法会重复 push 玩家话、busy 提前放开导致并发）
let correction='';
for (let attempt=0; attempt<2; attempt++){
reloadPrefs();
const tLang=langOf(prefs.textLang), vLang=langOf(prefs.voiceLang), needAlt=vLang!==tLang;
clearTimeout(aiTimer); aiTimer=setTimeout(()=>ctrl.abort(),45000); // 45 秒无响应就中止，别让对话永远「思考中」
const resp=await fetch(cfg.base.replace(/\/+$/,'')+'/chat/completions',{
signal:ctrl.signal,
method:'POST',
headers:{'Content-Type':'application/json','Authorization':'Bearer '+cfg.key},
body:JSON.stringify({model:cfg.model, temperature:.85,
// 双语回合 text+tts 双份文本，700 token 容易截断 JSON 导致「改语言就失败」，放宽
max_tokens:(needAlt||tLang!=='zh')?1400:900,
// 末尾再压一条语言指令：历史里旧语言台词权重很高，只放开头压不住中途切语言
messages:[{role:'system',content:systemPrompt(id)},...hist.slice(-14),
{role:'system',content:langDirective()+(correction?'\n【纠正】你上一版回复的问题：'+correction+'。请按上面的语言设置重新回复这一轮，只输出 JSON。':'')}]})
});
if(!resp.ok) throw new Error('HTTP '+resp.status);
const data=await resp.json();
const raw=data.choices?.[0]?.message?.content||'';
const turn=parseTurnJSON(raw);
const probs=validateTurnLang(turn);
if (probs.length && attempt===0){ correction=probs.join('；'); continue; }
if (probs.length){ // 第二轮还不合格：剔除不合格 tts（这句不出声，不硬读怪腔），选项不合格换成本地化兜底
for (const l of turn.lines) if (l.tts && !langMatches(l.tts,vLang)) l.tts='';
if (turn.options.some(o=>!langMatches(o,tLang))) turn.options=FALLBACK_OPTIONS[tLang].slice();
console.warn('[lang] 校验仍未通过:',probs.join('；'));
}
hist.push({role:'assistant',content:raw});
stopThink();
if (talkingTo===id) playTurn(id,turn);
break;
}
}catch(err){
hist.pop();
stopThink();
if (talkingTo===id){
dlgName.textContent=dynT('系统');
hideDlgAvatars();
dlgName.style.background='#8a3b5e';
dlgText.textContent=dynT(`AI 请求失败：${err&&err.name==='AbortError'?dynT('请求超时（45 秒没有响应）'):err.message}。请检查左上角 AI 设置里的 Base / Key / 模型是否正确、网络是否通畅，然后重试。`);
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
}finally{ clearTimeout(aiTimer); if(aiAbort===ctrl) aiAbort=null; busy=false;}
}

/* ================= 设置与开始 ================= */
const settingsMask=document.getElementById('settingsMask');
let settingsRequired=false; // true=没填 Key 不许关、保存后直接进游戏
let genderSel=profile.gender;
function syncGenderBtns(){
document.getElementById('genderM').classList.toggle('on',genderSel==='m');
document.getElementById('genderF').classList.toggle('on',genderSel==='f');
}
function syncHeightInputs(cm){ const v=clampHeightCm(cm,genderSel);
document.getElementById('cfgHeight').value=v;
document.getElementById('cfgHeightNum').value=v;
document.getElementById('heightVal').textContent=v+' cm';
applyEyeHeight(v); return v; }
function pickGender(g){ const cur=Number(document.getElementById('cfgHeight').value);
genderSel=g; syncGenderBtns();
// 没改过身高(还是旧性别默认值)才跟新性别默认走,自定义身高保留
if (!Number.isFinite(cur) || cur===HEIGHT_DEFAULT_CM[g==='f'?'m':'f']) syncHeightInputs(HEIGHT_DEFAULT_CM[g]);
else applyEyeHeight(cur); }
document.getElementById('genderM').onclick=()=>pickGender('m');
document.getElementById('genderF').onclick=()=>pickGender('f');
document.getElementById('cfgHeight').addEventListener('input',e=>syncHeightInputs(e.target.value));
document.getElementById('cfgHeightNum').addEventListener('input',e=>{ if(e.target.value!=='') syncHeightInputs(e.target.value); });
document.getElementById('cfgHeightNum').addEventListener('change',e=>syncHeightInputs(e.target.value));
function openSettings(required){
unlockPointer();
reloadPrefs(); // 表单现读最新保存值，语言等字段不吃内存旧缓存
settingsRequired=!!required;
document.getElementById('cfgPlayerName').value=profileSet?profile.name:'';
genderSel=profile.gender; syncGenderBtns(); syncHeightInputs(profile.heightCm);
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
document.getElementById('cfgNpcHpOn').value=prefs.npcHpOn===true?'on':'off';
document.getElementById('cfgNpcChatOn').value=prefs.npcChatOn===false?'off':'on';
document.getElementById('cfgDlgPos').value=['top','mid','bottom'].includes(prefs.dlgPos)?prefs.dlgPos:'top';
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
const _vz=document.getElementById('cfgVoiceZjm'); if(_vz) _vz.value=prefs.voices.zjm||'';
document.getElementById('settingsTitle').textContent=t(!required?'⚙ AI 设置'
:(!cfg.key?'🔑 先填 API 才能开始':'先告诉她们你是谁'));
document.getElementById('btnCloseCfg').style.display=required?'none':'';
document.getElementById('settingsHint').textContent=t(!required
?'Key 只保存在本机浏览器 localStorage，浏览器直连你填的接口，不经过任何服务器。'
:(!cfg.key
?'每一句话都由 AI 生成，所以进游戏前必须先填好 API。名字不填就叫「转校生」。Key 只保存在本机浏览器 localStorage，浏览器直连你填的接口，不经过任何服务器。'
:'填个名字、选个性别，她们就知道怎么称呼你了。名字不填就叫「转校生」。'));
settingsMask.style.display='flex';
settingsFormReady=true;
syncFullscreenBtn();
const mStat=document.getElementById('modelFetchStat');
if (mStat){ mStat.style.display='none'; mStat.textContent=''; }
const vStat=document.getElementById('voiceFetchStat');
if (vStat){ vStat.style.display='none'; vStat.textContent=''; }
}
document.getElementById('btnSettings').onclick=()=>openSettings(false);
document.getElementById('btnCloseCfg').onclick=()=>{ if(!settingsRequired){ settingsMask.style.display='none'; genderSel=profile.gender; syncGenderBtns(); applyEyeHeight(profile.heightCm); } };
document.getElementById('btnSaveCfg').onclick=()=>{
cfg={ base:document.getElementById('cfgBase').value.trim()||'https://api.deepseek.com/v1',
key:cleanApiKey(document.getElementById('cfgKey').value),
model:document.getElementById('cfgModel').value.trim()||'deepseek-chat'};
if (!cfg.key){ toast('API Key 还没填，填好才能开始'); document.getElementById('cfgKey').focus(); return; }
profile={ name:document.getElementById('cfgPlayerName').value.trim()||'转校生', gender:genderSel,
heightCm:clampHeightCm(document.getElementById('cfgHeightNum').value||document.getElementById('cfgHeight').value,genderSel) };
profileSet=true;
localStorage.setItem('xyl3d_player',JSON.stringify(profile));
applyEyeHeight(profile.heightCm);
prefs.sens=parseFloat(document.getElementById('cfgSens').value)||1;
prefs.quality=document.getElementById('cfgQuality').value;
prefs.charMode=document.getElementById('cfgCharMode').value==='sprite'?'sprite':'model'; applyCharMode();
const _todSel=document.getElementById('cfgTimeOfDay').value;
if (_todSel!==prefs.timeOfDay) setEnvPhase(_todSel); // 没改时段就不重置流逝进度
prefs.weather=document.getElementById('cfgWeather').value; applyEnv();
prefs.joyOn=document.getElementById('cfgJoyOn').value!=='off'; prefs.joyUserSet=true; applyJoy();
prefs.nameOn=document.getElementById('cfgNameOn').value!=='off'; applyNameplates();
prefs.npcHpOn=document.getElementById('cfgNpcHpOn').value==='on'; applyNpcHp();
prefs.npcChatOn=document.getElementById('cfgNpcChatOn').value!=='off'; if(!prefs.npcChatOn) npcChat=null;
prefs.dlgPos=document.getElementById('cfgDlgPos').value; applyDlgPos();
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
ctrx:document.getElementById('cfgVoiceCtrx').value.trim(),
zjm:(document.getElementById('cfgVoiceZjm')||{value:''}).value.trim() };
voiceWarned={};
savePrefs(); applyQuality(); applyUILang();
if (!prefs.voiceOn) stopVoice();
localStorage.setItem('xyl3d_ai_cfg',JSON.stringify(cfg));
settingsMask.style.display='none';
if (settingsRequired &&!started) startGame();
else toast('AI 已接入，走近她们聊聊吧');
settingsRequired=false;
};
// 语音相关字段改动即自动保存，关设置不点保存也立即生效
['cfgVoiceOn','cfgTtsProvider','cfgTextLang','cfgVoiceLang','cfgTtsBase','cfgTtsKey','cfgTtsModel',
'cfgVoiceZnyx','cfgVoiceCyjg','cfgVoiceLjy','cfgVoiceCtrx','cfgVoiceZjm'].forEach(id=>{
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
ph.value=''; ph.textContent=dynT('— 从 '+ids.length+' 个模型里选一个 —');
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
ph.value=''; ph.textContent=dynT('— 从 '+ids.length+' 个语音模型里选一个 —');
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
const AUDITION_TTS={zh:'你好呀。','zh-Hant':'你好呀。',ja:'こんにちは。',en:'Hello there.',ko:'안녕하세요.',fr:'Bonjour !',de:'Hallo!',es:'¡Hola!',ru:'Привет!'};
const AUDITION_LINES={znyx:'你好呀，我是张宁远。',cyjg:'你好呀，我是常一江。',ljy:'你好呀，我是李佳瑜！',ctrx:'你好呀，我是陈天睿，戏剧社的导演！',zjm:'你好呀，我是临云初晓。晨光正好。'};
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
if (btn){ btn.disabled=true; btn.textContent=dynT('合成中…'); }
try{
stopVoice();
const url=await fetchTtsUrl({who:charId,expr:'hap',text:AUDITION_LINES[charId]||'你好呀。',tts:AUDITION_TTS[langOf(prefs.voiceLang)]});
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

/* ---- 音色自动识别填充：描述(voice_prompt/preview_text)或 ID 前缀里带角色名/代号，
   拉到列表就自动填给对应角色，不用手动逐个选。临云初晓(zjm)先预留音色行。 ---- */
const VOICE_CHAR_MATCH=[
 {id:'znyx',name:'张宁远',input:'cfgVoiceZnyx',keys:['张宁远','znyx','zny']},
 {id:'cyjg',name:'常一江',input:'cfgVoiceCyjg',keys:['常一江','cyjg','cyj']},
 {id:'ljy',name:'李佳瑜',input:'cfgVoiceLjy',keys:['李佳瑜','ljy']},
 {id:'ctrx',name:'陈天睿',input:'cfgVoiceCtrx',keys:['陈天睿','ctrx','ctr']},
 {id:'zjm',name:'临云初晓',input:'cfgVoiceZjm',keys:['临云初晓','林云初晓','zjm','lycx']}];
function voiceMatchChar(v){
const hay=[v.voice_prompt,v.preview_text,v.name,v.voice_name,v.prefix,v.voice_id]
.map(x=>String(x||'').toLowerCase()).join(' | ');
let best=null,bestPos=1e9;
for (const c of VOICE_CHAR_MATCH) for (const k of c.keys){
const pos=hay.indexOf(k.toLowerCase());
if (pos>=0 && pos<bestPos){ bestPos=pos; best=c; } }
return best;
}
// voices 已按创建时间倒序：同角色多个匹配取最新一个；返回 {matched:[名字],missing:[名字]}
function autoMatchVoices(voices){
const got={};
for (const v of voices){
if (v.status && v.status!=='OK') continue;
const c=voiceMatchChar(v);
if (c && !got[c.id]) got[c.id]={char:c,voice:v};
}
const matched=[],missing=[];
let filledNew=0;
for (const c of VOICE_CHAR_MATCH){
const g=got[c.id], el=document.getElementById(c.input);
// 已手动填好的音色绝不被自动识别覆盖（每次刷新重置的元凶）；只补空位
if (g && el && !el.value.trim()){ el.value=String(g.voice.voice_id); matched.push(c.name); filledNew++; }
else if (g && el) matched.push(c.name);
else if (!el || !el.value.trim()) missing.push(c.name);
}
if (filledNew){
const models=Object.values(got).map(g=>voiceModelOf(g.voice.voice_id)).filter(Boolean);
const curModel=document.getElementById('cfgTtsModel').value.trim();
// 模型只在还是默认值时才跟自动填充走，用户手动选的不重置
if (models.length && (!curModel || curModel==='cosyvoice-v3.5-flash'))
document.getElementById('cfgTtsModel').value=models[0];
syncVoicePrefsFromForm(); // 立即落盘，不用等点保存
document.querySelectorAll('.voicePickList').forEach(list=>{
const cur=(document.getElementById(list.dataset.target)||{value:''}).value.trim();
list.querySelectorAll('.voiceItem').forEach(it=>
it.classList.toggle('sel',it.dataset.voiceId===cur)); });
}
return {matched,missing};
}
const btnFetchVoices=document.getElementById('btnFetchVoices');
function voiceStat(msg){
const el=document.getElementById('voiceFetchStat');
el.textContent=msg; el.style.display=msg?'block':'none';
}
let voiceFetchBusy=false, voiceAutoSig='';
async function fetchVoices(auto){
if (voiceFetchBusy) return;
if (document.getElementById('cfgTtsProvider').value!=='bailian'){
if (!auto) voiceStat('音色列表只支持阿里云百炼 CosyVoice，先把语音服务商切过去'); return;
}
const base=(document.getElementById('cfgTtsBase').value.trim()||'https://dashscope.aliyuncs.com')
.replace(/\/+$/,'').replace(/\/(compatible-mode\/v1|api\/v1)$/,'');
const key=cleanApiKey(document.getElementById('cfgTtsKey').value)
||cleanApiKey(document.getElementById('cfgKey').value);
if (!key){ if (!auto){ voiceStat('先填语音 API Key（或上面的 API Key），再获取音色列表'); document.getElementById('cfgTtsKey').focus(); } return; }
voiceFetchBusy=true; btnFetchVoices.disabled=true;
voiceStat(auto?'填好 API 了，自动识别音色中…':'拉取音色列表中…');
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
play.type='button'; play.className='voiceItemPlay'; play.textContent=t('▶ 试听');
play.onclick=()=>auditionVoice(list.dataset.char, id, play);
item.appendChild(main); item.appendChild(play);
list.appendChild(item);
});
const cur=document.getElementById(list.dataset.target).value.trim();
list.querySelectorAll('.voiceItem').forEach(it=>
it.classList.toggle('sel',it.dataset.voiceId===cur));
list.style.display='block';
});
const am=autoMatchVoices(voices);
if (voices.length===1 && !am.matched.length){
const id=String(voices[0].voice_id);
VOICE_CHAR_MATCH.forEach(c=>{ const el=document.getElementById(c.input); if(el && !el.value.trim()) el.value=id; });
syncVoicePrefsFromForm();
document.querySelectorAll('.voicePickList .voiceItem').forEach(it=>
it.classList.toggle('sel',it.dataset.voiceId===id));
voiceStat('已获取 1 个音色，描述里没认出名字，完整 ID 已自动填给所有人，点每行「试听」听听');
}else if (am.matched.length){
voiceStat('已自动识别填充：'+am.matched.join('、')+' ✓'
+(am.missing.length?'；还没认出：'+am.missing.join('、')+'（描述里带上名字再拉一次就能认，或在下方列表手动选）':'，全齐了')
+'。点每行「试听」确认，改动已自动保存');
}else{
voiceStat('已获取 '+voices.length+' 个音色，但描述里没认出角色名：列表只显示描述摘要，分不清点每项「试听」，点描述选中填入');
}
}catch(e){
const msg=(e instanceof TypeError)
?'连不上接口（网络不通，或接口不允许浏览器跨域 CORS），检查语音 Base'
:String(e&&e.message||e);
voiceStat('拉取失败：'+msg);
}finally{
voiceFetchBusy=false; btnFetchVoices.disabled=false;
}
}
btnFetchVoices.onclick=()=>fetchVoices(false);
// 填完语音 API（Key/Base 改动停稳 900ms）自动拉一波识别填充；同一 Key+Base 只自动拉一次，手动按钮可重拉
let voiceAutoTimer=null;
function scheduleAutoVoices(){
clearTimeout(voiceAutoTimer);
voiceAutoTimer=setTimeout(()=>{
const key=cleanApiKey(document.getElementById('cfgTtsKey').value)
||cleanApiKey(document.getElementById('cfgKey').value);
const base=document.getElementById('cfgTtsBase').value.trim();
if (document.getElementById('cfgTtsProvider').value!=='bailian' || key.length<10) return;
const sig=base+'|'+key.length+'|'+key.slice(-4);
if (sig===voiceAutoSig) return;
voiceAutoSig=sig;
fetchVoices(true);
},900);
}
['cfgTtsKey','cfgTtsBase'].forEach(id=>{ // 只监听语音 Key/Base；改文字 Key 不触发音色自动填充重置
const el=document.getElementById(id);
if (el){ el.addEventListener('input',scheduleAutoVoices); el.addEventListener('change',scheduleAutoVoices); }
});
function startGame(){
started=true;
document.body.classList.add('started');
document.getElementById('startMask').style.display='none';
applyJoy(); applyNameplates(); applyNpcHp();
toast(touchUiOn()?'走近人物，点互动键或点她对话':'走近人物，按 E 或点她对话');
}
document.getElementById('btnStart').onclick=()=>{
if (!cfg.key || !profileSet){ openSettings(true); return; }
startGame(); startAmbient();
};

/* ---- 画质 / 面板 / 动作按钮 / 自动存档 ---- */
let dynDprCap=1.5, dynDpr=1.5, dynDprFloor=1.0; // 动态分辨率:最低1.0保清晰(曾降0.6糊成像素游戏),性能靠阴影隔帧/降频/裁剪
function applyQuality(){
const q=prefs.quality;
dynDprCap=q==='low'?1.0:q==='mid'?Math.min(devicePixelRatio,IS_TOUCH?1.15:1.25):Math.min(devicePixelRatio,IS_TOUCH?1.5:1.75);
dynDprFloor=q==='low'?1.0:1.0;
dynDpr=dynDprCap; renderer.setPixelRatio(dynDpr);
sunLight.castShadow = q!=='low';
const sm=q==='high'&&!IS_TOUCH?1536:1024;
if (sunLight.shadow.mapSize.x!==sm){ sunLight.shadow.mapSize.set(sm,sm);
if (sunLight.shadow.map){ sunLight.shadow.map.dispose(); sunLight.shadow.map=null; } renderer.shadowMap.needsUpdate=true; }
}
applyQuality();
document.getElementById('cfgSens').addEventListener('input',e=>{
document.getElementById('sensVal').textContent='×'+Number(e.target.value).toFixed(1);
});
document.getElementById('cfgCharMode').addEventListener('change',e=>{
prefs.charMode=e.target.value==='sprite'?'sprite':'model'; savePrefs(); applyCharMode();
});
document.getElementById('cfgTimeOfDay').addEventListener('change',e=>{
setEnvPhase(e.target.value); // 切到该时段起点,之后继续自然流逝
});
document.getElementById('cfgWeather').addEventListener('change',e=>{
prefs.weather=e.target.value; savePrefs(); applyEnv();
});
document.getElementById('cfgJoyOn').addEventListener('change',e=>{
prefs.joyOn=e.target.value!=='off'; prefs.joyUserSet=true; savePrefs(); applyJoy();
});
document.getElementById('cfgNameOn').addEventListener('change',e=>{
prefs.nameOn=e.target.value!=='off'; savePrefs(); applyNameplates();
});
document.getElementById('cfgNpcChatOn')?.addEventListener('change',e=>{
prefs.npcChatOn=e.target.value!=='off'; savePrefs(); if(!prefs.npcChatOn) npcChat=null;});
document.getElementById('cfgNpcHpOn').addEventListener('change',e=>{
prefs.npcHpOn=e.target.value==='on'; savePrefs(); applyNpcHp();
});
document.getElementById('cfgDlgPos').addEventListener('change',e=>{
prefs.dlgPos=e.target.value; savePrefs(); applyDlgPos();
});
document.getElementById('btnVoiceTest').onclick=()=>{
// 用当前表单值试听，并同步保存（试听什么样，对话就什么样）
syncVoicePrefsFromForm();
prefs.voiceOn=true;
// 试听用第一个填了音色的人（只填张宁远也能听）
const testLines={znyx:'……听得见吗？我是张宁远。',cyjg:'听得见吗？我是常一江。',ljy:'喂喂，听得见吗？我是李佳瑜，本班情报中心！',ctrx:'喂，听得见吗？我是陈天睿！不许拒绝，导演的话一律照办！',zjm:'听得见吗？我是临云初晓。晨光正好。'};
const testJa={znyx:'……聞こえる？張寧遠よ。',cyjg:'聞こえる？常一江だよ。',ljy:'ねえねえ、聞こえる？李佳瑜、このクラスの情報センターよ！',ctrx:'ねえ、聞こえる？陳天睿よ！拒否は許さない、監督の言う通りにして！',zjm:'聞こえる？臨云初晓よ。朝の光がちょうどいいね。'};
const testWho=['znyx','cyjg','ljy','ctrx','zjm'].find(id=>prefs.voices[id])||'ljy';
speakLine({who:testWho,text:testLines[testWho],ja:testJa[testWho],tts:{zh:testLines[testWho],'zh-Hant':testLines[testWho],ja:testJa[testWho],en:'Hello, can you hear me?',ko:'여보세요, 들리나요?',fr:'Allô, tu m\'entends ?',de:'Hallo, hörst du mich?',es:'Hola, ¿me escuchas?',ru:'Алло, ты меня слышишь?'}[langOf(prefs.voiceLang)]});
};
document.getElementById('btnResetSave').onclick=()=>{
if (!confirm('重置存档？好感、对话记录、位置和名字性别都会清掉，API 配置保留。')) return;
resetting=true; // 先上锁：location.reload 卸载时 visibilitychange 会触发 saveState，不上锁会把对话/位置写回去
['xyl3d_aff','xyl3d_hist','xyl3d_log','xyl3d_pos','xyl3d_player','xyl3d_guilt','xyl3d_crashlog',
'xyl3d_giftbag','xyl3d_gift','xyl3d_bagitems','xyl3d_equipped','xyl3d_gunTaken',
'xyl3d_cat_aff','xyl3d_doupi_aff','xyl3d_shiba_aff','xyl3d_cat_aff_crash','xyl3d_doupi_aff_crash','xyl3d_shiba_aff_crash'
].forEach(k=>{ try{ localStorage.removeItem(k); }catch(e){} });
location.reload();
};
// 剧情记录面板
document.getElementById('btnLog').onclick=()=>{
const list=document.getElementById('logList');
if (!logEntries.length) list.innerHTML='<div class="empty">'+dynT('还没有聊过天，走近她们说说话吧')+'</div>';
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
<div>身高：<b>${profile.heightCm} cm</b></div>
<div>😡 罪恶值：<b>${Math.round(guilt)} / 100（${guiltLabel()}）</b>　撞人撞动物涨，慢慢降，满了全员围殴</div>
<div style="margin-top:8px;color:#d9c6ff;letter-spacing:2px;font-size:13px">💗 好感总览</div>`+
CHARACTERS.map(ch=>`<div><span style="color:${ch.color}">●</span> ${ch.name}　${aff[ch.id]} / 100</div>`).join('');
document.getElementById('profileMask').style.display='flex';
};
const closeProfile=()=>document.getElementById('profileMask').style.display='none';
document.getElementById('btnCloseProfile').onclick=closeProfile;
document.getElementById('btnCloseProfileX').onclick=closeProfile;
document.getElementById('profileMask').addEventListener('pointerdown',e=>{ if(e.target.id==='profileMask') closeProfile(); });
// 手机动作按钮
const bindHold=(id,on,off)=>{
const el=document.getElementById(id);
el.addEventListener('pointerdown',e=>{ e.preventDefault(); on(); el.classList.add('on'); });
const end=()=>{ if(off)off(); el.classList.remove('on'); };
el.addEventListener('pointerup',end); el.addEventListener('pointercancel',end); el.addEventListener('pointerleave',end);
};
bindHold('btnJump',()=>tryJump());
// 跑步键点一下锁定、再点解锁(不用一直按住,方便边摇杆边跑);pointerdown触发,多指触控不被摇杆抢
document.getElementById('btnRun').addEventListener('pointerdown',e=>{
e.preventDefault(); e.stopPropagation();
touchRun=!touchRun;
e.currentTarget.classList.toggle('on',touchRun);
toast(touchRun?'🏃 奔跑锁定，再点一次解锁':'奔跑解锁');
});
// 手机互动键=键盘E,香肠键=键盘F(骑车时是铃铛=键盘B);pointerdown触发免点击延迟,preventDefault防拖视角/双击缩放
const bindTap=(id,fn)=>{ const el=document.getElementById(id);
el.addEventListener('pointerdown',e=>{ e.preventDefault(); e.stopPropagation(); fn(); }); };
bindTap('btnInteract',()=>{ if (started&&!talkingTo){ if (nearestInteract()) doInteract(); else toast('走近人物/小猫/售货机等再点互动'); } });
bindTap('btnFeedCat',()=>{ if (!started||talkingTo) return; if (riding) ringBell(); else feedCat(); });
// 蹲键用pointerdown不用onclick:摇杆手指按住走动时,另一指点蹲也要立刻生效(onclick在多指触控下常被吞)
document.getElementById('btnCrouch').addEventListener('pointerdown',e=>{
e.preventDefault(); e.stopPropagation();
if (riding) return;
crouchToggle=!crouchToggle;
e.currentTarget.classList.toggle('on',crouchToggle);
});
// 自动存档：定时 + 关页面
setInterval(()=>{ if (started) saveState(); },3000);
addEventListener('beforeunload',saveState);
document.addEventListener('visibilitychange',()=>{ if (document.hidden) saveState(); });

/* ---- 全屏与强制横屏 ---- */
const fsBtn=document.getElementById('btnFullscreen');
const FS_OK=!!(document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen);
function isFullscreen(){ return !!(document.fullscreenElement||document.webkitFullscreenElement); }
function syncFullscreenBtn(){
if (!FS_OK){ fsBtn.textContent=dynT('全屏（此浏览器不支持）'); fsBtn.disabled=true; fsBtn.style.opacity=.45; return; }
fsBtn.textContent=dynT(isFullscreen()?'退出全屏':'进入全屏');
const sm=document.getElementById('btnStartFullscreen');
if (sm) sm.textContent=isFullscreen()?dynT('退出全屏'):t('⛶ 全屏游玩');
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
// 人行道 x 范围约 ±(4.4~8.4)，溜达带取 ±(5.3~7.0)；z 以出生点为中心 ±13,四人分段不串段
const ROAM={ nearStop:3.2, modelSpeed:0.95, spriteSpeed:0.6, zRange:13 };
function initRoam(o,ch){
o.roam={ state:'pause', t:0.5+Math.random()*6, target:null, yaw:0, speedK:0.8+Math.random()*0.35, lookYaw:0,
home:[ch.pos[0],ch.pos[1]], side:Math.sign(ch.pos[0])||1, stepPhase:Math.random()*6 };
}
for (const ch of CHARACTERS) initRoam(charObjs[ch.id],ch);
function pickRoamTarget(o,ch){
const r=o.roam, roll=Math.random();
// 作息优先:去该时段该去的地方干自己的事
if(roll<0.55){ const sc=scheduleOf(ch.id);
if(sc){ r.activity=sc.act; r.faceYaw=sc.face;
const x=sc.x+(Math.random()-0.5)*1.4, z=sc.z+(Math.random()-0.5)*3;
if(Math.hypot(x-ch.pos[0],z-ch.pos[1])>1.2) return [x,z];
r.state='pause'; r.t=6+Math.random()*10; return null;}}
// 串门:去找个同学,到了可能聊起来(NPC互聊触发)
if(roll<0.78){ const others=CHARACTERS.filter(c=>c.id!==ch.id&&charObjs[c.id]&&!charObjs[c.id].down);
if(others.length){ const f=others[Math.random()*others.length|0];
r.activity='去找'+f.name; r.visitId=f.id;
return [f.pos[0]+(Math.random()-0.5)*1.6,f.pos[1]+(Math.random()-0.5)*1.6];}}
r.visitId=null; r.activity='沿街散步';
for (let i=0;i<8;i++){
const x=r.side*(5.3+Math.random()*1.7);
const z=THREE.MathUtils.clamp(r.home[1]+(Math.random()*2-1)*ROAM.zRange,-40,42);
if (Math.hypot(x-ch.pos[0],z-ch.pos[1])<3.5) continue;
let clash=false;
for (const c2 of CHARACTERS) if (c2!==ch && Math.hypot(x-c2.pos[0],z-c2.pos[1])<2.2) clash=true;
for (const ob of PROP_OBSTACLES) if (Math.hypot(x-ob[0],z-ob[1])<1.15) clash=true;
if (!clash) return [x,z];
}
return null;
}
function steerMove(o,ch,tx,tz,dt,maxSpeed){
const r=o.roam;
let dx=tx-ch.pos[0], dz=tz-ch.pos[1];
const dist=Math.hypot(dx,dz); if(dist<0.01) return dist;
dx/=dist; dz/=dist;
// 避障:道具/其他人/玩家(骑车冲来时躲开)
let ax=0,az=0;
for(const ob of PROP_OBSTACLES){ const ox=ch.pos[0]-ob[0],oz=ch.pos[1]-ob[1],od=Math.hypot(ox,oz);
if(od<1.3&&od>0.01){ ax+=ox/od*(1.3-od)*1.6; az+=oz/od*(1.3-od)*1.6;}}
for(const c2 of CHARACTERS){ if(c2===ch) continue;
const ox=ch.pos[0]-c2.pos[0],oz=ch.pos[1]-c2.pos[1],od=Math.hypot(ox,oz);
if(od<1.1&&od>0.01){ ax+=ox/od*(1.1-od)*1.2; az+=oz/od*(1.1-od)*1.2;}}
const pd=Math.hypot(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]);
if(riding&&pd<4&&typeof actualSpeed!=='undefined'&&actualSpeed>3){
const ox=ch.pos[0]-player.pos.x,oz=ch.pos[1]-player.pos.z,od=pd||1;
ax+=ox/od*1.4; az+=oz/od*1.4; if(!o._dodged){ o._dodged=true; setExpr(ch.id,'sur'); o.exprResetT=1.2;
setTimeout(()=>o._dodged=false,4000);}}
let vx=dx+ax, vz=dz+az; const vl=Math.hypot(vx,vz)||1; vx/=vl; vz/=vl;
const arrive=Math.min(1,dist/1.4); // 接近目标减速,不冲过头打转
const speed=maxSpeed*(0.35+0.65*arrive);
r.vx=(r.vx||0)+(vx*speed-(r.vx||0))*Math.min(1,dt*4);
r.vz=(r.vz||0)+(vz*speed-(r.vz||0))*Math.min(1,dt*4);
ch.pos[0]=THREE.MathUtils.clamp(ch.pos[0]+r.vx*dt,-7.6,7.6);
ch.pos[1]=THREE.MathUtils.clamp(ch.pos[1]+r.vz*dt,-42,52);
const wantYaw=Math.atan2(r.vx,r.vz);
let dy=wantYaw-r.yaw; dy=Math.atan2(Math.sin(dy),Math.cos(dy));
r.yaw+=THREE.MathUtils.clamp(dy,-2.4*dt,2.4*dt);
r.stepPhase+=dt*Math.hypot(r.vx,r.vz)*3.4;
return dist;
}
// 返回本帧状态：'walk' / 'idle'
function updateRoam(o,ch,dt){
const r=o.roam;
const distPlayer=Math.hypot(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]);
// 邀请同行:跟在玩家侧后方,远了小跑追,近了停下看玩家
if(followId===ch.id&&started&&deathSeqT<0&&!mobActive){
r.activity='陪玩家同行散步';
if(talkingTo===ch.id){ r.vx=r.vz=0; return 'idle';}
const back=1.35, sideOff=0.75;
const tx=player.pos.x+Math.sin(player.yaw)*back+Math.cos(player.yaw)*sideOff;
const tz=player.pos.z+Math.cos(player.yaw)*back-Math.sin(player.yaw)*sideOff;
const d=Math.hypot(tx-ch.pos[0],tz-ch.pos[1]);
if(d<0.55){ r.vx=r.vz=0;
r.yaw=Math.atan2(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]); return 'idle';}
const sp=d>6?3.4:d>3?2.2:1.25;
steerMove(o,ch,tx,tz,dt,sp); return 'walk';
}
// NPC互聊中:站定面对对方
if(npcChat&&(npcChat.a===ch.id||npcChat.b===ch.id)&&!groupChat){
const other=CHARACTERS.find(c=>c.id===(npcChat.a===ch.id?npcChat.b:npcChat.a));
if(other){ r.yaw=Math.atan2(other.pos[0]-ch.pos[0],other.pos[1]-ch.pos[1]); r.vx=r.vz=0;}
return 'idle';
}
const mustStop = talkingTo===ch.id || (groupChat&&groupChat.includes(ch.id)) || (started && distPlayer<ROAM.nearStop &&!riding);
if (mustStop){ r.state='pause'; r.t=Math.max(r.t,1.2); r.vx=r.vz=0;
if(distPlayer<ROAM.nearStop) r.yaw=Math.atan2(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]);
return 'idle';}
r.t-=dt;
if (r.state==='pause'){
// 停着干自己的事:朝作息点方向,偶尔瞥玩家/猫
if(r.faceYaw!==undefined&&Math.random()<dt*0.5){
let dy=r.faceYaw-r.yaw; dy=Math.atan2(Math.sin(dy),Math.cos(dy));
r.yaw+=THREE.MathUtils.clamp(dy,-1.2*dt,1.2*dt);}
if (r.t<=0){ r.target=pickRoamTarget(o,ch);
if(!r.target){ if(r.state!=='pause')r.state='pause'; r.t=Math.max(r.t,4+Math.random()*6); return 'idle';}
r.state='walk'; r.walkT=0; r.speedK=0.85+Math.random()*0.3;}
else return 'idle';
}
if (r.state==='walk' && r.target){
// 串门目标跟着同学走
if(r.visitId){ const f=CHARACTERS.find(c=>c.id===r.visitId);
if(f) r.target=[f.pos[0]+0.9,f.pos[1]+0.6];}
const dist=Math.hypot(r.target[0]-ch.pos[0],r.target[1]-ch.pos[1]);
if (dist<0.35){ r.state='pause'; r.vx=r.vz=0;
const sc=scheduleOf(ch.id);
r.t=r.visitId?5+Math.random()*6:(Math.random()<0.25?10+Math.random()*10:4+Math.random()*7);
if(sc&&Math.hypot(sc.x-ch.pos[0],sc.z-ch.pos[1])<3){ r.activity=sc.act; r.faceYaw=sc.face;}
r.target=null; r.visitId=null; return 'idle';}
r.walkT=(r.walkT||0)+dt;
if (r.walkT>22){ r.state='pause'; r.t=2+Math.random()*4; r.target=null; r.vx=r.vz=0; return 'idle';}
const base=(o.model&&prefs.charMode!=='sprite'?ROAM.modelSpeed:ROAM.spriteSpeed)*r.speedK;
steerMove(o,ch,r.target[0],r.target[1],dt,base);
return 'walk';
}
return 'idle';
}

/* ================= 主循环 ================= */
const clock=new THREE.Clock();
const _qw=new THREE.Quaternion(),_qr=new THREE.Quaternion(),_axis=new THREE.Vector3(); // 骨骼偏移复用临时量,零分配
const _upV=new THREE.Vector3(0,1,0),_fwdV=new THREE.Vector3(),_latV=new THREE.Vector3(),_mouthV=new THREE.Vector3(),_handV=new THREE.Vector3(); // GPT优化4:每帧向量复用
let _envT=0,_frameN=0,_dynAcc=0,_dynN=0;
let _shadowLastT=-9,_shadowLastOff=[0,0,0]; window.__shadowUpdates=0;
const _sunDir=new THREE.Vector3(),_sunU=new THREE.Vector3(),_sunV=new THREE.Vector3(),_shadowCenter=new THREE.Vector3();
const projV=new THREE.Vector3();
function tick(){
requestAnimationFrame(tick);
const dt=Math.min(clock.getDelta(),0.1);
const t=clock.elapsedTime;
if (started){ // 时间自然流逝:昼夜循环渐变推进,路灯随之亮灭
envClock=(envClock+dt)%ENV_CYCLE;
_envT=(_envT||0)+dt; if(_envT>=0.12){ _envT=0; applyEnv({ambient:false}); } // 昼夜渐变8Hz足够,不每帧遍历灯光
else if(window.__celFollow) window.__celFollow(); // 节流间隙日月仍跟相机,不游泳
const todNow=envBlendAt(envClock).tod;
if (todNow!==prefs.timeOfDay){ prefs.timeOfDay=todNow; savePrefs();
const sel=document.getElementById('cfgTimeOfDay'); if (sel) sel.value=todNow;
try{ syncAmbientVol(); }catch(e){} }
}
if (!started){ // 开始前缓慢环绕展示
camera.position.set(Math.sin(t*0.07)*7.5, 2.6, 15+Math.cos(t*0.07)*3);
camera.lookAt(0,1.4,-2);
} else { if(pendingYaw||pendingPitch){ player.yaw+=pendingYaw;
 player.pitch=THREE.MathUtils.clamp(player.pitch+pendingPitch,-0.9,0.9); pendingYaw=pendingPitch=0; }
 updatePlayer(dt); }
if(_frameN%2===0){ updatePrecip(dt*2,t); updateParticles(dt*2,t); } // 粒子隔帧刷新累计dt updateCat(deathSeqT>=0?0:dt); updatePigeons(deathSeqT>=0?0:dt,t); // 死亡演出:动物停住不动
updateBike(); if(_frameN%2===0) updateInteractTip(); updateInteractAnims(dt); updateEquip(dt,t);
if(started&&!mobActive&&deathSeqT<0&&playerHp<100){ playerHp=Math.min(100,playerHp+dt*1.5); renderPlayerHp(); }
if(started&&guilt>0&&!mobActive){ guilt=Math.max(0,guilt-dt/18);
if(Math.floor(guilt)!==Math.floor(guilt+dt/18)){ saveGuilt(); renderAff();}}
if(started&&mobActive&&deathSeqT<0){
if(mobAttackersAlive()<=0) stopMobNoAttackers(); // 所有人都死了:立刻停打,不再扣罪恶/震屏
else { mobT+=dt; mobHitT+=dt; mobPunchT+=dt;
guilt=Math.max(0,guilt-dt*3.4);
crashShakeT=Math.max(crashShakeT,0.18);
if(mobPunchT>=0.55){ mobPunchT=0; playerHp=Math.max(0,playerHp-2); renderPlayerHp(); if(typeof sfxMobHit==='function') sfxMobHit(); flashHitVignette(); }
if(mobHitT>=5){ mobHitT=0; for(const ch of CHARACTERS) addAff(ch.id,-1); renderAff();}
else if(Math.floor(mobT*2)!==Math.floor((mobT-dt)*2)) renderAff();
if(guilt<=0||playerHp<=0) deathReset(); }}
// 方向光阴影相机跟随玩家：影子始终罩住周边，贴图密度不浪费在远处
updateLampPool(); updateCulling(dt);
_frameN=(_frameN||0)+1;
// GPT优化3:阴影按运动刷新(近处有人动/玩家动15Hz,静止4Hz),替固定隔帧的跳步;太阳方向大变强制刷
{
 let shadowMoving=(typeof actualSpeed!=='undefined'&&actualSpeed>0.05)||mobActive||deathSeqT>=0;
 if(!shadowMoving) for(const ch of CHARACTERS){ const o=charObjs[ch.id];
  if(o&&(o.crash||o.down||(o.roam&&o.roam.state==='walk'))&&Math.hypot(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1])<22){ shadowMoving=true; break; } }
 const offMoved=Math.hypot(sunOffset[0]-_shadowLastOff[0],sunOffset[1]-_shadowLastOff[1],sunOffset[2]-_shadowLastOff[2]);
 if(t-_shadowLastT>=(shadowMoving?0.067:0.25)||offMoved>0.6){
  renderer.shadowMap.needsUpdate=true; _shadowLastT=t; _shadowLastOff=[sunOffset[0],sunOffset[1],sunOffset[2]];
  window.__shadowUpdates++; }
}
// 动态分辨率:统计帧耗时,持续慢降DPR保流畅,持续快升回
_dynAcc=(_dynAcc||0)+dt; _dynN=(_dynN||0)+1;
if(_dynN>=30){ const avg=_dynAcc/_dynN; _dynAcc=0; _dynN=0;
 if(avg>0.030&&dynDpr>dynDprFloor){ dynDpr=Math.max(dynDprFloor,+(dynDpr-0.05).toFixed(2)); renderer.setPixelRatio(dynDpr); }
 else if(avg<0.020&&dynDpr<dynDprCap){ dynDpr=Math.min(dynDprCap,+(dynDpr+0.1).toFixed(2)); renderer.setPixelRatio(dynDpr); } }
// GPT优化3:阴影相机texel snapping,覆盖中心对齐阴影贴图像素格,静态建筑影子边缘不闪
_sunDir.set(sunOffset[0],sunOffset[1],sunOffset[2]).normalize();
_sunU.crossVectors(_sunDir,_upV); if(_sunU.lengthSq()<0.001)_sunU.set(1,0,0); _sunU.normalize();
_sunV.crossVectors(_sunDir,_sunU).normalize();
_shadowCenter.set(player.pos.x,0,player.pos.z);
{
 const cam=sunLight.shadow.camera, ms=sunLight.shadow.mapSize.x;
 const tx=(cam.right-cam.left)/ms, ty=(cam.top-cam.bottom)/ms;
 const du=Math.round(_shadowCenter.dot(_sunU)/tx)*tx-_shadowCenter.dot(_sunU);
 const dv=Math.round(_shadowCenter.dot(_sunV)/ty)*ty-_shadowCenter.dot(_sunV);
 _shadowCenter.addScaledVector(_sunU,du).addScaledVector(_sunV,dv);
}
sunLight.position.set(_shadowCenter.x+sunOffset[0],sunOffset[1],_shadowCenter.z+sunOffset[2]);
sunLight.target.position.copy(_shadowCenter);
sunLight.target.updateMatrixWorld();
for (const ch of CHARACTERS){
const o=charObjs[ch.id];
// 人物走动：更新 ch.pos（对话距离/名字牌/点击判定都跟随），group 跟着平移
if(o.crashCd>0)o.crashCd-=dt;
if(o.exprResetT>0){ o.exprResetT-=dt; if(o.exprResetT<=0&&!o.crash) setExpr(ch.id,'nrm'); }
let roamState=(window.__noRoam||o.crash||o.down)? 'idle' : updateRoam(o,ch,dt);
if(mobActive&&!o.crash&&!o.down){ const idx=CHARACTERS.indexOf(ch), ang=idx/CHARACTERS.length*Math.PI*2+mobT*0.22;
const tx=THREE.MathUtils.clamp(player.pos.x+Math.cos(ang)*1.55,-7.4,7.4);
const tz=THREE.MathUtils.clamp(player.pos.z+Math.sin(ang)*1.55,-42,54);
const dx=tx-ch.pos[0],dz=tz-ch.pos[1],d=Math.hypot(dx,dz);
if(d>0.12){ const sp=Math.min(d,4.4*dt); ch.pos[0]+=dx/d*sp; ch.pos[1]+=dz/d*sp; roamState='walk';}
else roamState='idle';
o.roam.yaw=Math.atan2(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]);
o.mobKick=Math.max(0,Math.sin(mobT*5.2+idx*1.7));
} else o.mobKick=0;
if(o.crash) updateCharCrash(o,ch,dt);
let hopY=0;
if(o.startleT>0){ o.startleT-=dt;
hopY=Math.sin(Math.max(0,1-o.startleT/0.5)*Math.PI)*0.22; // 吓一跳原地蹦
if(o.startleT<=0){ setExpr(ch.id,'ann'); showCrashBubble(o,'💢',1600); o.exprResetT=2.2; } }
o.group.position.set(ch.pos[0]+Math.sin(o.roam.yaw)*(o.mobKick||0)*0.34,0.14+(o.crashY||0)+hopY+(o.mobKick||0)*0.10,ch.pos[1]+Math.cos(o.roam.yaw)*(o.mobKick||0)*0.34);
if(o.down){ o.downT-=dt; o.downFallT=Math.min(1,(o.downFallT||0)+dt*1.6);
const fk=o.downFallT, fe=fk<0.72? (fk/0.72)*(fk/0.72) : 1+Math.sin((fk-0.72)/0.28*Math.PI)*0.045; // 加速倒下+落地小回弹
o.group.rotation.x=-1.48*fe;
if(o.downT<=0){ o.down=false; o.hp=50; o.downFallT=0; o.group.rotation.x=0; setExpr(ch.id,'nrm'); if(typeof sfxGetUp==='function')sfxGetUp(); toast('💫 '+ch.name+'摇摇晃晃爬起来了…'); } }
else if(o.group.rotation.x) o.group.rotation.x*=Math.max(0,1-dt*6);
if(o.model) o.model.rotation.x=-(o.mobKick||0)*0.28;
// Y 轴 billboard；立绘走动时轻微上下浮动+左右摇模拟步伐（幅度小，不飘）
o.plane.rotation.y=Math.atan2(camera.position.x-ch.pos[0], camera.position.z-ch.pos[1]);
if (roamState==='walk' && !(o.model&&prefs.charMode!=='sprite')){
o.plane.position.y=o.baseY+Math.abs(Math.sin(o.roam.stepPhase))*0.035;
o.plane.rotation.z=Math.sin(o.roam.stepPhase)*0.022;
} else { o.plane.position.y=o.baseY; o.plane.rotation.z=0; }
if (o.model){
 // 真模型朝向(o.baseYaw 是唯一真值,model.rotation.y=baseYaw+小动作偏移):
 // 溜达朝移动方向;停下保持原朝向不追玩家;只有对话中才转身面向玩家。
 // 旧 bug:左右张望小动作每帧往 rotation.y 累加 k*0.45,转速封顶拉不回=原地转圈
 const facePlayer = talkingTo===ch.id || (groupChat&&groupChat.includes(ch.id)) || followId===ch.id;
const npcPartner=(npcChat&&(npcChat.a===ch.id||npcChat.b===ch.id))?CHARACTERS.find(c=>c.id===(npcChat.a===ch.id?npcChat.b:npcChat.a)):null;
 const targetYaw=window.__faceYaw??(npcPartner&&!groupChat? Math.atan2(npcPartner.pos[0]-ch.pos[0],npcPartner.pos[1]-ch.pos[1]): facePlayer&&roamState!=='walk'? Math.atan2(player.pos.x-ch.pos[0], player.pos.z-ch.pos[1]) : o.roam.yaw);
 if (o.baseYaw===undefined) o.baseYaw=o.model.rotation.y;
 let dy=targetYaw-o.baseYaw;
 dy=Math.atan2(Math.sin(dy),Math.cos(dy));
 if (Math.abs(dy)>0.02) o.baseYaw+=THREE.MathUtils.clamp(dy,-2.0*dt,2.0*dt); // 死区防抖,步长不超差值不震荡
 else o.baseYaw+=dy; // 对齐后纹丝不动
 if (facePlayer) o.roam.yaw=o.baseYaw; // 同步溜达朝向,起步不猛转
 // 随机小动作：停下时偶尔歪头/左右张望/小幅蹦一下，别整齐划一(偏移量绝对值,不累加)
 let microYaw=0;
 if (roamState!=='walk' && talkingTo!==ch.id){
   o.microT=(o.microT??(2+Math.random()*7))-dt;
   if (o.microT<=0){ o.microT=3.5+Math.random()*8;
     o.micro={kind:['tilt','lookL','lookR','bounce'][Math.random()*4|0],t:0,dur:0.9+Math.random()*0.9}; }
 }
 if (o.micro){ const m=o.micro; m.t+=dt; const k=Math.sin(Math.min(1,m.t/m.dur)*Math.PI);
   if (m.kind==='tilt') o.model.rotation.z=k*0.07;
   else if (m.kind==='bounce') o.model.position.y+=Math.abs(Math.sin(m.t*9))*0.03*k;
   else microYaw=(m.kind==='lookL'?-1:1)*k*0.45; // 张望完自动回正,不污染 baseYaw
   if (m.t>=m.dur){ o.micro=null; o.model.rotation.z=0; microYaw=0; } }
 o.model.rotation.y=o.baseYaw+microYaw;
 // mixer 更新前先还原骨骼到上一帧动画姿态：否则 mixer 会把叠加的偏移
 // 当成原始姿态保留，偏移被重复叠加一遍（脚外旋实测 16° 变 32°，脚尖外翻过头像反着）
 if(!o.offsetBones) o.offsetBones=[o.footL,o.footR,o.upLegL,o.upLegR,o.shinL,o.shinR,o.armL,o.armR,o.foreL,o.foreR,o.handL,o.handR,o.head,o.neck,o.spine].filter(Boolean);
 const offsetBones=o.offsetBones;
 if (o.poseSaved) for (const [bone,q] of o.poseSaved) bone.quaternion.copy(q);
 if (o.mixer){ const _md=Math.hypot(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]);
   const _step=(talkingTo===ch.id||_md<18)?1:_md<35?3:6; // 远处动画降频,累计dt补齐不慢动作
   o._mixAcc=(o._mixAcc||0)+dt; o._mixN=(o._mixN||0)+1;
   if(o._mixN>=_step){ const _mdt=o._mixAcc; o._mixAcc=0; o._mixN=0;
     o.mixer.update(deathSeqT>=0?0:(o.down?_mdt*Math.max(0,1-(o.downFallT||0)*1.4):_mdt)); } } // 倒地后动画渐停
 if(!o.poseSaved||o.poseSaved.length!==offsetBones.length) o.poseSaved=offsetBones.map(b=>[b,new THREE.Quaternion()]);
 for(let i=0;i<offsetBones.length;i++){ o.poseSaved[i][0]=offsetBones[i]; o.poseSaved[i][1].copy(offsetBones[i].quaternion); }
 // 世界轴换算到骨骼本地轴再叠偏移（骨骼本地轴与世界轴不一致，直接绕本地轴无效）
 const applyWorldRot=(bone,worldAxis,deg)=>{
   if (!bone||!deg) return;
   bone.getWorldQuaternion(_qw);
   _axis.copy(worldAxis).applyQuaternion(_qw.invert()).normalize();
   bone.quaternion.multiply(_qr.setFromAxisAngle(_axis,deg*0.0174532925));
 };
 // 脚尖外旋修正内八
 if (o.footL && o.footR){
   const targetDeg=window.__footOutDeg??(FOOT_OUT_DEG[o.curAnim]??6);
   o.footDegCur=(o.footDegCur??targetDeg)+(targetDeg-(o.footDegCur??targetDeg))*Math.min(1,dt*6);
   applyWorldRot(o.footL,_upV,o.footDegCur);
   applyWorldRot(o.footR,_upV,-o.footDegCur);
 }
 // 待机/说话内八站姿：大腿内旋+内收（膝盖微内扣靠拢）、小腿内旋，脚尖由 FOOT_OUT_DEG 负值微内八
 const legInTgt=LEG_IN[o.curAnim]??0;
 o.legInCur=(o.legInCur??legInTgt)+(legInTgt-(o.legInCur??legInTgt))*Math.min(1,dt*5);
 if (o.legInCur>0.01 && o.upLegL && o.upLegR){
   const k=o.legInCur, upY=_upV;
   const fwd0=_fwdV.set(Math.sin(o.model.rotation.y),0,Math.cos(o.model.rotation.y));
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
   const fwd=_fwdV.set(Math.sin(o.model.rotation.y),0,Math.cos(o.model.rotation.y));
   const lat=_latV.set(fwd.z,0,-fwd.x); // 角色左侧方向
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
 const emoOn=(((talkingTo===ch.id||(npcChat&&npcChat.speaker===ch.id)||(o.actUntil&&performance.now()<o.actUntil)) && prefs.charMode!=='sprite'))?1:0;
 o.emoAmt=(o.emoAmt??0)+(emoOn-(o.emoAmt??0))*Math.min(1,dt*4.5);
 if (o.emoAmt>0.01){
   const tgt=emoPoseFor(ch.id,o.emoExpr||'nrm');
   if (!o.emoCur){ o.emoCur={}; for (const k of EMO_KEYS) o.emoCur[k]=0; }
   for (const k of EMO_KEYS) o.emoCur[k]+=(tgt[k]-o.emoCur[k])*Math.min(1,dt*6);
   const e=o.emoCur, k=o.emoAmt;
   const fwdE=_fwdV.set(Math.sin(o.model.rotation.y),0,Math.cos(o.model.rotation.y));
   const latE=_latV.set(fwdE.z,0,-fwdE.x);
   const upE=_upV;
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
 const lookOn=(((talkingTo===ch.id||(groupChat&&groupChat.includes(ch.id))) && prefs.charMode!=='sprite'))?1:0;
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
   const fwdL=_fwdV.set(Math.sin(o.model.rotation.y),0,Math.cos(o.model.rotation.y));
   const latL=_latV.set(fwdL.z,0,-fwdL.x), upL=_upV;
   const k=o.lookAmt;
   if (o.neck){ applyWorldRot(o.neck,upL,o.lookYawCur*0.35*k);
     applyWorldRot(o.neck,latL,-o.lookPitchCur*0.3*k); }
   if (o.head){ applyWorldRot(o.head,upL,o.lookYawCur*0.65*k);
     applyWorldRot(o.head,latL,-o.lookPitchCur*0.7*k); }
 }
 // 喂香肠动画：从玩家手边递到嘴边，嚼动（头/身体小幅点头）后收回
 if (feedState && feedState.id===ch.id){
   const ft=(performance.now()-feedState.t0)/1000;
   if (ft>3.4){ feedState=null; sausage.visible=false; }
   else{
     sausage.visible=true;
     const yaw=o.model.rotation.y;
     const mouth=_mouthV.set(ch.pos[0]+Math.sin(yaw)*0.17,0.14+ch.height*0.885,ch.pos[1]+Math.cos(yaw)*0.17);
     const hand=_handV.copy(camera.position); hand.y-=0.28;
     const k=ft<0.7? ft/0.7 : ft>2.7? Math.max(0,1-(ft-2.7)/0.7) : 1;
     const ease=k*k*(3-2*k);
     sausage.position.lerpVectors(hand,mouth,ease);
     if (ft>=0.7&&ft<=2.7) sausage.position.y+=Math.abs(Math.sin(ft*9))*0.012; // 咀嚼小抖
     sausage.lookAt(mouth.x+Math.sin(yaw),mouth.y,mouth.z+Math.cos(yaw));
     sausage.rotateX(Math.PI/2); // 胶囊长轴对准嘴
     if (ft>=0.7&&ft<=2.7) o.model.position.y+=Math.abs(Math.sin(ft*9))*0.01;
   }
 }
 // 非平常表情时切待机作底子叠立绘情绪姿势（说话手势会把姿势搅乱）；平常表情照常说话手势
 if (!window.__forceAnim) playModelAnim(o,
   o.crash? 'idle': (talkingTo===ch.id||(npcChat&&npcChat.speaker===ch.id))? ((o.emoExpr&&o.emoExpr!=='nrm'&&o.actions&&o.actions.idle)?'idle':'talk')
   : roamState==='walk'? 'walk' : 'idle');
}
camera.updateMatrixWorld(true); // 同帧刷新,名字牌/气泡不滞后一帧
// 名字牌投影
projV.set(ch.pos[0], 0.14+(o.crashY||0)+ch.height+(SPRITE_MODE==='local'?0.24:0.02), ch.pos[1]).project(camera);
const behind=projV.z>1;
o.plate.style.opacity=behind?0:1;
o.plate.style.transform=`translate(${((projV.x*0.5+0.5)*innerWidth).toFixed(1)}px,${((-projV.y*0.5+0.5)*innerHeight).toFixed(1)}px) translate(-50%,-100%)`;
const d=Math.hypot(player.pos.x-ch.pos[0],player.pos.z-ch.pos[1]);
o.plate.classList.toggle('near', started &&!talkingTo && d<3.4);
if (prefs.npcHpOn===true){ const _hb=o.plate.querySelector('.npchp i');
if(_hb){ const _hp=Math.max(0,Math.min(100,o.hp===undefined?100:o.hp));
_hb.style.transform='scaleX('+(_hp/100)+')';
_hb.style.background=_hp>50?'linear-gradient(90deg,#7be495,#2fbf71)':_hp>25?'linear-gradient(90deg,#ffd76a,#ff9a3d)':'linear-gradient(90deg,#ff7a7a,#e04a4a)'; } }
if (o.bubble){
if (o.bubble.classList.contains('on') && o.bubbleUntil && performance.now()>o.bubbleUntil){
o.bubble.classList.remove('on');
if (o.bubbleExpr==='sur' && o.emoExpr==='sur') o.emoExpr='nrm';
}
if (o.bubble.classList.contains('on')){
projV.set(ch.pos[0],0.14+(o.crashY||0)+ch.height+0.34,ch.pos[1]).project(camera);
o.bubble.style.opacity=projV.z>1?0:1;
o.bubble.style.left=((projV.x*0.5+0.5)*innerWidth+42)+'px';
o.bubble.style.top=((-projV.y*0.5+0.5)*innerHeight)+'px';
} else o.bubble.style.opacity=0; // 内联 opacity 必须同步清，否则摘 class 后气泡还留着
}
if(o.speech){
if(o.speechUntil&&performance.now()>o.speechUntil){ o.speech.classList.remove('on'); o.speech.style.opacity=0;}
else if(o.speech.classList.contains('on')){
projV.set(ch.pos[0],0.14+(o.crashY||0)+ch.height+0.42,ch.pos[1]).project(camera);
o.speech.style.opacity=projV.z>1?0:1;
o.speech.style.left=((projV.x*0.5+0.5)*innerWidth)+'px';
o.speech.style.top=((-projV.y*0.5+0.5)*innerHeight)+'px';
}
}
}
if(started) updateNpcSocial(dt);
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
window.__game={player, camera, frameDialog, aff, prefs, openDialog, closeDialog, setExpr, charObjs, playModelAnim, applyCharMode, applyEnv, playTurn, emoPoseFor,
start:()=>document.getElementById('btnStart').click(),
get started(){return started;}, get cfg(){return cfg;},
get profile(){return profile;}, systemPrompt, cat, doupi, shiba, cats, pigeons, petCat, feedCat, nearestCat, doInteract, nearestInteract, get catAff(){return cat.aff;}, get doupiAff(){return doupi.aff;}, get shibaAff(){return shiba.aff;}, get sitting(){return sitting;}, get gift(){return giftBag;}, get guilt(){return guilt;}, set guilt(v){guilt=v;}, get mobActive(){return mobActive;}, recordCrash, startMob, deathReset, scareWithGun, shootGun, pickupGun, equipItem, get equipped(){return equipped;}, get bagItems(){return bagItems;}, get gunPickup(){return gunPickup;}, damageChar, damageAnimal, crashLog:()=>crashLog, shopSpots, treeGroups, lampSpots,
get viewMode(){return viewMode;}, tryJump,
get stamina(){return stamina;}, get playerHp(){return playerHp;}, set playerHp(v){playerHp=v; renderPlayerHp();}, get exhausted(){return exhausted;},
get jumpY(){return jumpY;}, get grounded(){return grounded;},
get crouchAmt(){return crouchAmt;}, get logEntries(){return logEntries;},
get prefs(){return prefs;}, speakLine, stopVoice, saveState, get eyeH(){return EYE_H;}, get heightCm(){return profile.heightCm;},
get talkingTo(){return talkingTo;}, get followId(){return followId;}, get npcChat(){return npcChat;}, get groupChat(){return groupChat;}, behaviorLog:()=>behaviorLog, recordBehavior, toggleInvite, shoutName, startNpcChat, executeAction, activityText, playerDetailText, feedSausage, get feedState(){return feedState;}, bike, ringBell, applyFaceTex, get riding(){return riding;},
bikeCrashCheck, setRiding:v=>{riding=!!v;}, askAI, parseTurnJSON, validateTurnLang, langMatches, detectLang, histories};
