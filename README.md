# Family Christmas Lists

One private page where everyone in a family keeps a wish list and everyone else marks what they've bought. Nobody can see what has been bought from their own list.

This repository is the source code for a site I run. It is here to show how the project is built, not as a kit for hosting your own copy.

## How a family uses it

1. Someone opens the start page and fills in a short setup form: a family name, who gets a list, and their own password.
2. They get one private link and send it to the family.
3. Each person opens the link, picks their name, and makes their own password the first time.
4. Everyone adds wishes to their own list and marks gifts as bought on everyone else's.

The person who set the family up can add or rename people, remove someone, and reset a forgotten password. Families are kept apart from each other, and each one is reached only through its own link.

## How it's built

- **Hosting:** Cloudflare Pages serves the pages, and a single Pages Function handles every request.
- **Data:** one Cloudflare D1 (SQLite) database holds every family, with each row tagged by its family's key.
- **Front end:** plain HTML, CSS and JavaScript with no framework and no build step.

| File | What it is |
| --- | --- |
| `public/start/index.html` | The start page with the setup form |
| `public/index.html` | The lists app each family sees |
| `public/festive.css`, `public/festive.js` | The Christmas look shared by the pages: string lights, snow, countdown |
| `public/admin/index.html` | A usage page for the site owner only |
| `functions/_middleware.js` | The server: routing, sign-in, and every rule about who may see or change what |
| `schema.sql` | The database tables |

## Privacy rules the server enforces

- A family's data only answers to that family's link.
- Purchases need a signed-in person, and are never sent to the person whose list they are on.
- You can only add to, change, or remove things on your own list.
- A "bought" mark is always recorded under the signed-in person's name.
- Passwords are stored salted and hashed, and repeated wrong tries lock that name for a minute.
- The owner's usage page shows family names, member names and counts. It never shows a family's link, anyone's wishes, or who bought what.

No family data, passwords or keys are in this repository.
