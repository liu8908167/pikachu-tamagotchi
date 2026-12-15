const Trail = (() => {
  const $ = id => document.getElementById(id);
  const zones = {
    home: {src:'../assets/room-empty.jpg?v=7',alt:'皮卡丘的溫馨日式房間',spawn:[48,78]},
    sakura: {src:'sakura.png',alt:'雨後的櫻花小徑與富士山',spawn:[58,65],water:[[22,59],[76,68],[41,81]]}
  };
  const profile = () => state.expedition;
  const current = () => profile()?.trip;
  const active = () => !!current();
  let busy=false, lastShot=0;
  function prepare(){
    state.expedition={...Life.defaults(),...state.expedition};
  }
  function button(parent,label,fn,kind=''){
    const b=document.createElement('button');
    b.type='button';b.textContent=label;b.className='choice '+kind;
    b.onclick=()=>{SoundFX.tap();fn()};
    parent.append(b);
    return b;
  }
  function text(parent,content,cls='vtext'){
    const el=document.createElement('p');el.className=cls;
    el.textContent=content;parent.append(el);return el;
  }
  function homeHud(){
    $('coupleLabel').textContent='性格';
    $('book').textContent=profile().feet?'擦腳丫':'旅行手帳';
    $('go').textContent=profile().trips?'🌸 再去小徑':'🌸 探索櫻花小徑';
  }
  function favorite(candidates){
    const [curiosity,social,vigor,sharing]=profile().traits;
    const options=[
      [curiosity>=50?'window':'woven_cushion',curiosity],
      [social>=50?'rug_front':'left_tatami',social],
      [vigor>=50?'rug_right':'front_pillow',vigor],
      [sharing>=50?'desk':'woven_cushion',sharing]
    ];
    const pool=candidates.slice();
    for(const [key,value] of options){
      if(candidates.includes(key)&&value!==50)pool.push(...Array(1+Math.floor(Math.abs(value-50)/4)).fill(key));
    }
    if(profile().trips&&candidates.includes('window'))pool.push('window','window');
    return pool[Math.floor(Math.random()*pool.length)];
  }
  function remember(key){
    const p=profile();
    if(p.feet)return '腳丫濕濕的…';
    if(key==='window'&&p.trips)return p.habits.wet.length>=3?'又想去踩水了！':p.habits.dry.length>=3?'帶上小傘吧！':'還記得那片櫻花嗎？';
    if(key==='desk'&&p.last)return p.last;
    if(key==='rug_front'&&p.traits[1]>50)return '一起玩嘛！';
    if(key==='front_pillow'&&p.traits[2]<50)return '躺著聽雨聲…';
  }
  function wipe(){
    if(!profile().feet)return;
    profile().feet=false;
    applyDeltas(state,{hygiene:10,bond:3});addDiary('擦乾小腳丫，牠把毛巾捲成了一顆球。');
    SoundFX.clean();celebratePose();showThought('乾爽爽！');saveState();renderAll();
    setDialogue('皮卡丘','雨後的小儀式','腳丫乾了！下次還要去踩水～');
  }
  function map(){
    if(state.outingEndAt>Date.now())return;
    const p=profile();
    openModal('出門走走',body=>{
      const banner=document.createElement('div');banner.className='route';body.append(banner);
      text(banner,'富士山麓　／　'+(p.trips%2?'雨後放晴':'櫻花細雨'),'routeTag');
      text(banner,'櫻花小徑','routeName');
      text(body,p.trips?'上次'+p.last+'。今天換條路走走？':'沿著三個水窪散步，看看花叢裡藏了什麼。');
      const blocked=state.isSick?'先回房間用「照顧」幫牠康復。':state.isSleeping?'先回房間叫醒牠，再一起去。':state.energy<20?'精神不足 20，喝杯可可或小睡一下吧。':'';
      if(blocked){
        text(body,blocked);
        button(body,'回房照顧',()=>{closeModal();if(els.dockGrid.classList.contains('hidden'))els.toggleDockBtn.click()},'primary');
      }else{
        button(body,'陪牠去探索　·　精神 −8',()=>{
          if(state.isSleeping||state.isSick||state.energy<20)return map();
          closeModal();collapseDock();Life.start(p);saveState();enter();
        },'primary');
        button(body,'讓牠自己散步　·　18 秒',()=>{closeModal();collapseDock();startOuting()});
        text(body,'一起探索完成才扣精神與 5 點飽足。自行散步消耗 14 點精神與 10 點飽足。兩種散步每日共享前三趟金幣獎勵。','fine');
      }
      button(body,'雙人預演　·　邀請小客人',visitor);
      button(body,'翻開旅行手帳',journal);
    });
  }
  // An explicitly local stage. It has no partner identity, inventory or remote writes.
  function visitor(){
    openModal('小客人來了 · 同機預演',body=>{
      const room=document.createElement('div');room.className='visit';body.append(room);
      const pair=['主人','訪客'].map((name,i)=>{
        const pet=document.createElement('img');pet.src=SPRITES.idle;pet.alt=name;
        room.append(pet);return pet;
      });
      const note=text(body,profile().traits[1]>50?'牠跑去迎接戴蝴蝶結的小客人！':'牠躲在坐墊旁，好奇地打量小客人。');
      text(body,'這是本機模擬，沒有寄出邀請，也不會變動兩人的存檔。','fine');
      function play(mode,msg){
        room.className='visit '+mode;
        pair.forEach(pet=>pet.src=SPRITES[mode==='nap'?'sleep':'happy']);
        note.textContent=msg;SoundFX.pika();
      }
      button(body,'一起吃鬆餅',()=>play('meal',profile().traits[3]>=50?'牠把最後一口推給了客人，兩隻鼻尖都沾了奶油。':'牠先藏了一小塊，轉頭又把鬆餅分成兩半。'),'primary');
      button(body,'靠在一起打盹',()=>play('nap','兩個小毛球擠在一起，睡著了還偷偷靠近。'));
      button(body,'送客回家',map);
    });
  }
  function journal(){
    const p=profile();
    openModal('旅行手帳',body=>{
      const title=p.traits[2]>50?'喜歡踩水的小冒險家':p.traits[2]<50?'喜歡聽雨的小觀察家':'正在認識世界的皮卡丘';
      text(body,title,'chapter');
      const ends=[['熟悉','好奇'],['慢熟','熱情'],['安靜','好動'],['珍藏','分享']];
      Life.axes.forEach((axis,i)=>{
        const row=document.createElement('div');row.className='axis';
        const meter=document.createElement('meter');meter.max=100;meter.value=p.traits[i];meter.setAttribute('aria-label',axis);
        row.append(axis+' '+p.traits[i],ends[i][0],meter,ends[i][1]);body.append(row);
      });
      text(body,'踩水、繞行和旅途中的選擇會影響偏好。每項每天最多變動 3 點。','fine');
      text(body,'雨天習慣　·　'+p.trips+' 趟同行','chapter');
      text(body,[['wet','踩水'],['dry','撐傘']].map(([k,l])=>l+' '+(p.habits[k].length>=3?'已養成':p.habits[k].length+'／3 天')).join('　'));
      text(body,'每次散步以多數選擇記錄習慣，累積三個不同日子就會在家主動提起。','fine');
      text(body,'旅途奇遇　'+new Set(p.seen).size+'／6','chapter');
      text(body,Life.events.map((e,i)=>p.seen.includes(i)?'✓ '+e[0]:'◇ 未發現').join('  ·  '));
      if(!p.trips)text(body,'第一次出門，跟著地上的光圈走。');
      p.history.slice(0,3).forEach(s=>text(body,s));
      text(body,'旅行相簿　·　最近 12 張','chapter');
      if(!p.photos.length)text(body,'小徑右上角能拍照，完成旅程也會自動留一張。');
      const grid=document.createElement('div');grid.className='shots';body.append(grid);
      for(const shot of p.photos){
        const b=button(grid,'',()=>view(shot));b.append(picture(shot));text(b,shot.title,'fine');
      }
      button(body,'查看原本的日記與圖鑑',()=>openDiaryModal('diary'));
      text(body,p.source+'。V2.0 只存在這個瀏覽器，與正式版分開，不會回寫雲端。','fine');
      const a=document.createElement('a');a.href='../';a.textContent='回到原版';body.append(a);
    });
  }
  function picture(shot){
    const frame=document.createElement('div');frame.className='postcard';
    const img=document.createElement('img');
    img.src=SPRITES[shot.pose]||SPRITES.idle;img.alt=shot.title;
    Object.assign(img.style,{left:shot.x+'%',top:shot.y+'%',width:(21+(shot.y-55)*0.34)+'%',transform:'translate(-50%,-88%) scaleX('+shot.face+')'});
    frame.append(img);
    if(shot.wet)frame.classList.add('splash');
    if(shot.umbrella)frame.classList.add('shelter');
    frame.style.setProperty('--x',shot.x+'%');frame.style.setProperty('--y',shot.y+'%');
    return frame;
  }
  function view(shot){
    openModal(shot.title,body=>{
      body.append(picture(shot));text(body,shot.date+'　櫻花小徑　·　'+(shot.rain?'細雨':'放晴'));
      button(body,'回相簿',journal);
    });
  }
  function snap(auto=false){
    if(!active()||(!auto&&Date.now()-lastShot<500))return;
    lastShot=Date.now();
    const t=current(),wet=t.steps.some(Boolean);
    const shot={x:actor.x,y:actor.y,face:actor.facing,rain:t.rain,date:Life.day(),
      pose:auto?'happy':actor.pose==='walk'?({front:'walkFront',back:'walkBack'}[actor.moveDir]||'walk'):actor.pose,
      wet:auto&&wet,umbrella:auto?!wet:els.pikachuActor.classList.contains('canopy'),
      title:auto?(wet?'水花與笑臉':'傘下的櫻花'):'小徑隨拍'};
    profile().photos.unshift(shot);profile().photos.length=Math.min(profile().photos.length,12);
    if(!auto){
      SoundFX.tap();saveState();showThought('收進相簿了！');
      els.sceneBox.animate([{opacity:.25},{opacity:1}],240);
    }
  }
  function position(zone){
    const [x,y]=zone.spawn;
    Object.assign(actor,{x,y,path:[],onArrive:null,happyUntil:0,thoughtUntil:0,nextThinkAt:Date.now()+4500});
    setActorPose('idle');busy=false;
    $('sceneBase').src=zone.src;$('sceneBase').alt=zone.alt;
    els.shell.classList.toggle('outdoors',zone===zones.sakura);
    els.pikachuActor.classList.remove('canopy');
    state.lastTickAt=Date.now();
  }
  function enter(){
    position(zones.sakura);
    const t=current();
    if(t.steps.length){
      [actor.x,actor.y]=zones.sakura.water[t.steps.length-1];
      if(!t.steps.at(-1)){
        actor.x+=actor.x<50?16:-16;actor.y-=3;
        els.pikachuActor.classList.add('canopy');
      }
    }
    els.shell.classList.toggle('drizzle',t.rain);
    showThought(profile().last?'又來了！':'出發囉！',1800);
    draw();
  }
  function draw(){
    const t=current(),n=t.steps.length;
    $('steps').textContent=(t.rain?'細雨':'放晴')+'　'+['①','②','③'].map((x,i)=>i<n?(t.steps[i]?'💦':'☂️'):x).join('  ');
    const buttons=$('choices');buttons.replaceChildren();
    $('spot').hidden=n===3||busy;
    if(n<3){
      const [x,y]=zones.sakura.water[n];$('spot').style.left=x+'%';$('spot').style.top=y+'%';
      $('prompt').textContent=busy?'跟上皮卡丘…':'第 '+(n+1)+' 個水窪';
      $('clue').textContent=busy?'聽，樹梢的聲音。':n===0?'點光圈讓牠自己選，或替牠決定。':t.steps[n-1]?'濺了一身水！下一個呢？':'小腳丫沒沾到水，再走一段吧。';
      button(buttons,'撐傘繞過',()=>move(false)).disabled=busy;
      button(buttons,'跳進水裡',()=>move(true),'primary').disabled=busy;
    }else if(!t.result){
      const e=Life.events[t.event];$('prompt').textContent=e[0];$('clue').textContent=e[1];
      [false,true].forEach(second=>button(buttons,e[second?5:2],()=>{
        Life.choose(profile(),second);saveState();celebratePose();draw();
      },second?'':'primary'));
    }else{
      $('prompt').textContent=t.result;$('clue').textContent='可以點小徑自由走動、拍照，或帶著紀念照回家。';
      button(buttons,'再拍一張',()=>snap());button(buttons,'帶回紀念照',finish,'primary');
    }
  }
  function move(wet){
    if(!active()||busy||current().steps.length>=3)return;
    const n=current().steps.length,[x,y]=zones.sakura.water[n];
    busy=true;draw();
    els.pikachuActor.classList.toggle('canopy',!wet);
    walkToCoords(wet?x:x+(x<50?16:-16),wet?y:y-3,{speed:42,thought:wet?'衝呀！':'慢慢走～',onArrive:()=>{
      Life.step(profile(),wet);
      busy=false;actor.nextThinkAt=Date.now()+5500;
      if(wet){
        celebratePose(1100);SoundFX.pika();
        els.pikaBodyWrap.animate([{translate:'0 0'},{translate:'0 -24px'},{translate:'0 0'}],400);
        for(let i=0;i<6;i++)spawnParticle('💧',x-9+i*3,y-2,'#fff');
      }else{SoundFX.step();showThought('乾爽過關！',1500)}
      saveState();draw();
    }});
    if(!wet)actor.path.unshift({x:actor.x,y:y-7});
    // A throttled animation frame must not strand a player between steps.
    const arrival=actor.onArrive;
    setTimeout(()=>{
      if(!active()||!busy||actor.onArrive!==arrival)return;
      Object.assign(actor,actor.path.at(-1),{path:[],onArrive:null});
      setActorPose('idle');arrival();
    },2300);
  }
  function finish(){
    if(!current()?.result)return;
    snap(true);
    const r=Life.finish(profile());
    position(zones.home);
    applyDeltas(state,{coins:r.coins,bond:10,mood:16,energy:-8,hunger:-5,hygiene:-3*r.wet});
    unlockMemory(state,'fuji_walk');addDiary('🌸 '+r.note);saveState();renderAll();SoundFX.win();
    setDialogue('皮卡丘','帶回了新照片',r.wet?'幫我擦擦腳丫吧！':r.note);
    openModal('小徑的紀念照',body=>{
      body.append(picture(profile().photos[0]));text(body,r.note);
      text(body,'心情 +16　親密 +10　皮卡幣 +'+r.coins,'fine');
      if(r.wet)button(body,'幫牠擦腳丫',()=>{closeModal();wipe()},'primary');
      button(body,'翻開旅行手帳',journal);
    });
  }
  function leave(){
    if(current().result)return finish();
    openModal('先回小屋嗎？',body=>{
      text(body,'這趟不扣精神，也不發旅程獎勵。已拍的照片與做過的選擇會保留。');
      button(body,'繼續散步',closeModal,'primary');
      button(body,'結束這趟散步',()=>{profile().trip=null;position(zones.home);closeModal();saveState();renderAll()});
    });
  }
  function call(evt){
    if(busy)return;
    const r=els.sceneBox.getBoundingClientRect();
    walkToCoords(clamp((evt.clientX-r.left)/r.width*100,14,86),clamp((evt.clientY-r.top)/r.height*100,53,84),{speed:31,thought:'來了！'});
    actor.nextThinkAt=Date.now()+6000;
  }
  function think(now){
    if(busy||actor.path.length||now<actor.nextThinkAt||!els.modalBackdrop.classList.contains('hidden'))return;
    actor.nextThinkAt=now+9000;
    const p=profile(),n=current().steps.length;
    if(n<3){
      const [x,y]=zones.sakura.water[n];
      walkToCoords(x<50?x+18:x-18,y-5,{speed:18,thought:p.traits[2]>50?'好想跳！':p.traits[2]<50?'傘呢？':'水裡有雲！'});
    }else showThought(p.last||'花瓣飄下來了…');
  }
  function pet(){if(!busy){celebratePose();SoundFX.pika();showThought('一起拍張照吧！')}}
  function mount(){
    $('go').onclick=map;$('book').onclick=()=>profile().feet?wipe():journal();
    $('home').onclick=leave;$('snap').onclick=()=>snap();
    const spot=button(els.sceneBox,'',()=>move(Math.random()<profile().traits[2]/100));
    spot.id='spot';spot.hidden=true;spot.setAttribute('aria-label','讓皮卡丘自己選');
    const petals=document.createElement('div');petals.id='petals';
    for(let i=0;i<23;i++){
      const b=document.createElement('i');b.style.left=Math.random()*100+'%';b.style.animationDelay=-Math.random()*10+'s';b.style.animationDuration=5+Math.random()*6+'s';petals.append(b);
    }
    els.sceneBox.append(petals);
    if(active())enter();
    else if(!profile().trips&&!state.isSleeping&&!state.outingEndAt)setDialogue('皮卡丘','窗外第一步','櫻花開了！點「探索櫻花小徑」，陪我去踩水吧。');
    saveState();
  }
  return {prepare,active,homeHud,favorite,remember,map,journal,mount,think,call,pet,coins:()=>Life.reward(profile())};
})();
init();
