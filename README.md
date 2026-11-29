# Good Neighbour

A food-sharing app where neighbours can register, sign in, post what they made, set how many orders are available, and browse dishes shared by the community.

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

The React frontend uses React Bootstrap and Bootstrap’s responsive grid.

```sh
cd frontend
npm install
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`). To use a different API base URL, set `VITE_API_URL` before running the frontend.

## API

Run the [Postman demo](postman/README.md) to try the API from registration through order readiness.

- `GET /api/food-posts` lists active posts, newest first.
- `POST /api/food-posts` creates an active post and returns its persisted relative `url`. Send `foodName`, `servingsPerOrder` (1–1000), `orderAcceptUntil` (a future ISO 8601 timestamp with an offset), and `price` (a nonnegative decimal with up to two decimal places). Set `maxOrders` (1–1000) to cap the total quantity across customers. Declined orders free capacity. `description` (up to 500 characters) is optional. Older callers can still send `servings`, which is converted to orders using the portion size. If both capacity fields are omitted, the default is one order.
- `GET /api/food-posts/{id}` is the public share URL for an active post. Resolve it against the API origin.
- `GET /api/food-posts/mine` lists the signed-in cook’s active and inactive posts.
- `PATCH /api/food-posts/{id}/status` lets the owner set `status` to `ACTIVE`, `INACTIVE`, or `DELETED`. Deletion is permanent from the API and retains the record in SQLite.
- `POST /api/food-posts/{id}/orders` creates a `PENDING` order with no request body. A customer can place up to two orders per post before its cutoff. Cooks cannot order their own posts.
- `POST /api/food-posts/{id}/guest-orders` accepts `mobileNumber` and `orderCount` (1 or 2). Bearer authentication is optional. The API checks the total for the mobile number and any linked account against the two-order limit per dish. The response includes a private tracking token.
- `GET /api/orders/mine` lists orders tied to the authenticated customer account.
- `GET /api/orders/track/{token}` returns the dish, quantity, and latest status associated with that tracking token.
- `GET /api/cook/orders` lists orders for the signed-in cook’s posts, including quantities and any supplied mobile numbers.
- `PATCH /api/cook/orders/{id}/status` accepts a JSON object with a `status` field. The owner can move `PENDING` to `APPROVED` or `DECLINED`, then move an approved order through `IN_PROGRESS` to `READY`.
- `POST /api/auth/register` — register with `displayName`, `mobileNumber`, and a password of at least 8 characters.
- `POST /api/auth/login` — sign in with `mobileNumber` and `password`.
- `GET /api/auth/me` — validate a bearer token and return the current user.
- `PATCH /api/auth/me` — add or update the signed-in user’s email. Send an `email` field.
- `POST /api/auth/logout` — revoke the current bearer token.

Include the token returned by registration or login in protected requests as `Authorization: Bearer <token>`. Passwords are BCrypt-hashed before they are stored in SQLite. User accounts and food posts persist in `backend/foodshare.db`. Login tokens expire after 24 hours and remain in memory, so users must sign in again after a backend restart.

Posts created before cutoff times were added receive a share URL at startup. They stay available in the API and the cook’s dashboard. The frontend feed shows dishes that are active and open for ordering.

On backend startup, existing accounts without mobile numbers are assigned numbers starting at `9850980580` in their original database insertion order. Account IDs, emails, and passwords are preserved. Existing post capacity is derived from total servings divided by servings per order, rounded down with a minimum of one.
