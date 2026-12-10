import type { AnyGameLogic } from "./_engine/types";
import { connectFour } from "./connect-four/logic";
import { chess } from "./chess/logic";
import { ticTacToe } from "./tic-tac-toe/logic";
import { boxAm } from "./box-am/logic";
import { draughts } from "./draughts/logic";
import { naijaLandlord } from "./naija-landlord/logic";
import { spellAm } from "./spell-am/logic";
import { whot } from "./whot/logic";
import { ludo } from "./ludo/logic";
import { ayo } from "./ayo/logic";
import { wordDuel } from "./word-duel/logic";
import { reflexDuel } from "./reflex-duel/logic";
import { drawGuess } from "./draw-guess/logic";
import { knowMeTrivia } from "./know-me-trivia/logic";
import { splitClues } from "./split-clues/logic";
import { inSync } from "./in-sync/logic";
import { memoryMatch } from "./memory-match/logic";
import { beatTheClock } from "./beat-the-clock/logic";
import { howWell } from "./how-well/logic";
import { thisOrThat } from "./this-or-that/logic";
import { storyChain } from "./story-chain/logic";
import { deepQuestions } from "./deep-questions/logic";
import { complimentBattle } from "./compliment-battle/logic";
import { truthOrDare, spicyDice, hotSeat, neverHaveI } from "./after-dark/logic";
import { riddles, naijaTrivia, pidginPalava, emojiGuess } from "./quiz/games";
import { loveStyles } from "./love-styles/logic";
import { samePage } from "./same-page/logic";
import { dontLaugh } from "./dont-laugh/logic";
import { mostLikely } from "./most-likely/logic";
import { tankYard } from "./tank-yard/logic";
import { stickers } from "./stickers/logic";

/**
 * Server-safe registry of game logic (no React). The move API and tests use this.
 * Adding a game = one line here + one line in registry.tsx.
 */
const all: AnyGameLogic[] = [connectFour, chess, draughts, naijaLandlord, spellAm, ticTacToe, boxAm, whot, ludo, ayo, wordDuel, reflexDuel, drawGuess, knowMeTrivia, splitClues, inSync, memoryMatch, beatTheClock, howWell, thisOrThat, storyChain, deepQuestions, complimentBattle, truthOrDare, spicyDice, hotSeat, neverHaveI, riddles, naijaTrivia, pidginPalava, emojiGuess, loveStyles, samePage, dontLaugh, mostLikely, tankYard, stickers];

export const GAME_LOGIC: Record<string, AnyGameLogic> = Object.fromEntries(all.map((g) => [g.id, g]));

export const isPlayable = (id: string): boolean => id in GAME_LOGIC;