import hashlib

Q = 2**64 - 2**32 + 1  # every value is a whole number from 0 to Q - 1
G = 7                  # position i stands for the point x = G**i modulo Q
K = 3                  # one signature shows the polynomial at 3 positions
T = 24                 # the positions are the numbers 0 to 23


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


def forge(oracle) -> list:
    info = oracle.info()
    root_hint = info["root_hint"]

    # The points that you know: points[x] is the value of the polynomial at x.
    # Large numbers arrive as text, so int(...) turns them back into numbers.
    x, value = info["public_point"]
    points = {int(x): int(value)}

    # Ask for one signature and keep its three points.
    for position, value in oracle.sign("hello"):
        points[pow(G, position, Q)] = int(value)
    print("distinct points:", len(points))

    # The signer signs nothing after this call.
    message = oracle.target()
    print("message to sign:", message)
    print("its positions:", positions(root_hint, message))

    # TODO: calculate the value of the polynomial at each of these positions.
    # You may ask for 4 signatures. The polynomial has degree at most 11.
    # For now every value is 0, so this signature is wrong.
    return [[position, str(0)] for position in positions(root_hint, message)]
