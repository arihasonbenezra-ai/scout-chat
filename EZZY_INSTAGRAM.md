# Social Studio activation

The integration supports one Ezzy professional Instagram account through Meta Unified Login and Graph API v27.0.

## Current account setup

Ezzy's account ID is `17841472405163786`. The generated tester token authenticates against `graph.facebook.com`. Keep `INSTAGRAM_ACCESS_TOKEN` and `INSTAGRAM_ACCOUNT_ID` in server-side Vercel environment variables. The app reads the username from Meta, never from a browser-provided identity.

In the Meta configuration preview, enable `instagram_manage_insights` alongside `instagram_basic` and `instagram_content_publish`. The default configuration does not include insights. After adding the permission, generate a replacement token and verify all three permissions before production activation. Generated test tokens can expire or be revoked. Replace the environment token and redeploy when necessary.

## Optional login setup

For interactive Unified Login, configure `META_APP_ID`, `META_APP_SECRET` and `INSTAGRAM_CONFIG_ID`. Configuration `1806108903828188` uses redirect URI `https://app.meetezzy.com/email/social/make.html`. The code exchanges the authorization code on the Facebook Graph host and discovers Instagram IDs using `me/assigned_instagram_accounts`. It also stores the client business ID and configuration ID with the encrypted token. Credentials set directly in Vercel take precedence.

The server uses existing `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_SESSION_SECRET`, `CRON_SECRET` and `ANTHROPIC_API_KEY`. Sign in at [Social Studio](https://app.meetezzy.com/email/social/make.html), confirm the handle and choose Sync now. Compare recent posts and reach with Instagram. Review a feed post, then cancel to test the dialog without publishing.

## Operation

- Sync runs daily at 10:15 UTC via a Vercel cron and on demand. Meta may delay or omit some metrics. The dashboard stores one snapshot per UTC day with rolling seven-day account totals and lifetime metrics for the latest 12 posts. Growth requires two snapshots seven days apart. Contact taps measure profile contact actions. They do not measure site visits or signups.
- First connection creates a private Supabase Storage bucket named `ezzy-admin-instagram`. Keep access restricted to the service role. Interactive login tokens are encrypted using a key derived from the Meta app secret. When access expires, reconnect or replace the configured token. Rotating that encryption secret requires reconnecting. Disconnect deletes the stored login token. Environment-managed connections are removed through Vercel. Revoke app permissions in Instagram to remove the grant. To erase historical data, remove the relevant account ID folder from the private bucket.
- Drafts stay in browser storage. Caption generation and recommendations send the relevant copy or synced post data to Anthropic only when requested.
- Direct publishing supports one 1080 × 1350 or 1080 × 1080 image. Stories remain available for download. Meta receives a temporary signed JPEG link valid for ten minutes. The server attempts image deletion after publishing. If interrupted, check the uploads folder for orphaned images.
- Identical image and caption submissions are guarded per account per UTC day. If a request times out, check Instagram before trying again. The daily cron only reads Instagram data and stores snapshots. It cannot publish.

See Meta’s [login flow](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started), [publishing guide](https://developers.facebook.com/documentation/instagram-platform/content-publishing) and [insights requirements](https://developers.facebook.com/documentation/instagram-platform/insights).

## Scheduled Content

Posts can be scheduled from two minutes to 90 days in advance. The dialog displays the browser timezone and exact local time, and saves the chosen instant as UTC. The queue saves the rendered JPEG and caption separately from browser drafts. Later editor changes do not alter queued posts.

Migration `0036_instagram_scheduled_posts.sql` creates the private queue, a due-post index, and an atomic claim function accessible only to the service role. It also enables pg_cron and pg_net. Apply only this migration when deploying this feature.

Vercel Hobby supports daily cron jobs. The minute publishing worker is invoked by Supabase Cron using a separate `INSTAGRAM_SCHEDULE_SECRET`, stored in Vercel and in Supabase Vault. Set the same 32-byte hex credential in the server environment, deploy, then run `node --env-file=.env.local scripts/install-instagram-scheduler.mjs`. This replaces the named cron job idempotently. The installer writes a temporary SQL file with mode 0600 and deletes it afterward.

The worker claims one due post per minute using `FOR UPDATE SKIP LOCKED`. Cancellation only succeeds while a row is still scheduled. Overlapping runs cannot claim the same row. Instagram processing and multiple due posts can delay publication. Jobs interrupted for more than ten minutes become `needs_review`. Failed or uncertain submissions are not retried automatically. Check Instagram before creating a replacement post.

The authenticated queue shows the latest 200 scheduled records, including completed and canceled posts. Queued images are stored in the private Instagram bucket. Previews use short-lived signed URLs. Published and canceled images are removed when possible. Failed or interrupted posts retain their images for review. The original daily Insights cron remains read-only.

To disable automatic publishing, deactivate the `ezzy-instagram-scheduled-posts` Supabase cron job. Stop or cancel pending rows before removing the queue or rotating its worker credential. The queue may still be viewed while the worker is disabled.

## Video Studio

The Video tab has editable current-design scenes and templates for an introduction, interview follow-up, resume detail, and ad hoc videos. It renders 1080 × 1920, 30 fps H.264 MP4s in the browser using the pinned Mediabunny bundle. AAC narration encoding requires a compatible WebCodecs implementation. Keep the page open during export. The browser reports an actionable error when a codec is unsupported.

ElevenLabs is the only speech generator. `ELEVENLABS_API_KEY` stays on the server and requires Voices read and Text-to-speech permissions. Ari selected Hope (`tnSpp4vdxKPjI9w0GnoV`) as Ezzy’s default voice. Narration only generates when the user requests it, using `eleven_v3`. Users can load other voices or restore the voice saved with a draft. The server uses character alignment to place scene boundaries. Uploaded narration is supported and uses evenly distributed scene timing. No music is generated or added. Video drafts and their narration bytes are saved in browser IndexedDB. Changing spoken copy invalidates cached narration.

The generated MP4 uploads directly to the private Supabase bucket using an authenticated, single-file signed upload URL. The server checks account ownership, MIME type, size and MP4 header before queueing. Maximum file size is 40 MB. The existing `image_path` queue column holds either image or video object paths.

Migration `0037_instagram_reels.sql` adds `media_type`, `container_id`, `processing_started_at` and the `processing` state. Image jobs retain their existing path. Reel jobs create one Meta REELS container, persist it, and poll it on subsequent minute ticks. Only FINISHED containers are submitted for publication. Uncertain publication results require review. Processing times out after thirty minutes. Published/canceled queue media is removed when possible.

Publish now for a Reel means queueing it for the next worker run. Scheduled Reels enter processing at the selected time, so final publication follows Meta processing and may take a few minutes. The dialog and queue show that asynchronous state. The preparatory compatibility check used an unpublished silent test container and never submitted a publish request.

## Narration consistency and playback

English narration requests set `language_code=en` and v3 stability to 1. New takes carry `english-stable-v1` metadata. Previously generated audio is preserved, with an older-settings notice when restored. Existing audio must be regenerated to use the new parameters.

Only one audio/video element can play at a time in Social Studio. Preview, exported MP4, review dialog and queued media share that rule. Editing the scenes clears and pauses the previous export. Switching tabs and closing the review dialog stop their media. Narration is also downloadable independently for inspection.

## Social text model

Captions, hashtags and performance recommendations use `claude-sonnet-5-5` with a 650-token output limit. Video scene copy is still editable template content. Email Studio has its own separate model configuration. Changing the text model does not generate audio or publish posts.

## Post templates and Recreate with AI

New starter posts use browser captures of the marketing site's illustrative coaching conversations. Four screen sets cover strengths, resume rewrites, job fit and interview follow-ups. Each has mobile, web and detail captures. Eleven starter templates offer close-up, phone, desktop and paired-device compositions across feed, square and Story sizes. Existing saved portrait drafts remain editable. Video scenes support the same screenshots and layouts.

Presets keep their matching screenshot when you change layout, format or background. In Create, choose **From scratch** to pick another screenshot or upload a PNG, JPEG or WebP. Older drafts with a custom screenshot open under From scratch so you can keep editing them. Video scenes still have their own screenshot selector. Uploads stay in this browser’s IndexedDB. Keep them when restoring drafts that use them.

Choose **Recreate with AI** on a product layout, add an optional direction and select **Generate 3 previews**. Each request sends the artwork text, direction, and screenshot description and thumbnail to Sonnet 5.5. For a generated chat it sends the conversation text in place of the image. The three options render locally at the selected export size.

- **New copy** keeps the design and source image. It drafts three headlines with supporting text and captions.
- **New example** keeps the topic and design. Each version has a fresh, fictional question, reply and coaching note with matching copy. Edit those lines under **Edit illustrative conversation**. Exports label the conversation as illustrative.
- **New variation** keeps the original example and tries three different layouts, backgrounds and sets of copy.

Only choosing a preview changes the editor. **Restore original** recovers the design, copy and caption from before the first recreation. Saving a draft also stores that original. Check every claim against the exchange, including quantities and outcomes. The editor flags some unsupported numbers and absolute claims. Generating and selecting previews do not schedule or publish content.

## Weekly Instagram plan

Focus the first month on getting people to try a first chat. Use one illustrative work story per week. Start with shift handoffs, then explore a job title mismatch, individual contributions to a team project and results without numbers.

| Day | Format | Purpose |
| --- | --- | --- |
| Monday | Feed | Show one line from a job search that deserves a second look. |
| Tuesday | Story poll | Ask which detail people want to know. |
| Wednesday | Short Reel | Show the starting point, Ezzy’s question and a stronger answer. |
| Thursday | Story Q&A | Let people try the follow-up, then show the example reply. |
| Friday | Feed | Share the coaching exchange with a prompt readers can paste into Ezzy. |
| Saturday | Replies | Collect questions without repeating private details. |
| Sunday | Review | Check the previous week and plan the next story. |

Track attributable first chats if available. Profile visits per 1,000 accounts reached can provide a directional signal when comparing posts over the same seven days. Stories are download-only in Studio. Add polls and questions in Instagram.

To refresh the public marketing captures, run `scripts/capture-social-screens.cjs` with `playwright-core` available and `CHROME_PATH` pointing to Chrome. To rebuild all 33 PNGs and the ZIP, run `scripts/render-social-posts.cjs` with the same browser setup. It checks that every template fits all three formats. Update asset query versions in the protected HTML when replacing scripts, PNGs or the bundle.

## Reddit generation

The Reddit tab drafts text for the Meet Ezzy business account using Sonnet 5.5. Choose discussion, practical advice or product feedback; supply a brief, an optional community, and pasted community rules. An authenticated `redditDraft` request returns three title/body options and notes. It does not browse Reddit, connect the account or publish posts. Generated bodies include an Ezzy affiliation disclosure. The editor supports manual changes, title/body/full-post clipboard copying, and up to 50 local drafts under the separate `ezzy_reddit_drafts_v1` browser storage key. Copy and publish from Reddit, where the user can review rules and select flair. No Reddit credentials or additional environment variables are needed.
