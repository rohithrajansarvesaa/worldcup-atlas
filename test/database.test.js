import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server/app.js';
import {loadData,summarize,filterMatches,graphRows} from '../server/data.js';
test('MongoDB and Neo4j integration against the imported snapshot',{skip:process.env.TEST_DATABASES!=='1'},async()=>{
  const {connect}=await import('../server/connections.js');
  const c=await connect(),data=await loadData();
  const server=createApp(c).listen(0,'127.0.0.1');
  await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
  const get=async path=>{const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+path);assert.equal(res.status,200);return res.json();};
  try {
    for(const year of ['all','2022','1930']) {
      const expected=summarize(filterMatches(data.matches,{year}));
      const actual=await get('analytics?year='+year);
      for(const field of ['matches','goals','teams','attendance','attendanceKnown']) assert.equal(actual[field],expected[field]);
      assert.deepEqual(actual.rankings,expected.rankings);
    }
    const health=await get('health');assert.equal(health.ready,true);assert.equal(health.mongodb,true);assert.equal(health.neo4j,true);
    const g=await get('graph?id=Player:P-14758&relation=opponents&year=2022');
    assert.equal(g.nodes.filter(n=>n.type==='Team').length,7);assert.equal(g.nodes.some(n=>n.type==='Team'&&n.name==='Argentina'),false);
    assert.equal(g.nodes.filter(n=>n.type==='Match').length,7);assert.equal(g.engine,'Neo4j Cypher');
    const direct=await get('graph?id=Player:P-14758&relation=connections&year=2022');assert.equal(direct.edges.length,8);
    assert.equal((await get('entity/Player/P-14758')).matches.length,26);
    for(const [table,rows] of Object.entries(data)) assert.equal(await c.db.collection(table).countDocuments(),rows.length);
    const expectedGraph=graphRows(data),session=c.graph.session();
    try {const count=await session.run('MATCH (n:Entity) RETURN count(n) AS count');assert.equal(count.records[0].get('count').toNumber(),expectedGraph.nodes.length);const edges=await session.run('MATCH (:Entity)-[r]->(:Entity) RETURN count(r) AS count');assert.equal(edges.records[0].get('count').toNumber(),expectedGraph.edges.length);}finally{await session.close();}
  } finally {await new Promise(r=>server.close(r));await c.close();}
});
