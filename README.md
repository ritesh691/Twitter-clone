# TwitterC

**A full-stack microblogging app for the web and Android**

[Open TwitterC](https://twitter-clone-weld-beta.vercel.app/) · [Run locally](twitter-clone/README.md#run-locally) · [Build the APK](twitter-clone/README.md#build-the-android-app) · [API reference](twitter-clone/README.md#selected-api-routes) · [Demo checklist](twitter-clone/README.md#demo-checklist)

TwitterC lets people publish short posts, follow accounts, and send posts in direct messages. A public post has its own web address, so someone without the app can open it in a browser without signing in.

![TwitterC desktop feed in dark mode with a campus astronomy event, post composer, feed tabs, and account suggestions](docs/twitterc/feed.png)

## One post, three views

An astronomy club announces a stargazing night. A student finds it in the feed and sends it to a friend. The friend can open the event details from the conversation or share the same link with a classmate who has no account.

| 1. Choose how to share | 2. Send a direct message | 3. Open the public post |
| :---: | :---: | :---: |
| ![Share menu with message, copy link, and native sharing options](docs/twitterc/share.png) | ![A conversation with a link to the stargazing event](docs/twitterc/chat.png) | ![Signed-out view showing the event poster, author, and post details](docs/twitterc/public.png) |

*These screenshots show the project UI with fictional accounts and sample posts. The mobile views were captured in a browser using the Android web assets and the public post page.*

## Project objective

This independent academic project, inspired by Twitter/X, explores how one backend can serve a browser, an Android app, and a signed-out reader. The main design problem is deciding which data each reader needs and where to enforce that decision.

| Feature | What to try |
| --- | --- |
| Accounts and profiles | Register, sign in, edit a profile, follow someone, and switch to the Following feed. |
| Publishing | Write up to 280 characters, attach an image or video, and delete your own posts. |
| Conversations | Reply, repost, quote a post, or start a direct conversation. |
| Discovery | Search posts and people, browse communities, and organize accounts into lists. |
| Personalization | Save posts to bookmarks, change the theme, and adjust text size. |

## System architecture

```mermaid
flowchart LR
    Web["Browser on Vercel"] -->|API proxy| API["Express API on Render"]
    Mobile["Android app with Capacitor"] -->|HTTPS| API
    API -->|Mongoose| DB[(MongoDB)]
    API -->|Upload| Media["Cloudinary"]
```

Both clients use HTML, CSS, and JavaScript. Node.js and Express handle authentication, permissions, and persistence. For local development, Express also serves the web interface on port `3000`.

### Three implementation decisions

**How does a link copied on Android work on another device?**

The Android WebView has a local origin. Building a link from that origin would send the recipient to their own device. The [sharing code](twitter-clone/frontend/www/js/share.js) uses the public domain and the post ID. [Vercel routing](twitter-clone/frontend/vercel.json) sends `/post/:id` to a [dedicated page](twitter-clone/frontend/post.html).

**What can a signed-out reader see?**

The [post route](twitter-clone/backend/routes/tweets.js) in this repository treats `publicId` requests as guest requests. It checks the author’s privacy setting and returns an empty list for a missing post or a private author. The [demo checklist](twitter-clone/README.md#demo-checklist) includes an API check to run against the deployment you plan to present.

**How does the inbox stay up to date?**

The [web client](twitter-clone/frontend/js/app.js) checks unread counts every four seconds while signed in. When Messages is open, it also checks conversations and the active thread. This keeps the API simple, at the cost of repeated requests and a short delay before new messages appear.

## Explore the code

| Area | Start here |
| --- | --- |
| Web interface | [Page layout](twitter-clone/frontend/index.html) · [Feed](twitter-clone/frontend/js/feed.js) · [API client](twitter-clone/frontend/js/api.js) |
| Android | [Capacitor configuration](twitter-clone/frontend/capacitor.config.json) · [Bundled interface](twitter-clone/frontend/www/) · [Gradle project](twitter-clone/frontend/android/) |
| Backend | [Server](twitter-clone/backend/server.js) · [Routes](twitter-clone/backend/routes/) · [JWT middleware](twitter-clone/backend/middleware/auth.js) |
| Data and tests | [Mongoose models](twitter-clone/backend/models/) · [Integration tests](twitter-clone/backend/test-suite.js) |

## Running a demonstration

Use two test accounts on the same backend. Publish a post with one account, reply from the other, then open the shared link in a private browser window. Delete the original post and refresh the link to demonstrate how the app handles unavailable content.

The [setup and demonstration guide](twitter-clone/README.md) covers prerequisites, environment variables, PowerShell and Git Bash commands, the data model, test cases, and troubleshooting.
