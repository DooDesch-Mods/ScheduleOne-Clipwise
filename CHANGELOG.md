# Changelog

All notable changes to Clipwise are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-12-22

### Added

- Switch between tiles with names and a list with prices. Clipwise remembers your choice.

### Changed

- The seed page matches the rest of the clipboard: same handwriting, bigger pictures, larger text.
- Open the page and it shows every value of the seed your pot is set to.
- Favorites come first and no longer show up twice.

## [1.0.0] - 2026-12-22

First release.

### For players

- The clipboard's seed field opens a page with every seed, instead of a grid of look-alike icons.
- Point at a seed to see its effects, yield, growth time, value and tier.
- Search by name, effect or cross.
- Filter by effect. Two effects show only the seeds that have both.
- Star your favorites. They sit at the top.
- Sort by A-Z, yield, growth time or value.
- Seeds from other mods show up on their own, in their own section.
- The page flips open with the game's own sounds, and your pick gets circled.
- In English, German, French, Spanish, Italian, Japanese, Portuguese and Chinese.

### For mod authors

- `Clipwise.Api` is one file without dependencies. It gives your items their own section, tags, sorting and extra facts.
- It works in any load order and does nothing when Clipwise is not installed.
- Players can sort items themselves with JSON files in `UserData/Clipwise/Overrides/`.
