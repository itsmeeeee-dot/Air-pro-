# Air-Pro Tech: setup on your iPhone

About 30–45 minutes, one time. You'll make 3 free accounts, copy and paste a few things, and you're live. After that, your techs only need the link.

**Before you start:** save the zip to your Files app, then tap it once. iPhone unzips it into a folder called `airpro-site`.

---

## Part 1: Supabase (logins, database, AI connection), about 15 min

1. In Safari, go to **supabase.com** and tap **Start your project**. Sign up (Continue with GitHub works too, once you have Part 3's account).
2. Tap **New project**:
   - Name: `Air-Pro`
   - Database password: tap Generate, then save it in your Passwords app
   - Region: **East US**
   - Tap **Create**. Wait about 2 minutes.
3. **Set up the database:**
   - In the Files app, open `airpro-site/supabase-setup.sql`, tap the Share button, then **Copy**. (Or open it, press and hold the text, Select All, Copy.)
   - Back in Supabase, open the menu (☰) and tap **SQL Editor**, then **New query**.
   - Paste, then tap **Run**. You should see "Success. No rows returned."
4. **Logins:** in the menu, open **Authentication**:
   - Under **Sign In / Providers**, make sure **Email** is on. Turn **Confirm email** **off**. You approve every new tech yourself, so the email step isn't needed, and Supabase's free plan only sends a few emails per hour.
   - Under **URL Configuration**, set **Site URL** to your website address from Part 3. You can come back and do this after Part 3.
5. **AI function:**
   - In the menu, open **Edge Functions**, tap **Deploy a new function**, then **Via Editor**.
   - Name it exactly `ai`.
   - Delete the sample code, paste in all of `airpro-site/edge-function-ai.ts`, and tap **Deploy function**.
6. Leave Supabase open. You'll add the AI key in Part 2.

## Part 2: Claude API key (the AI), about 5 min

1. In Safari, go to **console.anthropic.com** and sign up with your work email.
2. Under **Billing**, add a card and some credit (start with $20). Set a **monthly spend limit** so there are no surprises.
3. Under **API Keys**, tap **Create Key**, name it `Air-Pro`, and copy it. It's only shown once.
4. Back in Supabase, go to **Edge Functions** > **Secrets**, tap **Add new secret**:
   - Name: `ANTHROPIC_API_KEY`
   - Value: paste the key
   - Tap **Save**.

The key lives only in Supabase. It never goes on anyone's phone.

## Part 3: GitHub Pages (hosts the website for free), about 10 min

GitHub's phone site hides some buttons. If you can't find one, tap **aA** in Safari's address bar and choose **Request Desktop Website**.

1. Go to **github.com** and sign up.
2. Tap **+** (top right), then **New repository**:
   - Name: `airpro`
   - **Public**
   - Check **Add a README file**
   - Tap **Create repository**.
3. In the new repo, tap **Add file**, then **Upload files**, then **choose your files**. From the `airpro-site` folder, pick:
   - `index.html`
   - `backend.js`
   - `config.js`
   - `knowledge.json`
   - `manifest.webmanifest`
   - `sw.js`
   - `icon-180.png`, `icon-192.png`, `icon-512.png`

   Then tap **Commit changes**.
4. Go to **Settings**, then **Pages**. Under **Build and deployment**, set Source to **Deploy from a branch**, Branch to **main**, folder **/ (root)**, then tap **Save**.
5. Wait 1–2 minutes and refresh. The page shows your address, like `https://YOURNAME.github.io/airpro/`. That's your app.
6. Go back to Supabase Part 1, step 4, and paste this address as the **Site URL**.

It's safe for the repository to be public: it has no secret keys, only the app itself.

## Part 4: Turn it on

1. Open your app address in **Safari**. You'll see **First-time setup**.
2. In Supabase, go to **Project Settings** > **API** (it may say **API Keys** or **Data API**). Copy the **Project URL** and the **anon public** key (it may be called **publishable** key), and paste them into the app. Tap **Connect**.
3. Tap **Create an account** and sign up. **The first account becomes the owner**, so do this before anyone else.
4. Tap **Share**, then **Add to Home Screen**, then **Add**. Open Air-Pro from your home screen from now on.
5. In **Settings**, set your labor rate and your usual start time.

## Adding your boss and techs

1. In the app, go to **Settings**, then **Copy invite link**, and text it to them.
2. They open it in Safari, tap **Create an account**, then Share > **Add to Home Screen**.
3. You'll see "waiting" on your **Team** button. Open Team and tap **Approve** for each person.

Your boss can be the owner instead: have them do Part 4, step 3 first, before you make your account.

## Good to know

- **Location:** the first time someone starts a job, iPhone asks to allow location. Tap Allow. It only checks when starting a job. Addresses come from OpenStreetMap, so double-check the house number.
- **Offline:** the app, field guide and anything already loaded work without signal. Changes made offline save when signal comes back.
- **Free plan pause:** Supabase pauses free projects after about a week with nobody using them. Daily use keeps it awake. If it ever pauses, sign in to Supabase and tap Restore.
- **Costs:** GitHub Pages and Supabase are free at your size. Claude API is pay-per-use, usually cents per question or plate photo. Check Console > Usage after the first week.
- **Data from the Claude version** doesn't move over automatically. Start fresh, or send me your list of schools and I'll make a quick import.

## If something's wrong

- **"Couldn't get an answer"** on AI: check the `ANTHROPIC_API_KEY` secret name, that the function is named exactly `ai`, and that your Console account has credit.
- **Stuck on "Almost in":** the owner hasn't approved that person yet (Team > Approve).
- **Changes don't show up after I update a file on GitHub:** close the app fully and reopen it twice.
- Anything else: screenshot it and send it to me in Claude.
