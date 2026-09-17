import { loadData, graphRows } from '../server/data.js';
import { connect } from '../server/connections.js';
const data = await loadData();
const connection = await connect();
const { db, graph } = connection;
try {
  // Upserts preserve unrelated records and make an interrupted import safe to rerun.
  for (const [name, rows] of Object.entries(data)) {
    await db.collection(name).createIndex({ id: 1 }, { unique: true });
    for (let i=0; i<rows.length; i+=1000) await db.collection(name).bulkWrite(rows.slice(i,i+1000).map(row => ({ updateOne: { filter: { id: row.id }, update: { $set: row }, upsert: true } })));
    console.log(`${name}: ${rows.length} records upserted`);
  }
  for (const field of ['year','homeId','awayId','stadiumId']) await db.collection('matches').createIndex({ [field]: 1 });
  for (const field of ['playerId','matchId','teamId']) await db.collection('appearances').createIndex({ [field]: 1 });
  const { nodes, edges } = graphRows(data);
  const session = graph.session();
  try {
    await session.run('CREATE CONSTRAINT entity_id IF NOT EXISTS FOR (n:Entity) REQUIRE n.id IS UNIQUE');
    for (const label of ['Player','Team','Coach','Match','Stadium','Tournament']) {
      const rows = nodes.filter(n=>n.type===label);
      for (let i=0;i<rows.length;i+=500) await session.executeWrite(tx=>tx.run(`UNWIND $rows AS row MERGE (n:Entity {id: row.id}) SET n:${label} SET n += row`,{rows:rows.slice(i,i+500)}));
    }
    for (const type of ['PLAYED_AT','PART_OF','PLAYED_IN','PLAYED_AGAINST','REPRESENTED','COACHED','COACHED_IN']) {
      const rows=edges.filter(e=>e.type===type);
      for(let i=0;i<rows.length;i+=500) await session.executeWrite(tx=>tx.run(`UNWIND $rows AS row MATCH (a:Entity {id:row.source}), (b:Entity {id:row.target}) MERGE (a)-[r:${type} {id:row.id}]->(b) SET r.context=row.context`,{rows:rows.slice(i,i+500)}));
    }
    console.log(`Neo4j: ${nodes.length} nodes, ${edges.length} relationships upserted`);
    await db.collection('metadata').updateOne({id:'import'},{$set:{completedAt:new Date(),source:'Fjelstul',counts:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v.length]))}},{upsert:true});
  } finally { await session.close(); }
} finally { await connection.close(); }
