# Jevil Python kit

This kit plays the same game as the
[Challenge on the page](https://systemslibrarian.github.io/crypto-lab-jevil/#challenge),
on your own computer. You need Python 3.10 or newer. There is nothing to install.

Run only your own or trusted Python files. The native runner executes the selected file with your
local account’s permissions, including access to files and the network available to that account.

## Start here

1. Open `starters/past_budget.py` and read it. It asks for one signature and prints how many
   distinct points it has. It also contains a function that calculates the three positions of a
   message.
2. Run it. It returns 0 for every value, so it wins no games yet.

   ```sh
   python3 run_game.py starters/past_budget.py
   ```

3. Change the program until it wins.

On Windows, type `py` instead of `python3`.

## The exercise

The signer's secret is a polynomial of degree at most 11. A signature is a list of three pairs
`[position, value]`: the value of the polynomial at three positions. The message decides which
positions. The signer should stop after 3 signatures, but in this game it gives you 4.

| Your program calls | It receives |
| --- | --- |
| `oracle.info()` | `root_hint`, which you need to calculate positions, and `public_point`, the pair `[x, value]` |
| `oracle.sign(message)` | the signature of a message that you choose, at most 4 times |
| `oracle.target()` | the target message, which you must sign. The signer signs nothing after this call |

You may call `info()` and `target()` up to 8 times together. A message is text with 1 to 100
printable ASCII characters. `forge(oracle)` returns the signature of the target message. Large
numbers are decimal text, so use `int(value)` to calculate and `str(value)` to answer.

You win a game when your program asked for the target message, your three positions are the ones that
this message needs, and your three values are the values of the secret polynomial there. No signature
that you received shows any of these three positions. Every game makes a new secret polynomial and a
new target message.

`run_game.py` prints what happened in each game, then your success rate with a 95% interval.
Add `--trials 20` to play more games.

Your program runs in a separate Python process. The runner keeps the game state and exposes the
oracle methods through the classroom interface. The file you select still runs with your local
account’s permissions, including its access to files and the network. Run only your own or
trusted Python files.

Your program may use 4 seconds for each game. An error, a broken rule or more time than that ends
the whole run. Stopped games are excluded from the win and loss counts.

## What is in the kit

- `starters/`: the program for you to finish.
- `solutions/`: a worked answer. Try it yourself first.
- `oracle.py`: the signer and the rules of the game.
- `run_game.py`: plays the games and counts the wins.
- `labkit/separate_process.py`: runs your program in its own process.
- `labkit/`: small helper functions. You do not need to read them.
- `tests/` and `fixtures/`: checks for the kit itself. Run them with
  `python3 -m unittest discover -s tests`.

This is a teaching model of one idea from the Jevil preprint. The full scheme adds a proof to every
signature, and this kit leaves that proof out. Do not use the kit to sign real data.
