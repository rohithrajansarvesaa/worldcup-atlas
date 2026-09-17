"""Rebuild the application snapshot from the bundled Fjelstul CSV files.

Python standard library only. Raw tables and normalized output carry CC BY-SA 4.0.
Optional data/attendance.csv: matchId,attendance (blank means unavailable).
An optional attendance supplement must have separately documented provenance.
"""
import csv
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1] / 'data'

def read(name):
    with (root / 'raw' / f'{name}.csv').open(encoding='utf-8-sig', newline='') as file:
        return list(csv.DictReader(file))

def name(row):
    return ' '.join(row[key] for key in ('given_name', 'family_name')
                    if row[key].lower() not in ('not applicable', 'na', ''))

tournaments = [dict(id=r['tournament_id'], year=int(r['year']), name=r['tournament_name'],
                    host=r['host_country'], winner=r['winner'], teams=int(r['count_teams']))
               for r in read('tournaments') if "Men's" in r['tournament_name']]
valid = {r['id'] for r in tournaments}
matches = [dict(id=r['match_id'], tournamentId=r['tournament_id'], year=int(r['match_date'][:4]),
                date=r['match_date'], stage=r['stage_name'], homeId=r['home_team_id'],
                home=r['home_team_name'], awayId=r['away_team_id'], away=r['away_team_name'],
                homeGoals=int(r['home_team_score']), awayGoals=int(r['away_team_score']),
                penalties=r['score_penalties'] if r['penalty_shootout'] == '1' else None,
                stadiumId=r['stadium_id'], stadium=r['stadium_name'], city=r['city_name'], attendance=None)
           for r in read('matches') if r['tournament_id'] in valid]
mids = {m['id'] for m in matches}
teams, players, coaches = {}, {}, {}
appearances, appointments = [], []
for m in matches:
    for side in ('home', 'away'):
        teams[m[side+'Id']] = dict(id=m[side+'Id'], name=m[side])
for r in read('player_appearances'):
    if r['match_id'] not in mids:
        continue
    players[r['player_id']] = dict(id=r['player_id'], name=name(r), position=r['position_name'])
    appearances.append(dict(id=r['player_id']+':'+r['match_id'], playerId=r['player_id'],
                            matchId=r['match_id'], teamId=r['team_id'],
                            tournamentId=r['tournament_id'], starter=r['starter'] == '1'))
for r in read('manager_appearances'):
    if r['match_id'] not in mids:
        continue
    coaches[r['manager_id']] = dict(id=r['manager_id'], name=name(r))
    appointments.append(dict(id=r['manager_id']+':'+r['match_id'], coachId=r['manager_id'],
                             matchId=r['match_id'], teamId=r['team_id'], tournamentId=r['tournament_id']))
sids = {m['stadiumId'] for m in matches}
stadiums = [dict(id=r['stadium_id'], name=r['stadium_name'], city=r['city_name'],
                 country=r['country_name'], capacity=int(r['stadium_capacity'])
                 if r['stadium_capacity'].isdigit() else None)
            for r in read('stadiums') if r['stadium_id'] in sids]
supplement = root / 'attendance.csv'
if supplement.exists():
    lookup = {m['id']: m for m in matches}
    with supplement.open(newline='') as file:
        for row in csv.DictReader(file):
            if row['matchId'] not in lookup:
                raise ValueError('Unknown match ID: '+row['matchId'])
            value = int(row['attendance']) if row['attendance'] else None
            if value is not None and value < 0:
                raise ValueError('Attendance cannot be negative')
            lookup[row['matchId']]['attendance'] = value
data = dict(tournaments=tournaments, matches=matches, teams=list(teams.values()),
            players=list(players.values()), coaches=list(coaches.values()),
            appearances=appearances, appointments=appointments, stadiums=stadiums)
for key, rows in data.items():
    if len({r['id'] for r in rows}) != len(rows):
        raise ValueError('Duplicate IDs in '+key)
(root / 'worldcup.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print({key: len(rows) for key, rows in data.items()})
