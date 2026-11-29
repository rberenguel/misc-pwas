# TSUBA — Potential Next Improvements

Ideas for future iterations, ordered roughly by impact on feel and realism.

## 1. Deeper Blade & Clash Physics
- **True Blade-Lock (*Tsubazeriai*):** When two heavy strikes meet head-on at close range (`< 1.6m`), briefly lock steel together with continuous sparks and metallic grinding—break out by stepping laterally (angled disengage) or winning a quick directional push.
- **Continuous Live Blade Tracking (Hover / Pre-Swipe Brush):** Even before committing to a slash, let a light touch or slow drag glide the blade tip around the screen so you can physically *feel* the steel crossing the opponent's line before releasing into a cut.
- **3D Edge Alignment & Bind Control:** Track which side of the opponent's blade your steel is resting against (*omote* / *ura* bind), so sliding down their blade (*suri-age* / *maki-otoshi*) into a thrust or cut beats their guard deterministically rather than probabilistically.
- **Directional Wound Effects:** Distinguish arm/shoulder glances (temporarily slows the rival's follow-up swing or weakens your own grip) from torso/neck vital cuts.

## 2. Multi-Opponent Line Dynamics
- **Flanking Pressure:** Instead of waiting passively in formation, let a second warrior occasionally step half a pace closer on your flank while you're locked with the front challenger—forcing you to use footwork to keep the line stacked in front of you (classic *Ichijōji* / *Seven Samurai* positioning).
- **Varied Rival Schools & Weapons:** Mix occasional distinct styles into the endless line—e.g. a *Jodan* heavy cleaver, a *Niten Ichi-ryū* twin-blade (katana + wakizashi), or a long-reach *Yari* (spear) where closing *maai* past the tip is the entire puzzle.
- **Environmental Obstacles & Footing:** Let fallen katanas planted in the gravel subtly clang if stepped near, and add stone lantern / torii pillar sightlines you can use to funnel the line.

## 3. Audio & Tactile Polish
- **Breathing & Heartbeat Audio:** Subtle procedural heavy breathing and low pulse as `stamina` drops or `maxStamina` bleeds below 35%—communicating exhaustion purely by ear without looking at the bar.
- **Ambient Dojo Soundscape:** Gentle twilight wind through bamboo, distant cicadas/crickets, and crisp gravel footsteps synced to stride speed and charge lunges.
- **Steel Resonance Variation:** Vary metallic clash pitch and decay by impact angle and clash quality (crisp high ring for a clean *見切り* parry, dull scraping hiss for a *流し* side glance, heavy low clang for an overpowered *鍔迫* pushback).
- **Visual Blood on the Blade:** Subtle crimson edge sheen on your katana after clean cuts, flicked off with a quick *Chiburi* flourish when you pause between opponents.

## 4. Visual & Atmospheric Refinements
- **Ink-Wash Silhouette Hints (Optional):** Ultra-minimalist sumi-e mist or faint kasa/haori shadow behind the floating blade—keeping the stark clarity while hinting at shoulder lean and footwork.
- **Dynamic Dusk Progression:** Slowly shift the twilight sky from amber-indigo dusk toward deep blood-moon night as your kill count climbs and the courtyard turns crimson.
- **Subtle Screen-Edge Blood Vignette:** A faint, persistent crimson edge darkening as `maxStamina` bleeds down, replacing any need to watch the stamina bar at all.

## 5. Portrait iPhone & PWA Polish
- **Orientation Lock & Landscape Hint:** Show a subtle "Rotate to Portrait" prompt if launched sideways on iPhone, while keeping desktop side-pane/window play unrestricted.
- **Offline Three.js Vendoring:** Bundle `three.module.js` locally into `tsuba/vendor/` and add it to `sw.js` `ASSETS` so the installed iOS PWA works 100% offline even in airplane mode (currently Three.js loads from `unpkg.com`).
- **Shareable Run Card:** Optional one-tap snapshot of your `FALLEN` tally (felled, parries, time, and a favorite Musashi quote) or a subtle "Personal Best" marker during the run.
- **Native iOS Wrapper & Core Haptics Bridge:** Wrap in a thin `WKWebView` shell (since iOS Safari doesn't support `navigator.vibrate`) with a tiny JS→Swift `window.webkit.messageHandlers.haptic` bridge driving Core Haptics / `UIImpactFeedbackGenerator`—distinct tactile patterns for crisp steel parry clangs, blade scraping side glances, heavy pushbacks, gravel footsteps, and a low fatigue pulse.
