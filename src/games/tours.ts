/**
 * "How to play" tours: shown the first time someone opens a game, skippable, replayable from the
 * board. A step with a `target` spotlights the element marked data-tour="<target>" on the board;
 * a step without one is a plain card. Bodies are short lines, one idea each.
 */
export type TourStep = { target?: string; title: string; body: string[] };

/**
 * Games with a clock that runs from the start. Their tour is shown before the board opens (when you
 * start or join), so reading it never costs anyone time. Their steps have no targets.
 */
export const TIMED_TOURS = new Set(["stickers", "tank-yard", "reflex-duel", "draw-guess", "this-or-that", "compliment-battle"]);

/** The four quiz games share a board, so they share a tour after their own first line. */
const quiz = (what: string): TourStep[] => [
  { target: "quiz-options", title: "Pick an answer", body: [what, "Tap one of the four answers. You can't change it after."] },
  { target: "quiz-progress", title: "No copying", body: ["Everyone gets the same question. The right answer only shows once you've all picked."] },
  { title: "Winning", body: ["A point for every right answer. Most points at the end wins."] },
];

export const GAME_TOURS: Record<string, TourStep[]> = {
  "word-duel": [
    { target: "wd-board", title: "Your board", body: ["There's one secret five-letter word, the same for everyone.", "You get six guesses to find it."] },
    { target: "wd-keys", title: "Make a guess", body: ["Tap the letters, then Enter.", "It has to be a real word."] },
    { title: "Read the colours", body: ["Green: right letter, right spot.", "Gold: the letter is in the word, but somewhere else.", "Grey: not in the word at all.", "The keyboard colours up too, so you can see what's left."] },
    { target: "wd-others", title: "The race", body: ["Here you see how the others are doing: their colours, never their letters.", "First to crack the word wins."] },
  ],
  whot: [
    { target: "whot-hand", title: "Your hand", body: ["These are your cards. Swipe to see them all.", "Tap a card to play it."] },
    { target: "whot-table", title: "Match the top card", body: ["Your card must match the card on top by shape or by number.", "Circle on circle, or 7 on 7."] },
    { target: "whot-market", title: "Go to market", body: ["No card that matches? Tap the market to draw one.", "That ends your turn."] },
    {
      title: "Special cards",
      body: ["1, Hold On: you play again.", "2, Pick Two and 5, Pick Three: the next player draws.", "8, Suspension: the next player misses a turn.", "14, General Market: everyone else draws one.", "20, Whot: plays on anything, and you choose the shape."],
    },
    { title: "Winning", body: ["First to empty their hand wins.", "If a “Call last card” button appears, tap it before you play, or you'll pick two."] },
  ],
  ludo: [
    { target: "ludo-board", title: "The board", body: ["Your colour starts in its corner. Get all four tokens around the board and into the middle.", "First with all four home wins."] },
    { target: "ludo-roll", title: "Roll", body: ["When it's your turn, tap Roll."] },
    { target: "ludo-dice", title: "Pick a die, then a token", body: ["With two dice, tap a die (or “Both” to add them up), then tap a glowing token to move it.", "Use one die on each token, or both on one."] },
    { title: "Getting out", body: ["A six brings a token out of your corner.", "Double six? Roll again."] },
    { title: "Capturing", body: ["Land on someone's token to send it back to their corner, and roll again.", "Stars and start squares are safe."] },
  ],
  ayo: [
    { target: "ayo-mine", title: "Your pits", body: ["The bottom row is yours. Your partner's is the top."] },
    { target: "ayo-board", title: "Sow", body: ["Tap one of your pits. Its seeds are dropped one by one, round the board, counter-clockwise."] },
    { title: "Capture", body: ["If your last seed lands on your partner's side and makes that pit 2 or 3, you take them.", "The pits just before it can be taken too, if they're also 2 or 3."] },
    { target: "ayo-score", title: "Winning", body: ["Captured seeds go in your store. First to 25 wins."] },
  ],
  chess: [
    { target: "chess-board", title: "Tap, then tap", body: ["Tap one of your pieces. Dots show every square it can move to.", "Tap a dot to move there. Illegal moves simply aren't offered."] },
    { target: "chess-players", title: "Your colour", body: ["Your side is always at the bottom. Captured pieces collect under each name."] },
    { target: "chess-draw", title: "Draws", body: ["Offer a draw whenever you like. Your partner can accept or play on."] },
    { title: "Winning", body: ["Checkmate wins. You swap colours in the rematch."] },
  ],
  "spell-am": [
    { target: "sa-rack", title: "Your letters", body: ["These 7 tiles are yours. Nobody else can see them.", "Tap a tile, then tap a square to place it. Tap it again on the board to take it back."] },
    { target: "sa-board", title: "Build words", body: ["The first word covers the star. After that, every word joins onto what's there.", "2L and 3L multiply a letter. 2W and 3W multiply the whole word."] },
    { target: "sa-actions", title: "Play it", body: ["The button shows your score before you play. Amah checks every word, so nothing gets wasted.", "Naija words like wahala and jollof score +5. Use all 7 tiles for +40."] },
  ],
  "naija-landlord": [
    { target: "nl-board", title: "Lagos, street by street", body: ["Everyone starts with ₦1.5M and one free street. Your colour rings the streets you own.", "Roll and move round the board. Pass Alaba Payday to collect ₦200k."] },
    { target: "nl-actions", title: "Buy, build, buy out", body: ["Land on a free street to buy it.", "Own one street of a neighbourhood and land on the other? Buy it out for 1.5 times the price.", "Own both, and you can build flats and estates before you roll."] },
    { target: "nl-players", title: "Winning", body: ["10 rounds. The richest landlord wins, or the first to hit the target.", "You have 20 seconds to roll, or Amah rolls for you."] },
  ],
  draughts: [
    { target: "draughts-board", title: "Tap, then tap", body: ["Tap one of your pieces, then tap a dot to move there.", "For a double jump, tap each landing square in turn."] },
    { title: "Capturing is compulsory", body: ["If you can capture, you must, and you must take the most pieces you can.", "When that happens, the pieces that have to move get an orange ring."] },
    { title: "Flying kings", body: ["Reach the far row to become a king. Kings move and capture any distance along a diagonal."] },
    { target: "draughts-draw", title: "Winning", body: ["Take all their pieces, or leave them with no move.", "You can offer a draw any time."] },
  ],
  "tic-tac-toe": [
    { target: "ttt-board", title: "Three in a row", body: ["Tap a square to mark it. Three in a line wins the round."] },
    { target: "ttt-score", title: "First to three", body: ["Win three rounds to take the match.", "You take turns starting each round."] },
  ],
  "box-am": [
    { target: "box-board", title: "Draw a line", body: ["Tap between two dots that sit next to each other to draw a line."] },
    { title: "Close a box", body: ["Draw the fourth side of a box and it's yours. Then you go again.", "Drawing the third side gives the next person an easy box."] },
    { target: "box-score", title: "Most boxes wins", body: ["When every line is drawn, the most boxes wins."] },
  ],
  "connect-four": [
    { target: "c4-board", title: "Drop a disc", body: ["Tap a column. Your disc falls to the lowest empty space."] },
    { target: "c4-players", title: "Take turns", body: ["You each have a colour. It's lit up when it's your go."] },
    { title: "Winning", body: ["Four of your discs in a line wins: across, up and down, or diagonally.", "Block theirs while you build yours."] },
  ],
  "memory-match": [
    { target: "mm-cards", title: "Flip two", body: ["On your turn, flip two cards. A pair stays face up.", "Then it's your partner's turn either way."] },
    { target: "mm-clock", title: "Beat the clock together", body: ["The clock starts on the first flip.", "Clear all eight pairs in time and you both win."] },
    { title: "Talk", body: ["Tell each other what you saw. That's the whole game."] },
  ],
  "split-clues": [
    { target: "sc-clues", title: "Your clues", body: ["Only you can see these. Your partner has different ones.", "Neither of you can solve it alone."] },
    { target: "sc-chat", title: "Share them", body: ["Read your clues out loud, or type them here."] },
    { target: "sc-answer", title: "Answer", body: ["Either of you can answer. A wrong answer costs a life, and you share six."] },
    { title: "Stuck?", body: ["Take a hint. It's free, but it costs a star."] },
  ],
  "beat-the-clock": [
    { title: "One team, one score", body: ["Sixty seconds. Quick sums, odd ones out, and colour words.", "Every right answer adds to the score you share."] },
    { title: "Colour words", body: ["When a colour's name is printed in another colour, tap the colour of the ink, not the word."] },
    { title: "Mistakes", body: ["A wrong answer takes two seconds off the clock for both of you."] },
    { target: "btc-ready", title: "Ready?", body: ["The clock starts when you both tap “I'm ready”."] },
  ],
  "in-sync": [
    { target: "is-words", title: "Say the same word", body: ["Round one: you each type any word, in secret. Then both are shown here."] },
    { target: "is-input", title: "Meet in the middle", body: ["Next round, think of one word that links the two you just said, and lock it in."] },
    { title: "Winning", body: ["Keep going until you both say the same word. Do it within ten rounds to win."] },
  ],
  "spicy-dice": [
    { target: "sd-dice", title: "Two dice", body: ["One die says what. The other says where, or how."] },
    { target: "sd-roll", title: "Roll and do it", body: ["Roll, do what the dice say, then pass the dice.", "Not feeling it? Re-roll. No questions."] },
    { target: "sd-heat", title: "Heat", body: ["Set how spicy the dice get. It never goes past what you both agreed to."] },
  ],
  riddles: quiz("Read the riddle. The answer is usually simpler (or cheekier) than you think."),
  "naija-trivia": quiz("Questions about Naija: places, festivals, books and history."),
  "pidgin-palava": quiz("A Pidgin word or phrase. Pick what it really means."),
  "emoji-guess": quiz("The emoji tell the title of an Afrobeats hit or a Nollywood favourite."),
  "know-me-trivia": [
    { title: "Write about you", body: ["First, write a few questions about yourself, or borrow some from our bank.", "Add the real answer and three convincing fakes."] },
    { title: "Answer theirs", body: ["Then answer the questions your partner wrote about them. You both answer at the same time."] },
    { title: "Scoring", body: ["100 points for each right answer, plus a bonus for getting them in a row.", "Whoever knows the other better wins."] },
  ],
  "how-well": [
    { title: "Two taps per question", body: ["First, your own honest answer.", "Then your guess for what your partner said."] },
    { title: "The reveal", body: ["Nothing shows until you've both finished. Then it's side by side, with a point for every right guess."] },
  ],
  "this-or-that": [
    { title: "Pick fast", body: ["Twelve cards, two choices each. Tap the side you'd pick.", "You get ten seconds a card. Out of time? It's skipped."] },
    { title: "The reveal", body: ["When you've both finished, see every pick side by side, and how in tune you are."] },
  ],
  "story-chain": [
    { title: "One line each", body: ["We start you off with an opening line. Then you take turns adding one sentence."] },
    { title: "The end", body: ["After a few lines, either of you can write “The End” and give it a title.", "Save the finished story as a card to keep or share."] },
  ],
  "deep-questions": [
    { title: "One card at a time", body: ["Take turns answering, out loud and face to face if you can.", "Skip any card. No explanation needed."] },
    { title: "Go deeper when ready", body: ["The questions start light. Move to the next level when you're both ready. There's no score."] },
  ],
  "compliment-battle": [
    { title: "Write", body: ["Forty-five seconds a round. Write up to five compliments for your partner.", "Specific beats generic."] },
    { title: "Judge", body: ["Then read theirs and give each one up to three hearts. Neither of you sees the hearts until you've both judged."] },
    { title: "Winning", body: ["Three rounds. Most hearts takes the crown. Honestly, you both win."] },
  ],
  "love-styles": [
    { title: "Go with your gut", body: ["Ten either-or choices. Pick the one that would mean more to you."] },
    { title: "Guess theirs", body: ["Then guess which style your partner will land on.", "At the end you'll see both styles side by side, and whether your guess was right."] },
  ],
  "same-page": [
    { title: "Answer honestly", body: ["Ten real-life questions: money, family, children, where to live.", "You won't see each other's answers until you've both finished."] },
    { title: "Talk about it", body: ["Matches are counted, and the differences are marked as worth a conversation. There are no wrong answers."] },
  ],
  "dont-laugh": [
    { title: "Perform", body: ["On your turn, only you see the prompt. Act it out with your whole chest.", "Don't like it? Swap it once per turn."] },
    { title: "Watch, straight-faced", body: ["On their turn, don't laugh. When they finish, be honest: did you? A cracked smile counts."] },
    { title: "Scoring", body: ["Every laugh is a point for the performer. Most points wins."] },
  ],
  stickers: [
    { title: "Pick in secret", body: ["A question lands on the table. Pick a sticker from the starter pack or your room's own. Once someone picks, everyone has 30 seconds, and nobody sees your pick."] },
    { title: "The reveal", body: ["The stickers drop one by one, each with its owner's name. Tap the one that got you. Nobody wins."] },
  ],
  "most-likely": [
    { title: "Vote", body: ["“Who's most likely to…?” Tap the person who fits best. Yourself counts, if you're honest."] },
    { title: "Anonymous", body: ["The count shows once everyone has voted. Nobody ever sees who voted for whom."] },
  ],
  "truth-or-dare": [
    { title: "Your turn", body: ["Pick truth or dare. Answer honestly, or do the dare. Then it's their turn."] },
    { title: "Skip anything", body: ["Either of you can skip any card, instantly. No penalty, no questions."] },
    { title: "Heat", body: ["Warm, Hot or Fire. It never goes past the lower of your two limits, and either of you can turn it down."] },
  ],
  "hot-seat": [
    { title: "In the seat", body: ["One of you takes the hot seat for a run of flirty questions, then you swap.", "Answer out loud. Theatrics encouraged."] },
    { title: "Skip anything", body: ["Either of you can skip a question. No explanation needed."] },
  ],
  "never-have-i": [
    { title: "Secret answers", body: ["A statement appears. You each tap “I have” or “I haven't” in secret.", "Then you both find out."] },
    { title: "Skip anything", body: ["Either of you can skip a card. No one sees why."] },
  ],
  "tank-yard": [
    { title: "Drive and fire", body: ["Drag the left pad to drive. Your turret turns to the nearest tank it can see.", "Tap the right pad to fire, or drag it to aim a bounce. Let go to fire."] },
    { title: "A round", body: ["Three hits and a tank is out. Shells bounce off containers twice.", "Last side rolling wins. If time runs out, most armour left wins."] },
    { title: "Winning", body: ["First to three rounds wins the match.", "Against each other: just you two. Same side: you two against two computer tanks."] },
  ],
  "reflex-duel": [
    { title: "Wait for it", body: ["The screen stays dark for a few seconds.", "When it flashes, tap anywhere, as fast as you can."] },
    { title: "No jumping", body: ["Tap before the flash and you're out of that round."] },
    { title: "Winning", body: ["Fastest tap takes the round. First to four rounds wins.", "Your time is measured on your own phone, so a slow connection won't cost you."] },
  ],
  "draw-guess": [
    { title: "Take turns drawing", body: ["When it's your turn, pick one of three words and draw it.", "No letters or numbers."] },
    { title: "Guess", body: ["When someone else draws, type your guesses. As many as you like.", "We'll tell you when you're one letter off."] },
    { title: "Points", body: ["Guess faster, score more.", "The artist scores when someone gets it."] },
  ],
};

export const tourFor = (gameId: string): TourStep[] | undefined => GAME_TOURS[gameId];
