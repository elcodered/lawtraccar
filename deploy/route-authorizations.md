# Off-route permissions

The **Settings → Off-route permissions** page lets an administrator or manager record permission after a driver asks by phone call, SMS, or in person. Drivers do not need a login or smartphone. The manager must have access to the vehicle. Permission must be recorded before the trip starts and can cover at most 48 hours. This first version uses a separate approval for each trip, including each home commute.

## Use

1. After the driver contacts the manager, select the vehicle and enter the driver's name, purpose, how they contacted you, destination or area, and end time. **Start now** uses the server's approval time; uncheck it to schedule a later start. Add any conditions to the approval note.
2. Press **Record approval** before the trip starts. Tell the driver the approved time and area. The system records the manager's account and approval time.
3. The recorded permissions list opens with the latest approvals for all accessible vehicles. Search by driver, vehicle, or destination; filter by vehicle or status; load older records as needed. It updates automatically. Scheduled, active, finished, and cancelled statuses are based on the current time. A manager can cancel an unfinished approval by entering a reason. Historical approvals cannot be edited or deleted.
4. During the approved window, a confirmed out-of-route event is still recorded. Its event report and notification identify the approval number. The live map and assignment page show **Approved off-route** while the permission is active, while keeping the physical route distance visible. GPS history remains available for review. Once approval ends or is cancelled, normal out-of-route alerts apply again after a new 60-second confirmed excursion.

The destination is a written declaration for manager review. The current version checks the vehicle and time window; it does not enforce a destination boundary or infer whether passengers were carried. A manager should compare the declaration with the trip history before making a demerit decision. The live map continues to show the vehicle's geographic distance from its route, including when permission is active. If the last GPS fix predates the approval, the status card says that a new fix is still pending.

## Deployment

Deploy the server and web app together. On server startup, Liquibase applies `changelog-bnbtc-route-authorizations.xml` and creates `tc_route_authorizations`. Back up the database before deploying the schema change. The notification template `templates/notifications/en/outOfRoute.vm` should be deployed with the server so Telegram and email alerts identify approved use.
