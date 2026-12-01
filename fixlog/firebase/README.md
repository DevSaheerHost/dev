# FixLog · Firebase setup

FixLog stores each technician's data in their own private area of the
`storage-8cdf3` Firebase project:

| What | Where | Who can access |
| --- | --- | --- |
| Jobs and steps | Realtime Database `fixlog/users/{uid}/jobs` | only that signed-in user |
| Photos | Cloud Storage `fixlog/{uid}/{photoId}.jpg` | only that signed-in user |

The app enforces nothing on its own: **these rules are the security**.
They must be published, or the database stays locked (default deny) and
sign-in works but saving fails.

## One-time setup in the Firebase console

1. **Authentication → Sign-in method**: enable **Google** and **Email/Password**.
2. **Authentication → Settings → Authorized domains**: add `saheerlab.vercel.app`.
3. **Realtime Database → Rules**: paste `database.rules.json` → **Publish**.
4. **Storage → Rules**: paste `storage.rules` → **Publish**.
   (Storage must be set up for the project; if the console asks you to
   create a bucket, use the default one.)

> ⚠️ Publishing replaces **all** rules in the project. If `storage-8cdf3` also
> serves another app, merge the `fixlog` blocks into your existing rules
> instead of pasting over them.

### Recommended hardening

- Google Cloud Console → APIs & Services → Credentials → the Browser key:
  restrict **HTTP referrers** to `https://saheerlab.vercel.app/*`.
- Firebase **App Check** (reCAPTCHA Enterprise) can additionally block
  requests that don't come from the real website.

## Command line (optional)

```sh
cd fixlog/firebase
npx firebase-tools login
npx firebase-tools deploy --only database,storage   # project from .firebaserc
```

## Local testing with emulators

```sh
cd fixlog/firebase
npx firebase-tools emulators:start --only auth,database,storage
```

Then open `http://localhost:<port>/fixlog/?emulator`. The `?emulator` switch
only works on localhost. The page's Content-Security-Policy allows only the
production Firebase hosts, so for local testing serve the site with the
emulator ports (`127.0.0.1:9099`, `:9000`, `:9199`) added to `connect-src`.

## Rebuilding the Firebase SDK bundle

The SDK is self-hosted in `fixlog/vendor/firebase.js` (no third-party
script at runtime). To update it:

```sh
cd fixlog/tools
npm ci
npm run build:firebase
```
