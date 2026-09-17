import { readFile } from 'node:fs/promises';
export const loadData = async () => JSON.parse(await readFile(new URL('../data/worldcup.json', import.meta.url), 'utf8'));
export const coverage = {
  source: 'Fjelstul World Cup Database · Joshua C. Fjelstul',
  url: 'https://github.com/jfjelstul/worldcup',
  license: 'CC BY-SA 4.0',
  tournaments: 'Men’s World Cup · 1930–2022',
  appearances: 'Player appearance records cover 1970–2022. Earlier player journeys are unavailable.',
  attendance: 'Attendance is not provided in this source. Missing attendance is shown as unavailable, never zero.'
};
export function matchFilter(query) {
  const filter = {};
  if (query.year && query.year !== 'all') {
    if (!/^\d{4}$/.test(query.year)) throw Object.assign(new Error('Invalid tournament year.'), { status: 400 });
    filter.year = Number(query.year);
  }
  if (query.team) filter.$or = [{ homeId: query.team }, { awayId: query.team }];
  if (query.stage) filter.stage = query.stage;
  if (query.stadium) filter.stadiumId = query.stadium;
  return filter;
}
export function filterMatches(matches, query) {
  const f = matchFilter(query);
  return matches.filter(m => (!f.year || m.year === f.year) && (!query.team || [m.homeId, m.awayId].includes(query.team)) && (!f.stage || m.stage === f.stage) && (!f.stadiumId || m.stadiumId === f.stadiumId));
}
export function summarize(matches) {
  const teams = new Map();
  let goals = 0, attendance = 0, attendanceKnown = 0;
  for (const m of matches) {
    goals += m.homeGoals + m.awayGoals;
    if (Number.isFinite(m.attendance)) { attendance += m.attendance; attendanceKnown++; }
    for (const side of ['home', 'away']) {
      const other = side === 'home' ? 'away' : 'home';
      const id = m[side + 'Id'];
      const t = teams.get(id) || { id, name: m[side], matches: 0, goals: 0, conceded: 0, wins: 0, draws: 0 };
      t.matches++; t.goals += m[side + 'Goals']; t.conceded += m[other + 'Goals'];
      t.wins += Number(m[side + 'Goals'] > m[other + 'Goals']);
      t.draws += Number(m.homeGoals === m.awayGoals);
      teams.set(id, t);
    }
  }
  return { matches: matches.length, goals, teams: teams.size, attendance: attendanceKnown ? attendance : null, attendanceKnown, rankings: [...teams.values()].sort((a,b) => b.wins-a.wins || b.goals-a.goals || a.name.localeCompare(b.name)) };
}
export const rankingPipeline = filter => [
  { $match: filter },
  { $project: { sides: [
    { id: '$homeId', name: '$home', goals: '$homeGoals', conceded: '$awayGoals' },
    { id: '$awayId', name: '$away', goals: '$awayGoals', conceded: '$homeGoals' }
  ] } },
  { $unwind: '$sides' },
  { $group: { _id: '$sides.id', name: { $first: '$sides.name' }, matches: { $sum: 1 }, goals: { $sum: '$sides.goals' }, conceded: { $sum: '$sides.conceded' }, wins: { $sum: { $cond: [{ $gt: ['$sides.goals', '$sides.conceded'] }, 1, 0] } }, draws: { $sum: { $cond: [{ $eq: ['$sides.goals', '$sides.conceded'] }, 1, 0] } } } },
  { $project: { _id: 0, id: '$_id', name: 1, matches: 1, goals: 1, conceded: 1, wins: 1, draws: 1 } },
  { $sort: { wins: -1, goals: -1, name: 1 } }
];

// Build the same graph projection for the explicit offline demo and Neo4j import.
export function graphRows(data) {
  const nodes = [], edges = [], seen = new Set();
  const node = (type, row) => nodes.push({ ...row, id: type + ':' + row.id, entityId: row.id, type });
  for (const [table, type] of [['players','Player'],['teams','Team'],['coaches','Coach'],['stadiums','Stadium'],['tournaments','Tournament']]) for (const row of data[table]) node(type, row);
  for (const m of data.matches) node('Match', { ...m, name: `${m.home} ${m.homeGoals}–${m.awayGoals} ${m.away} · ${m.year}` });
  const edge = (source, target, type, context = '') => {
    const id = [source,type,target,context].join('|');
    if (!seen.has(id)) { seen.add(id); edges.push({ id, source, target, type, context }); }
  };
  for (const m of data.matches) {
    edge('Match:'+m.id,'Stadium:'+m.stadiumId,'PLAYED_AT');
    edge('Match:'+m.id,'Tournament:'+m.tournamentId,'PART_OF');
    for (const t of [m.homeId,m.awayId]) edge('Team:'+t,'Match:'+m.id,'PLAYED_IN');
    edge('Team:'+m.homeId,'Team:'+m.awayId,'PLAYED_AGAINST',m.id);
  }
  for (const a of data.appearances) {
    edge('Player:'+a.playerId,'Match:'+a.matchId,'PLAYED_IN');
    edge('Player:'+a.playerId,'Team:'+a.teamId,'REPRESENTED',a.tournamentId);
  }
  for (const a of data.appointments) {
    edge('Coach:'+a.coachId,'Team:'+a.teamId,'COACHED',a.tournamentId);
    edge('Coach:'+a.coachId,'Match:'+a.matchId,'COACHED_IN');
  }
  return { nodes, edges };
}
