# Change log, December 17, 2026

## Hub update (evening)

Only `index.html` changed. The three prototypes are untouched.

- **Card 1 renamed:** it now reads IronModus, Customer Journey, so all three cards say IronModus.
- **Previews instead of icons:** the small icons are replaced by 16:10 screenshots: the Customer Journey's Get started screen, the dashboard's Applications screen and the landing page hero. They're built into `index.html` as small WebP images (about 70 KB together), so the hub stays one file.
- **Thumbnail frame:** each thumbnail sits 10px inside the card with 12px corners, matching the card's 22px corners, and has a thin border. The title and arrow keep their 24px distance from the card edge.
- **Hover:** the thumbnail zooms to 1.03x over 0.9s. People who ask for reduced motion don't get the zoom.
- **Lighter glass:** the card background dropped from 56% to 36% white (dark mode from 52% to 38%), and the blur from 10px to 3px, so the dots show through faintly.
- **Smaller screens:** on tablets the thumbnail sits beside the title, and on phones it sits on top.
- **Keeping previews current:** the thumbnails are screenshots, so take new ones if a prototype's look changes.
- **Re-tested:** 6 of 6 hub link checks, 48 of 48 desktop comment checks and 22 of 22 phone checks.

## Files

| Before | After |
|---|---|
| Aerial_Titans_application_flow_prototype.html | `aerial-titans-customer-journey.html` |
| IronModus_Finance_Dashboard_Prototype.html | `ironmodus-admin-dashboard.html` |
| IronModus_Finance_landing_page.html | `ironmodus-landing-page.html` |
| project-hub.html | `index.html` |
| (new) | `comments.js`, `SETUP.md`, `CHANGELOG.md` |

## Hub page (`index.html`)

- Each card links to its prototype with a relative path. All three paths live in the `links` object at the top of the script.
- Each card opens its prototype in a new tab (`target="_blank" rel="noopener"`), so the hub stays open.
- **Improvement:** the card arrow now points up and to the right, the usual sign for a link that opens a new tab, and it moves that way on hover.
- **Improvement:** screen readers hear "opens in a new tab" on each card.
- The comment script is added.

## Prototypes

- Design and content are unchanged, as the links brief asks.
- Each page gets one script tag for the comments.
- The dashboard also gets a 12-line hook. It tells the comment script which screen is showing and reopens that screen when someone jumps to a comment.

## Comment feature (`comments.js`)

Covers everything in the comments brief: floating button with an open-comment count, comment mode with a hint and Esc, numbered pins anchored to the clicked element, hidden pins until the panel opens, Open and Resolved tabs, jump and highlight, cross-page jumps, replies, resolve and reopen, shared storage through Supabase or Firebase, and export as text, CSV or JSON.

Improvements beyond the brief, one line each:

- **Two-part button:** Comment and the comments list are separate halves of one button, so each takes one click instead of cycling through states.
- **Target outline:** in comment mode, the element under the cursor gets a dashed outline, so you can see what the pin will attach to.
- **Pins per screen:** pins belong to a screen, not just a file. Customer Journey screens are matched by their `#` address and dashboard screens by the dashboard's own state, so a pin never shows on the wrong screen.
- **Screens reopen:** jumping to a comment reopens its screen, including dashboard screens that have no address of their own.
- **Clears bottom bars:** the button moves up by itself above sticky bars, like the Customer Journey's Continue bar.
- **Honest pins:** a pin hides when its spot scrolls out of a scrolling box or sits under a dialog. If its element is gone, the pin shows the last known spot with a dashed edge and a note.
- **Selected pin on top:** the selected pin is drawn above the panel, so it never hides under it.
- **Undo:** the "resolved" message has an Undo button.
- **Keyboard:** the C key starts commenting, and Enter places a pin on the focused element for keyboard users.
- **Phones:** the comment box, bubble and panel open as bottom sheets. The page scrolls so the pin stays visible above the sheet, and the floating button steps aside while a sheet is open.
- **Status line:** the panel footer says whether comments are shared with everyone, saved in this browser only, or waiting on an unreachable server.
- **Sealed off:** the interface lives in its own shadow DOM layer, so it can't change the prototypes' styles and they can't change it.
- **Matches each page:** it uses each page's own font and accent colour (cobalt on the hub, Aerial Titans blue, dashboard blue, IronModus green).

## Tests run

| Check | Result |
|---|---|
| Hub cards open the right prototype in a new tab, hub stays open (desktop and phone) | 6 of 6 |
| Comment flow on all four pages at 1440px: place, post, hidden pins, panel, jump, pulse, reply, resolve, Undo, Resolved tab, reopen, Esc, C key, cross-page jump, scroll, resize to 820px, export | 48 of 48 |
| Phone at 390px: tap to place, bottom sheets, bar clearance, rotate to landscape, all four pages | 22 of 22 |
| Supabase and Firebase connectors against stand-in servers: two viewers sharing, replies, resolve, server down | 13 of 13 |

Supabase and Firebase themselves couldn't be reached from the build machine. The connectors were tested against stand-ins that answer the same way. The first live check happens once your keys are in, and SETUP.md section 2 explains how.

## Known limits

- In the claude.ai preview link, comments stay in each viewer's browser, because claude.ai pages can't reach outside servers. Shared comments need the hosted copy (Netlify or similar) with keys added.
- With Supabase, other viewers' comments appear within about 4 seconds. With Firebase they appear instantly.
- There is no sign-in. Anyone with the link can comment, reply, resolve and reopen. Nobody can edit or delete from the page.

## Ideas for the prototypes (not applied, because the brief says to keep them as they are)

- **Customer Journey:** the browser tab title says "IronModus customer journey", although every screen carries the Aerial Titans brand. Suggest "Aerial Titans customer journey".
- **Admin Dashboard:** 68 long dashes in labels and empty values, for example between "Applications" and "Submitted" in the Screens list. The design rules ask for none. Suggest a comma, a colon or "Not given".
- **Customer Journey:** 4 long dashes, mostly shown in place of empty values. Suggest "Not given".
