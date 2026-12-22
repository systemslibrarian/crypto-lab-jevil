"""The Jevil game: a signer that signs one message more than its budget.

The signer's secret is a polynomial. Every signature shows its value at three positions.
Your job is to collect enough points, calculate the polynomial, and sign a message that the
signer never signed.

This file is a separate Python version of the demo key and the signatures on the page. It
uses only the Python standard library.
"""

import hashlib
import re
import secrets
from collections import namedtuple

EXERCISES = ("past-budget",)

Q = 2**64 - 2**32 + 1  # the Goldilocks prime: every value is a number from 0 to Q - 1
G = 7                  # position i stands for the point x = G**i modulo Q
BUDGET = 3             # n*: an honest signer stops after this many signatures
K = 3                  # positions in one signature
M = (BUDGET + 1) * K   # 12 coefficients, so the degree is at most 11
T = 2 * M              # the positions are the numbers 0 to 23

SIGN_LIMIT = BUDGET + 1
FREE_CALL_LIMIT = 8
MAX_MESSAGE_LENGTH = 100
NOTHING = ((), (None,), ([],), ((),))  # an empty argument counts as none, as on the page
SHAPE = 'three pairs, for example [[2, "15"], [7, "80"], [19, "4"]]'

Key = namedtuple("Key", "coefficients root_hint public_point")
Result = namedtuple("Result", "won title detail")


def shake(size, *parts):
    """SHAKE256 of the parts, joined by the byte 1f."""
    return hashlib.shake_256("\x1f".join(parts).encode("utf-8")).digest(size)


def field_numbers(count, *parts):
    """Numbers modulo Q. Each one is made from 16 bytes of the SHAKE256 output."""
    data = shake(16 * count, *parts)
    return [int.from_bytes(data[i:i + 16], "big") % Q for i in range(0, len(data), 16)]


def polynomial_value(coefficients, x):
    """c0 + c1*x + c2*x**2 + ... modulo Q."""
    return sum(c * pow(x, power, Q) for power, c in enumerate(coefficients)) % Q


def make_key(seed):
    """The demo key of one seed: a secret polynomial, a root hint and one public point."""
    coefficients = field_numbers(M, "JV-SEED", seed)
    root_hint = "jv-" + shake(6, "JV-ROOT", seed).hex()
    # The public point must not be one of the 24 signing positions. If it is, draw again.
    taken = {pow(G, i, Q) for i in range(T)}
    x = field_numbers(1, "JV-OOD", root_hint)[0]
    draw = 0
    while x in taken:
        draw += 1
        x = field_numbers(1, "JV-OOD", root_hint, f"r{draw}")[0]
    return Key(coefficients, root_hint, (x, polynomial_value(coefficients, x)))


def positions(root_hint, message):
    """The three positions of a message, from small to large."""
    found, draw = set(), 0
    while len(found) < K:
        found.add(field_numbers(1, "JV-POSN", root_hint, message, f"r{draw}")[0] % T)
        draw += 1
    return sorted(found)


def signature(key, message):
    """What the signer gives for a message: three pairs [position, value as text]."""
    return [[i, str(polynomial_value(key.coefficients, pow(G, i, Q)))] for i in positions(key.root_hint, message)]


def pick_target(key, shown):
    """A random message with three positions that no signature has shown."""
    while True:
        message = f"update-{secrets.token_hex(4)}"
        if not shown.intersection(positions(key.root_hint, message)):
            return message


def read_message(message):
    if isinstance(message, (bytes, bytearray, memoryview)):
        raise TypeError("oracle.sign(message) needs text (str), but you sent bytes. Add .decode() to turn bytes into text.")
    if not isinstance(message, str):
        raise TypeError('oracle.sign(message) needs one message as text (str), for example oracle.sign("hello").')
    if len(message) > MAX_MESSAGE_LENGTH or not re.fullmatch(r"[\x20-\x7e]+", message):
        raise ValueError(
            f"A message has 1 to {MAX_MESSAGE_LENGTH} characters: English letters, digits, spaces "
            "and punctuation marks (printable ASCII)."
        )
    return message


def read_signature(answer):
    """Accept three [position, value] pairs. Everything else stops the game with an error."""
    if not isinstance(answer, (list, tuple)):
        raise TypeError(f"forge(oracle) must return a list of {SHAPE}.")
    if len(answer) != K:
        raise ValueError(f"Your answer has {len(answer)} items, but a signature is a list of {SHAPE}.")
    pairs = []
    for pair in answer:
        if not isinstance(pair, (list, tuple)) or len(pair) != 2:
            raise ValueError(f"Every item of your answer must be a pair [position, value]. A signature is a list of {SHAPE}.")
        position, value = pair
        whole = isinstance(position, (int, float)) and not isinstance(position, bool) and position == position // 1
        if not whole or not 0 <= position < T:
            raise ValueError(f"A position must be a whole number (int) from 0 to {T - 1}.")
        if not isinstance(value, str):
            raise TypeError("A value must be decimal text (str), not a number or bytes. Use str(value).")
        if not re.fullmatch(r"0|[1-9][0-9]{0,19}", value) or int(value) >= Q:
            raise ValueError("A value must be a whole number from 0 to Q - 1, written in decimal digits. Use str(value % Q).")
        pairs.append([int(position), value])
    return pairs


def judge(key, signed, target, answer):
    """Compare the answer with the signer's own signature and name the first condition that failed."""
    if target is None:
        return Result(False, "No target message", "call oracle.target() after your last signature; it returns the message to sign")
    given = sorted(answer, key=lambda pair: pair[0])
    genuine = signature(key, target)
    needed_positions, given_positions = ([pair[0] for pair in pairs] for pairs in (genuine, given))
    if given_positions != needed_positions:
        return Result(False, "Wrong positions", f'"{target}" needs the positions {needed_positions}, not {given_positions}')
    right = sum(mine == theirs for mine, theirs in zip(given, genuine))

    def distinct(messages):  # the public point counts too
        return 1 + len({i for message in messages for i in positions(key.root_hint, message)})

    count = distinct(signed)
    points = f"{count} distinct {'point' if count == 1 else 'points'}"
    if right == K:
        return Result(
            True, "Forged signature is correct",
            f'"{target}"; {points}, and {M} determine the polynomial; {distinct(signed[:BUDGET])} after {BUDGET} signatures',
        )
    if count < M:
        return Result(
            False, "Too few distinct points",
            f"{points}, {M} needed; Q**{M - count} polynomials still fit; right values: {right} of {K}",
        )
    return Result(False, "Wrong values", f"{points}, and {M} are enough; right values: {right} of {K}")


class Game:
    """One fresh game. Your program receives this object as `oracle`."""

    def __init__(self, exercise, key=None, target=None):
        if exercise not in EXERCISES:
            raise ValueError(f"choose one of: {', '.join(EXERCISES)}")
        self._key = key or make_key(secrets.token_hex(32))
        self._fixed_target = target
        self._target = None
        self._signed = []
        self._sign_calls = 0
        self._free_calls = 0

    def _count_free_call(self):
        self._free_calls += 1
        if self._free_calls > FREE_CALL_LIMIT:
            raise RuntimeError(f"This game allows at most {FREE_CALL_LIMIT} calls to info() and target() together.")

    def info(self, *arguments):
        """The signer's public values: its root hint and one point of the polynomial."""
        self._count_free_call()
        if arguments not in NOTHING:
            raise TypeError("Call oracle.info() with nothing between the parentheses.")
        return {"root_hint": self._key.root_hint, "public_point": [str(number) for number in self._key.public_point]}

    def sign(self, *arguments):
        """The signer's signature on a message of your choice: three pairs [position, value]."""
        self._sign_calls += 1
        if self._sign_calls > SIGN_LIMIT:
            raise RuntimeError(f"Over budget: this game allows {SIGN_LIMIT} oracle calls, and your program made call number {self._sign_calls} (oracle.sign).")
        if self._target is not None:
            raise RuntimeError("The signer stops when you call oracle.target(). Ask for all your signatures before that call.")
        message = read_message(arguments[0] if len(arguments) == 1 else arguments)
        self._signed.append(message)
        return signature(self._key, message)

    def target(self, *arguments):
        """The message that you must sign. The signer signs nothing after this call."""
        self._count_free_call()
        if arguments not in NOTHING:
            raise TypeError("Call oracle.target() with nothing between the parentheses.")
        if self._target is None:
            shown = {i for message in self._signed for i in positions(self._key.root_hint, message)}
            self._target = self._fixed_target or pick_target(self._key, shown)
        return self._target

    def finish(self, answer):
        return judge(self._key, self._signed, self._target, read_signature(answer))


def create_game(exercise):
    return Game(exercise)
