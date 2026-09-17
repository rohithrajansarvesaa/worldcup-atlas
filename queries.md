# Demonstration queries

## MongoDB: goals, attendance, and match counts by tournament

Run in mongosh connected to `mongodb://localhost:27018/worldcup`.

```javascript
db.matches.aggregate([
  {$group: {
    _id: '$year', matches: {$sum: 1},
    goals: {$sum: {$add: ['$homeGoals', '$awayGoals']}},
    knownAttendanceTotal: {$sum: '$attendance'},
    matchesWithAttendance: {$sum: {$cond: [{$isNumber: '$attendance'}, 1, 0]}}
  }},
  {$set: {attendance: {$cond: [{$gt: ['$matchesWithAttendance', 0]}, '$knownAttendanceTotal', null]}}},
  {$unset: 'knownAttendanceTotal'},
  {$sort: {_id: 1}}
]);
```

Attendance is a known-record total, not an estimate for missing records. Check `matchesWithAttendance` before interpreting it.

## Neo4j: Messi's 2022 opponents

```cypher
MATCH (p:Player {entityId: 'P-14758'})-[:PLAYED_IN]->(m:Match)<-[:PLAYED_IN]-(opponent:Team)
WHERE m.year = 2022
  AND NOT EXISTS {
    MATCH (p)-[r:REPRESENTED]->(opponent)
    WHERE r.context = m.tournamentId
  }
RETURN DISTINCT opponent.name AS opponent
ORDER BY opponent;
```

## Neo4j: players in the same matches

```cypher
MATCH (p:Player {entityId: 'P-14758'})-[:PLAYED_IN]->(m:Match)<-[:PLAYED_IN]-(other:Player)
WHERE m.year = 2022 AND other <> p
RETURN other.name AS player, count(DISTINCT m) AS sharedMatches
ORDER BY sharedMatches DESC, player;
```

## Neo4j: stadiums where a player appeared

```cypher
MATCH (:Player {entityId: 'P-14758'})-[:PLAYED_IN]->(m:Match)-[:PLAYED_AT]->(s:Stadium)
RETURN s.name AS stadium, s.city AS city, count(DISTINCT m) AS matches
ORDER BY matches DESC;
```

## Neo4j: a country's tournaments and coaches

```cypher
MATCH (team:Team {name: 'Argentina'})-[:PLAYED_IN]->(m:Match)-[:PART_OF]->(t:Tournament)
OPTIONAL MATCH (coach:Coach)-[:COACHED_IN]->(m)
WHERE EXISTS { MATCH (coach)-[r:COACHED]->(team) WHERE r.context = t.entityId }
RETURN t.year AS year, count(DISTINCT m) AS matches, collect(DISTINCT coach.name) AS coaches
ORDER BY year;
```
