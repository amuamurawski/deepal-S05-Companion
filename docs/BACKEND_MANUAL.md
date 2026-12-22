# Companion backend manual

How to set up the integration, where every backend setting is, and what each one does. The card screens themselves are in the [User guide](USAGE.md); every setting with its full text is in the [Settings reference](SETTINGS.md).

## 1. Install and add the car

1. Install `deepal_companion` with HACS, or copy `custom_components/deepal_companion` into your Home Assistant configuration folder.
2. Restart Home Assistant.
3. Open **Settings → Devices & services → Add integration → Deepal Companion**.
4. Choose the Deepal Alternative vehicle and the sensors. Companion suggests the sensors it finds; you can change them later.
5. Add the card to a dashboard. The Control Center and the card page are served by the integration.

The backend keeps your settings, charges, refuellings and receipts when you update. A database change always has a migration.

## 2. Where the settings are

There are three levels.

| Level | Where | Who can change it |
| --- | --- | --- |
| Integration | Control Center → **Settings** → the integration section | Administrator |
| Card profile | Control Center → **Settings**, then a card profile → **Card & appearance** | Any user with the profile |
| Per user | The Alert Center, the period selectors, the notification list | Each Home Assistant user |

A card profile holds the look and the behaviour of one card. The integration settings apply to every car and every card.

## 3. Integration settings

| Setting | Default | What it does |
| --- | --- | --- |
| **Data update rate** | Live | How often Companion saves the car's readings and refreshes live notifications. **Live**: every change the car reports. **5 min** or **10 min**: a reading is saved at most once in that time, so storage grows slower and charts are coarser. A change that arrives sooner is saved later, not lost. |
| **Notification language** | Automatic | The language of every notification Companion writes. **Automatic** follows the Home Assistant language. You can pick English, Greek, German, Spanish, Italian or Polish. Texts you write yourself are sent as written. |
| **Card page in the sidebar** | Off | Shows the card-only page in the Home Assistant sidebar. The page always stays reachable by its address. |
| **Update rate of the car itself** | — | Not a Companion setting. It belongs to the Deepal Alternative integration (300 seconds by default, faster with its live connection). |

## 4. Vehicle settings

These live in a card profile under **Vehicle** and **Advanced**.

| Setting | Default | What it does |
| --- | --- | --- |
| **Vehicle type** | Automatic | **Automatic** reads the fuel sensors. **Plug-in hybrid** and **Electric** set it by hand. An electric car has no petrol figures, no fuel range and no refuelling action. A missing petrol reading shows a dash and does not change the type. |
| **Entity prefix** | `s05` | The start of your entity names, for example `sensor.s05_battery_level`. Change it if your entities use another prefix. |
| **Battery capacity** | Automatic | 18.4 kWh for a plug-in hybrid, 68.8 kWh for an electric car. Set a value in kWh to override it. It is used for the energy estimate of a charge. |
| **Fuel tank** | 51 L | The tank of a plug-in hybrid. It turns the fuel level (%) into litres for refuelling detection. |
| **Drive** | Two-wheel drive | Chooses whether the AWD front gear oil appears in the maintenance schedule. |
| **Sensors** | Suggested | The entity for each reading: battery, range, odometer, charger current, fuel and so on. Discovery fills them; you can replace any one. |

## 5. Charging settings

| Setting | Default | What it does |
| --- | --- | --- |
| **Charging target** | Off | Off, or 50–100 % (steps of 5 up to 95, then steps of 1). The card shows it. With the Charger limit on, the backend stops the charger at this level. 100 % means full and never stops early. It never changes the car's own limit. |
| **Charger limit** | Off | The backend watches the battery and stops the charge at the target. It needs the charger switch entity. **Resume** lets the car charge normally again. |
| **Charging on the card** | Hidden | The **Charging (when plugged in)** section. Turn it on in **Sections** to show the charging block while the car is plugged in. |
| **Energy tile** | Ring | The look of the battery tile: ring, gauge or liquid. |
| **Energy sheet** | On | Tapping the battery tile opens the Energy and Costs window. Off sends you to the raw sensor. |
| **Charging curve** | Shown | The curve while charging. **Highlight missing data** draws gaps between readings. A stop longer than 15 minutes starts a new charge. |
| **Charging reminder** | On | After a finished charge that added at least 3 %, Companion asks for the charging location. It looks at the 10 latest charges. |
| **Charging detected reminder** | — | The test button sends the reminder once, without a real charge. |

## 6. Refuelling (plug-in hybrid only)

| Setting | Default | What it does |
| --- | --- | --- |
| **Detection** | On | Companion detects a refuelling from the fuel volume and asks for its cost on the card. Off stops new detection; saved refuellings stay. |
| **Fuel source** | Volume sensor | **Volume** uses the litre sensor. **Level** uses the fuel level (%) × tank. Use level only when there is no litre sensor. |

## 7. Money settings

| Setting | Default | What it does |
| --- | --- | --- |
| **Charging profiles & tariffs** | — | A location with a price per kWh, a free flag, or a total paid. A session with a profile gets a backend price. |
| **Receipts** | — | Enter a total paid or a price per kWh for one charge. The total wins if you enter both. |
| **Currency** | Home Assistant currency | Prices use your Home Assistant currency. A refuelling in another currency is kept with its own currency and is never added to the total. |
| **Cost per kilometre** | Not a setting | The backend month total divided by the month's odometer distance. It is hidden when the total is unknown or has unpriced items. It is the only derived money figure. |
| **Free, not priced** | Not a setting | Free is a confirmed 0. Not priced is unknown and is never shown as 0. |

## 8. Periods and history

The Energy and Costs window has **Weekly**, **Monthly** and **Custom** for its history. **Custom** opens a calendar with a **From** and a **To** date, the number of days, and **Cancel** and **Apply**.

- Both days count. Future dates are refused. Apply stays off until the range is valid.
- The dates are Home Assistant calendar days, so clock changes, leap days and year ends are handled.
- A range can cover at most three years. The archive does not keep more, so no data is invented.
- No data is requested while you edit. One request follows **Apply**.
- The period is saved to your Home Assistant account, for each car.

## 9. Notifications and preconditioning

Both have their own guides: [Notifications](NOTIFICATIONS.md) and [Preconditioning](PRECONDITIONING.md). The settings sit in the Alert Center and in the card profile; the fixed delays that protect against false alarms are listed in the [Settings reference](SETTINGS.md#fixed-times).

## 10. Data, backup and recovery

- Charges, refuellings, deleted charges, notification history and per-user preferences are in `.storage/deepal_companion.sqlite`.
- Charging profiles and receipts are in your Home Assistant user data, so each user keeps their own.
- A charge you delete can be restored for 30 days.
- **Health** in the Control Center checks the sensors, the recorder, the database and the notification devices.
- A damaged configuration row is reported and does not block the page; the next save replaces it.

## 11. For developers

The card and the panel use one WebSocket command, `deepal_companion/request`, with `op`, `vehicle_id`, `view_id` and `data`. `date_range` turns two calendar days into one inclusive window for every consumer. The full operation list is in `graphify-out/operation-links.json`; the backend rules are in `docs/ai/BACKEND.md`.
