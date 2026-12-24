# Ezzy design system

The [marketing homepage](https://meetezzy.com/) and the approved Chat walkthrough set the visual direction. The app uses [shared styles](js/design.css), [screen layouts](js/shell.css) and [Ezzy expressions](js/face.js). Open the [component gallery in Admin](https://app.meetezzy.com/admin/design) or run `node evals/serve-design.mjs` and visit [the local guide](http://127.0.0.1:8083/). The gallery loads the app styles directly. Use its copy buttons for reusable markup.

## Two places to work

| Surface | Primary job | Design rule |
| --- | --- | --- |
| Chat | Ask, decide, rehearse, review | Keep the question and the working input together. On first send, move the same input below the thread. |
| My Career | Check progress, manage data, take action | Lead with a useful next action, then evidence and history. Open the selected object with its context intact. |

Chat is home. Keep explicit deep links, checkout and account recovery intact. Give signed-in users both destinations in the header. Use a thin coral underline and `aria-current="page"` on the selected destination. Switching tabs preserves the active conversation and draft. A user can deliberately start a new thread.

**First visit** uses “What’s on your mind?” with three optional actions in sentence case. Sign in is a quiet link. Keep the composer usable without choosing a role.

**Welcome back** uses the first name, at most one timely suggestion and an easy way to choose something else. Only use current saved context. An application stage alone does not establish an interview date. Use the open question when context is missing.

**My Career** pairs a next step with relevant practice results. Follow with roles and applications, Career Brain, resume and history. Every key insight needs a corresponding action. Practice in Chat carries the selected job. Show where a score came from. Give empty states an action instead of a fictional metric. User-confirmed details can be added to Career Brain explicitly.

## Foundations

The source of truth for web values is `js/design.css`. Reference variables directly. The table documents their intended use and doubles as a handoff for email and design tools.

| Token | Value | Use |
| --- | --- | --- |
| `--paper` | #FDFCFB | Warm page background |
| `--white` | #FFFFFF | Composer, cards, dialogs |
| `--ink` | #252422 | Headings, body, primary actions |
| `--muted` | #65615C | Supporting text and quiet controls |
| `--line` | #E9E6E2 | Hairlines and card borders |
| `--surface` | #F8F7F5 | Neutral upload area, table headings |
| `--blush` | #FAF3F0 | User messages, hover, drag feedback |
| `--coral` | #F26B5E | Face, active indicator, small highlights |
| `--link` | #9D4035 | Accent text and focus on light surfaces |
| `--action-hover` | #46433E | Primary hover |

Keep color concentrated around interaction and personality. Reserve saturated coral for small accents. Pair status colors with words. Use dark text on blush. Avoid white body text on coral. Use the vector mark in the app. In email, use a centered PNG, an absolute image URL, system font fallbacks and inline styles.

### Type and space

Load Geist 400, 500 and 600 with system fallbacks. Use regular weight for reading, medium for headlines and actions, semibold for emphasis and the wordmark. Use sentence case.

| Element | Size | Weight | Tracking / line height |
| --- | --- | --- | --- |
| Welcome | 40–60px, 36–46px on phones | 500 | −.045em / 1.12 |
| Page heading | 32–46px | 500 | −.045em / 1.12 |
| Card title | 22px | 500 | −.03em / 1.3 |
| Coaching text | 16px | 400 | normal / 1.65 |
| Composer | 17px, 16px mobile | 400 | normal / 1.55 |
| Actions and labels | 14px and 13px | 500 | normal / 1.4 |

The app shell tops out at 1120px and Chat at 840px. Keep 8–10px between controls, 18–26px inside cards and 20px between cards. Stack cards below 760px and welcome actions below 560px. Primary actions use 7px corners, cards 12px and the composer 16px. Keep shadows light and reserve them for elevated surfaces.

## Components and behavior

- Use `.ez-button.primary` for the main action, `.ez-button` for alternatives, and `.ez-link` for utility actions. Keep a single dominant action in a group. Use `.ez-actions` for a wrapping row.
- Use `.ez-card` for a panel, `.ez-label` for the small coral-dot label and `.ez-heading` for a page heading. A featured panel may have one 2px coral top edge.
- The composer has one text field, an attachment action where applicable, a microphone where supported and a send button. Use a muted disabled send state, dark active send, and a visible stop control while listening. Dictation is editable. Enter sends, Shift+Enter inserts a line break. Preserve keyboard focus and respect IME composition.
- Use `EzzyArt.paint(svg, expression)` with a 32-unit viewBox. Default is welcoming, listening is attentive, thinking is for work in progress and delighted acknowledges a result. Respect reduced motion. Keep the face smaller than the question group.
- Keep loading, empty, denial, unavailable and error states actionable. Never imply a save or external action succeeded until confirmed.
- Product access is enforced by the server. The visual system does not grant access. The standalone prototype uses illustrative data and is excluded from production.

## When a free allowance ends

Place a single `.ez-card.free-limit` after the final included response. Name the allowance and keep the conversation readable. Use **Explore My Career** as the primary action and **View plans and pricing** as the secondary action. Only open plans on request. Keep the draft in place through tab switches and closing pricing. Use a goal for personalization only when the person confirmed it. Keep the empty dashboard useful with goal setting and role search.

A free resume review includes follow-up questions on the existing review. A new review is a separate action. Treat a failed usage check as a retryable error and keep the user's draft.

## Standalone gallery

Use `node evals/build-design.mjs` to export the gallery. Open `index.html` in the directory printed by the command. The export includes the page, the SVG mark, the shared styles and the expression script. Keep internal documentation, account code and app data outside the gallery. Rebuild it whenever shared styles or examples change. The local guide at `http://127.0.0.1:8083/` always reads the current source files.

## Release checks

Run `node --test tests/*.test.mjs`. With Playwright Core available to Node and `CHROME_PATH` pointing to Chromium or Chrome, run `node evals/chat-ui.cjs`. The browser fixture intercepts app requests and simulates voice. For screenshots set `SHOTS` to an existing directory. Check signed-out, free and Career accounts, keyboard focus, reduced motion, long role names, permission denial, sending, drafts, and navigation at 320px, 375px, 768px and desktop. Verify the live HTML and versioned asset URLs after publishing.
