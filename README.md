# Zagical

A website where you turn on your camera, pick a theme, and make effects with your hands.
The same hand move always makes the same effect, and moves chain into combos.
You see yourself big on screen, mirrored, with the effects drawn on top.

- Domain idea: zagical.com (free on 2026-12-12, not bought yet)
- Social: @zagical is taken on YouTube; use one matching variant everywhere (e.g. @playzagical)

## Tech
- Hand tracking: MediaPipe Hand Landmarker, in the browser (21 points per hand, 2 hands)
- Effects: PixiJS (2D, pixel themes), Three.js / shaders (glow, particles)
- The camera video never leaves the device. Phases 0-2 need no server (static hosting).
- Themes and characters must be original: no copied anime, game or movie characters, moves or sounds.

## Roadmap
### Phase 0: proof of concept
1. Full-screen mirrored camera with hand points
2. Recognise 5 poses and 3 motions reliably
3. One theme with 5 effects ("Tech Suit": charge, beam, double beam, burst ring, hologram swipe)
4. Check speed on a mid-range phone and a laptop (target 30 fps)

### Phase 1: MVP website
5. Theme picker: Pixel Arcade, Neon Cyber, Elemental
6. Moves list per theme: about 8 moves and 4 combos each
7. Combo engine: counter, combo text, screen shake, sounds
8. Record 5-15 s clips with a watermark
9. Onboarding: camera permission, 20-second tutorial
10. Mobile layout

### Phase 2: for streamers
11. OBS mode (transparent / green background)
12. Background removal (effects behind the person)
13. Custom settings: hand, sensitivity, effect size
14. Hotkeys and chat-triggered effects

### Phase 3: game and social
15. Challenges and daily challenges
16. Leaderboards (needs accounts and a small backend)
17. Share links
18. Unlockable themes

### Phase 4: money and growth
19. TikTok / Shorts clips of hard combos
20. Paid theme packs, Streamer Pro plan, watermark removal
21. Theme creator
22. Brand and creator theme collaborations
