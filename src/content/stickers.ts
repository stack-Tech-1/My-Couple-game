/**
 * Stickers: questions everyone answers with a sticker. Original, light, and answerable with a face.
 * `for` says which rooms see it: couple rooms, friend rooms, or both. Admins add, edit and switch
 * these off in Admin → Content → Stickers questions.
 */
export type StickerFor = "couple" | "friends" | "both";
export type StickerQuestion = { text: string; for: StickerFor };

const couple = (text: string): StickerQuestion => ({ text, for: "couple" });
const friends = (text: string): StickerQuestion => ({ text, for: "friends" });
const both = (text: string): StickerQuestion => ({ text, for: "both" });

export const STICKER_QUESTIONS: StickerQuestion[] = [
  // Couples
  couple("When your person says “we need to talk”"),
  couple("When they finish the last of your favourite snack"),
  couple("When they say “I’m not hungry” and then eat half your food"),
  couple("When they send “k” after your long message"),
  couple("When they remember a small thing you said months ago"),
  couple("When they wake you up to show you a video"),
  couple("When they say “pick anywhere for dinner” and reject every place you pick"),
  couple("When they start a series you were watching together without you"),
  couple("When they call you by your full name"),
  couple("When they say “I’ll be ready in five minutes”"),
  couple("When they take the blanket in the middle of the night"),
  couple("When they show you a photo they took of you, and it is not your angle"),
  couple("When they surprise you with food you didn’t ask for"),
  couple("When they say “guess who I saw today”"),
  couple("When they laugh at their own joke before finishing it"),
  couple("When they say “you’re right” for once"),
  couple("When your person is cooking and asks you to taste it"),
  couple("When they forget the anniversary, but remember a footballer’s birthday"),
  couple("When they read your messages and reply three hours later"),
  couple("When they start planning a holiday you can’t afford"),
  couple("When their mother calls you directly"),
  couple("When they say “it’s fine” and it is not fine"),
  couple("When they leave a voice note that is longer than a podcast"),
  couple("When they buy you exactly the right gift"),
  couple("When they do the dishes without being asked"),
  couple("When they lose the TV remote for the third time this week"),
  couple("When they say “let’s go to bed early tonight” at 1am"),
  couple("When they send you a song and say “this is us”"),
  couple("Your face the first time you met them"),
  couple("When they say they miss you after one hour apart"),
  // Friend groups
  friends("When someone says “I’m five minutes away” and they haven’t left the house"),
  friends("When the group chat goes quiet right after you send a voice note"),
  friends("When the bill comes and everyone suddenly needs the toilet"),
  friends("When someone adds an unknown person to the group chat"),
  friends("When a friend says “don’t be angry, but…”"),
  friends("When someone posts a group photo where only they look good"),
  friends("When the plan was made two weeks ago and someone cancels an hour before"),
  friends("When someone says “let’s split it equally” after ordering the most"),
  friends("When a friend tells the same story for the fourth time"),
  friends("When someone screenshots the group chat"),
  friends("When the friend who is always late arrives early for once"),
  friends("When someone says “I have news” and then says “later”"),
  friends("When a friend borrows your charger and you never see it again"),
  friends("When the group finally agrees on a date"),
  friends("When someone’s ex walks into the party"),
  friends("When someone sends “call me” and nothing else"),
  friends("When the friend who never cooks invites everyone for dinner"),
  friends("When the birthday person says “no gifts please”"),
  friends("When someone sends a 47-second voice note that could have been a text"),
  friends("When the group trip budget becomes real"),
  friends("When someone says “I’m not drinking tonight”"),
  friends("When someone likes your old photo from five years ago"),
  friends("When a friend says “I know a shortcut”"),
  friends("When the quiet one in the group finally speaks"),
  friends("When someone leaves the group chat without saying anything"),
  friends("When the friend who owes you money posts a holiday photo"),
  friends("When someone says “let me just finish this level” during plans"),
  friends("When it’s your turn to host and the house is a mess"),
  friends("When someone sings happy birthday off key and loud"),
  friends("When a friend says “this is the last round” for the third time"),
  // Either room
  both("Monday morning"),
  both("When your phone is on 2% and the charger is in the other room"),
  both("When the light comes back after a long blackout"),
  both("When someone says “are you awake?” at 3am"),
  both("When the delivery arrives earlier than promised"),
  both("When your salary lands"),
  both("Your face when the waiter brings someone else’s order first"),
  both("When someone says “trust me”"),
  both("When the weekend finally starts"),
  both("When you remember something embarrassing you did years ago"),
];
