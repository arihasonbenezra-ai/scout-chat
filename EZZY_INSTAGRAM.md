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
