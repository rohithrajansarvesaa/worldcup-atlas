# World Cup Atlas

A runnable FIFA World Cup historical analytics and relationship explorer using **Node.js/Express, MongoDB, Neo4j, and HTML/CSS/JavaScript**. The interface covers tournaments, matches, countries, players, stadiums, and a graph explorer with coaches, opponents, shared appearances, and venue relationships.

## Run with both databases

Requirements: Node.js 22+, npm, Docker Desktop with Docker Compose. Python 3 is needed only to rebuild the bundled normalized dataset.

```sh
npm install
cp .env.example .env
docker compose up -d
npm run import
npm start
```

Wait for Neo4j to finish its first startup before importing. If the import reports a connection error, retry `npm run import` after the databases are ready. Open **http://localhost:3000**.

MongoDB uses **localhost:27018** to avoid the existing local MongoDB service on 27017. Neo4j Bolt uses **localhost:7687**; its database browser is at **http://localhost:7474**. The development credentials are in `.env.example`. These services and Express bind only to loopback. This is a local, read-only exploration app, not a publicly hardened service.

Data is persisted in project-specific Docker volumes. `docker compose stop` stops the databases without removing the volumes; `docker compose start` starts them again. Stop the app with Ctrl+C.

## Preview without databases

```sh
npm run demo
```

This explicit mode uses the bundled JSON and a local graph projection. It displays **DEMO MODE** and does not claim to use MongoDB or Neo4j. Normal startup fails visibly if the databases are unavailable; it never silently falls back to demo data.

## Explore

- **Overview:** tournament filter, totals, goals by edition, and countries ranked by wins then goals.
- **Tournaments:** 22 editions with hosts and champions; select one to filter the overview.
- **Matches:** filter by year, country, and stage, paginate, and open score/venue details.
- **Countries, players, stadiums:** search by name and open complete recorded match histories.
- **Relationship explorer:** choose a player, country, coach, or stadium; inspect direct connections, match journeys, shared players, opponents, and venues. Filter by year and inspect nodes. The edge list retains relationship direction and tournament/match context.

Graph responses return at most 100 paths and disclose truncation. Narrow the tournament or relationship when exploring high-degree entities. Player-opponent queries exclude the player's represented country; "players in the same matches" includes both teammates and opposing players. Team identities are preserved as coded in the source, without silently merging historical countries.

## Dataset and limitations

The [Fjelstul World Cup Database](https://github.com/jfjelstul/worldcup) supplies 22 men's tournaments, 964 matches, 5,099 players, and 193 stadiums. The snapshot ends in 2022; player appearance coverage starts in 1970. No post-2022 tournaments are included.

**Attendance is unavailable in the supplied source.** The API handles known attendance totals and counts separately and uses `null` when none are known. The interface labels missing values. It does not substitute stadium capacity or fabricated numbers. An optional `data/attendance.csv` with `matchId,attendance` columns can supplement the snapshot; document its provenance and update visible coverage text if used.

Scores include extra time. Penalty shootout scores are separate and excluded from goal totals; a shootout match is a draw in the win/draw rankings. Listed player position reflects the last appearance in the source, not a complete position history. Stadium capacity is the source's listed value, not capacity at every historical match.

The raw and transformed dataset carries **CC BY-SA 4.0**, with full credit and transformation notes in [data/ATTRIBUTION.md](data/ATTRIBUTION.md).

Rebuild the normalized data with `python3 scripts/normalize.py`, then run `npm run import`. The importer upserts by stable IDs and uses unique constraints; rerunning it does not duplicate entities or relationships. It does not remove unrelated records or records absent from a newer snapshot. Imports span two databases and are not atomic: if interrupted, rerun to complete the graph projection. The import completion marker is set only after both stages succeed. Take the app offline during dataset replacement to avoid exposing partially updated records.

## Architecture

```mermaid
flowchart LR
    Browser[HTML / CSS / JavaScript] --> API[Express API]
    API -->|Documents and aggregation| Mongo[(MongoDB)]
    API -->|Parameterized Cypher| Neo[(Neo4j)]
    CSV[Fjelstul CSV files] --> Normalize[Normalization]
    Normalize --> Snapshot[Normalized JSON snapshot]
    Snapshot --> Import[Repeatable importer]
    Import --> Mongo
    Import --> Neo
```

MongoDB collections: `tournaments`, `matches`, `teams`, `players`, `coaches`, `stadiums`, `appearances`, `appointments`, `metadata`. Each data collection has a unique `id` index. Match filters and appearance joins have additional indexes. Rankings and match/goal/attendance totals use MongoDB aggregation. Entity searches and some derived summaries currently load bounded historical collections into Node.js; move those to indexed queries for a much larger dataset.

Neo4j labels: `Player`, `Team`, `Match`, `Coach`, `Stadium`, `Tournament`, all also labeled `Entity` with globally unique prefixed IDs. Relationships: `PLAYED_IN`, `REPRESENTED`, `COACHED`, `COACHED_IN`, `PLAYED_AT`, `PLAYED_AGAINST`, `PART_OF`. `REPRESENTED` and `COACHED` preserve tournament context; `PLAYED_AGAINST` preserves match context. Traversal values are parameters, and relationship modes are allowlisted. No arbitrary Cypher endpoint is exposed.

## API

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Database connectivity and import completion |
| `GET /api/meta` | Tournament/team options, mode, and coverage |
| `GET /api/analytics?year=2022` | Aggregated totals, country rankings, and goals trend |
| `GET /api/matches?year=2022&team=T-03&stage=final&page=1` | Filtered match archive, 15 records per page |
| `GET /api/matches/M-2022-64` | One match |
| `GET /api/entities?type=Player&q=Messi` | Name search; first 60 matches with total count |
| `GET /api/entity/Player/P-14758` | Player profile and all recorded appearances |
| `GET /api/graph?id=Player:P-14758&year=2022&relation=opponents` | Relationship nodes and directed edges |

Entity types: `Player`, `Team`, `Coach`, `Stadium`. Graph relationship modes: `connections`, `journey`, `players`, `opponents`, `stadiums`. Omit year or use `all` for the entire snapshot.

## Validation

```sh
npm test
TEST_DATABASES=1 npm test
```

The first command tests reference integrity, historical totals, match filters, pagination, missing records, explicit demo status, Messi's 26 appearances, and the seven opponents he faced in 2022. The second additionally compares actual MongoDB aggregates with the snapshot, runs Neo4j traversals, and checks imported entity/relationship counts. Database tests require a completed import and are skipped by default.

See [queries.md](queries.md) for example MongoDB and Cypher queries suitable for a project demonstration.
