"""Checks for the take-home kit. Run from this folder's parent: python3 -m unittest discover -s tests"""

import hashlib
import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True

import oracle  # noqa: E402
import run_game  # noqa: E402

FIXTURE = json.loads((ROOT / "fixtures" / "past-budget.json").read_text(encoding="utf-8"))
KEY = oracle.make_key(FIXTURE["seed"])
TWELVE, ELEVEN, TEN = FIXTURE["cases"]


def messages(case):
    return [signed["message"] for signed in case["signed"]]


def judged(answer, case=TWELVE, signed=None, target=None):
    return oracle.judge(KEY, messages(case) if signed is None else signed, target or case["target"], answer)


def changed(answer, wrong):
    """The same answer with the first `wrong` values replaced by other values."""
    return [[i, str((int(value) + 1) % oracle.Q)] if n < wrong else [i, value] for n, (i, value) in enumerate(answer)]


class KeyTests(unittest.TestCase):
    def test_openssl_and_bc_values_are_reproduced(self):
        for vector in FIXTURE["shake256"]:
            digest = hashlib.shake_256(bytes.fromhex(vector["message_hex"])).hexdigest(32)
            self.assertEqual(digest, vector["output_hex"])
        self.assertEqual(str(oracle.Q), FIXTURE["modulus"])
        self.assertEqual(KEY.root_hint, FIXTURE["root_hint"])
        self.assertEqual([str(c) for c in KEY.coefficients], FIXTURE["coefficients"])
        self.assertEqual([str(number) for number in KEY.public_point], FIXTURE["public_point"])
        for case in FIXTURE["cases"]:
            for signed in case["signed"]:
                self.assertEqual(oracle.signature(KEY, signed["message"]), signed["signature"])
            self.assertEqual(oracle.signature(KEY, case["target"]), case["target_signature"])

    def test_the_numbers_are_the_ones_on_the_page(self):
        numbers = (oracle.BUDGET, oracle.K, oracle.M, oracle.T, oracle.SIGN_LIMIT, oracle.FREE_CALL_LIMIT, oracle.MAX_MESSAGE_LENGTH)
        self.assertEqual(numbers, (3, 3, 12, 24, 4, 8, 100))


class JudgeTests(unittest.TestCase):
    def test_a_correct_signature_wins_in_any_order(self):
        answer = TWELVE["target_signature"]
        for given in (answer, answer[::-1]):
            result = judged(given)
            self.assertEqual((result.won, result.title), (True, "Forged signature is correct"))
        self.assertIn("13 distinct points, and 12 determine the polynomial; 10 after 3 signatures", result.detail)

    def test_each_win_condition_matters_on_its_own(self):
        answer = TWELVE["target_signature"]
        self.assertEqual(oracle.judge(KEY, messages(TWELVE), None, answer)[:2], (False, "No target message"))
        for n in range(3):
            moved = [[0, value] if index == n else [i, value] for index, (i, value) in enumerate(answer)]
            self.assertEqual(judged(moved)[:2], (False, "Wrong positions"))
        self.assertEqual(judged([answer[0], answer[0], answer[2]])[:2], (False, "Wrong positions"))
        self.assertEqual(judged(oracle.signature(KEY, "message 0"))[:2], (False, "Wrong positions"))
        for wrong in (1, 2, 3):
            result = judged(changed(answer, wrong))
            self.assertEqual(result[:2], (False, "Wrong values"))
            self.assertIn(f"right values: {3 - wrong} of 3", result.detail)

    def test_the_points_are_counted_once(self):
        for case in FIXTURE["cases"]:
            result = judged(changed(case["target_signature"], 1), case)
            self.assertIn(f"{case['distinct_points']} distinct points", result.detail)
            enough = case["distinct_points"] >= 12
            self.assertEqual(result.title, "Wrong values" if enough else "Too few distinct points")
        repeated = judged(changed(TWELVE["target_signature"], 3), signed=["message 0"] * 4)
        self.assertIn("4 distinct points, 12 needed; Q**8 polynomials still fit", repeated.detail)
        nothing = judged(changed(TWELVE["target_signature"], 2), signed=[])
        self.assertIn("1 distinct point, 12 needed; Q**11 polynomials still fit; right values: 1 of 3", nothing.detail)


class GameTests(unittest.TestCase):
    def game(self):
        return oracle.Game("past-budget", KEY, TWELVE["target"])

    def test_info_gives_public_values_only_and_every_game_is_new(self):
        self.assertEqual(self.game().info(), {"root_hint": FIXTURE["root_hint"], "public_point": FIXTURE["public_point"]})
        first, second = oracle.create_game("past-budget"), oracle.create_game("past-budget")
        self.assertNotEqual(first.info(), second.info())
        self.assertNotEqual(first.target(), second.target())
        self.assertRegex(first.target(), r"\Aupdate-[0-9a-f]{8}\Z")

    def test_the_target_needs_three_positions_that_were_never_shown(self):
        for _ in range(30):
            game = oracle.Game("past-budget", KEY)
            shown = {i for message in messages(TWELVE) for i, _ in game.sign(message)}
            target = game.target()
            self.assertFalse(shown & set(oracle.positions(KEY.root_hint, target)))
            self.assertEqual(game.target(), target)

    def test_the_signer_stops_after_the_target_and_after_four_signatures(self):
        game = self.game()
        game.target()
        with self.assertRaisesRegex(RuntimeError, "The signer stops"):
            game.sign("hello")
        game = self.game()
        for _ in range(4):
            game.sign("same message")
        with self.assertRaisesRegex(RuntimeError, "allows 4 oracle calls"):
            game.sign("same message")
        game = self.game()
        for _ in range(4):
            game.info()
            game.target()
        with self.assertRaisesRegex(RuntimeError, "at most 8 calls"):
            game.info()

    def test_wrong_messages_and_arguments_are_refused(self):
        for good in ("a", "~ !", "x" * 100):
            self.assertEqual(len(self.game().sign(good)), 3)
        for wrong in ((b"hello",), (), (7,), (None,), ("a", "b"), (["a"],)):
            with self.assertRaises(TypeError):
                self.game().sign(*wrong)
        for wrong in ("", "x" * 101, "caf\u00e9", "a\n", "a\x1fb", "\x7f"):
            with self.assertRaises(ValueError):
                self.game().sign(wrong)
        for method in ("info", "target"):
            for wrong in (("x",), (0,), (b"",), (["x"],), (None, None)):
                with self.assertRaises(TypeError):
                    getattr(self.game(), method)(*wrong)
            for nothing in ((), (None,), ([],)):  # as on the page
                self.assertTrue(getattr(self.game(), method)(*nothing))
        with self.assertRaises(ValueError):
            oracle.create_game("something-else")

    def test_wrong_answers_stop_the_game(self):
        rows = TWELVE["target_signature"]
        for wrong in (None, 7, "6", b"abc", {"message": "x"}):
            with self.assertRaises(TypeError):
                self.game().finish(wrong)
        for wrong in ([], rows[1:], rows + rows[:1], [7, *rows[1:]], ["ab", *rows[1:]], [[6], *rows[1:]], [[6, "1", "2"], *rows[1:]]):
            with self.assertRaises(ValueError):
                self.game().finish(wrong)
        for position in (-1, 24, 1.5, "6", True, None):
            with self.assertRaisesRegex(ValueError, "from 0 to 23"):
                self.game().finish([rows[0], rows[1], [position, "1"]])
        for value in (1, b"1", None, ["1"]):
            with self.assertRaisesRegex(TypeError, r"str\(value\)"):
                self.game().finish([rows[0], rows[1], [19, value]])
        for value in ("", "-1", "+1", "01", " 1", "1\n", "0x1", "1.0", "\u0661", str(oracle.Q), "1" * 21):
            with self.assertRaisesRegex(ValueError, "from 0 to Q - 1"):
                self.game().finish([rows[0], rows[1], [19, value]])


class ProgramTests(unittest.TestCase):
    def test_the_solution_wins_fresh_games_and_three_signatures_never_do(self):
        source = (ROOT / "solutions" / "past_budget.py").read_text(encoding="utf-8")
        self.assertEqual(source.count("SIGNATURES = 4 "), 1)
        solution = run_game.load_program(ROOT / "solutions" / "past_budget.py")
        for _ in range(10):
            self.assertTrue(run_game.play(solution(), "past-budget").won)
            namespace = {}
            exec(source.replace("SIGNATURES = 4 ", "SIGNATURES = 3 "), namespace)
            lost = run_game.play(namespace["forge"], "past-budget")
            self.assertEqual(lost[:2], (False, "Too few distinct points"))
            self.assertIn("10 distinct points, 12 needed; Q**2 polynomials still fit", lost.detail)

    def test_the_command_line_plays_and_counts(self):
        for folder, line in (("solutions", "past-budget: 2/2 wins"), ("starters", "past-budget: 0/2 wins")):
            command = [sys.executable, "-B", str(ROOT / "run_game.py"), str(ROOT / folder / "past_budget.py"), "--trials", "2"]
            done = subprocess.run(command, capture_output=True, text=True, check=True)
            self.assertIn(line, done.stdout)


if __name__ == "__main__":
    unittest.main()
