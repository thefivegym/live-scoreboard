#!/usr/bin/env python3
"""Ranking and parser checks. The gymnasts in here are fictional."""

import json
import unittest
from pathlib import Path

from names import peel_known_club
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
4        104      Mary Ann Van Pelt                                                      9.100                 9.200   9.300      9.400             37.000
                                    North Club TX                                              4                  4       4          4                    4
"""

ONE_LINE = """2026 Women Dev Nationals
Women / 10 / All-Star
May 9-10, 2026

1        1414      Paige Hasling                        World Class VA                              9.475      9.425   9.550    9.100           37.550
2        1415      Paige Hasling Jr                     World Class VA                              9.200      9.200   9.200    9.200           36.800
3        1416      Anne-Marie Smith-Jones               Flight School CA                            9.100      9.100   9.100    9.100           36.400
4        1417      Whitney Torchia                      Gym Acad Charleston                         9.600      9.325   9.350    9.075           37.350
5        1236 Shea Orlando                                                               9.900                 9.775   9.775     9.875             39.325
                                    Metroplex TX                                               1                  1       1          1                    1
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
        self.assertEqual(len(rows), 4)
        by_name = {r["name"]: r for r in rows}
        self.assertEqual(by_name["Ada North"]["aa"], 38.6)
        self.assertEqual(by_name["Ada North"]["state"], "TX")
        self.assertIsNone(by_name["Cora West"]["aa"])
        self.assertIsNone(by_name["Cora West"]["vt"])
        self.assertEqual(by_name["Cora West"]["ub"], 9.4)
        self.assertEqual(by_name["Mary Ann Van Pelt"]["name"], "Mary Ann Van Pelt")
        self.assertEqual(by_name["Mary Ann Van Pelt"]["club"], "North Club")

    def test_one_line_keeps_the_name_and_puts_the_club_aside(self):
        meta = {"meet": "Dev", "meet_id": "m", "year": 2026, "kind": "l10_nationals", "source": "x"}
        rows, status = parse_result_text(ONE_LINE, meta)
        self.assertEqual(status, "ok")
        by_name = {r["name"]: r for r in rows}
        self.assertEqual(set(by_name), {
            "Paige Hasling", "Paige Hasling Jr", "Anne-Marie Smith-Jones", "Whitney Torchia", "Shea Orlando",
        })
        self.assertEqual(by_name["Shea Orlando"]["club"], "Metroplex")
        self.assertEqual(by_name["Shea Orlando"]["state"], "TX")
        self.assertEqual(by_name["Paige Hasling"]["club"], "World Class")
        self.assertEqual(by_name["Paige Hasling"]["state"], "VA")
        self.assertEqual(by_name["Anne-Marie Smith-Jones"]["state"], "CA")
        self.assertEqual(by_name["Whitney Torchia"]["club"], "Gym Acad Charleston")
        self.assertIsNone(by_name["Whitney Torchia"]["state"])

    def test_glued_club_peels_only_a_known_club(self):
        name, club, state = peel_known_club(
            "* Larissa Chamorro Alva Wildfire CA",
            ["Wildfire", "World Class"],
        )
        self.assertEqual(name, "Larissa Chamorro Alva")
        self.assertEqual(club, "Wildfire")
        self.assertEqual(state, "CA")
        # A two-word surname is not a club, and an unknown suffix stays put.
        kept, club, state = peel_known_club("Mary Ann Van Pelt", ["Wildfire"])
        self.assertEqual(kept, "Mary Ann Van Pelt")
        self.assertIsNone(club)

    def test_same_person_from_both_layouts_is_one_athlete(self):
        meta = {"meet": "Dev", "meet_id": "one", "year": 2026, "kind": "l10_nationals", "source": "x"}
        one, status = parse_result_text(ONE_LINE, meta)
        self.assertEqual(status, "ok")
        two_line = """2025 Women Dev Nationals
Women / 10 / Senior A
May 10-11, 2025

1        200      Paige Hasling                                                          9.500                 9.400   9.300      9.200             37.400
                                    World Class VA                                             1                  1       1          1                    1
"""
        two, status = parse_result_text(two_line, {"meet": "Dev", "meet_id": "two", "year": 2025, "kind": "l10_nationals", "source": "x"})
        self.assertEqual(status, "ok")
        hasling = [r for r in one + two if r["name"] == "Paige Hasling"]
        self.assertEqual(len(hasling), 2)
        scored = score_people(hasling, CONFIG, [])
        athletes, _omitted = public_board(scored, CONFIG, set())
        self.assertEqual([a["name"] for a in athletes], ["Paige Hasling"])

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


class EventBoardTests(unittest.TestCase):
    @staticmethod
    def _row(name, year, vt=None, ub=None, bb=None, fx=None, aa=None, kind="l10_nationals", level="L10", day="session"):
        return {
            "name": name, "club": "Club", "state": "TX", "place": 1,
            "vt": vt, "ub": ub, "bb": bb, "fx": fx, "aa": aa,
            "day": day, "meet": "Dev", "meet_id": f"{kind}-{year}", "year": year,
            "level": level, "division": "All", "kind": kind, "source": "x",
        }

    def test_event_weights_sum_to_one(self):
        self.assertAlmostEqual(sum(CONFIG["event_weights"].values()), 1.0, places=6)

    def test_specialist_is_on_her_event_boards_only(self):
        from rank import event_boards
        perfs = [
            self._row("Ada North", 2026, vt=9.5, ub=9.4, bb=9.3, fx=9.2, aa=37.4),
            self._row("Bea South", 2026, vt=9.6, ub=9.7, bb=9.1, fx=9.0, aa=37.4),
            # Bars and beam only: no complete all-around.
            self._row("Cleo Specialist", 2026, ub=9.8, bb=9.6),
            # Older season only: not a recent season, so on no board.
            self._row("Dora Past", 2023, vt=9.9, ub=9.9, bb=9.9, fx=9.9, aa=39.6),
        ]
        boards = event_boards(perfs, CONFIG, [])
        self.assertEqual(set(boards), {"vault", "bars", "beam", "floor_exercise"})
        names = {label: [a["name"] for a in board] for label, board in boards.items()}
        self.assertIn("Cleo Specialist", names["bars"])
        self.assertIn("Cleo Specialist", names["beam"])
        self.assertNotIn("Cleo Specialist", names["vault"])
        self.assertNotIn("Cleo Specialist", names["floor_exercise"])
        for label in boards:
            self.assertNotIn("Dora Past", names[label])
            for athlete in boards[label]:
                self.assertEqual(set(athlete), {"rank", "name", "stars"})
                self.assertNotEqual(athlete["stars"], "NR")

    def test_event_board_leaves_off_college_and_older_classes(self):
        from rank import event_boards
        perfs = [
            self._row("Ada North", 2026, vt=9.5, ub=9.4, bb=9.3, fx=9.2, aa=37.4),
            self._row("Bea South", 2026, vt=9.6, ub=9.7, bb=9.1, fx=9.0, aa=37.4),
        ]
        class_rows = [{"name": "Bea South", "class": 2026, "club": "Club"}]
        boards = event_boards(perfs, CONFIG, class_rows)
        for board in boards.values():
            self.assertEqual([a["name"] for a in board], ["Ada North"])


if __name__ == "__main__":
    unittest.main()


class CommitmentFlagTests(unittest.TestCase):
    def test_commitments_file_is_valid(self):
        import sys
        sys.path.insert(0, str(HERE))
        from pipeline import apply_commitments, load_commitments
        from names import name_key

        data = json.loads((HERE / "commitments.json").read_text())
        for entry in data["entries"]:
            self.assertIn(entry["status"], ("committed", "signed"))
            self.assertTrue(entry.get("source", "").startswith("http"))
            self.assertTrue(entry.get("school"))
        flags = load_commitments()
        self.assertTrue(flags)
        self.assertTrue(set(flags.values()) <= {"C", "S"})
        # A signing supersedes a commit.
        rows = [{"rank": 1, "name": "Ada North", "stars": 5}, {"rank": 2, "name": "Bea South", "stars": 4}]
        apply_commitments(rows, {name_key("Ada North"): "S"})
        self.assertEqual(rows[0]["cs"], "S")
        self.assertNotIn("cs", rows[1])
        apply_commitments(rows, {})
        self.assertNotIn("cs", rows[0])

    def test_public_file_only_has_letter_flags(self):
        public = json.loads((HERE.parents[1] / "recruits" / "rankings.json").read_text())
        rows = list(public["athletes"])
        for board in public.get("event_boards", {}).values():
            rows.extend(board)
        for row in rows:
            self.assertTrue(set(row) <= {"rank", "name", "stars", "cs"})
            if "cs" in row:
                self.assertIn(row["cs"], ("C", "S"))
