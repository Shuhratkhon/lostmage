# LostMage

A 3D spell-casting game in the browser. Your webcam moves the mage, your hands cast fire,
your voice gives orders. No server: everything runs on your computer, and the camera video
never leaves it. Full design: [GAME_DESIGN.md](GAME_DESIGN.md).

## Play
Run a local server in this folder and open it (the camera needs localhost or https):

    python -m http.server 8080

- http://localhost:8080 : the game
- http://localhost:8080/lab.html : model lab (every character up close, all moves)
- http://localhost:8080/world.html : world lab (fly around the island)
- http://localhost:8080/fire.html : the first Fire prototype (2D, mirrored camera)

Use Chrome or Edge (voice commands use the browser's speech recognition).

## Controls (sitting at the desk)
| Action | Body |
|---|---|
| Walk / run | swing both hands and both shoulders up and down, like jogging (a short quick start = run, then an easy swing keeps you running; slow down clearly or pause = walk); if your hands are out of view, bouncing your shoulders is enough |
| Turn | lean left / right so your shoulder line tilts (a level line never turns) |
| Jump | lift your body up quickly |
| Roll | duck your head, then come back up |
| Fire | raise a fist = fire grows; open the hand = fireball (held 0.9 s or longer = fire-bomb); raise a straight hand = beam; open both fists together or snap = sparks |
| Voice | say it your way: "give ult Vex", "super attack Vex", "Lumi heal me", "Vex and Lumi, ultimate", "Vex go home", "attack him Vex", "open the map", "pause". `game/intent.js` finds out what you mean; test: `speech()` in `game/check.js` |

One hand can cast while the other keeps the walk going.

Camera light: `game/eye.js` measures the light on your face and hands all the time and gives every picture the brightness, contrast and colour it needs. The settings were chosen by testing the detectors on 11 kinds of cameras (dark, bright, foggy, harsh, warm, cold...). The posture check stops you only when it is very dark or very bright.

Speed: the two readers take the pictures straight from the camera, without waiting for the game (Chrome and Edge). When a reader is slow on your computer, it tries a second way for a moment and keeps the faster one. Big shoulder moves are not smoothed, and a turn ends when you begin to come back, not when you have arrived. Settings shows how late the camera is.

Finding a fist: the hand finder was made for open palms and often misses a fist, above all when you sit further back. The body reader knows where your wrist is, so `game/eye.js` points the finger reader at it: it shows a drawn hand on that place for one look, then the real picture. A blurry, half closed looking fist counts too when it stays for a moment. The text above the camera picture tells you what the game sees.

Learning AI: `game/learn.js` learns how you move. After the first posture check there is a short lesson (about 25 seconds), then it keeps learning while you play.
- Two small neural networks (hand shapes, body moves), written from scratch, trained in the browser. No server. Only numbers are saved in this browser, never pictures.
- The fixed rules are the teacher: safe but slow. The network learns to say now what the rules say a moment later, so moves react sooner.
- It guesses silently first and every guess is checked. A move may act early only while at least 9 of 10 guesses are right, else the rules decide.
- Settings: turn it on or off, teach it again, forget everything. Self-test: `learning()` in `game/check.js` plays the same movements with and without the AI.

"Play with buttons" on the start screen skips the camera and shows on-screen buttons. Keys also work: W walk, S walk back, Shift+W run, A/D turn,
Space jump, C roll, F fireball, G fire-bomb, hold B beam, V sparks (throws enemies back, 12 s wait), M map, P pause,
1 / 2 call or send away Vex / Lumi, Z / X pet attack, Q / E pet ultimate.

## Code
- `game/main.js`: game loop, player, camera, mobs, spells, HUD, old wizard, save, loading order
- `game/world.js`: the island: ground, water, sky, clouds, grass, trees, rocks, arenas, map image
- `game/tracking.js`: camera -> walk, turn, jump, roll (MediaPipe Pose); `game/hand.js`: hand shapes -> spells (MediaPipe Hands)
- `game/zones.js`: grey areas that show where a boss attack will hit
- `game/voicelines.js`: which recording belongs to which wizard line
- `game/voice.js`: the wizard's speech, voice picker, and listening for spoken commands
- `game/sound.js`: all sounds and music, made on the spot with WebAudio (only the wizard has recordings)
- `game/art/real.js` + `assets/people`: real human heads and hands; `tools/people.py` makes them in Blender
- `game/fx.js`: fire, smoke, sparks, dust, water spray, beam, shock rings, fire light
- `game/look.js`: glow, film colours, and automatic quality (keeps it smooth on slow laptops)
- `game/models.js`: characters: load, play a move, cast while walking, cloth, detail levels
- `game/bosses.js`: the 3 bosses and their moves
- `game/encounters.js`: boss fights and pets
- `game/check.js`: developer helper, contact sheets of the running game
- `game/art/`: the art workshop. Every character, plant, rock and texture is modelled by code:
  shapes on bones -> skin mesh with hair, cloth and paint -> moves. It runs in background workers,
  and the result is kept in the browser (IndexedDB), so the second visit starts in seconds.
  After changing anything in here, raise `VERSION` in `surface.js`.
- `src/gestures.js`: hand pose reader (fist, punch, fling, beam, snap) of the first prototype
- `game/eye.js`: background worker that finds the body or the hands in the camera picture

## Done / next
- Done: world with 3 districts, start screen, calibration, spell choice by voice, body controls,
  Fire spells, 6 mob types with AI by district, elves, HUD, minimap, full map, settings, auto-save
- Bosses get tired after 3 attacks and rest about 6 seconds. Leave their area and they vanish and heal.
- Low rocks can be climbed: jump onto them. Elves can be hit: they run away, get up again when beaten, and the wizard scolds you.
- Bosses: Centaur (thrust, dash; phase 2 throws its spear), Hydra (head strikes and water spit,
  dives and comes up somewhere else; every 20% of health burns away a head), Dragon (bite, fire
  breath; phase 2 flies, circles, breathes and rains fireballs). Needs Centaur + Hydra first.
- Pets: Vex (from the Centaur) shoots small purple bolts, ultimate = big homing orb.
  Lumi (from the Hydra) builds a shield on you, ultimate = full heal. The shield goes when Lumi goes. Pets heal
  slowly out of battle; when beaten they come back after 5 min.
- Graphics: Automatic, Low, Medium or High in the settings.
- Credits: the world, monsters and clothes are original and made by code. All human, elf and dwarf heads and hands were made in
  Blender with MPFB and the CC0 MakeHuman system assets (free to use). Libraries: three.js, MediaPipe.
  The wizard's voice was recorded with Kokoro-82M (Apache 2.0) into `assets/voice`.
- Next: more spell types, more languages
