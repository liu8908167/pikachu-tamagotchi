// Stateless rules shared by the room, the trail and the regression tests.
const Life = (() => {
  const axes = ['探索','社交','活力','分享'];
  const events = [
    ['花瓣下的腳印','一串小腳印消失在灌木邊。皮卡丘探出頭來。','撥開花叢','發現一小片藍傘布',0,'等牠出來','小鳥跳上了傘尖',1],
    ['迷路的紙船','有艘紙船卡在岸邊，船身畫著一顆星。','推回湖面','紙船載著祝福出航',3,'收進背包','收藏一張星星船票',0],
    ['會唱歌的樹','風一吹，枝葉間傳來叮叮聲。','搖一搖','學會了風鈴的節拍',2,'靠著聽','記住午後的風聲',0],
    ['最後一顆樹果','一隻小鳥也盯上了那顆紅果子。','分牠一半','交到一位小鳥朋友',3,'留籽種下','在路旁種下小樹',0],
    ['櫻花捉迷藏','花叢裡有一雙耳朵跟著牠搖晃。','跑過去找','原來是自己的倒影',2,'揮揮手','拍到同步揮手的倒影',1],
    ['山頂閃了一下','遠方有人用鏡子傳來一道光。','回應暗號','收到三次閃光問候',1,'仔細觀察','找到了山坡的觀景台',0]
  ];
  const day = () => new Date(Date.now()+28800000).toISOString().slice(0,10);
  function defaults() {
    return {source:'新的試玩進度',traits:[50,50,50,50],history:[],photos:[],seen:[],trips:0,
      habits:{dry:[],wet:[]},trip:null,feet:false,last:'',today:null};
  }
  function daily(p){
    if(p.today?.date!==day())p.today={date:day(),changed:[0,0,0,0],done:[],trips:0};
    return p.today;
  }
  function learn(p,id,axis,delta){
    const d=daily(p);
    if(d.done.includes(id))return;
    const n=Math.min(3-d.changed[axis],Math.abs(delta));
    d.done.push(id);
    d.changed[axis]+=n;
    p.traits[axis]=Math.max(0,Math.min(100,p.traits[axis]+Math.sign(delta)*n));
  }
  function reward(p){return [20,20,10][daily(p).trips++]||0}
  function start(p){
    if(p.trip)return p.trip;
    const eligible=events.map((_,i)=>i).filter(i=>!p.seen.slice(-3).includes(i));
    const fresh=eligible.filter(i=>!p.seen.includes(i));
    const pool=fresh.length?fresh:eligible;
    const weights=pool.map(i=>1+(p.traits[events[i][4]]>50?0.5:0));
    let roll=Math.random()*weights.reduce((a,b)=>a+b,0);
    const event=pool[weights.findIndex(w=>(roll-=w)<0)]??pool[0];
    return p.trip={steps:[],event,result:'',rain:p.trips%2===0};
  }
  function step(p,wet){
    const t=p.trip;
    if(!t||t.steps.length>=3)return;
    t.steps.push(wet);
    learn(p,wet?'splash':'umbrella',2,wet?2:-2);
    learn(p,wet?'jump':'watch',0,wet?1:-1);
  }
  function choose(p,second){
    const t=p.trip;
    if(!t||t.steps.length!==3||t.result)return;
    const e=events[t.event];
    t.result=e[second?6:3];
    learn(p,'event'+t.event,e[second?7:4],2);
    learn(p,'approach'+t.event,second?1:3,-1);
    p.seen.push(t.event);p.seen=p.seen.slice(-24);
    p.last=t.result;
  }
  function finish(p){
    const t=p.trip;
    if(!t?.result)return null;
    const wet=t.steps.filter(Boolean).length;
    const habit=p.habits[wet>=2?'wet':'dry'];
    if(!habit.includes(day()))habit.push(day());
    if(habit.length>7)habit.shift();
    p.feet=wet>0;p.trips++;p.trip=null;
    const note=(wet?'踩了 '+wet+' 個水窪':'撐傘繞過三個水窪')+'，'+t.result+'。';
    p.history.unshift(note);p.history.length=Math.min(12,p.history.length);
    return {wet,note,coins:reward(p)};
  }
  return {axes,events,day,defaults,learn,reward,start,step,choose,finish};
})();
if(typeof module!=='undefined')module.exports=Life;
