# Poké-Click 🔴⚪

A fan-made **Pokémon clicker battle game** in the style of a Nintendo 3DS dual-screen, using the colorful
Gen-5 (Pokémon Black/White) animated pixel-art sprites. No build step, no dependencies — open
`index.html` in a browser (or serve the folder) and play.

![Poké-Click gameplay](screenshot.png)

## How to play

- **Top screen** is the battle. **Bottom screen** is your touch UI with six tabs.
- **⚔ FIGHT** — Tap each Pokémon's **ATTACK** button when its cooldown wheel clears
  (every Pokémon has a *different cooldown*). Tap enemies on the top screen for bonus tap damage
  and to pick your target. Attacks charge the **★ ULTIMATE** bar — unleash it when it glows!
  Every Pokémon also has a unique **passive** (press ℹ on its card).
- **Win a battle → choose ONE of the defeated Pokémon to catch.** Pick a ball, watch it shake…
  rarer Pokémon need better balls (and might flee!).
- **🎒 TEAM** — Manage a party of 3 from your Box, equip **held items**, level up with candy,
  release for candy. Pokémon **evolve** at their classic levels.
- **🏋️ TRAIN** — Three mini-games (timing bar, tap frenzy, reaction test) convert Training Energy
  into permanent HP / ATK / SPEED points.
- **🛒 SHOP** — Poké/Great/Ultra Balls, 8 tiers of trainer **gear** (tap damage, cooldowns,
  auto-clicker…), 12 **held items** (Choice Band, Leftovers, Focus Sash…), and eggs.
- **👑 BOSSES** — Every 5th stage is a boss; every 25th is a **Legendary** (Zekrom / Reshiram).
  Bosses drop candy and eggs.
- **🥚 EGGS** — Eggs hatch on a real timer — or **click them to warm them up faster**.
  The **daycare** breeds two Pokémon into an egg with inherited IVs and boosted shiny odds ✦.
- **📘 DEX** — Track everything you've seen and caught.

Keyboard: `1/2/3` attack, `Q/W/E` ultimates.

Progress autosaves to your browser (localStorage). Eggs keep incubating while you're away.

## Run it

```bash
# any static server works, e.g.
python3 -m http.server 8000
# then open http://localhost:8000
```

Opening `index.html` directly from disk works too.

> Sprites are streamed from [PokeAPI's sprite CDN](https://github.com/PokeAPI/sprites) (Gen-5 animated
> set); if offline, colored placeholder icons are shown instead. Pokémon © Nintendo / Game Freak —
> this is a non-commercial fan project.
