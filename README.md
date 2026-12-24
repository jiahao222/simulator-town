# Fjordkin · 霜湾游群

A small clan starts with eight people. Can it survive a dry season, pass down a discovery and build a home together? Fjordkin is a civilization sandbox for Windows and VR. You can watch a settlement grow, deliver an oracle or change the conditions its people face.

居民可以采集、制作、协作、传授经验、建立家庭，也会拒绝提议。模拟引擎记录物品、关系、行动与年度事件。模型可以提出目标、图纸和对话，行动由引擎按居民的能力与当前世界状态结算。

## Run the simulation tests

Use Node.js 22.12+ and Python 3.11+ (available as `python`). Run these commands from the repository root.

```sh
npm --prefix work ci
npm --prefix work run build
npm --prefix work test
```

The build generates `UE5/Fjordkin/Bridge/world.mjs` and `Unity/Fjordkin/Assets/Resources/World.bytes`. Repeat it after changing the shared simulation. The tests run offline after installation.

## Play or build

* **Unity** — Open `Unity/Fjordkin` with Unity 6000.3.29f1 after generating the files above. Allow the package manager to fetch the pinned PICO SDK with Git. Open `Assets/Fjordkin.unity` and press Play. Use the editor build methods in [FjordBuild.cs](Unity/Fjordkin/Assets/Editor/FjordBuild.cs) for standalone Windows (`FjordBuild.FlatPC`), PC VR (`FjordBuild.Desktop`) or Android ARM64 (`FjordBuild.Android`, requires Android Build Support).
* **UE5** — See [the PC VR notes](UE5/Fjordkin/README.md). Imported content is regenerated from SourceArt. This is a separate client.
* **Desktop controls** — WASD to pan, mouse wheel to zoom, Q/E to turn, F to return home, Space to pause, Tab to change speed and F2 for model settings.

## Model integration

Offline play requires no model credentials. Configure compatible endpoints locally using the [bridge API guide](UE5/Fjordkin/Bridge/API.md). Generation and decision models have separate settings. External requests may incur charges. Never commit keys, private addresses, game saves or API logs.

## Source distribution

This snapshot contains the simulation, both clients, runtime art and animation exports, and build tools. It excludes personal configurations, saved worlds, generated player builds, raw authoring files, old web demos and capture footage. Some historical production scripts reference those private inputs. The demo film's English overlays and narration were added in post-production.

See the [QuickJS](Unity/Fjordkin/QuickJS-LICENSE.txt), [Three.js](Unity/Fjordkin/THREE-LICENSE.txt) and [font](Unity/Fjordkin/NotoSerifSC-OFL.txt) notices. Engine and SDK licenses apply separately. No additional redistribution license is granted for original game content.
