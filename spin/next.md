# Next Session Roadmap

## Design Principles
- **Stealth Depth**: Keep the interface clean, icon-first, and seemingly simple while hiding deep tennis simulation underneath. Feedback should be physical and visual (marks, slides, inertia, ball flight) rather than HUD meters.
- **Icon-Only Hand Cards**: Keep player hand cards minimal and immediately legible on mobile without text clutter.

## 1. Match Structure (First to 3, Normal Advantage)
- First to 3 games wins a match, with standard Deuce / Advantage tennis scoring inside each game.
- Match conclusion summary with Match Artifact recap and progression into the next tournament round (or rematch).

## 2. Surfaces & Physics (`?surface=hard|clay|grass`)
- URL parameter selection (`?surface=clay`, etc.) to test and play each surface directly.
- **Gameplay effects**:
  - **Hard**: Balanced baseline speed, bounce, and spin.
  - **Clay** (deep terracotta red): Slower ball flight, stronger topspin kickback, longer rallies, player sprint acceleration / slide deceleration with visible **skid marks** and persistent **ball bounce marks**.
  - **Grass**: Faster low-skidding flight, dangerous flat serves and low slices.
- **Slice Rebalance**: Make slices genuinely dangerous and worth keeping in the deck (low bounce skid, better neutral/defensive disruption, and stronger synergy on grass/fast points rather than getting trimmed for drops).

## 3. Tournament Mode & Persistent Deck
- Multi-round tournament bracket against distinct opponent archetypes with custom decks and AI behavior.
- Carry the player's customized Serve & Rally master decks across matches in a tournament run.

## 4. Pick-Up-and-Play Persistence (`localStorage`)
- Auto-save active match/tournament state (score, decks, hands, surface, shot trail/artifact) so closing and reopening the PWA resumes seamlessly.
