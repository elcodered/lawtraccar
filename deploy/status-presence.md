# Status presence on the main map

The main map's Online/Offline counts, status filter, and activity rows use `getDeviceConnectionStatus` from `vehicleState.js`.

- A valid last communication less than 120 seconds old counts as Online, regardless of short transport disconnects. Running, Parked, and Standby are activity states within this category.
- At 120 seconds without a new communication, the device counts as Offline, even if the raw server connection status has not expired yet. A new message restores Online classification.
- Unknown is reserved for an unavailable/unusable last communication timestamp when the server has not explicitly classified the device Offline. A small timestamp tolerance accommodates clock/tick differences.

`useDeviceStatuses` checks for expiry once per second and only publishes a new status map when a device changes category. `MainToolbar` uses that map for counts, and `useFilter` uses the same map for list membership and the optional map filter. Activity rows use the same classification helper.

This is presentation logic. It does not rewrite server connection states, change offline notification events, or establish completed service trips for the proposed Route Performance analytics module.

Validated with boundary/reconnection/activity tests, targeted ESLint with zero warnings, and a production web build. Web rollback files are saved under `/var/backups/bnbtc-tracker/status-counts-20261216/` when deployed. Restore its `index.html` and `sw.js` to `/var/www/skypro-tracker/` to select the previous frontend; earlier hashed assets are retained.
