# Car Games: Android app + iPhone web app

An Android app that wraps four browser car games in a full-screen WebView. The same files are also deployed to GitHub Pages as a home-screen web app for iPhone. They were built in a Claude chat and moved here to keep working on the APK.

## Layout

```
app/src/main/java/com/nuwan/cargames/MainActivity.java   WebView host (fullscreen, portrait, keep-screen-on, back = go back to menu)
app/src/main/assets/index.html      launcher menu with 4 game cards
app/src/main/assets/parkit.html     Park It: parking puzzle (2D canvas)
app/src/main/assets/obstacle.html   Obstacle Run: 6 obstacle maps (2D canvas)
app/src/main/assets/racer.html      Globe Racer: top-down lap racer, 7 country tracks incl. Colombo 7
app/src/main/assets/cockpit.html    Phantom: first-person 3D version of Globe Racer (three.js r128)
app/src/main/assets/three.min.js    three.js r128, loaded locally so the app works offline
.github/workflows/build-apk.yml     GitHub Actions: builds the APK, uploads it as an artifact, and on main publishes it as a GitHub Release
.github/workflows/deploy-web.yml    GitHub Actions: deploys the assets folder to GitHub Pages on main (web / iPhone version)
app/src/main/assets/pwa.js          web-only extras (skipped on file://): registers sw.js, adds an "All games" button to each game's #menu card
app/src/main/assets/sw.js           service worker for offline play; __BUILD__ is replaced with the commit id at deploy
app/src/main/assets/manifest.webmanifest, icon-*.png, apple-touch-icon.png   home-screen app metadata and icons
app/src/main/assets/sheet.js        `window.SHEET`: talks to the online Google Sheet (Apps Script web app, tools/player-log.gs; URL in sheet.js, tests override it with localStorage `cargames-sheet`). `call(op)` POSTs JSON as text/plain and reads the JSON answer, `race(row)` queues a finished race in `cargames-races` until the sheet confirms it, `board()` reads the leaderboards (cached in `cargames-board`). Loaded by index.html, racer.html, cockpit.html
app/src/main/assets/players.js      menu (index.html): asks the name and a secret player code (`cargames-name`, `cargames-code`; 4-12 letters/numbers, 4 random digits suggested; the sheet refuses taken codes; "I already have a code" restores name and points on another phone), records each game started (`cargames-plays`, unsent in `cargames-pending`), Leaderboard screen (Points / Sessions / Fastest) and Player screen (name, show code, switch player, play history)
app/src/main/assets/mp.js           online multiplayer for racer.html + cockpit.html (host/join with a 4-letter code)
app/src/main/assets/peerjs.min.js   PeerJS 1.5.5 (WebRTC), bundled so the app needs no CDN
app/src/main/assets/GLTFLoader.js   three.js r128 GLTFLoader, for the optional models in models/
app/src/main/assets/models/        CC0 Kenney .glb models + models.json manifest + README.txt. Car/Nature kit files at the top level;
                                    racing/ holiday/ pirate/ factory/ forest/ people/ each hold one kit (each kit has its own Textures/colormap.png, so keep them apart)
app/src/main/assets/fonts/         Russo One + Rubik woff2 (SIL OFL), used by cockpit.html
```

Each game is one self-contained HTML file (inline CSS + JS, no build step). Edit the HTML directly.
Every game file starts with a small injected `<script>` that suspends Web Audio when the page is hidden (WebView onPause).

## Build

- Needs JDK 17 and the Android SDK (compileSdk 34, minSdk 24, AGP 8.5.2, Gradle 8.7).
- Build with the checked-in Gradle wrapper: `./gradlew assembleDebug`.
- Output: `app/build/outputs/apk/debug/app-debug.apk`.
- Signing: CI decodes the `CG_KEYSTORE_B64` secret (alias `cargames`, password secret `CG_KEY_PASS`) and passes it as `CG_KEYSTORE`, so every APK has the same key and installs over the last one. Without the secret each runner makes its own debug key and phones refuse the update ("App not installed"), leaving the old version running. `versionCode` is the CI run number (`BUILD_NUMBER`).
- Package id: `com.nuwan.cargames`, app name "Car Games".

## Web / iPhone version

- URL: https://nuwankirillawala.github.io/CarGames/ (GitHub Pages, source: GitHub Actions).
- Every page's head links the manifest and loads `pwa.js`. Add those tags to any new game page, and add new files to `FILES` in `sw.js`.
- iPhone has no back button, so each game relies on the "All games" button that `pwa.js` adds to `#menu .card`.

## Multiplayer (mp.js)

- Globe Racer and Phantom players can race each other, on Android (file://) and the web version alike. Up to 4 players, 3 laps, no AI.
- Connection: PeerJS over WebRTC. The free public PeerJS server (0.peerjs.com) only introduces the phones; race data goes phone to phone. Peer ids are `cargames-race-<CODE>` for hosts.
- ICE servers: Google STUN, the user's own Metered TURN relay (free 20 GB/month plan, account "titan-phantom"; free plan only serves `standard.relay.metered.ca`, ports 80/443 UDP/TCP/TLS; credentials in `peerOpts()`; manage them at dashboard.metered.ca), then PeerJS's free TURN relays as a backup (eu-0/us-0.turn.peerjs.com, user peerjs/peerjsp). Keep the TURN entry: without it phones on mobile data or different networks can't connect (this was the "Could not connect" bug in Dec 2026).
- Once players are linked, losing the PeerJS server (app switched, network blip) is not fatal: errors in `SIGNAL_ERR` only trigger `peer.reconnect()`. Lobby drop timeout is 60 s (`LOBBY_DROP_MS`), in-race 15 s; coming back to the page (`visibilitychange`) resets everyone's timers. Join gives up after 25 s (`JOIN_MS`) and says whether the server, the code or the phone-to-phone link failed.
- Star network: clients send their car state to the host about 15 times a second; the host relays everyone's state to everyone. Protocol messages: `hi`, `p` (2 s ping with name/cfg/status), `lobby`, `go`, `s`, `no`, `bye`. Bump `PROTO` in mp.js when it changes.
- The racers' code lives inside a `{ }` block, so its variables are not global. Each racer ends its block with `window.GAME = {...}` (getters/setters for me, ais, T, state, time, car, LAPS, plus TRACKS, BODY, at, placeAI, start, show, toast, openMenu). mp.js only talks to the game through GAME.
- Hooks in each racer: `update()` calls `MP.drive(ai,dt)` for cars with `ai.net` instead of the AI driver; the AI-vs-AI push loop skips net cars; `load()` ends with `MP.loaded()` (puts players on the grid); `show()` starts with `MP.hide()`; `openMenu()` starts with `if(MP.menu())return` (goes to the lobby during a session); `finish()` does not save best places in multiplayer.
- Only tracks both games have (the first 7) can be picked when a Globe Racer player is in the lobby. Vehicles one game lacks show as `sports` in the other.
- Testing without the public server: run a local PeerJS server (npm `peer`, ExpressPeerServer on 127.0.0.1:9000, path `/`) and set `localStorage['cargames-mpserver']='{"host":"127.0.0.1","port":9000,"path":"/","secure":false}'` in each test page.

## Online sheet and leaderboards (tools/player-log.gs)

- One Apps Script web app on the user's Google Sheet. Tabs: Plays, Players (Code, Name, Joined, Last seen, Points, Online races, Wins, Best place), Races (one row per finished race, with the points split). Codes are kept as plain text so leading zeros stay.
- POST ops: `plays`, `reg` (new code, `taken` if used), `restore`, `rename`, `race` (rows deduped by `id`); GET `?op=board` returns top players, best times per game+track+laps (top 5 per player), and the last 8 online sessions with their tables.
- Points only for online races (multiplayer, no AI): place 10/6/4/2, +1 per lap, +5 beating your own best time, +10 new track record (same game, track and lap count; solo times count for the Fastest board and for records).
- Multiplayer session table (mp.js): the host keeps `sess` (one per hosted lobby) and `fin` (finishing times of the current race, from each player's own race clock: host `myDone`, clients' state field 7). The race closes when every player still in the lobby has finished, or 60 s after the first finisher (`FIN_WAIT_MS`); the host sends `res` (places, times, session points = place + 3 laps) and the table, also inside `lobby`. Every phone then sends its own row to the sheet with its code (`SHEET.race`); the sheet adds the PB and record bonuses (toast when they come back).
- Updating the script: paste the new file, then Deploy > Manage deployments > Edit > New version (keeps the /exec URL). Local test: run the .gs under node with a fake SpreadsheetApp (see the session's gasmock.js approach) and point `cargames-sheet` at it.

## Phantom (cockpit.html): where things are

- `TRACKS`: 17 tracks: France, Amazon, USA, India, China, Sri Lanka, Colombo 7, Space City, Cyberpunk, Ice Mountains, Grand Prix (long formula circuit; `f1AI`: rivals drive F1 cars when the player does), Christmas, Pirate Cove, Factory City, Dracula's Castle, Road to Oz, Ancient Egypt (Amazon, Dracula's Castle, Road to Oz and Ancient Egypt are described below). Append new tracks at the end: best times and multiplayer use the index, and Globe Racer only has the first 7. Per-track flags: `lanes:4` (4-lane road, 200 wide instead of 120: `ROADW` is a `let` set per track by `RWOF(D)` while TRK is generated and in `load()`; used on China and Grand Prix; Globe Racer's China is still 2 lanes), `night`, `space`, `cyber`, `snow`, `ice` (low grip), `lowg` (low gravity jumps), `eiffel`, `over:[{style}]` (overpass), `tunnel:{len,style}`, `canyon` (high bridge). Over styles: usa, china, factory (pipe bridge). Tunnel styles: cyber, ice, factory (drive-through hall), cave (treasure cave); `tunnel.lo/hi` limit where on the lap it goes. `deck:{len,lo,hi}` is a wooden deck over water (a bridge run with planks, the ground dug out beside it, rails you hit). `grove:{len,lo,hi,kinds,bush}` lines the road with dense trees. `santa` flies a sleigh over the map; `patches` paints colour blotches on the ground.
- Track scenery options: `props` (random, `[kind,count,rMin,rMax]`), `side` (rows facing the road: `[kind,count,r,gap,from,to,faceDeg,side]`), `deco` (fixed `{k,x,y,r,rot}` set pieces, e.g. ships in the sea), `noFans` (no spectators at the start line). `spots:[{k,at,w,d,...}]` places a block of scenery beside the road near lap fraction `at` (`spotFill`): `plaza` (church, tree, stalls, crowd, kids who run round a snowman, label), `farm` (fence, barn, sheep or `crop`, tractor), `rink` (skating kids), `yard` (parked trucks, containers), `camp` (tents, campfire). Peds may have `sc` (size, kids .6) and `orb` (run in a circle). Appending to an existing track's `props` keeps the earlier props in place (same random sequence).
- World size: every map lives in a square from -300 to `WEND` (2300). `ws:k` on a track makes the world k times bigger for long laps (`WS`, `WEND`, set by `WSET(d)` next to `ROADW`); the ground bake, hill shading, terrain mesh (coarser grid when bigger), random props and the car clamp all follow it. Normal maps are byte-for-byte unchanged (same random sequence).
- More track options: `mounts:[{x,y,r,h}]` (round hills or hollows added to the rolling ground), `canyon:{lo,hi,L2,dep,w,style:'stone'}` (where the gorge goes, its size, a stone bridge with piers, lanterns, river and mist), `lampsIn:[[lo,hi]]` (night street lamps only in those lap ranges).
- Dracula's Castle (`drac:1`, `ws:1.9`, 2.62 km): village start, mountain pass, stone gorge bridge, crypt under the castle (`tunnel` style `crypt`: `cryptCastle()` builds the crypt, the castle on top, gatehouses with portcullis and the Count crawling down the wall; it stores `feat.castleC`), cliff road, graveyard (spot `gyard`, with `abbey:1` for ruins) and the run home. New prop kinds: dtree, grave, gcross, tomb, torch, ruin (all in `SOLID`).
  - Hazards that hit: `graves:{n,lo,hi}` open graves on the road (`feat.graves`, alternate sides, big slowdown); `wolves:[{lo,hi,n}]` wait at the roadside and dash across when you come (`DR.wolves`, knocked away when hit, also by rivals); `coach:{lo,hi}` the horse coach climbs the pass in one lane and loops (`DR.coach`, three hit circles). Rivals steer round the coach and graves.
  - Effects: storm (`DR.fl`: lightning flash and bolt drawn in `hud()`, hemi light flicker, thunder), howls, hooves near the coach, bats round the towers and in the crypt, ghosts and mist in the graveyards, stars and a red moon (meshes in the sky group: sprites do not show there).
  - Code: `drInit` (in `load`), `drTick` (in `update`), `drBuild`/`drDraw` in W3. All of it is local to each phone (not synced in multiplayer). `GAME.DR` for tests.
- Settings, Rival cars (`RIV`, localStorage `cockpit-rivals`): `mixed` (the difficulty's `bodies`), `mine` (all rivals drive your body), `type` (one random body for all), `random` (each random). Applied in `load()` after the per-track AI rules.
- Nitro (`NOS`, toggle `NOSON` / localStorage `cockpit-nitro`, default on): the gauge `NOS.ch` fills over 40 s of driving and +0.5 per blue can (4 per lap, placed in `nosInit` at load, respawn after 20 s). Full: the NITRO button (`#nosB`, keys N or Shift) sets the speed to `min(1.4 x vmax, v + 0.45 x vmax)` and holds it (in `update`, before `me.v=v`) until you brake, leave the road, sink, change gear or anything takes more than 12 off the speed (hits, potholes, rivals). Then `NOS.cool` waits 5 s before the gauge fills again. W3: `nosBuild`/`nosDraw` (cans), blue flame and smoke in `fxTick`, wider FOV; `hud()` draws the blue glow and streaks. Local only, rivals have no nitro. `GAME.NOS`, `GAME.nosFire()` for tests.
- Road to Oz (`oz:1`, `ws:2`, 2.62 km, by day; from Baum's book, not the film: no ruby slippers, no green witch): yellow brick road (`brick:1` draws bricks in the road texture), Munchkin village (spot `munch`: blue domed houses, kids dancing round a maypole), Dorothy's house (farm with `barn:'farmh'`), the cornfield and Scarecrow (farm with `crop:'corn'`, `scare:1`), Kalidah forest and the log bridge over the chasm (canyon style `log`: `logBridge()`), the river (`xriver` points: drawn river, plank bridge where it crosses, deep water off the bridge) and `lake`, the poppy field (`poppies:{lo,hi}`: red ground, poppy props, sleepy red haze), the Emerald City (tunnel style `emerald`: `emeraldCity()` builds walls, gates, towers and the palace; stores `feat.ecity`; green-spectacles tint inside), Winkie Country with the Hammer-Heads and the Wicked Witch's castle (`lms` sub `wcastle` on a hill), the fighting trees, the Dainty China Country (spot `china`) and Quadling Country with Glinda's castle (`lms` sub `gcastle`). `regions:[{x,y,r,c}]` tint the grass per country (blue, purple, yellow, red, green). New prop kinds: corn, scarecrow, mhouse, farmh, chouse, mpole, poppy.
  - Hazards that hit: Kalidahs (the `wolves` code with a different mesh and roar), `arms:[{k:'hh'|'tree',lo,hi,n}]`: Hammer-Heads shoot their necks across the road every 3.4 s and fighting trees swing a branch across every 3.8 s (`drArms`, segment against the car's capsule, big slowdown and a sideways shove; rivals are slowed too). Arms alternate sides, so the other half of the road is clear.
  - Effects (visual only): winged monkeys round the Witch's castle, crows over the cornfield (caw), the cyclone wandering inside the last bends, the Wizard's balloon over the city, a rainbow (meshes in the sky group), the green tint (`DR.gt`) and the poppy haze (`DR.pz`) drawn in `hud()`.
  - Code: same `DR` module (`drInit` runs for `drac` or `oz`; storm and howls are Dracula only), `ozBuild` and the oz part of `drDraw`.
- Amazon (`amz:1`, `ws:2`, 2.50 km, by day, track index 1 so best times and multiplayer still line up): red-dirt road. River port start (spot `port`: stilt houses, stalls, a jetty out to the river, canoes), canopy jungle with swinging monkeys and macaws, explorer camp, capybara meadow, the river ford (`ford:{at}`: `feat.ford` s-range where the river crosses the road, no bridge; water strip `fordBuild`, speed capped at 95, rivals slow to 88, caimans on the banks), mudslide hill (`mud:{lo,hi,n}` patches `feat.mud`: drag and 0.55 grip via `amzGrip()`; `logs:{lo,hi,n}` roll across every 7 s with a rumble 0.7 s before), rope bridge over the gorge (canyon style `rope`: `ropeBridge()`, river at the bottom), jaguars (the `wolves` code, `jagMesh`), the lost-city ruin gate (`over` style `ruin`: `ruinGate()`; `over` now takes `hi`), stone heads, temple landmark (`lm` sub `temple`), the road behind the waterfall (tunnel style `falls`: `fallsTunnel()`, cliff, overhang, water curtain, pool, rainbow; stores `feat.falls`), riverside village (spot `tribe`: round communal house `malo`, huts `rhut`, fire pit, hammocks, canoes, drying rack, garden), boats and jumping fish on the river.
  - `xriver` with `nobr:1` makes no plank bridges (Amazon crosses at the ford and the gorge instead).
  - Hazards: anacondas `snakes:{lo,hi,n}` lie across the road and slide over it; driving over one hops the car (`me.air`). Capybara herd `capy:{lo,hi,n}` (wolves with `k:'capy'`: slow, keep crossing, gentle hit).
  - Rain showers (`DR.rain`): dry 40-70 s, rain 15-20 s; streaks and grey veil in `hud()`, closer fog and dimmer light in `amzDraw`, less grip, rain hiss. Drops on the screen (`DR.wet`) in the ford, behind the waterfall and in rain.
  - Code: `amzInit`/`amzTick` (sim, from `drInit`/`drTick`), `amzBuild`/`amzDraw` (W3; `AMZ.mats` scroll the water textures), sounds growl, hiss, rain, falls, rumble, macaw, howler.
- Ancient Egypt (`egy:1`, `dirt:1`, `ws:2`, 2.83 km, golden afternoon, track index 16): uses the Amazon code paths (`amzInit`/`amzTick`, `amzDraw` calls `egyDraw`; W3 `egyBuild`). The Nile (`xriver`, `nobr:1`) runs east and south with feluccas. Harbour start (spot `harbour`, royal barge), the Pharaoh festival (spot `fest`: seated Pharaoh under a canopy (prop `canopy`), poles, drums, a procession `drM.proc` walking along the road), farm fields with shadufs, sphinx avenue, temple drive-through (`etemple:{len,lo,hi}`: `egyTemple()`, pylons, colossi, papyrus-column hall, light shafts), pyramid building site (spot `site`: unfinished pyramid `upyr`, sledges, blocks), three pyramids and the Great Sphinx (`lm` kinds `pyramid`, `gsphinx`), dunes, cliffs with tomb doors, oasis (spot `oasis`).
  - The underworld: tunnel style `duat` (`duatTunnel()`, sets `feat.duat`): gate with jackal statues, painted corridors, then the hall of judgement with the scale (`AMZ.scale` tilts), Anubis, Thoth, Ammit, Osiris on his throne, and 46 ghosts of the dead standing on the road (`drM.dead`, they rise and fade as you drive through). `DR.uw` blends fog/light to dark inside; whispers.
  - Hazards: runaway stone blocks (`logs`, `blockMesh`), sand drifts (`mud`), camel caravan and crocodiles (`herds:[{k,lo,hi,n}]`, generic herd crossings; camel v*.5, croc .72), cobras (`wolves` with `k:'cobra'`), chariot (`coach` with `v` speed, `chariotMesh`), fallen columns (`cols:{lo,hi,n}`: `colp` props on the road, `feat.cols`, AI steers round them). Sandstorms come and go (`DR.rain` reused: sand veil and streaks in `hud()`, sand fog in `amzDraw`, wind sound).
  - Sounds: wind, whisper, drum, falcon, groan. `figure()` builds gods/people (heads jackal, ibis, osiris; `mummy`).
- No rocks on the road (`rocks:N` was removed in Dec 2026: the boulder models looked solid but the car rolled through them); use `holes` for road hazards.
- `SOLID`: which prop kinds the car hits (radius factor). Every new prop kind needs an entry or the car drives through it (this was the bug on the last 3 maps in Dec 2026). `GEN`: stand-in shapes for model-only kinds; the model is scaled to the stand-in's height.
- `scenery(D,T,seed)`: generates props, crossings, signs, the parking lot, and the structures (`feat.struct`, `feat.zones`, `feat.cD` canyon depth).
- `BODY`, `PROF`, `GEO`: vehicle stats, engine-sound profiles and box-car geometry. Vehicles: sports, sedan, suv, pickup, tuk, moto, bug, super, f1, truck.
- `V3`: three.js car builder plus the 3D car view on the pause and win screens. Custom builders: `buildMoto` and `buildSpecial` (bug, super, f1, truck).
- `W3`: the first-person world.
  - Ground is baked from the 2D renderer (`flatLayer`) into one texture draped over the terrain.
  - On top of it: the sharp road ribbon and decals (`roads`), instanced scenery (`propsTo`) and structures (`structs`).
  - Also in W3: tyre smoke and skid marks (`fxTick`), the rear-view mirror (scissor render) and bloom post-processing (`QS` quality presets).
- UI (`cockpit`, `hud`, `pedalTick`, `CTRL`, `ARW`, `STEER`, `GQ`): cockpit overlay, HUD, pedals (GO/BACK auto gearbox), arrow-button mode, steering sensitivity, graphics quality.
- localStorage keys: `globeracer-car`, `globecockpit-best`, `cockpit-laps`, `cockpit-steer`, `cockpit-ctrl`, `cockpit-gfx`, `cockpit-cam` (in car / chase).
- Gearbox: `GB(body)` gives each body its gear table (`NG`: moto and tuk 4 gears, f1 6, the rest 5, all with reverse); `GT` = top speed of each gear as a share of vmax, `GM` = pull. The update loop, the finish auto-drive and the rival sound all use it.
- Engine sound: `SND.drive` gets `g` (gear) and `n` (gear count); `Voice.run` gives each state its own sound: idle (lumpy, `lope` gain LFO, darker), each gear (gearbox whine `gw` with a different pitch ratio per gear, loud and bright in low gears; exhaust rumble `sub` grows in the tall gears) and reverse (high whine plus the beeper). Shift sounds differ for up (clunk, lower each gear) and down (throttle blip).
- In-car view: `ckBuild` (cached overlay: bonnet with creases and reflections, wipers, dashboard with gauge hood, centre screen and vents; no roof or A-pillars, only a soft tint at the top), `dials()` (live rev and speed dials in the gauge hood), `bars()` (bike: bars, instruments, mirror stalks). `mirrorSet(W,H)` lists the mirrors: rear-view (cars except f1 and moto) plus live left and right side mirrors (the bike's move with the bars); `W3.render` draws the rear-view as a scissor render; the side mirrors render into render targets (`mRT`) that refresh in turns (every other frame, every fourth on Low) and are copied to the screen each frame (`mQ`); `mirrorFrame` paints the housing around the glass.
- Camera: `CAM` 'in' or 'chase' (button in the top bar, also in Settings). Chase draws your own car (`carMesh`) and skips the cockpit overlay and mirror.
- Main menu: track grid opens the track card (`trackCard`: map line `drawTrackMap`, difficulty `trackRating`, stats, Play/Exit). Garage has a second colour (`paint2`) for model cars with two main colours (`findPaint` returns both).

## Phantom graphics (Dec 2026 upgrade)

- Rollback point before the upgrade: branch `backup/before-graphics-upgrade`.
- `QS` presets: `pr` pixel-ratio cap, `bloom`, `aniso`, `fx` particle scale, `sh` shadow map size (0 = off), `scast` scenery casts shadows, `std` PBR materials on scenery. Low = no shadows/bloom, unlit ground, no clouds.
- `GMODE` = player's choice (auto/low/medium/high, localStorage `cockpit-gfx`); `GQ` = level in use. Auto: `detectGQ()` from GPU string, deviceMemory, cores; W3.render steps the level down after ~5 s under 40 fps at minimum resolution and remembers it in `cockpit-gfx-auto`.
- `MODELS` (before W3): loads models/models.json and the .glb files listed there. Cars are turned to face +x (from wheel node names, or `forward` in the manifest), scaled to BODY length, sat on y=0, and the most-used body colour is repainted per rival. Props are baked to 1 unit tall and instanced; `CAP()` in propsTo captures the primitive shapes a prop would have made, keeps its height, and places the model instead. Rivals, scenery and the player's car views use models.
- Lighting: daytime ground/roads are MeshLambert (colour `GN` normalises hemi+sun to the old unlit brightness) and receive shadows; the shadow box (840 units) follows the player, `shadowMap.autoUpdate=false` with one update per frame (Medium: every other frame) so the mirror render doesn't redraw shadows.
- Effects (visual only): `W3.crash()` sparks/leaves/smoke from `crashFx` and car bumps, `hitFlash()` red edge flash, rival exhaust puffs, night head/tail light sprites (`carGlow`).
- People: `models.json` `people` lists Blocky Characters; pedestrians at crossings are animated clones (idle, sprint when fleeing) in `W3` (`pedM`), and `fan1..4` are static spectators.
- Player car: garage, pause and win screens show `MODELS.car(car)` in `V3` (`pick()`), painted in the player's colour; every body now has a model: tuk, moto and bug use the user's own models (classic-bug.glb, three-wheeler-driver.glb, motorbike-driver.glb at the top of models/), made in the Car Kit format: same Textures/colormap.png, paint only on the palette's paint row, a `driver` node that is never painted. A car entry can be `{file, paint2:false}` to hide the garage's second colour (these three have one paint colour). Untextured models are painted by colour group: every material sharing the main body colour changes together. Model parts are shared, so `V3.dispose` skips nodes marked `userData.mdl`.
- Debug: `GAME.gfx`, `GAME.SC` ("auto/medium"), `GAME.MODELS.status`.

## Testing

Headless Chromium (Playwright) with SwiftShader WebGL works:
`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`.
To drive the game from a test, expose internals by appending a hook after the last line of the main script (`load(0);...requestAnimationFrame(frame);`), e.g. `window.__d={get me(){return me},start,pd,upd:dt=>{pedalTick();update(dt)}}`.

## Ideas not done yet

- Multiplayer: name tags over cars; an own PeerJS signalling server (the free 0.peerjs.com has no uptime guarantee).

- Real-time shadows; night races with headlights; rain.
- New tracks, vehicles and structures in the top-down Globe Racer (they exist only in Phantom).
- A Play Store build (AAB).
