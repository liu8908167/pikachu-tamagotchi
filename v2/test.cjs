// Run with node --test v2/test.cjs from repository root.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const L=require('./life.js');
test('preview reads v1 once and never writes v1 or a cloud token',()=>{
 const src=fs.readFileSync(__dirname+'/room.js','utf8');
 const legacy='pikachu_cozy_tamagotchi_v1',preview='pikachu_cozy_tamagotchi_v2_preview';
 const seed=JSON.stringify({coins:721,level:7,inventory:{cake:12},diary:[{text:'晚安'}],memories:['test'],ownedAccessories:['star'],relaxedMigrated:true});
 const data=new Map([[legacy,seed]]);
 const writes=[];
 const context={localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>{writes.push(k);data.set(k,v)}}};
 const defs=src.slice(0,src.indexOf('const SPRITES'))+src.slice(src.indexOf('function createDefaultState'),src.indexOf('function addDiary'));
 vm.runInNewContext('const RANDOM_EVENTS=[];'+defs+'; saveState();state.coins++;saveState();',context);
 assert.deepEqual(writes,[preview,preview]);assert.equal(data.get(legacy),seed);
 const next=JSON.parse(data.get(preview));assert.equal(next.coins,722);
 for(const k of ['level','inventory','diary','memories','ownedAccessories'])for(const [i,v] of Object.entries(JSON.parse(seed)[k]))assert.deepEqual(next[k][i],v);
 assert.equal(next.level,7);
 assert.doesNotMatch(src,/workers\.dev|COUPLE_TOKEN|localStorage\.removeItem/);
});
test('resume each step, no duplicate rewards, all six discoveries before repetition',()=>{
 let p=L.defaults();const coins=[];
 for(let i=0;i<6;i++){
  L.start(p);const id=p.trip.event;
  for(let n=0;n<3;n++){
   L.step(p,true);p=JSON.parse(JSON.stringify(p));assert.equal(L.start(p).event,id);
   assert.equal(L.finish(p),null);
  }
  L.choose(p,false);const result=p.last;L.choose(p,true);assert.equal(p.last,result);
  coins.push(L.finish(p).coins);assert.equal(L.finish(p),null);
 }
 assert.deepEqual(coins,[20,20,10,0,0,0]);assert.equal(new Set(p.seen).size,6);
 assert.equal(p.habits.wet.length,1);assert.equal(p.feet,true);
 assert.ok(p.traits.every(v=>v>=47&&v<=53));
});
test('dry route, diary and three different days of habits',()=>{
 const p=L.defaults(),real=Date.now;
 try{
 for(let n=0;n<3;n++){
  Date.now=()=>1797379200000+n*86400000;
  L.start(p);for(let j=0;j<3;j++)L.step(p,false);
  L.choose(p,true);assert.equal(L.finish(p).coins,20);
 }
 assert.equal(p.habits.dry.length,3);assert.equal(p.history.length,3);assert.equal(p.feet,false);assert.equal(p.traits[2],44);
 }finally{Date.now=real}
});
