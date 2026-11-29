# Good Neighbour

A food-sharing app where neighbours can register, sign in, post what they made, say how many servings are available, and browse dishes shared by the community.

## Requirements

- Java 17+
- Maven 3.6+
- Node.js 20+
- npm

## Run the backend

```sh
cd backend
mvn spring-boot:run
```

The API runs at `http://localhost:8080`. SQLite creates `backend/foodshare.db` automatically; keep this file to retain accounts, food posts, and orders between restarts. Set `FOODSHARE_DB_PATH` to use a different database file.

## Run the frontend

```sh
cd frontend
npm install
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`). To use a different API base URL, set `VITE_API_URL` before running the frontend.

## API

Run the [Postman demo](postman/README.md) to try the API from registration through order readiness.

- `GET /api/food-posts` lists active posts, newest first.
- `POST /api/food-posts` creates an active post and returns its persisted relative `url`. Send `foodName`, `servingsPerOrder` (1–1000), `orderAcceptUntil` (a future ISO 8601 timestamp with an offset), and `price` (a nonnegative decimal with up to two decimal places). Optional fields are `description` (up to 500 characters) and `servings` (total servings to display, defaults to `servingsPerOrder`).
- `GET /api/food-posts/{id}` is the public share URL for an active post. Resolve it against the API origin.
- `GET /api/food-posts/mine` lists the signed-in cook’s active and inactive posts.
- `PATCH /api/food-posts/{id}/status` lets the owner set `status` to `ACTIVE`, `INACTIVE`, or `DELETED`. Deletion is permanent from the API and retains the record in SQLite.
- `POST /api/food-posts/{id}/orders` creates a `PENDING` order with no request body. A customer can place up to two orders per post before its cutoff. Cooks cannot order their own posts.
- `GET /api/cook/orders` lists orders for the signed-in cook’s posts.
- `PATCH /api/cook/orders/{id}/status` accepts a JSON object with a `status` field. The owner can move `PENDING` to `APPROVED` or `DECLINED`, then move an approved order through `IN_PROGRESS` to `READY`.
- `POST /api/auth/register` — register with `displayName`, `email`, and a password of at least 8 characters.
- `POST /api/auth/login` — sign in with `email` and `password`.
- `GET /api/auth/me` — validate a bearer token and return the current user.
- `POST /api/auth/logout` — revoke the current bearer token.

Include the token returned by registration or login in protected requests as `Authorization: Bearer <token>`. Passwords are BCrypt-hashed before they are stored in SQLite. User accounts and food posts persist in `backend/foodshare.db`. Login tokens expire after 24 hours and remain in memory, so users must sign in again after a backend restart.

Posts created before this update remain visible and receive a share URL at startup. They have no order cutoff and cannot receive orders. The current frontend posting form needs to send the new required fields before it can publish through this API.
