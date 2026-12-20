# Openpad

A small shared room for collaborative rich text and file sharing. Room codes are chosen by the person creating the room; anyone with the code or link can join.

## Run locally

1. Install Node.js 20.19+ or 22.12+.
2. Run `npm install` and `npm run dev`.
3. To collaborate across browsers/devices, create a Supabase project, copy `.env.example` to `.env`, and fill in the project URL and publishable key (or legacy anon key).
4. Apply the versioned schema in [`supabase/migrations/20261219064026_roompad_initial_schema.sql`](supabase/migrations/20261219064026_roompad_initial_schema.sql) with `npx supabase db push --dry-run --remote` followed by `npx supabase db push --yes --remote` after reviewing the preview. This migration creates the rooms table, media bucket and policies, plus the temporary `todos` connection-check table.

After configuring `.env`, run `npm run check:supabase` to read the temporary connection-check row through the app's Supabase client. If the Vite dev server was already running when `.env` changed, stop it with Ctrl+C and start it again with `npm run dev` so Vite loads the new settings.

Deleting a media card calls [`supabase/functions/delete-room-media/index.ts`](supabase/functions/delete-room-media/index.ts). The function checks the room code and verifies that the file is listed in that room before deleting it from Storage. Deployment requires approval because the function is public and uses the project's server-side secret key; it does not grant direct anonymous delete access to the Storage bucket.

Without Supabase configuration, the interface runs in local preview mode and stores text in this browser only. With Supabase configured, documents are saved to the database, changes broadcast live, and files up to 50 MB are stored in the `room-media` bucket.

## Search and social previews

Set `VITE_SITE_URL` to the full production origin, such as `https://your-domain.com`, before building. On Vercel, Openpad can also use `VERCEL_PROJECT_PRODUCTION_URL` when system environment variables are available. The build generates the homepage canonical URL, social preview tags, `robots.txt`, and a homepage sitemap when an origin is configured. Room URLs request exclusion from search indexing on Vercel. Search indexing is controlled by search engines.

After deploying, submit `/sitemap.xml` in Google Search Console and check the deployed homepage. Existing browser drafts retain their original storage keys.

## Current scope

- Rooms opened by a chosen code and shareable URL.
- Rich text basics: bold, italic, underline, headings, lists, and links.
- Live room updates and persistent JSON content through Supabase.
- Shared image/file uploads and image previews.
- Basic offline/local preview when backend settings are absent.

## Access model

The room code acts as a bearer secret. The included starter policies allow anonymous reads and writes because the client does not authenticate room membership; anyone who knows a room code can edit it. Choose hard-to-guess codes for private rooms, and do not use this starter policy for sensitive content. For a public deployment, add server-side room authorization, rate limits, upload quotas, and abuse controls.
