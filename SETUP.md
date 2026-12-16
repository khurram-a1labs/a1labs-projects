# Prototype hub: setup

## What's in this folder

| File | What it is |
|---|---|
| `index.html` | The hub page with the three cards |
| `aerial-titans-customer-journey.html` | Aerial Titans customer journey prototype |
| `ironmodus-admin-dashboard.html` | IronModus admin dashboard prototype |
| `ironmodus-landing-page.html` | IronModus Finance landing page |
| `comments.js` | The comment feature, added to every page |
| `SETUP.md`, `CHANGELOG.md` | This guide and the list of changes |

Keep all files together in one folder. The cards use relative links, so they only work when the files sit next to each other. Images and icons are built into the pages. Fonts load from Google Fonts and jsDelivr.

---

## 1. Publish it for free (Netlify Drop)

1. Unzip `prototype-hub.zip`.
2. Go to **app.netlify.com/drop** and sign in. A free account is enough, and signing in stops the site from expiring.
3. Drag the unzipped folder onto the page.
4. Netlify gives you a public address like `https://random-name.netlify.app`. Anyone can open it, with no Claude account and no sign-in.
5. To choose a nicer address, go to **Site configuration > Change site name**.
6. To publish changes later, open the site's **Deploys** tab and drag the folder in again.

**Other free options**
- **GitHub Pages:** create a repository, upload the files, then turn it on under **Settings > Pages > Deploy from a branch** (`main`, root folder).
- **Vercel:** at vercel.com/new, import the repository or drag the folder in.

---

## 2. Share the comments with everyone

Until you add keys, each viewer's comments are saved in their own browser only. The comments panel says this at the bottom. Pick **one** of the two free services below. You only edit the settings block at the top of `comments.js`.

### Option A: Supabase

1. Create a free project at **supabase.com**.
2. Open **SQL Editor > New query**, paste the code below, then select **Run**.

```sql
create table public.prototype_comments (
  id uuid primary key,
  project text not null,
  parent_id uuid,
  page text not null,
  screen text not null default '',
  page_name text,
  screen_name text,
  href text,
  anchor jsonb,
  author text not null check (char_length(author) between 1 and 60),
  body text not null check (char_length(body) between 1 and 2000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index on public.prototype_comments (project, created_at);

alter table public.prototype_comments enable row level security;
create policy "Anyone can read comments"    on public.prototype_comments for select to anon using (true);
create policy "Anyone can add comments"     on public.prototype_comments for insert to anon with check (true);
create policy "Anyone can resolve comments" on public.prototype_comments for update to anon using (true) with check (true);

-- viewers may only change the status, never someone's text
revoke update on public.prototype_comments from anon;
grant update (status, resolved_at) on public.prototype_comments to anon;
```

3. Open **Project Settings > API keys** and copy the **publishable** key (older projects call it the **anon** key). Then open **Project Settings > Data API** and copy the **Project URL**.
4. In `comments.js`, fill in the Supabase block at the top:

```js
supabase: {
  url: 'https://YOUR-PROJECT.supabase.co',
  anonKey: 'YOUR-PUBLISHABLE-OR-ANON-KEY',
  table: 'prototype_comments'
},
```

5. Publish the folder again (step 1.6).

New comments from other viewers show up within about 4 seconds while the panel is open, and within 20 seconds otherwise.

### Option B: Firebase (Firestore)

1. At **console.firebase.google.com**, select **Add project**. Google Analytics can stay off.
2. Go to **Build > Firestore Database > Create database**. Choose production mode and a location near your team.
3. Open the **Rules** tab, replace everything with the rules below, then select **Publish**.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /prototype_comments/{id} {
      allow read: if true;
      allow create: if request.resource.data.keys().hasOnly(['project','parentId','page','screen','pageName','screenName','href','anchor','author','body','status','createdAt','resolvedAt'])
        && request.resource.data.author is string && request.resource.data.author.size() > 0 && request.resource.data.author.size() <= 60
        && request.resource.data.body is string && request.resource.data.body.size() > 0 && request.resource.data.body.size() <= 2000;
      allow update: if request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status','resolvedAt'])
        && request.resource.data.status in ['open','resolved'];
      allow delete: if false;
    }
  }
}
```

4. Select the gear icon, then **Project settings > General > Your apps > Web (</>)**. Register an app (no hosting needed) and copy `apiKey`, `authDomain`, `projectId` and `appId` into the Firebase block in `comments.js`.
5. Publish the folder again (step 1.6).

Firebase updates arrive instantly.

**Are these keys safe in a public page?** Yes. Both services designed these keys to be public. The database rules above decide what anyone can do: read comments, add comments and replies, and resolve or reopen them. Nobody can edit someone else's text or delete anything from the page. To delete a comment, use the Supabase table editor or the Firebase console.

**Check it works:** open the site in two browsers, post a comment in one, and open the comments panel in the other. The panel footer should say "Shared with everyone who opens this link."

---

## 3. How reviewers use it

- **Comment** (bottom right) or the **C** key turns on comment mode. Click or tap any spot, write the comment, then select **Post**. Your name is remembered after the first comment.
- The button with the number opens the **comments panel**. Pins show on the page while it's open.
- Click a comment in the list to jump to its spot. If it's on another page or screen, that page opens. Reply in the bubble.
- The **check mark** resolves a comment and moves it to the **Resolved** tab. There you can still see where it was, in grey, and reopen it.
- The **download** icon in the panel copies everything as text, or downloads it as CSV or JSON.
- **Esc** closes whatever is open.

---

## 4. Everyday changes

**Change where a card goes:** in `index.html`, edit the `links` object at the top of the last script.

**Add comments to another page:** put this line just before `</body>`, with your own name, id and colour:

```html
<script src="comments.js" data-page="Pricing Page" data-page-id="pricing-page" data-accent="#235AE4" defer></script>
```

Add `data-routes="hash"` (and `data-default-route="start"`) if the page switches screens with `#addresses`. The dashboard shows how to describe screens that don't change the address (`window.prototypeCommentsScreen`, near the end of the file).

**Keep comments from different projects apart:** change `project` in the settings block of `comments.js`.
