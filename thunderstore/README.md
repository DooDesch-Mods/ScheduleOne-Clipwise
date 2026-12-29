# Clipwise - A Clipboard You Can Actually Read

> 🛟 **Need help or found a bug?** Get support at [support.doodesch.de/clipwise](https://support.doodesch.de/clipwise).

> 🕕 **Updates on Thunderstore:** To avoid flooding Thunderstore with small releases, I upload there at most once a day, so it can be a bit behind. If you want the newest version right away, get it from [Nexus Mods](https://www.nexusmods.com/schedule1/mods/3504) or [GitHub](https://github.com/DooDesch-Mods/ScheduleOne-Clipwise/releases/latest).

📖 **API documentation:** [docs.doodesch.de/mods/clipwise/api/](https://docs.doodesch.de/mods/clipwise/api/)

> ⚠️ **A required mod is missing on Thunderstore?** Thunderstore sometimes takes one of my library mods off its listing, and then r2modman and Gale can't install it. Get it from Nexus Mods or GitHub instead and put the DLL into the `Mods` folder of your profile. Stuck? Ask in the [Discord](https://mods.doodesch.de).
>
> - **Sideload:** [Nexus Mods](https://www.nexusmods.com/schedule1/mods/2360) · [GitHub](https://github.com/DooDesch-Mods/ScheduleOne-Sideload/releases/latest)

![Version](https://img.shields.io/badge/version-1.1.0-blue)
[![Discord](https://mods.doodesch.de/img/badge.svg)](https://mods.doodesch.de) [![Polyfill](https://polyfill.doomods.com/badge/clipwise.svg)](https://polyfill.doomods.com/mod/clipwise)

[![MLVScan Clipwise.dll](https://mlvscan.com/attestations/att_nHw5-mtYqhm889WDjlsijtu3/badge.svg)](https://mlvscan.com/attestations/att_nHw5-mtYqhm889WDjlsijtu3)

Pick up the management clipboard, click a pot's seed field, and get a seed list you can read: names, effects,
search and favorites, on the clipboard's own paper.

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

![A seed's record](https://raw.githubusercontent.com/DooDesch-Mods/ScheduleOne-Clipwise/main/docs/img/picker.jpg)

![The same seeds as a list](https://raw.githubusercontent.com/DooDesch-Mods/ScheduleOne-Clipwise/main/docs/img/list.jpg)

![Filter by effect](https://raw.githubusercontent.com/DooDesch-Mods/ScheduleOne-Clipwise/main/docs/img/effects.jpg)

## Requirements

- **MelonLoader** 0.7.3+
- **Sideload** 1.38.2+

## Installation

Drop `Clipwise.dll` into `Schedule I/Mods/`.

- **Settings:** `UserData/MelonPreferences.cfg`, section `[Clipwise]`
- **Favorites:** `UserData/Clipwise/preferences.json`

## Multiplayer

Only you need the mod.

## For mod authors

Two lines and your items get their own section. Copy `Clipwise.Api/Clipwise.cs` from the GitHub repo into your project:
no dependencies, any load order, and it does nothing when Clipwise is not installed.

```csharp
using Clipwise.Api;

Clipboard.Category("yourname.yourmod", "exotics", "Exotics", sortOrder: 500)
         .Item("purple-haze", "yourmod_purple_haze_seed", sortKey: "Purple Haze");
```

## Credits

Made by DooDesch together with **fadestyle**, who brought ideas and did a lot of testing.

## Community

[![DooDesch Mods on Discord](https://mods.doodesch.de/img/card.svg)](https://mods.doodesch.de)

Join the DooDesch Mods Discord: update pings, polls on what comes next, and playtests of new mods.

This mod is written with help from generative AI tools (Anthropic Claude, OpenAI Codex).

If you have fun with it, a like on the [Thunderstore page](https://thunderstore.io/c/schedule-i/p/DooDesch/Clipwise/) really helps other people find it (thumbs up next to Download, you need to be logged in) - ty either way, and lemme know if anything breaks or you've got ideas
