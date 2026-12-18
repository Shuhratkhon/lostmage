# Game design (draft, 2026-12-18)

A portfolio game in the browser. The webcam drives a 3D human mage in a big, bright,
painterly open world (Zelda-like *style*, all original content). The player sits at the
desk: the body moves the avatar, the hands cast spells, the voice gives commands.
No server; progress auto-saves in the browser. Desktop only.

## Story
You are a **lost wizard student**. An **old wizard** guides you: he appears from the wind on
the left of the screen, says a line that fits the moment (kill, friendly creature, boss win,
death), then disappears.

Start: the player picks Male or Female mage. Then calibration. Old wizard: *"Stand straight, apprentice. Magic despises a slouch."*
The player sits straight for 3 s. Then he asks the player to choose a spell type; the player
says its name into the microphone. **Fire** is the only type at first. Types can be changed later; all are always open.

## World
One connected world, always day, three districts:
| District | Boss | Arena |
|---|---|---|
| Mountains | 1. Centaur (dashes) | Circle on a mountain top |
| Swamps | 2. Hydra (water: dives, attacks from the lake; cut heads regrow unless burned) | Centre of a big lake, reached from a pier |
| Fields + other terrain | 3. Dragon (final; sometimes flies) | Low ground between 5 hills, entered from 5 sides |

- Leaving a boss area makes the boss vanish and resets its HP.
- Dying to a boss: respawn 100 m from the boss area.

## Controls (sitting)
| Action | Body |
|---|---|
| Walk | rock shoulders back and forth |
| Run | rock shoulders faster |
| Turn (tank style) | lean body left / right |
| Walk/run + turn | both together |
| Jump | lift body up a little |
| Roll | lower head to show its top, then rise (can combine with walking) |
| Spells | hands (Fire: same moves as the first prototype) |
| Voice | "map", "come Vex", "fly Lumi", "attack Vex", "ultimate Vex" ... |

No backing up, strafing, blocking, stamina or mana. No lock-on. Aim = palm direction, helped by auto-aim at the nearest enemy.

**Walking vs punching:** walking = shoulders twist in a steady rhythm (left forward while right goes back) for at least ~2 swings. A punch = one fast arm move. Shoulder sway is ignored for ~0.4 s around a punch.

## Spells
Cooldowns only, not shown. Casting during cooldown shows a small "On cooldown" at the bottom centre, which fades.

## Creatures
**Enemy mobs**: come in groups at random places, respawn after a while, no drops. They walk toward the player once they see them,
until dead or in attack range.
| Mob | District | Speed | Range | Notes |
|---|---|---|---|---|
| Goblin | Swamps | fast | melee | weak, comes in big groups |
| Dwarf | Mountains | slow | melee | tanky, axe |
| Orc | Valleys | medium | melee | heavy hits |
| Troll | Valleys | very slow | ranged | huge, throws rocks |
| Fairy | Swamps | flies | ranged | magic bolts, dodges; same size as a goblin |
| Stone golem | Mountains | slow | melee | rock body, ground slam |

Each district has its own 2 mobs. (The district called Fields above is now called Valleys.)

**Friendly creature**: elves, standing at random places in all districts.

**Size**: bosses are 8-9x the size of mobs and more detailed.

**Bosses** (Elden Ring-style fights, but slower): big wind-ups, phase 2 at 50% HP, health bar at the bottom with name and title.
- Centaur: phase 2 faster, adds spear throws.
- Hydra: see the World section.
- Dragon: phase 2 flies, fire breath to dodge.

**Pets** (mini spirit-dragons, fly over the shoulders):
| Pet | Reward for | Colour | Always | Ultimate (charges over time) |
|---|---|---|---|---|
| **Vex** | Centaur | purple | small purple spells at enemies | big homing purple spell |
| **Lumi** | Hydra | green | small shields on you | big heal |
Voice: "come <pet>", "fly <pet>" (flies up and vanishes, so it takes no damage), "attack <pet>", "ultimate <pet>".
"<Pet> summoning" text at the bottom centre, then it fades. Pets have HP; they die and return after 5 minutes.

## Screen
- Bottom right: player HP (plus shield), pet HP bars below it.
- Top right: round minimap (you and nearby), with a 3-milestone boss progress bar below it.
- "map" opens the full-screen map; "map" again closes it. Boss spots are shown only as a 100 m circle.
- Camera: always third person behind the avatar; distance/height can be changed in settings.

## Progress
No levels, skill only. Auto-save in the browser.

## Name and look
- Name / domain: **LostMage**
- Interface: clean white and soft

## Settings
- Movement sensitivity sliders (walk/run, turn, jump, roll) + dead zone; re-calibrate button
- Camera distance / height (always third person)
- Any hand casts any spell (no left/right setting)
- Microphone is required (voice commands have no button fallback)
- Graphics: always medium (no option)
- Sound: always on, medium (use the computer's volume)
- No colourblind mode
- Languages: English, Spanish, Chinese, Korean, Hindi, German, French, Vietnamese, Russian, Arabic, Uzbek, Japanese, Portuguese (Brazil), Indonesian. Start English only, translate at the end
  (voice commands and the old wizard's lines in each language; Arabic needs a right-to-left layout)
- Pause: say "pause" or press the on-screen pause button
- Difficulty: Normal only (for now)

## Open
Art: goblin 1, orc 1, dragon 1 (boss style), Vex 1; options pending for mage (m/f), Lumi, centaur, hydra, elf. Camera preview in corner (yes/no).
