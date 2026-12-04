/**
 * Forfeits for the loser of a friend-room game. Fun only: nothing with money, nothing unkind, and
 * nothing anyone has to post about someone else.
 */
export const FORFEITS: string[] = [
  "Let the winner pick your WhatsApp picture for a day.",
  "Call the winner \"Chairman\" until the next game.",
  "Send the group a voice note singing the winner's praises.",
  "Let the winner write your next WhatsApp status.",
  "Send the group a 10-second dance video.",
  "Say one nice thing about everyone in the room, in the chat.",
  "Tell the group your most embarrassing moment this year.",
  "Answer the next three questions in the chat with only emojis.",
  "Send the winner a voice note saying \"you are simply the best\".",
  "Change your name in this room to one the winner picks, for a day.",
];

/** The forfeit for one game: the same for everyone who opens the box. */
export function forfeitFor(sessionId: string): string {
  let h = 0;
  for (const c of sessionId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return FORFEITS[h % FORFEITS.length]!;
}
