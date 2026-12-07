/**
 * The ready-made invite messages: three tones for the person sending the link. They can edit
 * before sending. Plain words only (no emojis, no dashes), and the link always goes last.
 */
export type InviteTone = "sweet" | "cheeky" | "dare";
export const INVITE_TONES: { id: InviteTone; label: string }[] = [
  { id: "sweet", label: "Sweet" },
  { id: "cheeky", label: "Cheeky" },
  { id: "dare", label: "Dare" },
];

export function inviteMessage(tone: InviteTone, kind: "couple" | "friends", url: string): string {
  if (kind === "friends") {
    if (tone === "sweet") return `I made us a room on Amah for game nights. Come in: ${url}`;
    if (tone === "cheeky") return `The group chat is getting boring. Come and lose at Whot instead: ${url}`;
    return `First to three Whot wins picks the next hangout. You in? ${url}`;
  }
  if (tone === "sweet") return `I made us a little room on Amah. Games, questions and a space just for us. Join me: ${url}`;
  if (tone === "cheeky") return `I bet I know you better than you know me. Prove me wrong: ${url}`;
  return `Ludo tonight? Loser plans the next date: ${url}`;
}

/** Opens WhatsApp's chat picker with the message filled in. */
export const whatsappLink = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

/** An invite link, with a dare (a Solo challenge) riding along if there is one. */
export const inviteUrl = (origin: string, code: string, dare?: string | null) => `${origin}/join/${code}${dare ? `?dare=${encodeURIComponent(dare)}` : ""}`;
