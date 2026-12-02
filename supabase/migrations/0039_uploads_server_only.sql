-- Amah: files come in through the server only (src/app/api/upload), which checks and rebuilds them.
-- RUN THIS AFTER the matching version of the site is live: the version before it uploads straight
-- from the browser, which this stops. Nothing already stored changes.
-- (npm run db:migrate -- --upto 0038 stops before this one.)
drop policy if exists "memories: members upload" on storage.objects;
drop policy if exists "chat media: members upload" on storage.objects;
drop policy if exists "feedback files: own folder upload" on storage.objects;
drop policy if exists "stickers bucket: admins upload" on storage.objects;
-- Evidence copies are only ever pictures and recordings.
update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/webp', 'image/png', 'image/gif', 'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/aac']
where id = 'report-evidence';
