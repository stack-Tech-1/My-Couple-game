-- Stickers (the sticker reaction game): admins can add their own questions, so the list of
-- content decks grows by one ('sticker_question'). Nothing existing changes.
alter table public.content_items drop constraint if exists content_items_kind_check;
alter table public.content_items add constraint content_items_kind_check
  check (kind in (
    'daily_question', 'date_idea', 'this_or_that', 'story_opener', 'how_well', 'deep_question',
    'truth', 'dare', 'hot_seat', 'never', 'sticker_question'
  ));
