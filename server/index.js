import 'dotenv/config';
import { createApp } from './app.js';
import { loadData } from './data.js';
const demo=process.argv.includes('--demo');
let connection;
try {
  const options=demo?{data:await loadData()}:(connection=await (await import('./connections.js')).connect());
  const app=createApp(options);
  const server=app.listen(Number(process.env.PORT)||3000,'127.0.0.1',error=>{
    if(error){console.error('Could not start the local server:',error.message);process.exitCode=1;connection?.close();return;}
    console.log(`World Cup Atlas: http://localhost:${server.address().port} (${demo?'explicit demo mode':'MongoDB + Neo4j'})`);
  });
  async function stop(){server.close();if(connection)await connection.close();process.exit(0);}
  process.on('SIGTERM',stop);process.on('SIGINT',stop);
} catch(error) { console.error('Could not connect to the databases. Start docker compose, then run npm run import. For a local dataset preview use npm run demo.\n'+error.message);process.exitCode=1; }
