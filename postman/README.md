# Good Neighbour API demo

1. Start the backend. Use a separate SQLite database so demo accounts and orders stay separate from your app data.

   ```sh
   cd backend
   FOODSHARE_DB_PATH="$(mktemp -t foodshare-postman.XXXXXX)" mvn spring-boot:run
   ```

2. Open the repository in Postman's Local View. The repository configuration loads the collection and environment from this folder. Select **Good Neighbour Local** and adjust `baseUrl` if the backend runs on another port.
3. Open **Good Neighbour API Demo** and choose **Run collection**. Run all four folders in order, or send each request in order for a live demo. Start with **Request cook code** to generate unique demo mobile numbers. Accounts are created and signed in with the test one-time code `1111` (collection variable `testOtp`). The tests capture the bearer tokens, share URL, and order IDs for subsequent requests.

The demo publishes tomato soup, opens its share URL, places two orders, and checks that a third order is rejected. The cook approves and prepares one order and declines the other. The final folder demonstrates hiding, reactivating, and soft-deleting the dish. A fresh run uses new accounts. Demo accounts and orders remain in the SQLite file after sign-out.

To run the demo with Newman, export the collection as Postman Collection v2.1 JSON and export the environment as JSON. Run `npx --yes newman run <collection.json> -e <environment.json>` with those exports.
