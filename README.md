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
| Walk / run | rock your shoulders back and forth (faster = run) |
| Turn | lean left / right |
| Jump | lift your body up |
| Roll | lower your head, then come back up |
| Fire | fist held 0.3 s lights it; hold still, then punch = fireball; open hand fling = fire-bomb; 5 straight fingers = beam; snap = sparks |
| Voice | "map", "pause", "resume" |

"Explore with keyboard" on the start screen skips the camera: W walk, Shift+W run, A/D turn,
Space jump, C roll, F fireball, G fire-bomb, hold B beam, V sparks, M map, P pause.

## Code
- `game/main.js`: game loop, player, camera, mobs, spells, HUD, old wizard, voice, save
- `game/world.js`: the island (terrain, districts, lake, hills, trees, sky, map image)
- `game/tracking.js`: MediaPipe Pose + Hands -> walk / turn / jump / roll + hand gestures
- `game/fx.js`: 3D fire particles and the beam
- `game/models.js`: all characters (shared with the lab)
- `src/gestures.js`: hand pose reader from the Fire prototype

## Done / next
- Done: world with 3 districts, start screen, calibration, spell choice by voice, body controls,
  Fire spells, 6 mob types with AI by district, elves, HUD, minimap, full map, settings, auto-save
- Next: the 3 bosses (arenas are ready), pets Vex and Lumi with voice commands, sounds
