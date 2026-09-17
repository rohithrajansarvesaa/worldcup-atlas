# Dataset attribution

Joshua C. Fjelstul, Ph.D. **The Fjelstul World Cup Database**.

Source: https://github.com/jfjelstul/worldcup

License for the GitHub dataset: [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/).

Downloaded September 17, 2026 from the repository's `master/data-csv/` directory:
`tournaments.csv`, `matches.csv`, `player_appearances.csv`, `manager_appearances.csv`, and `stadiums.csv`.

The bundled raw CSV files, derived `worldcup.json`, and resulting database records are distributed under CC BY-SA 4.0. Credit the original author and retain the same license when distributing adaptations of these data. This project is independent and not affiliated with FIFA.

Transformations: men's tournaments only; selected columns renamed; numeric values converted; entity tables deduplicated by source IDs; appearance and appointment IDs composed from source IDs; player names combined; unavailable attendance stored as null. See `scripts/normalize.py` for the reproducible transformation.

Coverage: 22 men's tournaments (1930–2022), 964 matches, 85 historical team identities, 5,099 players with recorded appearances, 376 coaches, 193 stadiums, 20,618 player appearances, 1,970 coaching appearance records. Player match appearances begin in 1970. The source match table does not include attendance. Stadium capacity is not attendance and must not be substituted for it.

This is the historical GitHub snapshot, not the separately licensed current WorldCups.ai service. No data from that service is included.
