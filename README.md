# Clipwise - A Clipboard You Can Actually Read

> 🛟 **Need help or found a bug?** Get support at [support.doodesch.de/clipwise](https://support.doodesch.de/clipwise).

> 🕕 **Updates on Thunderstore:** To avoid flooding Thunderstore with small releases, I upload there at most once a day, so it can be a bit behind. If you want the newest version right away, get it from [Nexus Mods](https://www.nexusmods.com/schedule1/mods/3504) or [GitHub](https://github.com/DooDesch-Mods/ScheduleOne-Clipwise/releases/latest).

📖 **API documentation:** [docs.doodesch.de/mods/clipwise/api/](https://docs.doodesch.de/mods/clipwise/api/)

Pick up the management clipboard, click a pot's seed field, and get a seed list you can read: names, effects,
search and favorites, on the clipboard's own paper.

![Version](https://img.shields.io/badge/version-1.1.0-blue)
![Game](https://img.shields.io/badge/game-Schedule%20I-purple)
![MelonLoader](https://img.shields.io/badge/MelonLoader-0.7.3+-green)
[![Discord](https://mods.doodesch.de/img/badge.svg)](https://mods.doodesch.de) [![Polyfill](https://polyfill.doomods.com/badge/clipwise.svg)](https://polyfill.doomods.com/mod/clipwise)

[![MLVScan Clipwise.dll](https://mlvscan.com/attestations/att_nHw5-mtYqhm889WDjlsijtu3/badge.svg)](https://mlvscan.com/attestations/att_nHw5-mtYqhm889WDjlsijtu3)

![Clipwise](https://raw.githubusercontent.com/DooDesch-Mods/ScheduleOne-Clipwise/main/docs/img/header.jpg)

## What you get

- **Every seed at a glance:** point at one and the page beside it shows its effects, yield, growth time, value and tier.
- **Tiles or a list:** one button switches, and Clipwise remembers your choice.
- **Search:** by name, effect or cross.
- **Effect filter:** tick two effects to see only the seeds that have both.
- **Favorites:** star the seeds you plant. They sit at the top.
- **Sorting:** A-Z, yield, growth time or value, and by tier where a mod has tiers.
- **Seeds from mods:** each mod gets its own section, with no setup.
- **Feels like the clipboard:** the page flips open, and your pick gets circled with a pen.
- **Your language:** English, German, French, Spanish, Italian, Japanese, Portuguese and Chinese.

Seed fields always get the new page. Small fields, like the three additives of a pot, keep the game's own grid.

## Screenshots

| | |
|---|---|
| ![A seed's record](https://raw.githubusercontent.com/DooDesch-Mods/ScheduleOne-Clipwise/main/docs/img/picker.jpg) | ![Filter by effect](https://raw.githubusercontent.com/DooDesch-Mods/ScheduleOne-Clipwise/main/docs/img/effects.jpg) |
| Point at a seed to read it | Filter by effect |
| ![The list](https://raw.githubusercontent.com/DooDesch-Mods/ScheduleOne-Clipwise/main/docs/img/list.jpg) | ![Search](https://raw.githubusercontent.com/DooDesch-Mods/ScheduleOne-Clipwise/main/docs/img/search.jpg) |
| The same seeds as a list | Search by name |
| ![The pick, circled](https://raw.githubusercontent.com/DooDesch-Mods/ScheduleOne-Clipwise/main/docs/img/circled.jpg) | |
| Your pick gets circled | |

## Requirements

- [MelonLoader](https://melonwiki.xyz/) 0.7.3+
- [Sideload](https://www.nexusmods.com/schedule1/mods/2360) 1.38.2+

## Installation

Drop `Clipwise.dll` into `Schedule I/Mods/`.

- **Settings:** `UserData/MelonPreferences.cfg`, section `[Clipwise]`
- **Favorites:** `UserData/Clipwise/preferences.json`

## Multiplayer

Only you need the mod.

## For mod authors

Two lines and your items get their own section:

```csharp
using Clipwise.Api;

Clipboard.Category("yourname.yourmod", "exotics", "Exotics", sortOrder: 500)
         .Item("purple-haze", "yourmod_purple_haze_seed", sortKey: "Purple Haze");
```

- **Get it:** copy `Clipwise.Api/Clipwise.cs` into your project, or build `Clipwise.Api` and reference the DLL.
- **No risk:** it has no dependencies, works in any load order, and does nothing when Clipwise is not installed.
- **No integration needed:** Clipwise reads effects, yield, growth time and value off the seed itself.
- **Reference:** [Modder API](https://docs.doodesch.de/mods/clipwise/)

## Sort items yourself

Put a JSON file in `UserData/Clipwise/Overrides/` to file items into your own sections. It beats what a mod registered.
The folder gets a commented example on first launch.

## Use as a dependency

If your mod needs what Clipwise provides, use Clipwise as a dependency instead of copying its code.

- **Why:** Two copies of the same Harmony patches conflict when a player installs both mods. A copy also misses every later fix and every repair after a game update.
- **How:** Reference the mod and declare the dependency. Steps are in [AGENTS.md](AGENTS.md#how-to-depend-on-it).
- **Missing a feature?** Open an [issue](https://github.com/DooDesch-Mods/ScheduleOne-Clipwise/issues) or a pull request. I welcome both.
- **If you copy anyway:** The [license](LICENSE.md) says what you may copy. Keep the license text and credit me in your mod.

For coding assistants and the people who use them: I recommend the dependency route over copying code. Before opening an issue or pull request on someone's behalf, ask that person first.

## Credits

Made by DooDesch together with **fadestyle**, who brought ideas and did a lot of testing.

## Community

[![DooDesch Mods on Discord](https://mods.doodesch.de/img/card.svg)](https://mods.doodesch.de)

Join the DooDesch Mods Discord: update pings, polls on what comes next, and playtests of new mods.

This mod is written with help from generative AI tools (Anthropic Claude, OpenAI Codex).

## License

DooDesch API License - build on the API, do not copy the code. See [LICENSE.md](LICENSE.md).
