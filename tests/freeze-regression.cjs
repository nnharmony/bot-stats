'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');

function run(source) {
  function extract(start, end) {
    const i = source.indexOf(start), j = source.indexOf(end, i + 1);
    assert.ok(i >= 0 && j > i, start);
    return source.slice(i, j);
  }
  const code = [
    extract('function pbHeatDayNumber', 'function pbHeatSavedFreezeDay'),
    extract('function freezeZeroEvidence', 'const PB_FREEZE_HISTORY_START'),
    extract('function pbFreezeFlatPeriods', 'let pbFreezeViewCache')
  ].join('\n');
  const get = new Function('PB_HEAT_DAY', 'window', code + '\nreturn {pbHeatRow,pbHeatDayNumber,pbHeatRowMarks,pbDeskHistoricalGrowth};');
  const {pbHeatRow, pbHeatDayNumber: date, pbHeatRowMarks,pbDeskHistoricalGrowth} = get(86_400_000, {
    pbHistoricalMessageRange: (n) => Number.isFinite(n) ? [n, n] : null
  });
  const first = date('2026-03-17'), bot = 'fixture';
  const point = (day, messages, collectors = 1, flags = {}) => [first + day, {messages, collectors, ...flags}];
  function replay(points, slots = [], saved = [], historicalThrough = NaN) {
    const last = Math.max(...points.map(([d]) => d), ...slots.map(d => first + d));
    const byCid = new Map([[bot, new Map(points)]]);
    const ranks = new Map(slots.map(d => [first + d, new Map([[bot, 1]])]));
    return pbHeatRow({byCid,ranks,historicalThrough: first+historicalThrough},new Map([[bot,saved]]),bot,first,last);
  }
  let h = replay([point(0,191),point(1,191,2),point(2,191),point(3,192)]);
  assert.deepEqual(h.cells.map(x=>x.hasFreeze), [false,true,true,false]);
  assert.equal(pbHeatRowMarks(h.cells,2).currentStatus,'freeze');
  assert.equal(pbHeatRowMarks(h.cells,3).currentStatus,'growth after freeze');
  h = replay([point(0,191),point(1,191),point(2,191)], [1]);
  assert.equal(h.freezeDays,2,'a saved top slot independently confirms a flat period');
  h = replay([point(0,191),point(1,191,2),point(2,191,2)], [1]);
  assert.equal(h.freezeDays,2,'the signals do not double count');
  h = replay([point(0,191),point(1,191),point(2,191)]);
  assert.equal(h.freezeDays,0,'zero without a signal is not a confirmed freeze');
  h = replay([point(3,191,1,{collectorsCarried:true}),point(27,191,2)]);
  assert.equal(h.freezeDays,24,'historical endpoints restore the full supported span');
  assert.equal(h.cells[10].displayGrowth,null,'no fabricated daily measurement');
  h = replay([point(0,191),point(3,195)], [1,2]);
  assert.equal(h.freezeDays,0,'a top slot alone between changed readings is not zero');
  h = replay([point(0,1349.5,1,{messagesApproximate:true}),point(3,1349.5,1,{messagesApproximate:true})], [1]);
  assert.equal(h.freezeDays,3);
  assert.match(h.cells[1].status,/historical freeze/);
  h = replay([point(0,191),point(1,191,2),point(2,191,2),point(3,191,2)],[],[
    {first:first+2,last:first+2,label:'manual unfreeze',priority:1}
  ]);
  assert.equal(h.freezeDays,1,'an explicit end cuts the interval');
  h = replay([point(-1,191),point(0,191,2),point(1,191,2)]);
  assert.equal(h.freezeDays,2,'the baseline is inclusive but earlier days are not counted');
  h = replay([point(1,2749.5,2,{messagesApproximate:true}),point(6,2849.5,2,{messagesApproximate:true}),point(9,2850)], [3], [], 6);
  assert.equal(h.cells[0].displayGrowth,null,'no fabricated starting stand');
  assert.equal(h.cells[2].displayGrowth,0,'a blank historical date inherits the last stand');
  assert.equal(h.cells[5].displayGrowth,0,'the historical carry persists until the update');
  assert.equal(h.cells[6].displayGrowth,100,'growth is assigned to the next recorded update');
  assert.equal(h.cells[7].displayGrowth,null,'no carry into missing automated dates');
  assert.equal(h.freezeDays,4,'a top slot confirms the backfill plateau');
  // Creator Desk browses all historical data, not just freeze-research dates.
  const early=date('2026-01-01');
  const historical={byCid:new Map([[bot,new Map([[early-2,{messages:100}],[early,{messages:130}],[early+2,{messages:145}]])]]),historicalThrough:early+2};
  assert.equal(pbDeskHistoricalGrowth(historical,bot,early-2),null,'no unknown starting reading');
  assert.equal(pbDeskHistoricalGrowth(historical,bot,early-1),0,'an intervening historical date uses the prior stand');
  assert.equal(pbDeskHistoricalGrowth(historical,bot,early),30,'early measured increase over previous carried stand');
  assert.equal(pbDeskHistoricalGrowth(historical,bot,early+1),0,'unchanged historical stand');
  assert.equal(pbDeskHistoricalGrowth(historical,bot,early+2),15,'next measured growth is assigned to its date');
  assert.equal(pbDeskHistoricalGrowth(historical,bot,early+3),null,'no carry into automated dates');
  console.log('Freeze regression checks passed.');
}
if (require.main === module) run(fs.readFileSync(process.argv[2] || 'index.html','utf8'));
module.exports = run;
