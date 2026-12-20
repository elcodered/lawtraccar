# Hostinger frontend with Windows PostgreSQL rehearsal backend

This creates a separate `test.skyprotracker.com` site using the same frontend
files as `app.skyprotracker.com`. Its `/api/` and `/api/socket` routes go through
a reverse SSH tunnel to the isolated Windows tracker on `127.0.0.1:8083`, which
uses `tracker_rehearsal_20261121` on Windows PostgreSQL. The live app site
continues using production H2 on server port 8082. PostgreSQL stays bound to
Windows localhost; no router port forwarding is needed.

## User: DNS

In Hostinger hPanel, open **Domains → DNS → skyprotracker.com** and add one A
record: **Name** `test`, **Value** `76.13.190.85`, **TTL** default. Leave the
existing `app` and root records untouched. Wait until
`test.skyprotracker.com` resolves to that address. Hostinger DNS is authoritative
for this domain (`pixel.dns-parking.com`, `byte.dns-parking.com`).

## Windows agent: test tracker

Ask the local Windows Codex agent:

> Restart the previously smoke-tested rehearsal tracker against only the local
> PostgreSQL database `tracker_rehearsal_20261121`, listening on
> `127.0.0.1:8083`. Retain disabled device protocol listeners, web-only
> notification delivery, and disabled forwarding/geocoding. Verify its local
> API responds, leave it running for browser testing, and do not alter the
> original H2 backup or production server.

The November backup is older than production. All browser edits on the test
site affect only the Windows rehearsal PostgreSQL database.

## Windows PowerShell: private SSH tunnel

While the Windows test tracker is running, open a separate PowerShell window:

```powershell
ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -R 127.0.0.1:18083:127.0.0.1:8083 root@app.skyprotracker.com
```

Keep that PowerShell window open during testing. It exposes the Windows test
tracker only on the VPS loopback address `127.0.0.1:18083`. It does **not**
expose Windows PostgreSQL or require a public inbound port at home. Closing
the SSH session disconnects the test site's API.

## Server agent: separate HTTPS test site

Once DNS and the tunnel are ready, verify that server loopback port 18083
reaches the local test API. Add a separate Nginx virtual host for
`test.skyprotracker.com`, serving `/var/www/skypro-tracker`, proxying `/api/`
and the WebSocket `/api/socket` to `127.0.0.1:18083`. Issue a TLS certificate
with Certbot, add access control for the test site, run `nginx -t`, reload Nginx,
and verify both the test site and the existing production site. Keep
`app.skyprotracker.com` routed to `127.0.0.1:8082` throughout.

Status on 2026-12-08: the `test` A record resolves to `76.13.190.85` from both
authoritative name servers. The separate Nginx test site is installed with a
valid Let's Encrypt certificate and HTTP Basic access gate. The frontend
returns 200 after gate authentication; the test API returns 502 until the
Windows tracker and reverse SSH tunnel are running. The live production API
still returns 200. Test gate credentials were given to the user directly and
are intentionally not stored in this document.

Later on 2026-12-08 the Windows reverse SSH tunnel became active. The test
site's `/api/server` returned HTTP 200 through it, and the production API also
returned 200. A browser `POST /api/session` to the test site reached the
rehearsal tracker and returned HTTP 401 from the application. The user needs
credentials valid in the November 21 snapshot, or a test-only password reset
in the Windows rehearsal PostgreSQL database. Do not change production login
data to solve a rehearsal login.

The user's later test login succeeded (`POST /api/session` HTTP 200), and a
device save from `https://test.skyprotracker.com/settings/device` returned
HTTP 200 at 12:27:38 UTC. The test Nginx API route still points to server
loopback `127.0.0.1:18083`, where the Windows reverse SSH tunnel is listening;
the live app route remains on local production port 8082. The server-side log
does not contain the device ID or its PostgreSQL row, so verify persistence and
user assignment with a read-only query in Windows DBeaver.

## Browser checks

1. Open `https://test.skyprotracker.com` and confirm it shows the rehearsal
   snapshot: 81 devices, 6 groups and 4 geofences.
2. Log in with a test account from the copied snapshot. Check group and
   geofence pages and historical positions. Do not share credentials in chat.
3. Add, edit and delete a **test-only** device or geofence in the rehearsal
   copy. Confirm each Save succeeds, the page refreshes correctly, and the
   change persists after logging out and back in.
4. Confirm `https://app.skyprotracker.com` still shows current production data.
   Keep test edits away from the live site.

This setup tests browser behavior and PostgreSQL correctness. Its response
times include the home internet path and are not a prediction of same-host
production PostgreSQL latency. The test site is unavailable when the Windows
tracker or SSH tunnel is stopped.

References: https://www.hostinger.com/support/4468886-how-to-manage-a-records-at-hostinger/
