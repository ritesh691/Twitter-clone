# TwitterC setup and demonstration guide

[Project overview](../README.md) · [Run locally](#run-locally) · [Android](#build-the-android-app) · [API](#selected-api-routes) · [Data model](#data-model) · [Demo](#demo-checklist) · [Tests](#api-tests) · [Troubleshooting](#troubleshooting)

## Choose a demo environment

| Mode | Where the data comes from | Best for |
| --- | --- | --- |
| [Hosted website](https://twitter-clone-weld-beta.vercel.app/) | Vercel forwards API requests to Render | Sharing a link across devices |
| Android debug APK | The default build calls Render directly | Demonstrating native sharing and direct messages |
| [Local browser](http://localhost:3000/) | Express uses the MongoDB database configured in `backend/.env` | Testing with isolated sample accounts |

Use two accounts connected to the same backend. A post saved in a local test database will only appear on devices that use that database.

## Run locally

Use Node.js 20.19 or later for the backend. Use Node.js 24 or later if you also plan to build Android. You need a running MongoDB instance or an Atlas cluster.

Start the setup and Android build commands in the **repository root**, the outer folder containing `render.yaml`. If you already see `backend` and `frontend` in your terminal, use `cd backend` or `cd frontend` for the first step.

1. Install the backend dependencies and prepare the environment file. The copy command preserves an existing `.env`.

   **Windows PowerShell**

   ```powershell
   cd twitter-clone/backend
   npm.cmd ci
   if (!(Test-Path .env)) { Copy-Item .env.example .env }
   ```

   **Git Bash**

   ```bash
   cd twitter-clone/backend
   npm ci
   test -f .env || cp .env.example .env
   ```

2. Edit `backend/.env` using [the example file](backend/.env.example) as a guide. Keep actual credentials out of source control.

   | Variable | Purpose |
   | --- | --- |
   | `MONGODB_URI` | Connection string for the project database. A local example is `mongodb://127.0.0.1:27017/twitterc_demo` |
   | `JWT_SECRET` | A long, random signing secret. Keep it consistent across restarts |
   | `PORT` | Defaults to `3000` |
   | `FRONTEND_URL` | Additional allowed frontend origin when hosting the web client separately |
   | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Set all three to enable image and video uploads |

3. In the **same backend terminal**, run `npm.cmd start` in PowerShell or `npm start` in Git Bash. For automatic restarts, run `npm.cmd run dev` or `npm run dev`.

4. Open [the health check](http://localhost:3000/health) and confirm that `status` is `ok`. Then visit [TwitterC on localhost](http://localhost:3000/). Express starts listening after MongoDB connects. The browser app needs no separate build.

## Build the Android app

Install Node.js 24+, Android Studio, JDK 21, and Android SDK Platform 37. Set `JAVA_HOME` to the JDK folder and configure the SDK location in Android Studio. The project targets API 37 and supports devices running API 26 or newer.

Start in a new terminal at the repository root. Choose the block for your shell.

**Windows PowerShell**

```powershell
cd twitter-clone/frontend
npm.cmd ci
npx.cmd cap sync android
cd android
.\gradlew.bat assembleDebug
```

**Git Bash on Windows**

```bash
cd twitter-clone/frontend
npm ci
npx cap sync android
cd android
./gradlew.bat assembleDebug
```

After a successful build, look for **`app-debug.apk`** in this location relative to the repository root.

```text
twitter-clone/frontend/android/app/build/outputs/apk/debug/app-debug.apk
```

Copy that file to an Android device for testing. The launcher shows **TwitterC**. The application ID remains `com.ritesh.twitterclone`. Use the same signing key to update a previous installation.

**When updating the interface**, check both `frontend/` and `frontend/www/`. Capacitor copies the files in `www/` into the Android project. Changes in the browser version do not automatically appear in the APK. After editing `www/`, run `npx cap copy android` from `frontend/` and rebuild. Use `npx cap sync android` when plugins change. In PowerShell use `npx.cmd` for both commands.

## Selected API routes

The paths below are relative to the Express server. Protected requests use `Authorization: Bearer <token>`. The [authentication routes](backend/routes/auth.js) hash passwords with bcrypt and issue a JWT that expires after seven days. The [client](frontend/js/api.js) stores the token in local storage.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Guest | Create an account |
| POST | `/api/auth/login` | Guest | Sign in |
| GET | `/api/auth/me` | Signed in | Restore the current profile |
| GET | `/api/tweets?page=1&limit=10` | Guest or signed in | Load one feed page |
| GET | `/api/tweets?publicId=<id>` | Guest | Return a single public post or an empty list |
| POST | `/api/tweets` | Signed in | Create a post |
| DELETE | `/api/tweets/:id` | Author | Delete a post |
| POST | `/api/tweets/:id/like` | Signed in | Toggle a like |
| POST | `/api/tweets/:id/replies` | Signed in | Reply to a post |
| POST | `/api/upload` | Signed in | Upload media via Cloudinary |
| GET | `/api/users/:username` | Signed in | View a profile |
| POST | `/api/messages` | Signed in | Send a direct message |
| GET | `/api/messages/:userId` | Signed in | Read a conversation |

## Data model

This diagram shows the main relationships in [the Mongoose schemas](backend/models/). The interface calls a `Tweet` a post.

```mermaid
erDiagram
    USER ||--o{ TWEET : writes
    TWEET ||--o{ REPLY : embeds
    USER ||--o{ REPLY : writes
    USER ||--o{ MESSAGE : sends
    USER ||--o{ MESSAGE : receives
    USER ||--o{ NOTIFICATION : receives
    USER }o--o{ USER : follows
```

- [User](backend/models/User.js) stores profile details, follower and following IDs, bookmarks, and account preferences.
- [Tweet](backend/models/Tweet.js) stores the author ID, text, media URL, and embedded replies. A quote references the original post by ID.
- [Message](backend/models/Message.js) stores the sender and recipient IDs, content, timestamp, and read status.

When an author deletes a post, [the delete handler](backend/routes/tweets.js) also removes its ID from bookmarks, clears references in quote posts, and deletes related notifications.

## Demo checklist

Use fictional names and content. For a college submission, exclude environment files, signing keys, personal uploads, and legacy exports such as `backend/data/db.json`.

| Step | Action | Expected result |
| --- | --- | --- |
| 1 | Sign in as A and publish a short public post. Reload the page. | The same post appears in the feed. |
| 2 | In a separate browser profile, sign in as B. Follow A and reply to the post. | B sees the post in Following. A can read the reply. |
| 3 | As A, choose **Share → Send in a message** and enter B’s username. | B receives a **View shared post** link in Messages. |
| 4 | Select **Copy link** and paste the URL into a signed-out browser window. | The page shows the selected post, with no login form. |
| 5 | Delete the post as A and refresh the link. | The page reports that the post is unavailable. |

**Local links.** Copy Link and direct messages always use the hosted domain. When testing a local post, keep the ID and open `http://localhost:3000/post/<id>` instead.

### Check guest access

Use a test account and a harmless sample post. In a signed-out window, request `/api/tweets?publicId=<id>` on the server you will demonstrate. Inspect the JSON response as well as the page.

| Case | Expected response from the repository code |
| --- | --- |
| Existing public post | HTTP 200 with one post in an array |
| Private author, deleted post, or unknown ID | HTTP 200 with `[]` |
| Invalid ID such as `bad!` | HTTP 400 |

If the response contains a full feed, verify which backend revision is deployed before presenting the privacy feature. A page that displays only one post can still have downloaded others.

## API tests

From `twitter-clone/backend`, run `npm.cmd test` in PowerShell or `npm test` in Git Bash. The [test suite](backend/test-suite.js) covers sign-in, protected routes, post actions, profile updates, follows, notifications, and messaging.

The suite uses MongoDB on `127.0.0.1:27017` by default. Set `TEST_MONGODB_URI` in the terminal environment to use a dedicated test server. Each run starts Express on an available loopback port, creates a randomly named database, and drops that database during cleanup. The MongoDB test account needs permission to create and drop databases.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The server exits before port 3000 opens | Check `JWT_SECRET`, the MongoDB connection string, and database availability. For Atlas, check access for the machine running Express. |
| Port 3000 is busy | Check [the health endpoint](http://localhost:3000/health). If another service owns the port, change `PORT` and use that port in the browser. |
| Text posts work but uploads return 503 | Confirm all three Cloudinary settings are present on the backend and restart it. |
| A shared link opens the login page | Check the `/post/:id` mapping in [vercel.json](frontend/vercel.json) or [server.js](backend/server.js) and confirm [post.html](frontend/post.html) is present. |
| The APK still shows the old interface | Check [the Android web directory](frontend/www/), copy the assets with Capacitor, and rebuild the APK. |

## Limitations and next steps

- **Feed performance.** The server filters and paginates posts in memory. Move filtering and pagination into MongoDB as the data grows.
- **Message delivery.** Polling can delay new messages and create unnecessary requests. Compare it with a push-based design using the same conversation workload.
- **Client maintenance.** Separate web and Android asset directories can drift apart. A common build step could generate both versions from shared source files.
