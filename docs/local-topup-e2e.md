# Local online top-up testing

The fixture runs the customer portal and its checkout and booking code against a disposable PostgreSQL database and a simulated SumUp widget. It uses dummy credentials and binds to loopback.

1. Keep the customer portal's Nx server running on port 4300. If needed, run `cd web && npx nx serve customerportal` in a separate terminal.
2. Start a disposable database:

   ```sh
   docker run --rm -d --name stustapay-topup-e2e-db \
     -p 127.0.0.1:55434:5432 \
     -e POSTGRES_USER=stustapay_test -e POSTGRES_PASSWORD=stustapay_test \
     -e POSTGRES_DB=stustapay_test postgres:14-alpine
   ```

3. From the repository root, run `python3 -m tools.topup_e2e`. Open [the checkout](http://127.0.0.1:4310/topup) and use the test chip ID and PIN printed by the runner. For a Companion development build, use `http://127.0.0.1:4310` as the event portal.

Use the simulator's **Approve payment**, **Decline payment**, **Require 3D Secure**, and **Leave payment pending** actions. Check the customer's balance and booking history after each terminal result. The simulated 3D Secure challenge offers both confirmation and failure.

To test a change of amount, start an €11 checkout, leave it pending, reload the page, then request €8. The payment form should stay closed while the site offers to resume the €11 checkout or start a new €8 top-up. Choose the new top-up and verify that the checkout shows €8 before approval and the booking history shows an €8 credit.

To test a decline, choose **Decline payment**. The site should explain that the payment could not be completed and no top-up was added. Check that the balance is unchanged and **Try again** opens a new checkout.

Refresh the page after frontend changes if needed. Restart the runner after backend changes or to reset the fixture. The runner creates a new database on startup and drops it on clean shutdown. To finish, stop the runner and run `docker stop stustapay-topup-e2e-db`.
