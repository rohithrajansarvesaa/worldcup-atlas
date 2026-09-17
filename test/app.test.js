import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {loadData, filterMatches, summarize, graphRows} from '../server/data.js';
import {createApp} from '../server/app.js';
let data,server,base;
before(async()=>{data=await loadData();server=createApp({data}).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port;});
after(()=>new Promise(r=>server.close(r)));
const get=async path=>{const r=await fetch(base+'/api/'+path);return {status:r.status,body:await r.json()};};
test('historical totals and shootout accounting',()=>{
 assert.equal(data.tournaments.length,22);assert.equal(data.matches.length,964);
 const qatar=summarize(filterMatches(data.matches,{year:'2022'}));assert.equal(qatar.matches,64);assert.equal(qatar.goals,172);assert.equal(qatar.attendance,null);
 const final=data.matches.find(m=>m.year===2022&&m.stage==='final');assert.equal(final.homeGoals+final.awayGoals,6);assert.equal(summarize([final]).rankings.every(t=>t.draws===1&&t.wins===0),true);
});
test('every appearance and graph edge has valid references',()=>{
 const mids=new Set(data.matches.map(m=>m.id)),pids=new Set(data.players.map(p=>p.id));
 for(const a of data.appearances){assert.ok(mids.has(a.matchId));assert.ok(pids.has(a.playerId));}
 const g=graphRows(data),ids=new Set(g.nodes.map(n=>n.id));assert.equal(ids.size,g.nodes.length);
 for(const e of g.edges){assert.ok(ids.has(e.source),e.source);assert.ok(ids.has(e.target),e.target);}
 assert.equal(new Set(g.edges.map(e=>e.id)).size,g.edges.length);
});
test('filters, pagination, and unavailable attendance',async()=>{
 const r=await get('matches?year=2022&stage=final');assert.equal(r.body.total,1);assert.equal(r.body.rows[0].attendance,null);
 const r2=await get('matches?year=2022&page=2');assert.equal(r2.body.rows.length,15);assert.notEqual(r2.body.rows[0].id,r.body.rows[0].id);
 assert.equal((await get('matches?year=invalid')).status,400);
 assert.equal((await get('matches?year=1900')).body.total,0);
 assert.equal((await get('matches/missing')).status,404);
});
test('Messi journey uses appearances and includes 26 matches',async()=>{
 const r=await get('entity/Player/P-14758');assert.equal(r.body.matches.length,26);assert.equal(r.body.tournaments.length,5);
 assert.equal((await get('entities?type=Player&q=Lionel%20Messi')).body.rows[0].id,'P-14758');
});
test('player opponents exclude their own team and honor year',async()=>{
 const g=(await get('graph?id=Player:P-14758&relation=opponents&year=2022')).body;
 assert.equal(g.truncated,false);assert.equal(g.nodes.filter(n=>n.type==='Team').length,7);
 assert.equal(g.nodes.some(n=>n.type==='Team'&&n.name==='Argentina'),false);
 assert.ok(g.nodes.filter(n=>n.type==='Match').every(n=>n.year===2022));
 assert.equal((await get('graph?id=Player:P-14758&relation=stadiums&year=1930')).body.edges.length,0);
 assert.equal((await get('graph?id=Player:P-14758&relation=unsafe')).status,400);
 assert.equal((await get('graph?id=Player:missing')).status,404);
});
test('demo is explicit and missing entities are rejected',async()=>{
 assert.deepEqual((await get('health')).body,{mode:'demo',mongodb:false,neo4j:false,ready:true});
 assert.equal((await get('entity/Player/absent')).status,404);
 assert.equal((await get('entities?type=Unknown')).status,400);
 assert.equal((await get('unknown')).status,404);
});
