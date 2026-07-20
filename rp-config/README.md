# RP server config

Custom server configuration for our Skyrim RP server. These files are the
source of truth — the build directory (`build/dist/server/`) is git-ignored and
gets wiped on a clean rebuild, so after building copy these over:

```sh
cp rp-config/gamemode.js        build/dist/server/gamemode.js
cp rp-config/server-settings.json build/dist/server/server-settings.json
```

Then launch the server (`build/dist/server/launch_server.bat`).

## gamemode.js

Server-side game logic (global `mp` API). Hot-reloads on save while the server
runs. Currently:

- `deathCount` persistent property (saved to the DB automatically).
- `onDeath` — increments the death counter and logs it.
- `onRespawn` — logs respawns.
- A `[STARTPOINT]` capture loop that logs the connected player's live
  `pos` / `angleZ` / worldspace each second — used to find spawn coordinates by
  walking to a spot and reading the log. Handy for authoring new start points;
  remove it once the spawn work is done to keep the console clean.

Gamemode events are registered by direct assignment: `mp.onDeath = fn`
(NOT `mp.on("onDeath", fn)`).

## server-settings.json

`startPoints` defines where new characters spawn (existing characters load at
their saved position). Current spawn is **Riverwood**:
`{ "pos": [21941, -44792, -90], "worldOrCell": "0x3c", "angleZ": 0 }`
(0x3c = Tamriel; ground there is Z ≈ -119, so -90 leaves a small settle margin).

Not hot-reloaded — restart the server node process after changing it, and it
only affects NEW characters (delete `build/dist/server/world/changeForms/*.json`
to force fresh spawns).
