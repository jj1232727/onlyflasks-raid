# Shared wishlist storage

1. Create a blank Google Sheet named `OnlyFlasks Wishlists`.
2. Open **Extensions → Apps Script**.
3. Replace `Code.gs` with the contents of `google-apps-script/Code.gs` from this project.
4. Set `SPREADSHEET_ID` to the ID found between `/d/` and `/edit` in the Google Sheet URL.
5. Click **Deploy → New deployment → Web app**.
6. Set **Execute as** to `Me` and **Who has access** to `Anyone`.
7. Authorize the script and copy the deployment URL ending in `/exec`.
8. Paste that URL into `public/app-config.json` as `wishlistApiUrl`.
9. In `configureOfficerPassphrase`, replace the placeholder with a strong shared officer passphrase.
10. Select `configureOfficerPassphrase` in the function menu and click **Run** once.
11. Remove the plain-text passphrase from the editor, save, and deploy a **new version** of the web app.
12. Run `npm run build`, publish to GitHub Pages, and submit one test wishlist.

## Raidbots pilot

1. In `configureWowauditApiKey`, temporarily replace the placeholder with the WoWAudit API key.
2. Select `configureWowauditApiKey` in Apps Script and click **Run** once.
3. Remove the plain-text key from the editor and save.
4. Deploy a **new web-app version**. Editing the script alone does not update the `/exec` deployment.
5. Open **My wishlist**, select the matching character and loot specialization, paste the complete `/simc` export, and choose **Run and upload**.

The browser sends the export to Apps Script. Apps Script submits the anonymous Raidbots job, checks the public report, and uploads the completed report ID to WoWAudit. The API key never enters GitHub or browser storage.

## Personal links

Each raider gets a private link that opens their own wishlist. Until the lock is on, links only save people from picking their character, and anyone can still change any wishlist.

Do these in order:

1. Paste the current `google-apps-script/Code.gs` into Apps Script and save.
2. Select `createWorkerKey` in the function menu and click **Run** once. This makes the key that healer sims use.
3. Open **Project Settings → Script Properties** and copy the value of `QE_WORKER_KEY`.
4. In GitHub, open **Settings → Secrets and variables → Actions → New repository secret**. Name it `QE_WORKER_KEY` and paste the value.
5. In Apps Script, deploy a **new version** of the existing web app. A new deployment would change the URL.
6. Push the site and `.github/workflows/qe-sync.yml`.
7. Run the **Run queued QE sims** workflow once. This proves the key works. The board refuses to lock until it has.
8. On the board, sign in as an officer, open **Loot decisions → Personal links**, and send each raider their link in a private message.
9. When everyone has theirs, click **Lock**.

If something goes wrong, click **Unlock** in the same place, or set the `RAIDER_LOCK` script property to `off`.

- Anyone who has a link can change that raider, so don't post links in a shared channel. **Replace** makes a new one and stops the old one.
- The lock stops changes, not viewing. Wishlists, specs and gear on the board stay public.
- Keys are stored in the `RaiderLinks` tab. Keep the Sheet private to officers.

Without the lock, wishlist submissions are trust-based. Roster Main/Trial/Fill changes require a short-lived officer session validated by Apps Script. The Sheet keeps Google edit history for recovery.
