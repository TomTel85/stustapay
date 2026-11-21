# TeamFestlichPay companion backend

The iOS and Android app is maintained in the [private TeamFestlichPay companion repository](https://github.com/TomTel85/teamfestlichpay-companion). App setup and release instructions live there.

StuStaPay provides the customer portal API, including the mobile checkout handoff and push notification endpoints. Apply migration `0000079` after `0000078` and restart the customer portal API to enable the new endpoints and the notification worker. Set `EXPO_ACCESS_TOKEN` on the API service if the Expo project requires authenticated push delivery.

Use `tools/companion_e2e_seed.py` from this checkout to set up the disposable local backend fixture described in the companion project's testing guide.
