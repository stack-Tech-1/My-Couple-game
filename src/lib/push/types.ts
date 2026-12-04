export const PUSH_KINDS = ["invites", "turns", "messages", "daily", "nudges", "notes", "birthdays", "plus", "spotlight", "together", "reminders", "groups", "presence"] as const;
export type PushKind = (typeof PUSH_KINDS)[number];
export const PUSH_LABEL: Record<PushKind, { label: string; description: string }> = {
  invites: { label: "Game invites", description: "When your partner wants to play, or wants a rematch." },
  turns: { label: "Your turn", description: "When it's your move in a game you're both in." },
  messages: { label: "Chat messages", description: "New messages, voice notes and stickers." },
  daily: { label: "Daily Question", description: "When your partner has answered and it's your turn." },
  nudges: { label: "Thinking of you", description: "When your partner sends you a nudge." },
  notes: { label: "Love notes", description: "When a letter arrives for you." },
  birthdays: { label: "Birthdays", description: "A heads-up three days before someone in your rooms has a birthday, and on the day." },
  plus: { label: "Amah Plus", description: "When a friend gives you Plus, and a reminder before yours runs out." },
  spotlight: { label: "Couple and Gang of the Week", description: "When you're in the running, so you can say whether to be shown, and when you win." },
  together: { label: "Together", description: "When your partner is free, sends a heartbeat, or says good morning or good night." },
  reminders: { label: "Reminders", description: "Your streak in the evening, date night an hour before, a letter that just unsealed, and the days until you meet." },
  groups: { label: "Friend rooms", description: "Game nights, who's free, live games, crowns changing hands and the gang's streak." },
  presence: { label: "They just opened Amah", description: "When your partner opens Amah after a while away. At most once every few hours." },
};
export type PushPrefs = Record<PushKind, boolean>;

/** Kinds that are off until someone turns them on. Every other kind is on unless switched off. */
export const PUSH_OFF_BY_DEFAULT: ReadonlySet<PushKind> = new Set<PushKind>(["presence"]);

/** Is this kind on, given what someone saved (a missing kind takes its default)? */
export function pushOn(saved: Partial<Record<PushKind, boolean>>, kind: PushKind): boolean {
  return PUSH_OFF_BY_DEFAULT.has(kind) ? saved[kind] === true : saved[kind] !== false;
}

/**
 * Kinds that count towards the daily allowance: reminders and news, not things a person did for you
 * just now (messages, moves, invites, nudges, letters), which always come through.
 */
export const PUSH_LIMITED: ReadonlySet<PushKind> = new Set<PushKind>(["daily", "birthdays", "plus", "spotlight", "presence", "reminders", "groups"]);
/** The most limited notifications one person gets in a day. */
export const PUSH_DAILY_MAX = 4;
