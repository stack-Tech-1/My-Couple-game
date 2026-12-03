/**
 * The parts of After Dark the browser needs: heat names and types. The card text itself lives in
 * after-dark.ts and stays on the server (it's handed to a game when the game starts).
 */
export type Heat = 1 | 2 | 3;
export const HEAT_LABEL: Record<Heat, string> = { 1: "Warm", 2: "Hot", 3: "Fire" };
export type Card = { text: string; heat: Heat };
export type DiceFaces = Record<Heat, { action: string[]; where: string[] }>;
export type FantasyItem = { id: string; text: string; group: string };
export const FANTASY_GROUPS = ["Romantic", "Playful", "Adventurous", "Bold"] as const;
