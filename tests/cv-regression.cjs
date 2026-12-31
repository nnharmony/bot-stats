const fs=require('fs'),assert=require('node:assert/strict'),vm=require('vm');
const now=fs.readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8');
function api(html){const window={};vm.runInNewContext(html.match(/<script>\s*'use strict';[\s\S]*?<\/script>/)[0].replace(/^<script>|<\/script>$/g,''),{window});return window}
const n=api(now),point=(day,v,hi=v)=>({day,lo:v,hi}),base=(cid,lo,hi=lo,point=lo+(hi-lo)/2)=>({cid,lo,hi,point,creationCv:30});
const period=(from,to,organic,adj=0,profileStart=733)=>({from,to,organic,adjustments:adj,profileStart,profileEnd:profileStart+organic+adj,events:[],unresolvedAdjustments:0});
function run(a,ledger,series,baseline,extra={}){const m=a.pbBuildCvTimeline({ledger,series,baseline,...extra});a.pbBookSharedUcu(m);return m}
function close(a,b,msg){assert(Math.abs(a-b)<1e-6,msg+': '+a+' != '+b)}
const d0='2026-03-17',d1='2026-03-18',d2='2026-03-19',d3='2026-03-20';
const fixture={ledger:[period(d0,d2,74)],series:{first:[point(d0,90000),point(d1,100000),point(d2,140000)],second:[point(d0,100),point(d1,500),point(d2,500)],third:[point(d0,300),point(d2,700)]},baseline:[base('first',90000),base('second',100),base('third',300)]};
let newResult=run(n,fixture.ledger,fixture.series,fixture.baseline);
close(newResult.history[0].message,74,'full combined CV interval');
close(newResult.history[0].ucu,0,'no UCU in over-budget interval');
close(newResult.history[0].unassigned,0,'no removed CV');
close([...newResult.history[0].alloc.values()].reduce((s,r)=>s+(r.message||0),0)+newResult.history[0].sharedMessageCv,74,'per-CID floors and shared sum');
assert(!newResult.history[0].unsupported);
const known=run(n,fixture.ledger,fixture.series,fixture.baseline,{capRules:{first:{date:d2}}});
close(known.history[0].message,74,'known cap reconciles');
close(known.accounts.second.rows.at(-1).message,1,'other bot is counted fully');
close(known.accounts.third.rows.at(-1).message,1,'third counted fully');
assert.equal(known.accounts.first.cap,d2);
close(known.accounts.first.capDetail.at,118800,'cutoff');
const amb=run(n,[period(d0,d2,5)],{a:[point(d0,0),point(d2,1600)],b:[point(d0,0),point(d2,1600)]},[base('a',0),base('b',0)]);
close(amb.history[0].message,5,'ambiguous cap aggregate');
close(amb.history[0].sharedMessageCv,3,'shared 3 CV not allocated twice');
assert.equal(amb.accounts.a.cap,null);assert.equal(amb.accounts.b.cap,null);assert(amb.accounts.a.messageUncertain);
const r=run(n,[period(d0,d1,0),period(d1,d2,0),period(d2,d3,1)],{a:[point(d0,1000,1099),point(d1,1000,1099),point(d2,1000,1099),point(d3,1400,1499)]},[base('a',1000,1099,1020)]);
close(r.history[0].rawCv,0,'carry baseline 1');close(r.history[1].rawCv,0,'carry baseline 2');
assert.equal(r.history[0].message,0); assert.equal(r.history[1].message,0);
close(r.history[2].rawCv,429.5/400,'consistent opening point');
const newBot=run(n,[period(d0,d2,5,30)],{a:[point(d0,100),point(d2,1700)],b:[point(d2,400)]},[base('a',100)],{creationEvents:{b:{date:d1,value:30}}});
close(newBot.accounts.b.message,1,'new starts at zero');close(newBot.accounts.b.creation,30,'creation once');close(newBot.history[0].message,5,'full interval including new bot');
const prevCap=run(n,[period(d0,d2,2)],{a:[point(d0,100),point(d2,5000)],b:[point(d0,20),point(d2,420)]},[base('a',100),base('b',20)],{capRules:{a:{date:'2026-03-16'}}});
close(prevCap.history[0].message,1,'already capped excluded');close(prevCap.history[0].ucu,1,'remaining UCU');
assert.equal(prevCap.accounts.a.cap,'2026-03-16');

// A wide interval with several possible caps must conserve the measured
// profile CV without arbitrarily withholding the entire update.
const from='2026-06-22',to='2026-06-24';
const two=run(n,[period(from,to,74)],{a:[point(from,30000),point(to,50000)],b:[point(from,40000),point(to,60000)]},[base('a',30000),base('b',40000)]);
close(two.history[0].message,74,'entire two-day payout');
close(two.history[0].unassigned,0,'no missing paid CV');
assert(two.history[0].sharedMessageCv>0);
assert(!two.history[0].unsupported);
assert.equal(two.accounts.a.cap,null);assert.equal(two.accounts.b.cap,null);
// An unidentifiable allocation is not a recorded missing snapshot.
const carried=n.pbCvTimelineInputs(new Map([['a',{name:'A'}]]),[],[from,to],date=>({a:{messages:100,messagesRaw:'100',messagesCarried:date===to}}),[],{opening:from,openingCount:1,oldCreation:0,adminBook:{anchor:{measured:31},periods:[period(from,to,1)]}});
assert.equal(carried.byCid.a.length,2);
assert.equal(carried.byCid.a[1].lo,100);
console.log('CV interval regression checks passed.');

// Low-value removed adjustments and compliant unban remain financial rows,
// never a new tracked character.
const ledgerWindow={};vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'..','cv-ledger-model.js'),'utf8'),{window:ledgerWindow,crypto:require('node:crypto').webcrypto,structuredClone});
const ledgerApi=ledgerWindow.pbEffectiveCvLedger;
const repaired=ledgerApi.replay(ledgerApi.assemble({entries:[
{id:'baseline',date:'2026-03-17',total:733,type:'update'},
{id:'r20',date:'2026-03-18',total:713,type:'removed_sub20',adjustment:-20},
{id:'r10',date:'2026-03-19',total:703,type:'removed_sub10',adjustment:-10},
{id:'u10',date:'2026-03-20',total:713,type:'unban10',adjustment:10,botCid:'active'}
]},[],{}),new Map([['active',{name:'Active'}]]));
assert.deepEqual(Array.from(repaired.periods,p=>p.adjustments),[-20,-10,10]);
assert.deepEqual(Array.from(repaired.periods,p=>p.organic),[0,0,0]);
assert.equal(repaired.periods[0].events[0].cid,'');assert.equal(repaired.periods[1].events[0].cid,'');
assert.equal(repaired.periods[2].events[0].cid,'active');
console.log('Anonymous removed adjustments and compliant unban passed.');

// A two-day CV shortfall can be fully represented financially, but cannot
// silently turn one growing character into a permanently capped character.
const earlySignal=run(n,[period(d0,d2,5),period(d2,d3,40)],
 {a:[point(d0,1000),point(d2,5000),point(d3,12000)]},[base('a',1000)]);
close(earlySignal.history[0].message,5,'two-day early signal counted');
assert.equal(earlySignal.accounts.a.cap,null,'no cap solely from a multi-day deficit');
close(earlySignal.accounts.a.valueMessageCv,30,'uncapped CV uses full observed stand');
// Prior shortfalls cannot change the units in a later cap. The profile's
// book remains the measured sum; the clean cap follows the actual cutoff.
const clean=run(n,[period(d0,d1,2),period(d1,d2,5),period(d2,d3,4)],
 {a:[point(d0,1000),point(d1,3000),point(d2,7000),point(d3,10000)]},[base('a',1000)],{capRules:{a:{date:d2}}});
assert.equal(clean.accounts.a.cap,d2);
assert.equal(clean.accounts.a.capMessages,5000);
close(clean.accounts.a.valueMessageCv,12.5,'messages at cap / 400');
close(clean.accounts.a.valueTotal,42.5,'clean cap includes creation');
close(clean.accounts.a.rows.at(-1).valueTotal,42.5,'cap frozen through later growth');
close(clean.history[0].message,2,'actual older profile allocation unchanged');
close(clean.history[2].message,0,'post cap excluded from actual profile');
// No calculated cap can ever exceed 500 CV, even if a late measured
// snapshot is much larger than the maximum number of eligible messages.
const ceiling=run(n,[period(d0,d1,500),period(d1,d2,25)],
 {a:[point(d0,0),point(d1,251750),point(d2,300000)]},[base('a',0)]);
assert.equal(ceiling.accounts.a.cap,d1);
assert.equal(ceiling.accounts.a.capMessages,188000);
close(ceiling.accounts.a.valueTotal,500,'physical maximum');
close(ceiling.history[0].message,470,'clip only eligible messages');
close(ceiling.history[1].message,0,'all post cap messages excluded');
assert.equal(ceiling.accounts.a.rows.at(-1).observed,300000,'raw growth preserved');
console.log('Cap date corroboration and clean-cap unit calculations passed.');

// A manual cap session must never turn unrelated characters into caps.
// Exercise the exact UI rule resolver and the chronological replay together.
const start=now.indexOf('let cvCapEventList=null');
const end=now.indexOf('// Run the existing daily reconstruction',start);
const manualEvents=[
 {cid:'manual',date:d2,note:'CV cap override v2: manual',updatedAt:'2026-12-31T03:12:34Z'},
 {cid:'off',date:'2026-12-30',note:'CV cap override v2: uncapped',updatedAt:'2026-12-31T03:12:20Z'},
 {cid:'manual',date:'2026-12-30',note:'CV cap override v2: uncapped',updatedAt:'2026-12-31T03:12:00Z'}
];
const result=vm.runInNewContext(now.slice(start,end)+';({rules:cvReplayCapRules(cvEffectiveReplay.capRules),states:Object.fromEntries([...state.meta.keys()].map(cid=>[cid,cvCapResolution(cid).date]))})',{
 state:{meta:new Map(['manual','off','other','ledger','YVLJv'].map(cid=>[cid,{}]))},
 eventsState:{events:manualEvents},cvEligibleCharacter:()=>true,
 cvEffectiveReplay:{capRules:{ledger:{date:d3,source:'manual'},off:{date:d3,source:'manual'}}},
 cvNativeCapRows:new Map([['other',{cap:d1}],['off',{cap:d1}]])
});
assert.equal(result.rules.manual.date,d2,'newer manual date beats older uncapped record');
assert.equal(result.rules.off.date,undefined,'uncapped override beats ledger');
assert.equal(result.rules.other.date,undefined,'no automatic cap for untouched bot');
assert.equal(result.rules.YVLJv.date,'2026-03-30','historical checkpoint retained');
assert.equal(result.states.other,'','stale automatic cap hidden');
const chosenOnly=run(n,[period(d0,d1,600),period(d1,d2,1),period(d2,d3,1)],{
 manual:[point(d0,100),point(d1,2000),point(d2,2400),point(d3,10000)],
 off:[point(d0,1),point(d1,1),point(d2,600),point(d3,250000)],
 other:[point(d0,1),point(d1,1),point(d2,401),point(d3,1000)],
 ledger:[point(d0,100),point(d1,101),point(d2,101),point(d3,101)]
},[base('manual',100),base('off',1),base('other',1),base('ledger',100)],{capRules:result.rules});
assert.equal(chosenOnly.accounts.manual.cap,d2);
assert.equal(chosenOnly.accounts.off.cap,null);
assert.equal(chosenOnly.accounts.other.cap,null);
assert.equal(chosenOnly.accounts.ledger.cap,d3);
console.log('Manual cap protection passed.');

 // Cap coverage is display-only, chronological, and bounded by the UCU
 // present at the relevant update. Historical unfilled CV stays unfilled.
 const researchFrom=now.indexOf('function cvOpeningUcuValue');
 const researchTo=now.indexOf('function cvCapResearchCell',researchFrom);
 const research=vm.runInNewContext(now.slice(researchFrom,researchTo)+';cvCapResearchData',{CV_PER_MESSAGE:1/400});
 const reserveModel={
   overviewOpening:{date:'2026-03-17',total:100,characters:90,messages:0},
   ucuPool:{deposited:115},
   history:[
     {to:'2026-03-18',ucuPoolDeposit:20},{to:'2026-03-19',ucuPoolDeposit:10},
     {to:'2026-03-20',ucuPoolDeposit:25},{to:'2026-03-21',ucuPoolDeposit:60}
   ],
   accounts:{
     first:{cid:'first',cap:'2026-03-18',capMessages:168000,valueTotal:450},
     second:{cid:'second',cap:'2026-03-19',capMessages:180000,valueTotal:480},
     sameA:{cid:'sameA',cap:'2026-03-20',capMessages:176000,valueTotal:470},
     sameB:{cid:'sameB',cap:'2026-03-20',capMessages:184000,valueTotal:490},
     unknown:{cid:'unknown',cap:'2026-03-20',capMessages:null,valueTotal:null},
     uncapped:{cid:'uncapped',cap:null,capMessages:null,valueTotal:100}
   }
 };
 const reserveBefore=JSON.stringify(reserveModel), reserve=research(reserveModel);
 const allocations=Object.fromEntries(reserve.rows.map(r=>[r.cid,r]));
 assert.equal(allocations.first.covered,30);
 assert.equal(allocations.first.unfilled,20);
 assert.equal(allocations.second.covered,10);
 assert.equal(allocations.second.unfilled,10);
 close(allocations.sameA.covered,18.75,'proportional same-day coverage A');
 close(allocations.sameB.covered,6.25,'proportional same-day coverage B');
 assert.equal(allocations.unknown.covered,null);
 assert(!allocations.uncapped);
 close(reserve.latest.allocated,65,'total used reserve');
 close(reserve.latest.unfilled,45,'later UCU never fills past caps');
 assert.equal(reserve.profileUcu,125);
 assert.equal(JSON.stringify(reserveModel),reserveBefore,'presentation never changes the financial model');
 console.log('Chronological UCU cap coverage passed.');
