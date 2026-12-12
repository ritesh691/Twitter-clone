# Twittr — A Twitter/X Clone

A minimal but fully functional Twitter/X clone:

- **Backend:** Node.js + Express, JWT authentication, bcrypt password hashing, MongoDB storage via Mongoose.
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
│   ├── models/             # Mongoose schemas
│   ├── middleware/
│   │   └── auth.js          # JWT verification middleware
│   ├── routes/
│   │   ├── auth.js          # /api/auth/register, /api/auth/login
│   │   ├── tweets.js        # /api/tweets ...
│   │   └── users.js         # /api/users/:username
│   └── utils/
│       └── database.js      # MongoDB connection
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

Install Node.js 20.19.0 or newer and prepare a MongoDB database.

1. From the repository root, open the backend directory and install its locked dependencies.

   ```powershell
   cd twitter-clone/backend
   npm ci
   ```

2. For a new checkout, copy `.env.example` to `.env`. Set `MONGODB_URI` to your database connection string and `JWT_SECRET` to a long random secret. Keep your existing `.env` if you already configured one.

3. Run `npm start`, or `npm run dev` for automatic restarts. To use another port, set `PORT` in `.env` and open that port in your browser (for example, 3100). Ports 4173 and 5500 are reserved for standalone frontend previews that call the backend on 3000.

4. **Open the app:** go to [http://localhost:3000](http://localhost:3000) in your browser. Express serves the frontend automatically — there's no separate frontend server to run.

5. **Create an account** on the sign-up screen, then start tweeting. Open the same URL in another browser (or an incognito window) and register a second account to see likes/deletes interact between two users.

## How it works

- Mongoose models in `backend/models` persist application data in MongoDB.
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
  | GET | `/api/users/:username` | Yes | Get a profile + their tweets |

## API tests

Run `npm test` inside `backend` with a local MongoDB server running. To use another test server, set `TEST_MONGODB_URI` to its connection string. The suite needs permission to create and remove its own uniquely named database. It starts the HTTP server on an available loopback port, creates two fixture users, and drops that run’s database during teardown.
