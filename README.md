# LOSTMAGE PROJECT:

> 3D browser game where your body is the controller

**🌐 Live Website:** https://shuhratkhon.github.io/lostmage/

You are a lost wizard student. Your webcam moves the mage, your hands cast fire and your voice gives orders. No webcam? You can also play with buttons and keyboard.

## 🛠️ Technologies:

* HTML5 (Website structure)
* CSS3 (Interface and visual design)
* JavaScript (Game logic)
* Three.js (3D world, characters and effects)
* MediaPipe (finds shoulders and hands in the camera picture)
* Web Speech API (voice commands)
* Web Audio API (all sounds and music are made by code)
* Web Workers (camera detection and model building in the background)
* Blender + MPFB (human heads and hands)
* Kokoro-82M (voice of the old wizard)
* GitHub Pages (Website hosting)

## 🔥 Innovative Features:

* Body Control (swing your hands to walk or run, lean to turn, rise to jump, duck to roll)
* Hand Spells (raise a fist and fire grows, open your hand and the fireball flies, straight hand makes a beam)
* Free Speech Commands ("give ult Vex", "Lumi heal me", "Vex go home": the game understands what you mean, not only fixed words)
* Learning AI (two small neural networks learn your own moves in the browser and react sooner the more you play)
* Smart Camera (brightness and contrast are corrected for every picture, so it works in dark or very bright rooms)
* Open World (one island with 3 districts: Mountains, Swamps and Valleys)
* 3 Boss Fights (Centaur, Hydra and Dragon, each with its own arena, attacks and second phase)
* 2 Pets (Vex attacks enemies, Lumi shields and heals you, both have an ultimate)
* Old Wizard (guides you through the game with his own recorded voice)
* Made by Code (monsters, clothes, plants, rocks and textures are all modelled in JavaScript)
* Private (everything runs on your computer, the camera video never leaves it)

## 🎮 Controls:

| Action | Camera | Keyboard |
|---|---|---|
| Walk / Run | swing both hands and shoulders up and down / faster | W / Shift + W |
| Walk back | - | S |
| Turn | lean left or right | A / D |
| Jump | lift your body quickly | Space |
| Roll | duck your head and come back up | C |
| Fireball / Fire-bomb | raise a fist and open it / hold it longer first | F / G |
| Beam | raise a straight hand | hold B |
| Sparks | open both fists together or snap | V |
| Call Vex / Lumi | "come Vex" / "come Lumi" | 1 / 2 |
| Pet attack | "attack Vex" / "attack Lumi" | Z / X |
| Pet ultimate | "ultimate Vex" / "ultimate Lumi" | Q / E |
| Map / Pause | "map" / "pause" | M / P |

Best in Chrome or Edge on a computer. Sit so that your head, shoulders and hands are in view.

## 📁 Files:

* `index.html`, `style.css` (page and interface)
* `game/` (world, camera, voice, spells, bosses, pets)
* `game/art/` (workshop that builds every character, plant and texture)
* `assets/` (human heads and hands, wizard's voice)
* `labs/` (pages to look at the characters and the island up close)
* `scripts/` (Blender script that makes the people)
* `GAME_DESIGN.md` (game design document)

## 🔮 Future Improvements:

* More spell types (only Fire for now)
* More languages (Uzbek, Korean, Russian, German and others)
* Difficulty levels

## 🙏 Credits:

* Human heads and hands: MakeHuman system assets (CC0)
* Wizard's voice: Kokoro-82M (Apache 2.0)
