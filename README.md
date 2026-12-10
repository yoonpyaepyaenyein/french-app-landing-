# French app landing pages

Static "get the app" pages for the French Mastodon servers. Each server's nginx sends visitors of `/` and `/explore` to `/download/`, a page with that brand's App Store and Google Play links. All other Mastodon routes work as before: API, OAuth (app login), sign in, admin, settings, profiles, posts, federation, media and `.well-known`.

Design: [Clients#42](https://github.com/TheNewsmastFoundation/Clients/issues/42). Background: [Clients#40](https://github.com/TheNewsmastFoundation/Clients/issues/40).

| Brand id | Server | Build output |
|---|---|---|
| `ouest-france` | social.ouest-france.fr | `dist/ouest-france/` |
| `humanite` | social.humanite.fr | `dist/humanite/` |
| `radio-fg` | social.radiofg.com | `dist/radio-fg/` |
| `pouet-social` | pouetfrance.social | `dist/pouet-social/` |

## Develop

Node 18 or later.

```sh
npm install
npm run dev                        # Ouest-France at http://localhost:5173/download/
npx vite --mode humanite           # any other brand
npm run build                      # every brand into dist/<id>/
npm run build:brand -- radio-fg    # one brand
```

## How it is organised

- `index.html` and `src/style.css`: the one page layout, shared by all brands. The brand sets only `--brand`; every other colour derives from it or from the neutral palette.
- `src/assets/`: the official French App Store and Google Play badges. Use them as they are (Apple and Google brand rules).
- `content/fr.json`: the page copy, shared by all brands. `{name}` becomes the brand name.
- `brands/<id>/brand.json`:
  - `name`, and `nameParts` (the header shows the second part in the brand colour).
  - `domain`, `colors.primary`.
  - `appStore` (`appId` and `url`) and `playStore` (`url`).
  - Optional `copy`, which overrides any key of `content/fr.json` for that brand, such as `intro`.
- `brands/<id>/app-icon.png`: the 1024 px iOS app icon from the app. It is used for the header, the art panel, the favicon and the link preview.
- `scripts/brand.mjs`: a small Vite plugin. It fills the `{{placeholders}}` in `index.html`, draws the QR code, and writes `share.png`. The build stops on a missing or invalid field.

To change the text on every page, edit `content/fr.json`. To change one brand, edit its folder. To add a brand, add a folder with `brand.json` and `app-icon.png`.

What the page does:

- **Store links.** A store link that is still empty shows "Bientôt sur l’App Store" (or Google Play) instead of a badge, and `npm run build` lists it. When `appStore.appId` (the number in the App Store URL) is set, the page also gets Safari's Smart App Banner, which shows "Ouvrir" when the app is installed and "Obtenir" when it is not.
- **QR code.** Desktop visitors see a QR code that opens this same page (`https://<domain>/download/`) on their phone. Phones and tablets do not see it.
- **Link previews.** These use `https://<domain>/download/share.png`, a fixed name, so links shared before a rebuild keep their image.
- **Footer.** It links to the server's privacy policy and to `/auth/sign_in` (Espace modération).

## Deploy (backend)

Do it in two steps, one server at a time. Start with Ouest-France, or staging if there is one.

**Step A: serve the page.** This changes nothing for visitors, so it can be done before the design is approved.

1. Put one brand's build in `/var/www/app-landing/`, so that `index.html` sits directly in that folder. Either build it (`npm ci && npm run build`, then copy `dist/<id>/`) or unzip the brand's `download-<id>.zip`:

   ```sh
   rsync -av --delete dist/ouest-france/ <user>@<server>:/var/www/app-landing/
   ```

2. Add this block to that server's Mastodon `server { ... }` block, above the existing `location / { ... }`:

   ```nginx
   # App landing page (french-app-landing).
   location ^~ /download/ {
     alias /var/www/app-landing/;
     index index.html;
   }
   ```

3. Run `nginx -t`, then `systemctl reload nginx`. Check that `https://<domain>/download/` shows the page.

**Step B: turn on the redirect.** Do this only once the design is approved.

1. Run `sh scripts/check-routes.sh <domain> before`. Every line must say `ok`.
2. Add these blocks next to the one from step A:

   ```nginx
   # Rollback: remove these two blocks, nginx -t, reload.
   location = / {
     return 302 /download/;
   }

   location = /explore {
     return 302 /download/;
   }
   ```

3. Run `nginx -t`, then `systemctl reload nginx`.
4. Run `sh scripts/check-routes.sh <domain> after`. It must report 0 failures.

Rules for these blocks:

- Keep `302`. A `301` is cached by browsers and is hard to undo.
- `location =` matches only that exact path. `/explore/...`, `/@user`, `/api/...` and every other route keep going to Mastodon.
- Do not add `add_header` inside these blocks. nginx would then drop the headers set at `server` level, such as HSTS.

## What the route check covers

`scripts/check-routes.sh` checks that `/` and `/explore` redirect. It also checks that sign in, admin, OAuth, API, `.well-known` (app links, nodeinfo, webfinger), profiles and ActivityPub answer as before.

These cases still need a manual test after deploying:

- App login on iOS and Android.
- An admin signs in and moderates. Note where Mastodon sends them right after sign in. If it is `/`, they land on this page; they can go on to `/admin/dashboard`.
- A post link (`/@user/123`) opens the app when it is installed, and shows the post in the browser when it is not.

## Known limits (Phase 1)

- The Mastodon web app routes inside the browser without reloading. A visitor already on `/about` who clicks "Explore" is not redirected. Only full page loads are.
- On Android, the apps claim every path on their domain. So a tapped `/explore` link opens the app, and the app shows the URL in its WebView: that is, this page. The mobile fix is to limit the Android intent filter to post, profile, tag and collection paths. That needs an app release.
- Signed-in web users who open `/` are redirected too. They can use `/home`.
