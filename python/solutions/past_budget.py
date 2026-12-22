import hashlib

Q = 2**64 - 2**32 + 1
G = 7
K = 3
T = 24
SIGNATURES = 4  # one more than the signer's budget


def positions(root_hint: str, message: str) -> list:
    """The three positions of a message. Everyone can calculate them, without the signer."""
    found = set()
    draw = 0
    while len(found) < K:
        text = "\x1f".join(["JV-POSN", root_hint, message, f"r{draw}"])
        number = int.from_bytes(hashlib.shake_256(text.encode()).digest(16), "big")
        found.add(number % Q % T)
        draw += 1
    return sorted(found)


def value_at(points: dict, x: int) -> int:
    """Lagrange interpolation: the value at x of the polynomial through all known points."""
    total = 0
    for xi, yi in points.items():
        # This fraction is yi at the point xi and 0 at every other known point.
        top, bottom = yi, 1
        for xj in points:
            if xj != xi:
                top = top * (x - xj) % Q
                bottom = bottom * (xi - xj) % Q
        total += top * pow(bottom, -1, Q)  # dividing means multiplying by the inverse
    return total % Q


def forge(oracle) -> list:
    info = oracle.info()
    root_hint = info["root_hint"]
    x, value = info["public_point"]
    points = {int(x): int(value)}

    seen = set()
    number = 0
    for _ in range(SIGNATURES):
        # A position that you have seen before gives no new point. So look for a message
        # with three new positions first. This costs nothing: the signer is not asked.
        while seen & set(positions(root_hint, f"message {number}")):
            number += 1
        for position, value in oracle.sign(f"message {number}"):
            seen.add(position)
            points[pow(G, position, Q)] = int(value)

    # 12 positions and the public point are 13 points. 12 points determine a polynomial
    # of degree at most 11, so you can calculate its value anywhere, as the signer does.
    message = oracle.target()
    return [[position, str(value_at(points, pow(G, position, Q)))]
            for position in positions(root_hint, message)]
