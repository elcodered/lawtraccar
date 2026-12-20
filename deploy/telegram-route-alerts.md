# Telegram out-of-route alerts

The server emits `outOfRoute` after a device has been outside every geofence assigned to it for at least 60 seconds and at least two valid GPS fixes. It sends one alert per excursion and rearms after the device returns to any assigned geofence. Positions more than five minutes late or with reported accuracy worse than 100 metres do not confirm an alert. A device with no geofence assignment does not generate this alert.

The route boundary is the same set of geofences used by the current device-list "Out of route" status. For a route with branches, assign all allowed route geofences to the device. Avoid assigning unrelated geofences to that device, because any assigned area is treated as on route. Set a practical width for narrow line geofences to account for normal GPS error.

## 1. Create the Telegram bot

1. In Telegram, open the verified `@BotFather` account and send `/newbot`.
2. Choose a name and username. Copy the token it returns and keep it private.
3. Each manager opens the new bot in Telegram and sends `/start`, followed by a message such as `route alerts`.

## 2. Add the token to the server

The production service reads `/etc/bnbtc-tracker/telegram.env`. Create it from `deploy/telegram.env.example`, replace the placeholder with the bot token, then set owner `root:root` and mode `0600`. The token must not go into the Git repository or a screenshot. The production config enables `config.useEnvironmentVariables` and adds `telegram` to `notificator.types`. Deploy the rebuilt server JAR, the updated `outOfRoute.vm` template, the updated web app, the service unit, and the production config together; then run `systemctl daemon-reload` and restart `bnbtc-tracker`.

For local use, add `config.useEnvironmentVariables=true` and `notificator.types=web,mail,command,telegram` to the local Traccar XML and pass `NOTIFICATOR_TELEGRAM_KEY` to its process. Do not put the token in a tracked file.

## 3. Find each manager's private chat ID

After a manager has messaged the bot, run this on the server. It reads the token from the protected env file and prints private chat IDs, without printing the token:

```bash
sudo python3 - <<'PY'
import json
from pathlib import Path
from urllib.request import urlopen

line = next(line for line in Path('/etc/bnbtc-tracker/telegram.env').read_text().splitlines()
            if line.startswith('NOTIFICATOR_TELEGRAM_KEY='))
token = line.partition('=')[2].strip().strip('"\'')
with urlopen(f'https://api.telegram.org/bot{token}/getUpdates', timeout=10) as response:
    updates = json.load(response)['result']
for update in updates:
    message = update.get('message', {})
    chat = message.get('chat', {})
    if chat.get('type') == 'private':
        print(chat.get('first_name'), chat.get('username'), chat.get('id'))
PY
```

If a manager is missing, ask them to send a new message to the bot and run the command again. Use each manager's own ID, not one shared ID.

## 4. Connect managers and vehicles in Traccar

1. In **Settings → Users**, open each manager and add the **Telegram Chat ID** user attribute. Save it.
2. Ensure each manager has access to the devices they manage.
3. In **Settings → Notifications**, create a notification with type **Out of route** and channel **Telegram**.
4. Open **Settings → Users → [manager] → Connections → Notifications** and link the new notification. In **Settings → Bulk Notification Assignments**, choose the notification to see which vehicles are linked directly, covered through a group, or not linked. Filter or search, select the vehicles, then choose **Assign selected**. A vehicle with no assigned geofence can be linked, but it will not produce an out-of-route alert until its route geofence is assigned. You can also link the notification to a vehicle group in the group's Connections; the bulk screen shows that as **Via group**. The manager must also have access to the devices. A manager receives an alert only when both the device and notification are accessible to that user.
5. To remove links in bulk, select the vehicles and choose **Remove direct links**. A group link continues to cover a vehicle after its direct link is removed. The screen only changes device links; it does not change manager access, manager notification links, or route geofences.
6. Use **Test Channels** on the notification while signed in as the manager, or send a test through the notification API for the intended user. Confirm that each manager receives only their own test.

## 5. Test the route alert

With a test vehicle, confirm that its assigned route geofences are correct. Send two valid positions outside all assigned geofences at least 60 seconds apart and no more than 180 seconds apart. Confirm one Telegram alert appears. Send more outside positions to confirm there is no flood. Return the device inside an assigned geofence, then repeat the excursion to confirm a new alert. Test an adjacent route branch to confirm it does not alert while still in an allowed area.

Telegram requires internet access on the manager's phone. If a tracker stops reporting positions, the server cannot verify that it has gone off route; configure a separate device-offline notification if needed.
