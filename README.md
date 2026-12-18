# LostMage

A 3D spell-casting game in the browser. Your webcam moves the mage, your hands cast fire,
your voice gives orders. No server: everything runs on your computer, and the camera video
never leaves it. Full design: [GAME_DESIGN.md](GAME_DESIGN.md).

## Play
Run a local server in this folder and open it (the camera needs localhost or https):

    python -m http.server 8080

- http://localhost:8080 : the game
- http://localhost:8080/lab.html : model lab (all characters, views, animation buttons)
- http://localhost:8080/fire.html : the first Fire prototype (2D, mirrored camera)

Use Chrome or Edge (voice commands use the browser's speech recognition).

## Controls (sitting at the desk)
| Action | Body |
|---|---|
| Walk / run | rock your shoulders back and forth in a rhythm (3 swings to start, faster = run) |
| Turn | hold your shoulders turned to one side, or lean left / right |
| Jump | lift your body up |
| Roll | lower your head, then come back up |
| Fire | fist held 0.3 s lights it; hold still, then punch = fireball; open hand fling = fire-bomb; 5 straight fingers = beam; snap = sparks |
| Voice | "map", "pause", "resume"; pets: "come Vex", "fly Vex" (sends it away safe), "attack Vex", "ultimate Vex" (same for Lumi) |

While a hand is raised in view (casting), the body is ignored, so you never walk by accident.

"Play with buttons" on the start screen skips the camera and shows on-screen buttons. Keys also work: W walk, Shift+W run, A/D turn,
Space jump, C roll, F fireball, G fire-bomb, hold B beam, V sparks, M map, P pause,
1 / 2 call or send away Vex / Lumi, Z / X pet attack, Q / E pet ultimate.

## Code
- `game/main.js`: game loop, player, camera, mobs, spells, HUD, old wizard, voice, save
- `game/world.js`: the island (terrain, districts, lake, hills, trees, sky, map image)
- `game/tracking.js`: MediaPipe Pose + Hands -> walk / turn / jump / roll + hand gestures
- `game/fx.js`: 3D fire particles and the beam
- `game/models.js`: all characters (shared with the lab)
- `game/bosses.js`: the 3 boss models and their eased moves (shared with the lab)
- `game/encounters.js`: boss fights (wind-ups, phase 2 at half health, reset when you leave, respawn 100 m out) and pets
- `src/gestures.js`: hand pose reader from the Fire prototype

## Done / next
- Done: world with 3 districts, start screen, calibration, spell choice by voice, body controls,
  Fire spells, 6 mob types with AI by district, elves, HUD, minimap, full map, settings, auto-save
- Bosses: Centaur (thrust, dash; phase 2 throws its spear), Hydra (head strikes and water spit,
  dives and comes up somewhere else; every 20% of health burns away a head), Dragon (bite, fire
  breath; phase 2 flies, circles, breathes and rains fireballs). Needs Centaur + Hydra first.
- Pets: Vex (from the Centaur) shoots small purple bolts, ultimate = big homing orb.
  Lumi (from the Hydra) builds a shield on you, ultimate = full heal. Pets die and come back after 5 min.
- Next: sounds, the centaur model from Sketchfab (waiting for the download)
