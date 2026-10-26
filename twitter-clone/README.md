# Twittr — A Twitter/X Clone

A minimal but fully functional Twitter/X clone:

- **Backend:** Node.js + Express, JWT authentication, bcrypt password hashing, JSON-file storage (no database server to install).
- **Frontend:** Plain HTML, CSS, and JavaScript (no frameworks, no build step).

## Features

- Register / log in (passwords hashed with bcrypt, sessions via JWT)
- Post tweets (280 character limit)
- Home feed, newest first
- Like / unlike tweets
- Delete your own tweets
- Profile page showing a user's own tweets
- Responsive dark-mode UI styled after X

## Folder structure

```
twitter-clone/
├── backend/
│   ├── server.js            # Express app entry point
│   ├── package.json
│   ├── data/
│   │   └── db.json          # JSON "database" (users + tweets)
│   ├── middleware/
│   │   └── auth.js          # JWT verification middleware
│   ├── routes/
│   │   ├── auth.js          # /api/auth/register, /api/auth/login
│   │   ├── tweets.js        # /api/tweets ...
│   │   └── users.js         # /api/users/:username
│   └── utils/
│       └── db.js            # readDB() / writeDB() helpers
└── frontend/
    ├── index.html
    ├── css/
    │   └── style.css
    └── js/
        ├── api.js           # fetch wrapper + token storage
        ├── auth.js           # login/register form handlers
        ├── feed.js           # render tweets, like/delete
        └── app.js            # view switching, composer, profile
```

## Setup & running it

You'll need [Node.js](https://nodejs.org) (v18+ recommended) installed.

1. **Unzip the project** and open a terminal in the `twitter-clone` folder.

2. **Install backend dependencies:**
   ```bash
   cd backend
   npm install
   ```

3. **Start the server:**
   ```bash
   npm start
   ```
   For auto-restart on file changes during development, use instead:
   ```bash
   npm run dev
   ```

4. **Open the app:** go to [http://localhost:3000](http://localhost:3000) in your browser. Express serves the frontend automatically — there's no separate frontend server to run.

5. **Create an account** on the sign-up screen, then start tweeting. Open the same URL in another browser (or an incognito window) and register a second account to see likes/deletes interact between two users.

## How it works

- **Data storage:** `backend/data/db.json` acts as the database. It's read and rewritten on every request (`utils/db.js`). This is intentionally simple so you can open the file and see your data — swap it for a real database (e.g. PostgreSQL, MongoDB) later without changing the frontend at all, since the API contract stays the same.
- **Auth:** `POST /api/auth/register` and `/login` return a JWT. The frontend stores it in `localStorage` and sends it as `Authorization: Bearer <token>` on every authenticated request. `middleware/auth.js` verifies it on the server.
- **API endpoints:**
  | Method | Endpoint | Auth? | Description |
  |---|---|---|---|
  | POST | `/api/auth/register` | No | Create an account |
  | POST | `/api/auth/login` | No | Log in |
  | GET | `/api/tweets` | No | Get the feed |
  | POST | `/api/tweets` | Yes | Post a tweet |
  | DELETE | `/api/tweets/:id` | Yes (owner) | Delete a tweet |
  | POST | `/api/tweets/:id/like` | Yes | Toggle like |
  | GET | `/api/users/:username` | No | Get a profile + their tweets |

## Notes & next steps

- The JWT secret is hardcoded as a fallback (`dev_secret_change_me`) — for anything beyond local testing, set a real `JWT_SECRET` environment variable.
- There's no image/media upload, retweets, replies, or follower graph yet — the structure (separate routes, a clean data layer) makes it straightforward to add them.
- Swapping the JSON file for a real database only requires changing `utils/db.js` and the route files that call `readDB`/`writeDB` — the frontend and API shape wouldn't need to change.
