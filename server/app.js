import express from 'express';
import { fileURLToPath } from 'node:url';
import { coverage, filterMatches, matchFilter, summarize, rankingPipeline, graphRows } from './data.js';

const tables = { Player: 'players', Team: 'teams', Stadium: 'stadiums', Coach: 'coaches' };
const plain = value => {
  if (value?.toNumber) return value.toNumber();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,plain(v)]));
  return value;
};
export function createApp({data, db, graph}) {
  const app = express();
  app.disable('x-powered-by');
  const mode = data ? 'demo' : 'database';
  const demoGraph = data ? graphRows(data) : null;
  const read = async (table, filter={}) => data ? data[table] : db.collection(table).find(filter,{projection:{_id:0}}).toArray();
  const matches = async query => data ? filterMatches(data.matches,query) : read('matches',matchFilter(query));
  app.get('/api/health', async (_req,res)=> {
    if (data) return res.json({mode,mongodb:false,neo4j:false,ready:true});
    const results=await Promise.allSettled([db.command({ping:1}),graph.verifyConnectivity()]);
    const imported=await db.collection('metadata').findOne({id:'import'});
    res.json({mode,mongodb:results[0].status==='fulfilled',neo4j:results[1].status==='fulfilled',ready:!!imported});
  });
  app.get('/api/meta', async (_req,res)=>res.json({mode,coverage,tournaments:await read('tournaments'),teams:await read('teams')}));
  app.get('/api/analytics', async (req,res)=> {
    const rows=await matches(req.query);
    const stats=summarize(rows);
    if (db) {
      stats.rankings=await db.collection('matches').aggregate(rankingPipeline(matchFilter(req.query))).toArray();
      const [totals] = await db.collection('matches').aggregate([{ $match: matchFilter(req.query) }, { $group: { _id:null, matches:{$sum:1}, goals:{$sum:{$add:['$homeGoals','$awayGoals']}}, attendanceKnown:{$sum:{$cond:[{$isNumber:'$attendance'},1,0]}}, attendance:{$sum:'$attendance'} } }]).toArray();
      if(totals) Object.assign(stats,{matches:totals.matches,goals:totals.goals,attendanceKnown:totals.attendanceKnown,attendance:totals.attendanceKnown?totals.attendance:null});
    }
    const byYear = new Map();
    for(const m of rows) { const s=byYear.get(m.year)||{year:m.year,matches:0,goals:0};s.matches++;s.goals+=m.homeGoals+m.awayGoals;byYear.set(m.year,s); }
    res.json({...stats,trend:[...byYear.values()].sort((a,b)=>a.year-b.year),engine:data?'Demo · local dataset':'MongoDB aggregation'});
  });
  app.get('/api/matches', async (req,res)=> {
    const page=Math.max(1,Math.min(1000,Number.parseInt(req.query.page)||1));
    const rows=(await matches(req.query)).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
    res.json({total:rows.length,page,rows:rows.slice((page-1)*15,page*15)});
  });
  app.get('/api/matches/:id', async(req,res)=> {
    const match=(await read('matches',{id:req.params.id})).find(m=>m.id===req.params.id);
    if(!match)return res.status(404).json({error:'Match not found.'});
    res.json(match);
  });
  app.get('/api/entities',async(req,res)=> {
    const type=req.query.type || 'Player', table=tables[type];
    if(!table) return res.status(400).json({error:'Choose a supported entity type.'});
    const q=String(req.query.q||'').slice(0,100).toLocaleLowerCase();
    const rows=(await read(table)).filter(r=>r.name.toLocaleLowerCase().includes(q)).sort((a,b)=>a.name.localeCompare(b.name));
    res.json({total:rows.length,rows:rows.slice(0,60)});
  });
  app.get('/api/entity/:type/:id',async(req,res)=> {
    const {type,id}=req.params, table=tables[type];
    if(!table) return res.status(400).json({error:'Unsupported entity type.'});
    const entity=(await read(table,{id})).find(r=>r.id===id);
    if(!entity) return res.status(404).json({error:'Entity not found.'});
    let rows;
    if(type==='Team') rows=await matches({team:id});
    else if(type==='Stadium') rows=await matches({stadium:id});
    else {
      const collection=type==='Player'?'appearances':'appointments', field=type==='Player'?'playerId':'coachId';
      const links=(await read(collection,{[field]:id})).filter(a=>a[field]===id);
      const mids=new Set(links.map(a=>a.matchId));
      rows=(await read('matches',{id:{$in:[...mids]}})).filter(m=>mids.has(m.id));
      entity.represented=[...new Set(links.map(a=>a.teamId))];
    }
    res.json({entity,stats:summarize(rows),tournaments:[...new Set(rows.map(m=>m.year))].sort(),matches:rows.sort((a,b)=>b.date.localeCompare(a.date))});
  });
  app.get('/api/graph',async(req,res)=> {
    const root=String(req.query.id||''), relation=String(req.query.relation||'connections');
    if(!/^(Player|Team|Coach|Stadium):[\w-]+$/.test(root)) return res.status(400).json({error:'Select a player, country, coach, or stadium.'});
    if(!['connections','players','opponents','stadiums','journey'].includes(relation)) return res.status(400).json({error:'Invalid relationship filter.'});
    const year=req.query.year && req.query.year!=='all' ? Number(req.query.year):null;
    if(year!==null && (!Number.isInteger(year)||year<1930||year>2022)) return res.status(400).json({error:'Invalid graph year.'});
    const nodes=new Map(), edges=new Map();
    const addNode=n=>nodes.set(n.id,n), addEdge=e=>edges.set(e.id,e);
    const targetType={players:'Player',opponents:'Team',stadiums:'Stadium'}[relation];
    const limit=100;
    let truncated=false;
    if(data) {
      const nodeMap=new Map(demoGraph.nodes.map(n=>[n.id,n]));
      if(!nodeMap.has(root)) return res.status(404).json({error:'Entity not found.'});
      addNode(nodeMap.get(root));
      const adjacent=demoGraph.edges.filter(e=>e.source===root||e.target===root);
      let count=0;
      if(relation==='connections') {
        for(const e of adjacent) {
          const other=nodeMap.get(e.source===root?e.target:e.source);
          if(year && !(other.year===year||e.context.includes(String(year)))) continue;
          if(++count>limit){truncated=true;break;}
          addNode(other);addEdge(e);
        }
      } else {
        const first=adjacent.filter(e=>nodeMap.get(e.source===root?e.target:e.source)?.type==='Match');
        outer: for(const e of first) {
          const m=nodeMap.get(e.source===root?e.target:e.source);
          if(year && m.year!==year) continue;
          for(const e2 of demoGraph.edges.filter(x=>x.source===m.id||x.target===m.id)) {
            const other=nodeMap.get(e2.source===m.id?e2.target:e2.source);
            if(other.id===root || (targetType && other.type!==targetType)) continue;
            if(relation==='opponents' && root.startsWith('Player:') && data.appearances.some(a=>'Player:'+a.playerId===root && 'Match:'+a.matchId===m.id && 'Team:'+a.teamId===other.id)) continue;
            if(++count>limit){truncated=true;break outer;}
            addNode(m);addNode(other);addEdge(e);addEdge(e2);
          }
        }
      }
    } else {
      const session=graph.session({defaultAccessMode:'READ'});
      try {
        const found=await session.run('MATCH (n:Entity {id:$root}) RETURN n',{root});
        if(!found.records.length)return res.status(404).json({error:'Entity not found.'});
        addNode(plain(found.records[0].get('n').properties));
        // Labels and relationship modes are allowlisted above; values remain parameters.
        const query=relation==='connections'
          ? 'MATCH path=(root:Entity {id:$root})-[r]-(other) WHERE $year IS NULL OR other.year=$year OR r.context CONTAINS $yearText RETURN path LIMIT 101'
          : `MATCH path=(root:Entity {id:$root})--(m:Match)--(other${targetType?':'+targetType:''}) WHERE other<>root AND ($year IS NULL OR m.year=$year) ${relation==='opponents' ? "AND NOT (root:Player AND EXISTS { MATCH (root)-[r:REPRESENTED]->(other) WHERE r.context=m.tournamentId })" : ''} RETURN path LIMIT 101`;
        const result=await session.run(query,{root,year,yearText:year===null?'':String(year)});
        truncated=result.records.length>limit;
        for(const record of result.records.slice(0,limit)) for(const segment of record.get('path').segments) {
          addNode(plain(segment.start.properties));addNode(plain(segment.end.properties));
          const r=segment.relationship;
          const source=r.start.toString()===segment.start.identity.toString()?segment.start:segment.end;
          const target=source===segment.start?segment.end:segment.start;
          addEdge({id:r.properties.id,source:source.properties.id,target:target.properties.id,type:r.type,context:r.properties.context});
        }
      } finally { await session.close(); }
    }
    res.json({nodes:[...nodes.values()],edges:[...edges.values()],truncated,engine:data?'Demo · local graph projection':'Neo4j Cypher',root});
  });
  app.use('/api',(_req,res)=>res.status(404).json({error:'Endpoint not found.'}));
  app.use(express.static(fileURLToPath(new URL('../public',import.meta.url))));
  app.use((err,_req,res,_next)=> {if(!err.status)console.error(err);res.status(err.status||503).json({error:err.status?err.message:'Database request failed. Check the database services and import status.'});});
  return app;
}
