#!/usr/bin/env python3
"""Ranking and parser checks. The gymnasts in here are fictional."""

import json
import unittest
from pathlib import Path

from parse_pdf import parse_result_text
from rank import assign_nationals_places, assign_stars, percentile, public_board, score_people

HERE = Path(__file__).resolve().parent
CONFIG = json.loads((HERE / "config.json").read_text())

L10_TEXT = """2026 Women Dev Nationals
Women / 10 / Senior A
May 9-10, 2026

1        101      Ada North                                                              9.800                 9.700   9.600      9.500             38.600
                                    North Club TX                                              1                  1       1          1                    1
2        102      Bea South                                                              9.200                 9.100   9.000      8.900             36.200
                                    South Club FL                                              2                  2       2          2                    2
3        103      Cora West                                                              0.000                 9.400   9.300      9.200             27.900
                                    West Club CA                                              3                  3       3          3                    3
"""

ELITE_TEXT = """2026 U.S. Championships - Women Day 2
Women / JR / Junior
Aug 9, 2026

1           22       Dina Elite                         Prelims           Final:         13.500               13.200        12.800           13.400             52.900
                     Pacific Club                                            D/E: 4.60/ 9.000              5.30/ 7.800   4.70/ 8.000      5.30/ 8.100
                                                            Finals            Final:         13.400               13.100        12.900           13.500             52.900
                                                                                                                           Combined Total: 105.800
"""


class ParseTests(unittest.TestCase):
    def test_l10_scratch_does_not_invent_an_all_around(self):
        meta = {"meet": "Dev", "meet_id": "m", "year": 2026, "kind": "l10_nationals", "source": "x"}
        rows, status = parse_result_text(L10_TEXT, meta)
        self.assertEqual(status, "ok")
        self.assertEqual(len(rows), 3)
        by_name = {r["name"]: r for r in rows}
        self.assertEqual(by_name["Ada North"]["aa"], 38.6)
        self.assertEqual(by_name["Ada North"]["state"], "TX")
        self.assertIsNone(by_name["Cora West"]["aa"])
        self.assertIsNone(by_name["Cora West"]["vt"])
        self.assertEqual(by_name["Cora West"]["ub"], 9.4)

    def test_elite_two_days(self):
        meta = {"meet": "Champs", "meet_id": "c", "year": 2026, "kind": "us_champs", "source": "x"}
        rows, status = parse_result_text(ELITE_TEXT, meta)
        self.assertEqual(status, "ok")
        self.assertEqual(len(rows), 2)
        self.assertEqual({r["day"] for r in rows}, {"prelim", "final"})
        self.assertTrue(all(r["level"] == "Elite" for r in rows))
        self.assertTrue(all(r["aa"] == 52.9 for r in rows))


class RankTests(unittest.TestCase):
    def test_percentile_midpoint_for_ties(self):
        self.assertEqual(percentile(5, [1, 5, 5, 9]), 50)

    def test_stars_follow_the_pyramid_and_the_floor(self):
        config = json.loads(json.dumps(CONFIG))
        # Twenty fictional recruits. The best composite is under the 5-star floor,
        # so the class must not hand out a 5-star.
        group = []
        for i in range(20):
            group.append({
                "name": f"Gymnast {i:02d}",
                "composite": 70 - i,
                "eligible": True,
                "class_year": 2029,
            })
        group.append({"name": "Short Meet", "composite": 90, "eligible": False, "class_year": 2029})
        assign_stars(group, config)
        stars = {a["name"]: a["stars"] for a in group}
        self.assertEqual(stars["Gymnast 00"], 4)  # top of the class, but 70 is under the 5-star floor
        self.assertEqual(stars["Short Meet"], "NR")
        self.assertIsNone(next(a["rank"] for a in group if a["name"] == "Short Meet"))
        ranked = [a for a in group if a["rank"]]
        self.assertEqual(ranked[0]["rank"], 1)

    def test_public_file_shape_drops_scores(self):
        perfs = []
        for i, name in enumerate(("Ada North", "Bea South")):
            perfs.append({
                "name": name, "club": "North Club", "state": "TX", "place": i + 1,
                "vt": 9.5, "ub": 9.4, "bb": 9.3, "fx": 9.2, "aa": 37.4 - i,
                "day": "session", "meet": "Dev", "meet_id": "l10-2026", "year": 2026,
                "level": "L10", "division": "Senior", "kind": "l10_nationals", "source": "x",
            })
        assign_nationals_places(perfs)
        class_rows = [{"name": "Ada North", "class": 2028, "club": "North Club TX"}]
        class_rows.append({"name": "Bea South", "class": 2026, "club": "South Club"})
        scored = score_people(perfs, CONFIG, class_rows)
        # A third gymnast with no class year still belongs on the one board.
        scored.append({
            "name": "Cora West", "class_year": None, "composite": 40.0,
            "eligible": True, "in_college": False,
        })
        athletes, omitted = public_board(scored, CONFIG, roster_keys=set())
        self.assertEqual(omitted, 1)
        names = [a["name"] for a in athletes]
        self.assertIn("Ada North", names)
        self.assertIn("Cora West", names)
        self.assertNotIn("Bea South", names)
        for athlete in athletes:
            self.assertEqual(set(athlete), {"rank", "name", "stars"})

    def test_college_club_and_nickname_are_left_off_the_board(self):
        perfs = [{
            "name": "Madelyn Example", "club": "U of Florida", "state": "FL", "place": 1,
            "vt": 13.5, "ub": 13.2, "bb": 12.8, "fx": 13.1, "aa": 52.6,
            "day": "single", "meet": "Classic", "meet_id": "elite-2026", "year": 2026,
            "level": "Elite", "division": "Senior", "kind": "elite", "source": "x",
        }]
        scored = score_people(
            perfs, CONFIG, [],
            roster_exact=set(),
            roster_last={"example": ["maddy"]},
            college_keys={"uofflorida"},
        )
        athletes, omitted = public_board(scored, CONFIG, set())
        self.assertEqual(omitted, 1)
        self.assertEqual(athletes, [])


if __name__ == "__main__":
    unittest.main()
