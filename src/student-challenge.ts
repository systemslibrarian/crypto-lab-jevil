import { addNativeKitNotice } from "./native-kit-notice";
// src/student-challenge.ts — The words of the Challenge panel and its place in the shared workspace.

import "crypto-lab-hidden-bit/experiments/style.css";
import {
  mountStudentWorkspace,
  type StudentExercise,
  type StudentWorkspace,
} from "crypto-lab-hidden-bit/experiments";

import pastBudgetSolution from "../python/solutions/past_budget.py?raw";
import pastBudgetStarter from "../python/starters/past_budget.py?raw";
import {
  BUDGET,
  FREE_CALL_LIMIT,
  SIGN_LIMIT,
  createPastBudgetChallenge,
  type Pair,
} from "./challenge/past-budget";

/** The shared panel can also run JavaScript. This lab offers Python only, so this is never shown. */
const UNUSED_JAVASCRIPT = 'async function attack() { return ""; }';

const API_HINT =
  'def forge(oracle) -> list. oracle.info() returns a dictionary with "root_hint", which you need to calculate positions, and "public_point", the pair [x, value]. oracle.sign(message) returns three pairs [position, value]. oracle.target() returns the message that you must sign, and the signer signs nothing after this call.';

/** Replaces the line about return values in the shared quick reference. */
const QUICK_REFERENCE =
  'Return value: in this lab <code>forge(oracle)</code> returns a list of three pairs, for example <code>return [[2, "15"], [7, "80"], [19, "4"]]</code>. Write each value as text with <code>str(value)</code>.';

export const pastBudget: StudentExercise<readonly Pair[]> = {
  id: "jevil-past-budget",
  label: "One signature too many",
  description:
    "Every signature shows three points of the signer’s secret polynomial. With enough distinct points, you can calculate the whole polynomial.",
  inputHint:
    "Return a list of three pairs [position, value]. A position is a whole number from 0 to 23. A value is decimal text, so write str(value).",
  apiHint: API_HINT,
  metric: {
    kind: "forgery",
    explanation:
      "Success is the share of fresh games you won. A game counts as won only when your program asked for the target message, and your three positions and your three values are exactly the ones that the signer would give for the target message. The result is about this lab’s demo signer. The full scheme adds a proof to every signature, and this lab leaves that proof out.",
  },
  card: {
    construction:
      "The secret is a polynomial of degree at most 11: a sum c0 + c1·x + c2·x^2 and so on, with 12 secret coefficients. All calculations are modulo Q = 2^64 − 2^32 + 1. A message is hashed to three of 24 positions, and its signature is the value of the polynomial at these three positions. The out-of-domain point is public from the start, and your program receives it as public_point. These are the page’s default settings.",
    game:
      "The signer signs messages that you choose. Then you receive a new message, the target message. No signature has shown any of its three positions. Return the signature of the target message.",
    budget: `The signer’s budget is ${BUDGET} signatures, but this signer makes a mistake and gives you ${SIGN_LIMIT}. oracle.info() and oracle.target() are free, up to ${FREE_CALL_LIMIT} calls together. You get one answer per game.`,
    predict:
      "12 distinct points determine the polynomial, and you start with one, the public point. How many signatures do you need? Does it matter which messages you choose?",
    notes: [
      "A message that you send to the signer has 1 to 100 characters: English letters, digits, spaces and punctuation marks.",
      "Large numbers arrive as text. Use int(value) to calculate with them.",
      "To divide by a number a in this arithmetic, multiply by pow(a, -1, Q).",
    ],
    links: [
      {
        href: "https://eprint.iacr.org/2026/1103",
        label: "Jevil preprint, abstract: one signature more than the budget makes the secret polynomial recoverable",
      },
    ],
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter: pastBudgetStarter, apiHint: API_HINT },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: pastBudgetSolution,
    title: "Collect 12 different positions, then calculate the polynomial",
    prediction: "Every fresh game is won: 100% success. With only 3 signatures, the same program wins no game.",
    explanation:
      "Two different polynomials of degree at most 11 can have the same value at 11 points, but not at more. So only one polynomial fits 12 distinct points. The program looks for four messages whose positions are all different. That gives 12 points, and the public point is number 13. Lagrange interpolation then calculates the value at any other position. This lab’s signer gives exactly these values when it signs. A position that you have seen before gives no new point. For this reason, four messages chosen without looking at their positions are enough in only about 31% of the games. A signer that stops at its budget of 3 shows at most 9 positions. With the public point you then have 10 points. About 2^128 polynomials still fit them, and the points do not show which one is the secret. This shows only that this attack fails within the budget. It does not prove that the full scheme is secure within its budget. The section Research status on this page describes a later attack.",
  },
  createGame: () => createPastBudgetChallenge(),
};

export function mountJevilChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add("student-workspace");
  return mountStudentWorkspace(panel, {
    exercises: [pastBudget],
    kind: "Forge",
    level: "Intermediate",
    heading: "Challenge",
    kicker: "STUDENT-WRITTEN PYTHON",
    goal: "Calculate the signer’s secret polynomial from its signatures, then sign a new message yourself.",
    intro:
      "The panels above show that enough distinct points give away the whole secret polynomial. Now you write this attack yourself in Python and measure how often it works. The signer should stop after three signatures, but it signs one message more. Your program chooses the messages, collects the points and signs a message that the signer never signed.",
    rules:
      "Every game makes a new secret polynomial and a new target message. You win a game when all three are true: your program asked for the target message, your three positions are the ones that this message needs, and your three values are the values of the secret polynomial there. The game checks the positions and the values with the lab’s own signing function. An exception, a wrong return type or a timeout stops the run as an error. An error is never counted as a win.",
    runtimeHint:
      "Every game starts your program again from the beginning, with a new secret polynomial. Your Python runs inside this page, in a separate worker. A program that needs more than 4 seconds for one game is stopped, and the next run starts clean.",
    traceHint:
      "This shows what your program received and why you won or lost. The exported file also contains the signer’s own signature on the target message.",
    languages: ["python"],
    classroom: {
      title: "A classroom experiment",
      steps: [
        "Run the starter. It prints how many distinct points it has. How many are missing?",
        "Write a program that asks for four signatures on any four messages and then calculates the polynomial. Run 20 games.",
        "Your program wins some games and loses others. Read the results and explain the difference.",
        "Now choose the messages so that every signature shows three new positions. Run 20 games again.",
        "Let the signer stop at its budget: ask for only three signatures. Count the points and explain the result.",
      ],
      handIn: "Hand in your final program, the exported results of steps 2, 4 and 5, and your answers to steps 1, 3 and 5.",
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: { href: "jevil-python-kit.zip", label: "Download the Python kit" },
    exportFilename: "jevil-challenge.json",
    onMount: (mounted) => {
      addNativeKitNotice(mounted);
      // The shared quick reference says that forge() returns a message and a tag. Here it returns a list.
      for (const item of mounted.querySelectorAll("#student-python-reference li")) {
        if (item.textContent?.includes("return m, t")) item.innerHTML = QUICK_REFERENCE;
      }
    },
  });
}
