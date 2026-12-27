# TeamFestlichPay companion backend

The iOS and Android app is maintained in the [private TeamFestlichPay companion repository](https://github.com/TomTel85/teamfestlichpay-companion). App setup and release instructions live there.

StuStaPay provides the customer portal API, including the mobile checkout handoff and push notification endpoints. Apply migration `0000079` after `0000078` and restart the customer portal API to enable the new endpoints and the notification worker. Set `EXPO_ACCESS_TOKEN` on the API service if the Expo project requires authenticated push delivery.

Use `tools/companion_e2e_seed.py` from this checkout to set up the disposable local backend fixture described in the companion project's testing guide.

## Booking reports

Apply migration `0000083` after `0000082`, restart both the customer and administration APIs, and publish the administration UI. The [Companion app](https://github.com/TomTel85/teamfestlichpay-companion) checks `booking_reports_supported` before showing its report form. Existing app versions can still use the same history endpoint.

Guests can report their own sale or top-up through `POST /orders/{order_uuid}/report`. The first submission wins, even after resolution. History includes only the reason and status in `booking_report`. Free text is limited to 500 characters and visible in **Kunden → Buchungsmeldungen** to the same event staff who can manage customers. The last status change records the operator and timestamp. Notes are stored with the report until the report or its parent order is deleted. Do not request PINs or bank details. Review event retention practices before rollout.

Marking a report in review or resolved has no effect on bookings, payouts or balances. Use the existing correction workflow separately when appropriate. No automatic email or push is sent.
