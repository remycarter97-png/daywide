# Daywide

A personal Google Calendar app you can install. Plain HTML, CSS and JavaScript, plus a few Vercel functions for Google sign-in. No build step and no database.

## Set it up

1. **Deploy** this folder to Vercel and note the address, such as `https://daywide.vercel.app`.
2. In [Google Cloud](https://console.cloud.google.com), create a project and turn on the **Google Calendar API**.
3. Under **Google Auth Platform**, fill in the app name and your email, and choose **External**.
4. Under **Audience**, choose **Publish app**. If it stays in testing, Google signs you out every 7 days.
5. Under **Clients**, create a **Web application** client. Add this authorized redirect URI: `https://YOUR-ADDRESS/api/auth/callback`
6. In Vercel, under **Settings > Environment Variables**, add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Redeploy.
7. Open the app and sign in. Google warns that the app isn't verified, because it's your own: choose **Advanced**, then continue. Tick both calendar permissions.

Changing the client secret signs everyone out.

## Run it locally

`node dev-server.js`, then open http://localhost:3000. `npm test` checks sign-in and the calendar functions.

## What is stored where

- Your Google sign-in: encrypted in a cookie on your device that page code can't read. Not kept on the server.
- Your events: saved on your device for offline use, and removed when you sign out.
- Weather: your chosen place, rounded to about a kilometer, goes to Open-Meteo.

When you change files in `public/`, raise `VERSION` in `public/sw.js` so installed copies update.
