# Family Christmas Lists

One private page where everyone in a family keeps a wish list and everyone else marks what they've bought. Nobody can see what has been bought from their own list.

One copy of this app serves any number of families. Each family gets its own secret link.

## How a family uses it

1. Someone opens the start page (the plain site address) and fills in the setup form: family name, who gets a list, and their own password.
2. They get one link and send it to the family.
3. Each person opens the link, picks their name, and makes their own password the first time.
4. The person who set the family up can add or rename people, remove someone, and reset a forgotten password from **Settings**.

There are two ways to give this to another family.

## Option 1: share the site you already run

Send them the start page address, for example `https://family-christmas-lists.pages.dev/`. They set up their own family there and get their own link. They install nothing, and their lists are kept apart from yours.

To stop strangers from setting up families on your site, put a word in `SIGNUP_CODE` in `wrangler.toml` and deploy. The setup form then asks for it as an invite code.

## Option 2: give them their own copy

They need a free Cloudflare account and Node.js. Send them this folder **without the `my-family` folder**, which holds your own family's link and lists.

Run each command in Terminal from inside the folder.

**Install the tools:**
```
npm install
```

**Sign in to Cloudflare:**
```
npx wrangler login
```

**Create the database:**
```
npx wrangler d1 create christmas-lists
```
Copy the `database_id` it prints into `wrangler.toml`, replacing the one that is there.

**Create the tables:**
```
npm run db:setup
```

**Create the site:**
```
npx wrangler pages project create family-christmas-lists --production-branch main
```

**Put it online:**
```
npm run deploy
```

The address it prints is the start page.

## The owner's usage dashboard

Whoever runs the site can open `/admin/` on it (for example `https://family-christmas-lists.pages.dev/admin/`) to see whether it is being used. It is one table of every family, and clicking a family shows its members and who has signed in.

It never shows a family's link, anyone's wishes, or who bought what.

The password is in `OWNER-PASSWORD.txt` in this folder. The dashboard stays switched off on a live site until that password is stored there. **Store it with:**
```
npx wrangler pages secret put ADMIN_PASSWORD
```
Paste the password when it asks, then deploy again. On your own computer the password comes from the `.dev.vars` file.

Keep `OWNER-PASSWORD.txt` and `.dev.vars` out of any copy of the folder you give away.

## Trying it on your own computer

```
npm install
npm run dev
```

Then open the address it prints. Nothing here touches the live site. `npm run dev:seed` loads the lists in `my-family/seed.sql` into the local copy.

## What's in the folder

| File | What it is |
| --- | --- |
| `public/start/index.html` | The start page with the setup form |
| `public/index.html` | The lists app each family sees |
| `public/admin/index.html` | The owner's usage dashboard |
| `public/festive.css`, `public/festive.js` | The Christmas look shared by the pages: lights, snow, countdown |
| `functions/_middleware.js` | The server: routing, sign-in, and every rule about who may see or change what |
| `schema.sql` | The database tables |
| `my-family/` | Your own family's data and the one-time upgrade for the live site. Keep it out of copies you give away |

## Privacy rules the server enforces

- A family's data only answers to that family's link.
- Purchases need a signed-in person, and are never sent to the person whose list they are on.
- You can only add to, change, or remove things on your own list.
- A "bought" mark is always recorded under the signed-in person's name.
- Passwords are stored salted and hashed. Five wrong tries locks that name for a minute.

Two limits to know about:

- Anyone with the family link can claim a name that has no password yet. Have everyone sign in once soon after you send the link.
- The person who set the family up has no one to reset their password. If it is lost, whoever runs the site can clear it:
  ```
  npx wrangler d1 execute christmas-lists --remote --command "UPDATE people SET hash = '', salt = '', ver = ver + 1 WHERE family = 'THE_FAMILY_KEY' AND id = 'THE_PERSON_ID'"
  ```
