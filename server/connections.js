import 'dotenv/config';
import { MongoClient } from 'mongodb';
import neo4j from 'neo4j-driver';
export async function connect() {
  const mongo = new MongoClient(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27018', { serverSelectionTimeoutMS: 5000 });
  const graph = neo4j.driver(process.env.NEO4J_URI || 'bolt://127.0.0.1:7687', neo4j.auth.basic(process.env.NEO4J_USER || 'neo4j', process.env.NEO4J_PASSWORD || 'worldcup-local-demo'), { connectionTimeout: 5000 });
  try { await mongo.connect(); await graph.verifyConnectivity(); }
  catch (error) { await Promise.allSettled([mongo.close(),graph.close()]); throw error; }
  return { db: mongo.db(process.env.MONGODB_DATABASE || 'worldcup'), graph, close: () => Promise.allSettled([mongo.close(), graph.close()]) };
}
