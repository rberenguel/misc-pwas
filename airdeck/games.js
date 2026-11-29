/**
 * Air Deck Solo Card Game Rulesets
 *
 * Inline formatting syntax supported by the SVG renderer:
 *   **bold**
 *   {S} ♠  {H} ♥  {C} ♣  {D} ♦  (auto-colored for 2-color or 4-color suit mode)
 *
 * Each game defines:
 *   - full:    2 faces (front + back), comfortable 6.2–6.8 pt with mini diagram
 *   - compact: 1 face (ultra-condensed cheat-sheet, ~5.4–5.8 pt)
 */

export const GAMES = [
  {
    id: 'scoundrel',
    title: 'Scoundrel',
    subtitle: 'Dungeon Crawler · 20 HP',
    author: 'Zach Gage & Kurt Bieg',
    accent: '#b91c1c',
    defaultSelected: true,
    diagram: 'scoundrel',
    full: {
      front: {
        tag: '1/2 · SETUP & TURN',
        left: [
          { h: 'DECK (44 CARDS)' },
          { b: 'Remove **Jokers**, red faces (**J Q K** of {H}{D}), and red Aces (**A** of {H}{D}). Shuffle into Dungeon.' },
          { b: 'Values: **2–10** face · **J**=11 **Q**=12 **K**=13 **A**=14.' },
          { b: 'Start at **20 HP** (max 20).' },
        ],
        right: [
          { h: 'TURN (ROOM OF 4)' },
          { b: 'Deal **4** cards face up to form a Room. Resolve **3** of them; the 4th stays for the next Room.' },
          { b: '**Run:** Put all 4 Room cards on bottom of Dungeon. Cannot Run twice in a row.' },
          { b: '**Win:** Clear Dungeon (score = HP). **0 HP:** lose (score = −remaining monsters).' },
        ],
      },
      back: {
        tag: '2/2 · CARDS & COMBAT',
        left: [
          { h: 'SUITS' },
          { b: '{S}{C} **Monsters:** Fight barehanded = take full value as damage, discard monster.' },
          { b: '{D} **Weapons:** Equip 1 at a time (new replaces old). Damage = **Monster − Weapon** (min 0).' },
          { b: '{H} **Potions:** Heal value (max 20). Max **1** potion per Room; extra potions heal 0.' },
        ],
        right: [
          { h: 'WEAPON DURABILITY' },
          { b: 'Stack slain monsters on your weapon. Next monster fought with it must have **strictly lower** value than the last one slain.' },
          { diagram: 'scoundrel' },
        ],
      },
    },
    compact: {
      tag: '1/1 · CHEAT SHEET',
      left: [
        { h: 'SETUP & ROOM' },
        { b: '**Deck:** Drop Jokers + {H}{D} **J Q K A** (44 cards). **J**=11 **Q**=12 **K**=13 **A**=14. Start **20 HP** (max).' },
        { b: '**Room:** Deal 4, resolve **3**, keep 1 for next Room.' },
        { b: '**Run:** All 4 to bottom (not twice in a row).' },
        { b: '**Win:** Empty deck (score=HP). **0 HP:** lose.' },
      ],
      right: [
        { h: 'SUITS & COMBAT' },
        { b: '{S}{C} **Monster:** Barehanded = take full value.' },
        { b: '{D} **Weapon:** Equip 1 (replaces old). Take **Monster − Weapon** dmg. Can only slay **strictly lower** than last slain on it.' },
        { b: '{H} **Potion:** Heal value (max 20). Only **1** per Room; 2nd is discarded for 0.' },
      ],
    },
  },

  {
    id: 'card-capture',
    title: 'Card Capture',
    subtitle: 'Deckbuilder · 54 Cards',
    author: 'Lucas Gentry',
    accent: '#1d4ed8',
    defaultSelected: true,
    diagram: 'card-capture',
    full: {
      front: {
        tag: '1/2 · SETUP & PHASES',
        left: [
          { h: 'DECKS & GOAL' },
          { b: '**Personal (14):** All **2 3 4** + **2 Jokers**.' },
          { b: '**Enemy (40):** All **5–10 J Q K A**.' },
          { b: '**Goal:** Capture all **A J Q K** before any reach the Enemy Capture Pile.' },
          { diagram: 'card-capture' },
        ],
        right: [
          { h: 'ROUND (4 PHASES)' },
          { b: '**1. Enemy:** Slide enemies right; refill Pos **4→1** from Enemy Deck.' },
          { b: '**2. Discard:** Discard any cards from hand to Personal Discard.' },
          { b: '**3. Draw:** Draw to **4** cards (reshuffle Personal Discard if empty).' },
          { b: '**4. Capture:** Take **1** action (see 2/2).' },
        ],
      },
      back: {
        tag: '2/2 · ACTIONS & VALUES',
        left: [
          { h: 'CAPTURE PHASE (CHOOSE 1)' },
          { b: '**Capture:** Spend same-suit cards totalling **≥** enemy value. All go to Personal Discard.' },
          { b: '**Let Be Captured:** Remove **Pos 1** enemy + 1 hand card to Enemy Capture Pile.' },
          { b: '**Sacrifice:** Remove **2** hand cards (no **A J Q K**) to Enemy Capture Pile; send 1 row enemy to bottom of Enemy Deck.' },
        ],
        right: [
          { h: 'VALUES & END' },
          { b: '**2–10** face · **J**=11 **Q**=12 **K**=13 **A**=14.' },
          { b: '**Joker:** Copies any card already in your hand.' },
          { b: '**Win:** Enemy Deck & all 4 slots empty, no **A J Q K** in Enemy Capture.' },
          { b: '**Lose:** Any **A J Q K** enters Enemy Capture.' },
        ],
      },
    },
    compact: {
      tag: '1/1 · CHEAT SHEET',
      left: [
        { h: 'DECKS & ROUND' },
        { b: '**Personal (14):** 2–4 + 2 Jokers. **Enemy (40):** 5–A.' },
        { b: '**1. Enemy:** Slide right, refill Pos 4→1.' },
        { b: '**2. Discard** any hand cards. **3. Draw** to 4.' },
        { b: '**4. Action** (right). **Values:** J11 Q12 K13 A14; Joker copies a hand card.' },
      ],
      right: [
        { h: 'CAPTURE PHASE (PICK 1)' },
        { b: '**Capture:** Same-suit hand cards **≥** enemy → all to Personal Discard.' },
        { b: '**Let Captured:** Pos 1 + 1 hand → Enemy Capture.' },
        { b: '**Sacrifice:** 2 hand (no A/J/Q/K) → Enemy Capture; 1 row enemy to deck bottom.' },
        { b: '**Lose** if any **A J Q K** enters Enemy Capture. **Win:** clear all enemies.' },
      ],
    },
  },

  {
    id: 'club-fight',
    title: 'Club Fight',
    subtitle: 'Grid Puzzle · 53–54 Cards',
    author: 'D. Teuber',
    accent: '#047857',
    defaultSelected: true,
    diagram: 'club-fight',
    full: {
      front: {
        tag: '1/2 · SETUP & ALWAYS',
        left: [
          { h: 'SETUP & TURN' },
          { b: '**Clubs** {C} = hand deck (draw **4**). Other suits + **1 Joker** (Easy) or **2** (Hard) = **3×3 Grid** + draw pile.' },
          { b: '**A**=1 **J**=11 **Q**=12 **K**=13. Jokers have no suit/value.' },
          { b: '**Turn:** Play 1 {C} → use 1 ability → refill grid (L→R, T→B) → draw to 4.' },
          { b: '**Win:** Clear grid & draw pile.' },
        ],
        right: [
          { h: 'ALWAYS-ACTIVE ABILITIES' },
          { b: '**Match:** Clear all grid cards with the exact same number.' },
          { b: '**Sum:** Clear any combo of grid cards adding up to the {C} value.' },
          { b: '**Any:** Clear any **1** card (works on Jokers).' },
          { diagram: 'club-fight' },
        ],
      },
      back: {
        tag: '2/2 · CONDITIONAL',
        left: [
          { h: 'BLOCKED BY 3+ IN GRID' },
          { b: 'Each ability locks if **3 or more** of its blocking suit are visible in the 3×3 grid.' },
          { b: '**Line** (blocked by {D}): Clear a full row or column containing a matching number (clears Jokers too).' },
        ],
        right: [
          { h: 'CONDITIONAL (CONT.)' },
          { b: '**Up/Down** (blocked by {S}): Play **2–7** to clear all strictly lower cards, or **7–Q** to clear all strictly higher.' },
          { b: '**Run** (blocked by {H}): Clear cards forming a consecutive sequence with the {C} (any suit; **K** does not wrap to **A**).' },
        ],
      },
    },
    compact: {
      tag: '1/1 · CHEAT SHEET',
      left: [
        { h: 'SETUP & ALWAYS' },
        { b: '{C} = hand (4). Rest + 1–2 Jokers = **3×3 Grid**. **A**=1 **J**11 **Q**12 **K**13.' },
        { b: '**Turn:** Play 1 {C} → ability → refill grid → draw to 4. **Win:** clear all.' },
        { b: '**Match:** All same #. **Sum:** Cards summing to #. **Any:** 1 card (incl. Joker).' },
      ],
      right: [
        { h: 'CONDITIONAL (LOCKED IF 3+ SUIT)' },
        { b: '**Line** ({D} locks): Full row/col with matching # (clears Jokers).' },
        { b: '**Up/Down** ({S} locks): **2–7** clears strictly lower; **7–Q** clears strictly higher.' },
        { b: '**Run** ({H} locks): Consecutive sequence with {C} (any suit; K↛A).' },
      ],
    },
  },

  {
    id: 'gridcannon',
    title: 'Gridcannon',
    subtitle: 'Regicide Grid · 54 Cards',
    author: 'Tom Francis',
    accent: '#7c3aed',
    defaultSelected: true,
    diagram: 'gridcannon',
    full: {
      front: {
        tag: '1/2 · SETUP & TURN',
        left: [
          { h: 'SETUP (52 + 2 JOKERS)' },
          { b: 'Deal **9** numbers (**2–10**) into a **3×3 grid**. Set **A** & **Jokers** aside as **Ploys**.' },
          { b: '**Royals (J Q K):** Place on perimeter next to most similar grid card: **1)** highest same suit → **2)** same color → **3)** highest #.' },
          { b: '**Goal:** Kill all **12 Royals** (flip face-down) before deck runs out.' },
        ],
        right: [
          { h: 'TURN & PLOYS' },
          { b: '**2–10:** Stack on any grid card of **equal or lower** value (or empty slot). If unplayable, add as **Armor** (+value HP) to most similar Royal.' },
          { b: '**Royal:** Place on perimeter (same similarity rule).' },
          { b: '**Ploys (spend anytime):** **Ace** = move 1 grid stack to deck bottom. **Joker** = move a top grid card to another slot.' },
        ],
      },
      back: {
        tag: '2/2 · FIRING CANNONS',
        left: [
          { h: 'KILLING ROYALS' },
          { b: 'Placing a card on the grid fires across its row/col (corners fire both!). The **2 cards between** it and the opposite Royal are the **payload**.' },
          { b: 'If payload sum **≥ Armor**, flip Royal face-down!' },
          { diagram: 'gridcannon' },
        ],
        right: [
          { h: 'ROYAL ARMOR & SUIT MATCH' },
          { b: '**Jack (11+):** Any 2 payload cards.' },
          { b: '**Queen (12+):** Both payload cards must match Queen\'s **color**.' },
          { b: '**King (13+):** Both payload cards must match King\'s **exact suit**.' },
          { b: 'Added **Armor** cards permanently increase a Royal\'s required sum.' },
        ],
      },
    },
    compact: {
      tag: '1/1 · CHEAT SHEET',
      left: [
        { h: 'GRID & TURN (54 CARDS)' },
        { b: '**Setup:** 9 #s (**2–10**) → 3×3 grid. **A/Joker** = Ploys. **Royals** → perimeter next to most similar (suit→color→high #).' },
        { b: '**Play 2–10:** Stack on **≤ value** (or empty). Unplayable → **+Armor** on most similar Royal.' },
        { b: '**Ploys:** **A** = stack to deck bottom; **Joker** = move top card.' },
      ],
      right: [
        { h: 'CANNONS (KILL ALL 12 ROYALS)' },
        { b: 'Placing a card fires straight across its row/col (corners fire both). Sum the **2 cards between** it & opposite Royal:' },
        { b: '**J (11+):** Any 2 cards. **Q (12+):** Both same **color**. **K (13+):** Both same **suit**.' },
        { b: 'Sum **≥ Base + Armor** → flip Royal face-down!' },
      ],
    },
  },

  {
    id: 'loot-the-loop',
    title: 'Loot the Loop',
    subtitle: 'In-Hand Delve · 53 Cards',
    author: 'Wilhelm Su (Isaludo)',
    accent: '#b45309',
    full: {
      front: {
        tag: '1/2 · SETUP & LOOP',
        left: [
          { h: 'DECK (52 + 1 JOKER)' },
          { b: '**Aces (4):** Royal Jewels (loot all 4).' },
          { b: '**J Q K (12):** Traps — landing on a face-up trap **loses** immediately!' },
          { b: '**2–10:** Trinkets & movement values.' },
          { b: '**Joker:** Temple Exit. Shuffle all 53; hold face-down in hand.' },
        ],
        right: [
          { h: 'THE LOOP & GOAL' },
          { b: 'The **top card** is your current location; the deck is a closed loop.' },
          { b: 'Moving shifts cards from the **top** of the deck to the **bottom**.' },
          { b: '**Win:** Loot all **4 Aces**, then land on the **Joker**.' },
          { b: '**Lose:** Land on a face-up Trap, or have no number card to move.' },
        ],
      },
      back: {
        tag: '2/2 · TURN ACTIONS',
        left: [
          { h: 'CHOOSE 1 ACTION / TURN' },
          { b: '**Look Around:** If the top card is face-down, flip the top **2** cards face-up.' },
          { b: '**Explore (Move):** Use a **2–10** at position 1 or 2; move that many cards from top to bottom.' },
          { b: 'Landing on a **2–10** or **Ace** loots it (remove from deck to score pile — deck gets trap-denser!).' },
        ],
        right: [
          { h: 'RESERVE (MARK PATH)' },
          { b: '**Mark:** If the top card is a **2–10**, set it aside into a reserve pile to save its number.' },
          { b: '**Return:** Place a reserved card back on **top** of the deck.' },
          { b: 'Tip: Thinning trinkets raises score, but makes traps harder to dodge!' },
        ],
      },
    },
    compact: {
      tag: '1/1 · CHEAT SHEET',
      left: [
        { h: 'DECK (52 + 1 JOKER, IN-HAND)' },
        { b: '**A**=Jewels (4), **J Q K**=Traps, **2–10**=Moves/Loot, **Joker**=Exit.' },
        { b: '**Win:** Loot all **4 Aces**, then land on **Joker**.' },
        { b: '**Lose:** Land on a face-up Trap, or stuck with no move.' },
      ],
      right: [
        { h: 'ACTIONS (1 PER TURN)' },
        { b: '**Peek:** Top face-down → flip top **2** face-up.' },
        { b: '**Move:** Use **2–10** at pos 1 or 2 → shift that many cards top→bottom. Land on **2–10/A** = loot (remove from deck).' },
        { b: '**Mark/Return:** Save top **2–10** aside, or put saved card back on top.' },
      ],
    },
  },

  {
    id: 'clear-the-dungeon',
    title: 'Clear the Dungeon',
    subtitle: 'Monster Columns · 54 Cards',
    author: 'Mark S. Ball',
    accent: '#991b1b',
    full: {
      front: {
        tag: '1/2 · SETUP & VALUES',
        left: [
          { h: 'DUNGEON & POWER DECK' },
          { b: '**Monsters (12):** Shuffle all **J Q K**; deal **4 columns of 3** face-down. Flip the top card of each column face-up.' },
          { b: '**Power Deck (42):** Shuffle **A–10** + **2 Jokers** face-down.' },
          { b: '**Values:** **A**=1, **2–10**=face, **Joker**=10 & **wild suit**.' },
        ],
        right: [
          { h: 'TURN SEQUENCE' },
          { b: '**1. Draw:** Draw **3** cards from Power Deck.' },
          { b: '**2. Attack:** Assign any/all hand cards onto active monsters (cards persist across turns).' },
          { b: '**3. Discard:** Unplayed hand cards go to your **Damage Pile**.' },
        ],
      },
      back: {
        tag: '2/2 · COMBAT & WIN/LOSE',
        left: [
          { h: 'DEFEATING A MONSTER (3 CARDS)' },
          { b: '**Cards #1 & #2 (Power):** Sum must be **≥** monster HP (**J**=11, **Q**=12, **K**=13). Suit ignored.' },
          { b: '**Card #3 (Finisher):** Must match monster\'s **exact suit** (or be a wild Joker). Rank ignored.' },
          { b: 'Cleared monster + its 3 cards go to Clear Pile; flip next card in that column.' },
        ],
        right: [
          { h: 'WIN & LOSE' },
          { b: '**Win:** Defeat all **12** monsters in the 4 columns.' },
          { b: '**Lose:** Your **Damage Pile** reaches **7 cards**, OR the Power Deck empties before all 12 monsters fall.' },
        ],
      },
    },
    compact: {
      tag: '1/1 · CHEAT SHEET',
      left: [
        { h: 'SETUP (54 CARDS)' },
        { b: '**J Q K (12):** 4 face-down cols of 3; flip tops.' },
        { b: '**Power (42):** A–10 + 2 Jokers (**A**=1, **Joker**=10 & wild suit).' },
        { b: '**Turn:** Draw **3** → assign to monsters → unplayed go to **Damage Pile**.' },
      ],
      right: [
        { h: 'KILL (3 CARDS) & END' },
        { b: '**#1 + #2:** Sum **≥** HP (**J**11 **Q**12 **K**13), any suit.' },
        { b: '**#3 Finisher:** Same **suit** (or Joker), any rank. Flip next in column.' },
        { b: '**Win:** Clear all 12. **Lose:** **7** Damage cards or empty deck.' },
      ],
    },
  },

  {
    id: 'joker-jailbreak',
    title: 'Joker Jailbreak',
    subtitle: 'Wall-Breaking · 53 Cards',
    author: 'Ramon Huiskamp',
    accent: '#be185d',
    full: {
      front: {
        tag: '1/2 · SETUP & GRID',
        left: [
          { h: 'SETUP (52 + 1 JOKER)' },
          { b: 'Place **1 Joker** in the center.' },
          { b: '**4 Walls (N/S/E/W):** Deal **6** cards face-down on each side of the Joker.' },
          { b: '**4 Corners (diag):** Deal **2** cards face-down on each diagonal (fewer = harder).' },
          { b: 'Flip top card of all **8** piles face-up. Rest = Remainder deck.' },
        ],
        right: [
          { h: 'VALUES & GOAL' },
          { b: '**A**=1, **2–10**=face, **J**=11, **Q**=12, **K**=13.' },
          { b: '**Goal:** Completely clear **1 of the 4 Wall stacks** so the Joker can escape!' },
          { b: 'Clearing a **corner** does NOT free the Joker (keep corners alive for flexibility!).' },
        ],
      },
      back: {
        tag: '2/2 · MATCHING & LIFELINE',
        left: [
          { h: 'CLEARING CARDS' },
          { b: 'Match **Black** ({S}{C}) cards against **Red** ({H}{D}) cards of the **exact same total** (e.g. red 4+2 removes black 6).' },
          { b: 'Remove matched cards; flip the next card underneath any exposed stack.' },
        ],
        right: [
          { h: 'REMAINDER LIFELINE & END' },
          { b: 'If stuck, draw 1 from Remainder face-up **on top of the Joker** (max **3** cards on Joker; playable anytime).' },
          { b: '**Win:** Clear any **Wall** stack AND have **0 cards** left on top of the Joker.' },
          { b: '**Lose:** No legal match & Remainder empty (or 3 cards on Joker).' },
        ],
      },
    },
    compact: {
      tag: '1/1 · CHEAT SHEET',
      left: [
        { h: 'SETUP (52 + 1 JOKER)' },
        { b: 'Joker center · **4 Walls** (N/S/E/W) = **6** cards each · **4 Corners** = **2** each. Flip all 8 tops. Rest = Remainder.' },
        { b: '**Values:** A1, 2–10, J11, Q12, K13.' },
        { b: '**Clear:** Match **Black** ({S}{C}) sum = **Red** ({H}{D}) sum. Flip revealed cards.' },
      ],
      right: [
        { h: 'LIFELINE & ESCAPE' },
        { b: '**Stuck:** Draw 1 Remainder face-up **onto Joker** (max **3**; usable in matches).' },
        { b: '**Win:** Empty **1 Wall** (not corner!) with **0 cards** on Joker.' },
        { b: '**Lose:** No match & cannot draw to Joker.' },
      ],
    },
  },

  {
    id: 'regicide',
    title: 'Regicide',
    subtitle: 'Solo Boss Battler · 54 Cards',
    author: 'Badgers from Mars',
    accent: '#9f1239',
    full: {
      front: {
        tag: '1/2 · SETUP & TURN',
        left: [
          { h: 'CASTLE & TAVERN' },
          { b: '**Castle (12):** Stack 4 **K** (bottom), 4 **Q** (mid), 4 **J** (top), each tier shuffled. Flip top **J**.' },
          { b: '**Stats:** **J** 20 HP / 10 Atk · **Q** 30 / 15 · **K** 40 / 20.' },
          { b: '**Tavern:** Shuffle A–10. Hand limit **8**. Keep **2 Jokers** face-up aside.' },
        ],
        right: [
          { h: 'TURN (4 STEPS)' },
          { b: '**1. Play:** 1 card, a **combo** of same rank summing **≤ 10**, or **Ace (1)** + 1 card.' },
          { b: '**2. Suit Powers:** Trigger played suit(s) unless enemy is **immune** (matches enemy suit).' },
          { b: '**3. Damage:** Deal total value. Exact kill → enemy goes **top** of Tavern; overkill → discard.' },
          { b: '**4. Suffer:** If alive, discard hand cards summing **≥** remaining Atk.' },
        ],
      },
      back: {
        tag: '2/2 · SUIT POWERS & JOKERS',
        left: [
          { h: 'SUIT POWERS (X = TOTAL PLAYED)' },
          { b: '{S} **Shield:** Permanently reduce enemy Atk by **X**.' },
          { b: '{C} **Double:** Deal **2×** damage (counts total combo!).' },
          { b: '{H} **Heal:** Shuffle discard; put **X** random cards on **bottom** of Tavern.' },
          { b: '{D} **Draw:** Draw **X** cards from Tavern (up to hand limit 8).' },
        ],
        right: [
          { h: 'SOLO JOKERS & END' },
          { b: 'On your turn, flip 1 face-up **Joker** to discard your whole hand & draw **8** new cards (does not end turn).' },
          { b: 'Captured Royals in hand: **J**=10, **Q**=15, **K**=20.' },
          { b: '**Win:** Defeat all **12** Royals (0 Jokers used = Gold!). **Lose:** Cannot pay Atk.' },
        ],
      },
    },
    compact: {
      tag: '1/1 · CHEAT SHEET',
      left: [
        { h: 'CASTLE & TURN (HAND 8)' },
        { b: '**J** 20/10 · **Q** 30/15 · **K** 40/20. Play 1 card, same-rank sum **≤10**, or **A(1)**+card.' },
        { b: 'Enemy is **immune** to own suit power. Exact kill → **top** of Tavern.' },
        { b: 'If alive, discard hand **≥** Atk. **2 Solo Jokers:** flip to dump hand & draw 8.' },
      ],
      right: [
        { h: 'SUIT POWERS (X = PLAYED SUM)' },
        { b: '{S} **Shield:** −X enemy Atk permanently.' },
        { b: '{C} **Double:** Deal **2×** total damage.' },
        { b: '{H} **Heal:** X random discards → bottom of Tavern.' },
        { b: '{D} **Draw:** Draw X cards (max hand 8). Captured **J**10 **Q**15 **K**20.' },
      ],
    },
  },

  {
    id: 'the-bogey',
    title: 'The Bogey',
    subtitle: 'Column Solitaire · 52 Cards',
    author: 'Katharine Turner',
    accent: '#0f766e',
    full: {
      front: {
        tag: '1/2 · SETUP & COLUMNS',
        left: [
          { h: 'SETUP (52 CARDS)' },
          { b: 'Remove Jokers; shuffle 52 cards. Deal **5** cards to hand. Table starts empty.' },
          { b: '**Goal:** Play all **52** cards into vertical columns using as **few columns** as possible.' },
        ],
        right: [
          { h: 'COLUMN RULES' },
          { b: 'Each column is **one suit** in **strictly descending** order (**K**→**A**). Skipping ranks is allowed (e.g. **J**→**7**).' },
          { b: 'Any card may start a **new column** on an empty spot.' },
        ],
      },
      back: {
        tag: '2/2 · TURNS & RANKS',
        left: [
          { h: 'ALTERNATING TURNS' },
          { b: '**1. You:** Draw up to **5** cards. Play any number to columns, discard any face-down, or hold.' },
          { b: '**2. The Bogey:** Flip top deck card — you **must** play it immediately to a legal column (or start a new one).' },
          { b: 'When deck empties, flip discard pile into a new draw pile.' },
        ],
        right: [
          { h: 'VICTORY RANKS' },
          { b: '**≤ 8 cols:** Epic · **9:** Legendary · **10:** Advanced · **11:** Normal · **12:** Novice.' },
          { b: 'Challenge yourself by setting a max column cap before starting!' },
        ],
      },
    },
    compact: {
      tag: '1/1 · CHEAT SHEET',
      left: [
        { h: 'SETUP & COLUMNS (52 CARDS)' },
        { b: 'Deal **5** cards; empty table. Goal: place all 52 in **as few columns** as possible.' },
        { b: '**Columns:** Same suit, strictly descending (**K**→**A**; skipping OK). Any card starts a new column.' },
      ],
      right: [
        { h: 'TURNS & SCORING' },
        { b: '**You:** Draw to **5**; play, discard face-down, or hold any.' },
        { b: '**Bogey:** Flip top deck card — **must** play immediately. Reshuffle discard when deck empties.' },
        { b: '**Ranks:** ≤8 Epic · 9 Legend · 10 Adv · 11 Norm · 12 Novice.' },
      ],
    },
  },

  {
    id: 'alpine-solitaire',
    title: 'Alpine Solitaire',
    subtitle: 'Climbing Shedder · 52 Cards',
    author: 'Austin Palmer',
    accent: '#0369a1',
    full: {
      front: {
        tag: '1/2 · ROUTES & SETUP',
        left: [
          { h: 'SETUP & GOAL (52 CARDS)' },
          { b: 'Draw **10** cards to hand; flip **1** card to **Fatigue Pile**. **A**=1, **J**=11, **Q**=12, **K**=13.' },
          { b: '**Win:** Empty your hand **3 times** (3 escalating **Milestones** on your Trail).' },
          { b: '**Lose:** Must draw when both deck & Fatigue are empty.' },
        ],
        right: [
          { h: '3 ROUTE TYPES (MUST BEAT PREV)' },
          { b: '**Ascent:** Consecutive ascending, any suit (anchor = **high** card).' },
          { b: '**Traverse:** Same rank (anchor = that rank).' },
          { b: '**Descent:** Descending, **same suit** (anchor = **low** card).' },
          { b: 'Beat prev route with **more cards** or **higher anchor** (ties: Asc > Trav > Desc).' },
        ],
      },
      back: {
        tag: '2/2 · APPROACH & REST',
        left: [
          { h: 'ANCHOR SUIT PENALTY (DRAW)' },
          { b: 'Draw cards (capped at **cards just played**):' },
          { b: '{C} 1 per hand card **lower** than anchor.' },
          { b: '{D} 1 per {D} left in hand.' },
          { b: '{H} 1 per hand card **higher** than anchor.' },
          { b: '{S} 1 per **non-{S} suit** in your played route.' },
        ],
        right: [
          { h: 'CAMPS & RESTING' },
          { b: '**Camp (0 cards left):** Route becomes a **Milestone** (must beat prev Milestone!). Discard play area, draw **10**, add **1** to Fatigue.' },
          { b: '**Rest:** Discard play area, take **all** Fatigue cards into hand, deal **2** new cards to Fatigue.' },
        ],
      },
    },
    compact: {
      tag: '1/1 · CHEAT SHEET',
      left: [
        { h: 'ROUTES (HAND 10, FATIGUE 1)' },
        { b: '**Ascent:** Consec ↑ (anchor=high). **Traverse:** Same # (anchor=#). **Descent:** Same-suit ↓ (anchor=low).' },
        { b: 'Beat prev route: **more cards** or **higher anchor** (Asc>Trav>Desc).' },
        { b: '**Camp (hand empty):** Add Milestone (must beat prev), draw **10**, +1 Fatigue. **Win:** 3 Camps.' },
      ],
      right: [
        { h: 'ANCHOR DRAW (MAX = PLAYED) & REST' },
        { b: '{C} per hand < anchor · {H} per hand > anchor · {D} per {D} in hand · {S} per non-{S} suit played.' },
        { b: '**Rest:** Clear play area, take **all** Fatigue into hand, +2 to Fatigue.' },
        { b: '**Lose:** Cannot draw from empty deck & Fatigue.' },
      ],
    },
  },

  {
    id: 'jam-tarts',
    title: 'Jam Tarts',
    subtitle: 'Berry Sets · 52 Cards',
    author: 'Julian Anstey',
    accent: '#9333ea',
    full: {
      front: {
        tag: '1/2 · SETUP & TURN',
        left: [
          { h: 'SETUP (52 CARDS)' },
          { b: 'Place **Q{H}** face-up at top. Shuffle **A–10** of {C} (**Berries**) in a row below her.' },
          { b: 'Shuffle remaining 41 cards; deal **1 Retainer** face-up left & right of **Q{H}**, and **3** cards to hand.' },
        ],
        right: [
          { h: 'TURN & GOAL' },
          { b: 'Play **1** card from your **hand** or either **Retainer** face-up under any Berry column.' },
          { b: 'Immediately refill any used Retainer (or draw to keep 3 in hand).' },
          { b: '**Goal:** Collect all **10 Berries** ({C} A–10) onto **Q{H}**.' },
        ],
      },
      back: {
        tag: '2/2 · COLLECTING & SCORE',
        left: [
          { h: 'COLLECTING A BERRY (3+ CARDS)' },
          { b: 'Form any **3-card set** beneath a Berry:' },
          { b: '**Straight:** 3 consecutive ranks (must include Berry\'s rank).' },
          { b: '**Flush:** 3 same-suit cards (must include Berry\'s rank).' },
          { b: '**3 Face Cards:** Any 3 **J/Q/K** (no rank match needed).' },
        ],
        right: [
          { h: 'SWEEP & SCORING' },
          { b: 'When complete, move the {C} Berry onto **Q{H}** (leave played cards on table).' },
          { b: '**Score:** Sum collected Berry values (**A**=1) + **5** bonus if all 10 collected + **1** per leftover card in hand/deck.' },
        ],
      },
    },
    compact: {
      tag: '1/1 · CHEAT SHEET',
      left: [
        { h: 'SETUP & TURN (52 CARDS)' },
        { b: '**Q{H}** top · row of **A–10** {C} Berries below · **2 Retainers** beside Q{H} · **3** in hand.' },
        { b: 'Play **1** card (hand or Retainer) under any Berry; refill slot.' },
        { b: '**Goal:** Collect all **10** {C} Berries onto **Q{H}**.' },
      ],
      right: [
        { h: 'SETS (3+ CARDS) & SCORE' },
        { b: '**Straight** or **Flush** of 3 (must include Berry\'s **rank**), OR any **3 Face Cards** (J/Q/K).' },
        { b: 'Move Berry onto Q{H} (leave cards below).' },
        { b: '**Score:** Sum Berry pips (**A**=1) + **5** (all 10) + **1**/leftover card.' },
      ],
    },
  },

  {
    id: 'solatro',
    title: 'Solatro',
    subtitle: 'Physical Balatro · 54 Cards',
    author: 'TechDweeb',
    accent: '#4338ca',
    full: {
      front: {
        tag: '1/2 · ROUNDS & JOKERS',
        left: [
          { h: 'SETUP & ROUNDS (54 CARDS)' },
          { b: 'Shuffle 52 + 2 Jokers; deal **8** cards.' },
          { b: 'Per round: **3 Plays** (up to 5 cards) & **3 Discards** (1–5 cards). Always draw back to **8**.' },
          { b: '**Targets:** R1=**25**, R2=**50**, R3=**75** (+**25**/round).' },
          { b: 'Beat target → reshuffle all & advance. Fail → lose.' },
        ],
        right: [
          { h: 'JOKERS & BONUS SHOPPE' },
          { b: '**Joker:** Wild card. May **bank** 1 for later (discard when used). Drawing a **2nd** while banking loses **both**!' },
          { b: '**Shoppe (spend pts):** Extra Card **10** · Extra Discard **25** · Pocket Pts **50** · Extra Hand **75** · 2× Score **100** · Shield **150**.' },
        ],
      },
      back: {
        tag: '2/2 · POKER SCORING',
        left: [
          { h: 'HAND VALUES (LOW → MID)' },
          { b: '**High Card:** 5 · **Pair:** 10 · **Two Pair:** 20' },
          { b: '**Three of a Kind:** 30 · **Straight:** 40' },
          { b: '**Flush:** 50 · **Full House:** 60' },
        ],
        right: [
          { h: 'HIGH HANDS & RANKS' },
          { b: '**Four of a Kind:** 100 · **Straight Flush:** 125 · **Royal Flush:** 150.' },
          { b: '**Ranks:** R3 Cat Food · R5 Little Dweeb · R7 Official Dweeb · R10+ Giga-Dweeb!' },
        ],
      },
    },
    compact: {
      tag: '1/1 · CHEAT SHEET',
      left: [
        { h: 'ROUND (HAND 8, 54 CARDS)' },
        { b: '**3 Plays** (≤5 cards) & **3 Discards** (1–5). Refill to **8**.' },
        { b: '**Target:** **25** × Round (+25 each). Reshuffle between rounds.' },
        { b: '**Jokers:** Wild; may bank 1 (draw 2nd while banking = lose **both**!).' },
      ],
      right: [
        { h: 'SCORING & SHOPPE' },
        { b: 'High **5** · Pair **10** · 2P **20** · 3K **30** · Str **40** · Fl **50** · FH **60** · 4K **100** · SF **125** · RF **150**.' },
        { b: '**Shoppe:** +Card **10** · +Disc **25** · +Hand **75** · 2× **100** · Shield **150**.' },
      ],
    },
  },

  // ── 2-PLAYER MODERN TRAVEL GAMES ──────────────────────────────────────────

  {
    id: 'cuttle',
    title: 'Cuttle',
    subtitle: '2P Battle Card · 52 Cards',
    players: '2P',
    author: 'Kenneth Krenzel',
    accent: '#dc2626',
    full: {
      front: {
        tag: '1/2 · TURN & BASICS',
        left: [
          { h: 'SETUP & GOAL (52 CARDS)' },
          { b: 'Deal **5** to non-dealer (goes 1st), **6** to dealer. Max hand **8**.' },
          { b: '**Goal:** Reach **21 pts** in face-up point cards (**K** lowers target: 1K=**14**, 2K=**10**, 3K=**7**, 4K=**5**).' },
          { b: 'Suit rank (low→high): {C} < {D} < {H} < {S}.' },
        ],
        right: [
          { h: 'ON YOUR TURN (DO 1)' },
          { b: '**Draw** 1 card (if under 8), **OR** play 1 card as:' },
          { b: '**Points (A–10):** Face-up in front of you.' },
          { b: '**Scuttle (A–10):** Play higher card (or same rank, higher suit) onto opponent\'s point card → scrap both.' },
          { b: '**One-Off (A–7, 9)** or **Permanent (8, J, Q, K)** (see 2/2).' },
        ],
      },
      back: {
        tag: '2/2 · CARD POWERS',
        left: [
          { h: 'ONE-OFF EFFECTS (SCRAP)' },
          { b: '**A:** Scrap **all** point cards. **2:** Scrap 1 permanent, OR **counter** a One-Off on opponent\'s turn.' },
          { b: '**3:** Take any 1 card from scrap. **4:** Opp discards **2**.' },
          { b: '**5:** Draw **2**. **6:** Scrap **all** permanents.' },
          { b: '**7:** Reveal top card & play immediately. **9:** Bounce 1 permanent to hand.' },
        ],
        right: [
          { h: 'PERMANENTS (STAY IN PLAY)' },
          { b: '**8 (Glasses):** Play sideways; opponent plays with **hand revealed**.' },
          { b: '**J (Steal):** Attach to opp\'s point card to steal it (stackable).' },
          { b: '**Q (Shield):** Protects your other cards from single-target effects (2, 9, J).' },
          { b: '**K (Crown):** Lowers win threshold (**14 / 10 / 7 / 5**). **10:** Pure 10 pts.' },
        ],
      },
    },
    compact: {
      tag: '1/1 · 2P CHEAT SHEET',
      left: [
        { h: 'CUTTLE (2P · RACE TO 21 PTS)' },
        { b: 'Deal **5/6** (max 8). Turn: **Draw 1**, play **Points (A–10)**, **Scuttle** opp\'s lower/same-rank point ({C}<{D}<{H}<{S}), **One-Off**, or **Permanent**.' },
        { b: '**Perm:** **8** Glasses (see hand) · **J** Steal point · **Q** Protects vs 2/9/J · **K** Win at **14/10/7/5**.' },
      ],
      right: [
        { h: 'ONE-OFFS (PLAY TO SCRAP)' },
        { b: '**A** Wipe all points · **2** Scrap perm OR counter One-Off · **3** Regrow from scrap · **4** Opp discards 2.' },
        { b: '**5** Draw 2 · **6** Wipe all perms · **7** Flip & play top card · **9** Bounce 1 perm to hand · **10** Pure points.' },
      ],
    },
  },

  {
    id: 'fox-in-the-forest',
    title: 'Fox in the Forest',
    subtitle: '2P Trick-Taker · 33 Cards',
    players: '2P',
    author: 'Joshua Buergel',
    accent: '#ea580c',
    full: {
      front: {
        tag: '1/2 · SETUP & SCORING',
        left: [
          { h: 'DECK (33 CARDS: 3 SUITS A–J)' },
          { b: 'Use **A–J** (**A**=1, **J**=11) of **3 suits** (drop 1 suit, Q, K, Jokers).' },
          { b: 'Deal **13** cards each; flip 1 face-up as **Decree (Trump)**.' },
          { b: 'Must follow led suit if able. Winner leads next (unless **A** played).' },
        ],
        right: [
          { h: 'ROUND SCORING (TO 21 PTS)' },
          { b: '**0–3 tricks (Humble):** **6 pts**' },
          { b: '**4 / 5 / 6 tricks:** **1 / 2 / 3 pts**' },
          { b: '**7–9 tricks (Victorious):** **6 pts**' },
          { b: '**10–13 tricks (Greedy!):** **0 pts**' },
          { b: 'Plus **+1 pt** immediately for each **7** won in a trick.' },
        ],
      },
      back: {
        tag: '2/2 · ODD CARD POWERS',
        left: [
          { h: 'TRIGGER WHEN PLAYED' },
          { b: '**A (1 · Swan):** Even if you lose this trick, **you lead next**.' },
          { b: '**3 (Fox):** May **swap** the face-up Decree (trump) with 1 hand card.' },
          { b: '**5 (Woodcutter):** Draw 1 from deck, then put 1 hand card on deck bottom.' },
        ],
        right: [
          { h: 'ODD POWERS (CONT.)' },
          { b: '**7 (Treasure):** Winner of this trick gets **+1 bonus pt** per 7.' },
          { b: '**9 (Witch):** If only one 9 is in the trick, it counts as **trump**.' },
          { b: '**J (11 · Monarch):** When led, opp must play the **A (1)** or their **highest** card of that suit.' },
        ],
      },
    },
    compact: {
      tag: '1/1 · 2P CHEAT SHEET',
      left: [
        { h: '3 SUITS A–J (33) · DEAL 13 + TRUMP' },
        { b: '**A**=1, **J**=11. Follow suit. **Score (to 21):** **0–3**=6 · **4/5/6**=1/2/3 · **7–9**=6 · **10–13 (Greedy!)**=**0**.' },
        { b: 'Each **7** won in a trick scores **+1 pt**.' },
      ],
      right: [
        { h: 'ODD POWERS (ON PLAY)' },
        { b: '**A(1):** Lead next even if you lose · **3:** Swap trump with hand · **5:** Draw 1, put 1 on deck bottom.' },
        { b: '**7:** +1 pt to winner · **9:** Counts as trump (if solo 9) · **J(11):** Led → opp plays **A** or highest of suit.' },
      ],
    },
  },

  {
    id: 'gops',
    title: 'GOPS',
    subtitle: '2P Blind Bidding · 39 Cards',
    players: '2P',
    author: 'Merrill Flood',
    accent: '#ca8a04',
    full: {
      front: {
        tag: '1/2 · SETUP & BIDDING',
        left: [
          { h: 'SETUP (3 SUITS · 39 CARDS)' },
          { b: 'Remove {C} & Jokers. Shuffle {D} (**A–K**) face-down as the **Prize Deck**.' },
          { b: 'Player 1 takes all **13** {S}; Player 2 takes all **13** {H}.' },
          { b: '**Values:** **A**=1, **2–10**=face, **J**=11, **Q**=12, **K**=13.' },
        ],
        right: [
          { h: 'EACH ROUND (13 ROUNDS)' },
          { b: '**1.** Flip the top {D} card face-up as the prize.' },
          { b: '**2.** Both players secretly pick 1 bid card from hand and place it **face-down**.' },
          { b: '**3.** Reveal simultaneously! Higher bid wins the {D} prize.' },
        ],
      },
      back: {
        tag: '2/2 · TIES & SCORING',
        left: [
          { h: 'TIES & DISCARDING' },
          { b: 'Both bid cards are **discarded** after every round (each value 1–13 can only be bid once!).' },
          { b: '**Tie:** Leave the {D} prize on the table and flip the **next** {D} — next round\'s winner takes **all** stacked prizes!' },
        ],
        right: [
          { h: 'WINNING & VARIANTS' },
          { b: 'After 13 rounds, sum your won {D} values (**91** total pts; **46+** wins).' },
          { b: '**Open Variant:** Flip all 13 {D} in a row at start so both players know the exact prize order!' },
        ],
      },
    },
    compact: {
      tag: '1/1 · 2P CHEAT SHEET',
      left: [
        { h: 'GAME OF PURE STRATEGY (39 CARDS)' },
        { b: 'Shuffle {D} (**A–K**) as Prizes. P1 holds all {S}; P2 holds all {H}. **A**=1 … **K**=13.' },
        { b: 'Flip top {D}. Both bid 1 card **face-down** & reveal simultaneously.' },
      ],
      right: [
        { h: 'TIES & WINNING' },
        { b: 'Higher bid wins {D}. Both bids are discarded permanently.' },
        { b: '**Tie:** Prize stays & stacks with next {D}!' },
        { b: 'After 13 rounds, highest {D} sum wins (**46+** of 91 pts).' },
      ],
    },
  },

  {
    id: 'schotten-totten',
    title: 'Schotten Totten',
    subtitle: '2P Lane Duel · 45 Cards',
    players: '2P',
    author: 'Reiner Knizia (Adapt.)',
    accent: '#0d9488',
    full: {
      front: {
        tag: '1/2 · SETUP & TURN',
        left: [
          { h: 'SETUP (45 CARDS)' },
          { b: 'Lay **9 face cards** (J/Q/K) face-down in a center row as **Border Stones** (use 7 for a tighter game).' },
          { b: 'Shuffle **2–10** of all 4 suits (36 cards). Deal **6** cards each.' },
          { b: '**Win:** Claim **5** stones total OR **3 adjacent** stones.' },
        ],
        right: [
          { h: 'TURN & CLAIMING' },
          { b: 'Play **1** card to your side of any unclaimed stone (max **3** cards per side), then draw 1.' },
          { b: '**Claim:** Before drawing, claim a stone if your 3 cards beat opp\'s 3, OR **prove** opp cannot possibly beat you using remaining unseen cards.' },
        ],
      },
      back: {
        tag: '2/2 · FORMATIONS',
        left: [
          { h: '3-CARD FORMATIONS (HIGH→LOW)' },
          { b: '**1. Color Run:** 3 consecutive, **same suit**.' },
          { b: '**2. Three of a Kind:** 3 **same rank**.' },
          { b: '**3. Color (Flush):** 3 **same suit**.' },
          { b: '**4. Run (Straight):** 3 consecutive, any suit.' },
          { b: '**5. Sum:** Any 3 cards.' },
        ],
        right: [
          { h: 'TIEBREAKERS' },
          { b: 'Within the same formation tier, **higher total pip sum** wins.' },
          { b: 'If exact sum ties, whoever completed their **3rd card first** on that stone wins it!' },
          { b: 'When deck empties, keep playing from hand until someone wins.' },
        ],
      },
    },
    compact: {
      tag: '1/1 · 2P CHEAT SHEET',
      left: [
        { h: 'SETUP & TURN (9 STONES + 2–10)' },
        { b: 'Row of **9** face-down face cards = Stones. Shuffle **2–10** (36); deal **6** each.' },
        { b: 'Play **1** card to your side of a stone (max 3), then draw 1. Claim when beaten or **provably** unbeatable.' },
        { b: '**Win:** **5** stones OR **3 adjacent** stones.' },
      ],
      right: [
        { h: 'FORMATIONS (HIGH → LOW)' },
        { b: '**1.** Color Run (same suit consec) · **2.** 3-of-a-Kind · **3.** Color (flush) · **4.** Run (consec) · **5.** Sum.' },
        { b: '**Ties:** Higher pip sum wins; exact tie goes to whoever finished their 3rd card **first**.' },
      ],
    },
  },

  {
    id: 'haggis',
    title: 'Haggis',
    subtitle: '2P Climbing · 42 Cards',
    players: '2P',
    author: 'Sean Ross',
    accent: '#15803d',
    full: {
      front: {
        tag: '1/2 · SETUP & CLIMBING',
        left: [
          { h: 'SETUP (42 CARDS)' },
          { b: 'Remove all **Aces** & 2 of each face card. Give each player **1 J, 1 Q, 1 K** face-up on the table (**Wilds**).' },
          { b: 'Shuffle **2–10** (36 cards); deal **14** each. Put 8 aside face-down (**Haggis**).' },
          { b: 'Optional pre-round Bet to go out 1st: **15** (Little) or **30** (Big).' },
        ],
        right: [
          { h: 'CLIMBING & WILDS' },
          { b: 'Lead a **Set** (1–4 same rank) or **Sequence** (3+ consecutive singles or pairs/triples). Rank: **2**→**K**.' },
          { b: 'Opp must play a **higher** combo of exact same type/length, a **Bomb**, or **Pass** (winner captures trick & leads).' },
          { b: '**Wilds (J/Q/K):** Play solo OR sub for any lower card (with ≥1 real card).' },
        ],
      },
      back: {
        tag: '2/2 · BOMBS & SCORING',
        left: [
          { h: 'BOMBS (BEAT ANY NORMAL PLAY)' },
          { b: 'Ranked low → high (no wilds in 3-5-7-9):' },
          { b: '**1.** **3-5-7-9** (4 different suits) · **2.** **J+Q** · **3.** **J+K** · **4.** **Q+K** · **5.** **J+Q+K** · **6.** **3-5-7-9** (same suit!).' },
          { b: 'If a Bomb wins the trick, **loser** gets the captured cards!' },
        ],
        right: [
          { h: 'SCORING (TO 250 PTS)' },
          { b: 'Round ends when 1 player empties hand (wilds left on table don\'t block going out).' },
          { b: '**Captured:** **3**=1, **5**=1, **7**=1, **9**=1, **J**=2, **Q**=3, **K**=5.' },
          { b: '**Run-out bonus:** **5 pts** per card left in opp\'s hand + Bet pts.' },
        ],
      },
    },
    compact: {
      tag: '1/1 · 2P CHEAT SHEET',
      left: [
        { h: 'SETUP & PLAY (2–10 + J Q K EACH)' },
        { b: 'Each gets **J Q K** face-up (wilds). Deal **14** each from **2–10** (8 aside).' },
        { b: 'Climb with **Sets** (same #) or **Runs** (3+ consec). Beat exact same type/count, play a **Bomb**, or Pass.' },
        { b: 'Wilds sub for lower ranks (needs ≥1 real card).' },
      ],
      right: [
        { h: 'BOMBS & SCORING (TO 250)' },
        { b: '**Bombs (low→high):** **3-5-7-9** (rainbow) < **JQ** < **JK** < **QK** < **JQK** < **3-5-7-9** (same suit). Bomb trick cards go to **loser**!' },
        { b: '**Pts:** Odd **3/5/7/9**=1, **J**2 **Q**3 **K**5 + **5**/card left in opp hand + Bet (15/30).' },
      ],
    },
  },

  {
    id: 'yaniv',
    title: 'Yaniv',
    subtitle: '2P Shed & Bluff · 54 Cards',
    players: '2P',
    author: 'Modern Travel Classic',
    accent: '#0284c7',
    full: {
      front: {
        tag: '1/2 · SETUP & TURN',
        left: [
          { h: 'SETUP & VALUES (54 CARDS)' },
          { b: 'Shuffle 52 + **2 Jokers**. Deal **5** cards each; flip 1 to start Discard pile.' },
          { b: '**Values:** **Joker**=**0** · **A**=1 · **2–10**=face · **J Q K**=**10**.' },
          { b: '**Goal:** Have the **lowest** hand total (eliminate at **100** or **200** pts).' },
        ],
        right: [
          { h: 'TURN: DISCARD THEN DRAW 1' },
          { b: '**1. Discard:** Play 1 card, **2+ same rank** (no Jokers), OR **3+ same-suit run** (Jokers wild).' },
          { b: '**2. Draw 1:** Take top of Draw pile OR **top** of previous Discard (only the **first or last** card of a multi-card discard!).' },
        ],
      },
      back: {
        tag: '2/2 · YANIV & ASSAF',
        left: [
          { h: 'CALLING "YANIV!" (≤ 7 PTS)' },
          { b: 'At start of your turn, if your hand sums to **7 or less**, call **"Yaniv!"** and reveal both hands.' },
          { b: '**Success (strictly lowest):** Caller scores **0**; opponent adds their hand total.' },
        ],
        right: [
          { h: '"ASSAF!" PENALTY & HALVING' },
          { b: '**Assaf:** If opponent has **≤** your total, caller takes **hand + 30 penalty**; opponent scores **0**!' },
          { b: '**Half-Score Rule:** Landing on an exact multiple of **50** (50, 100, 150) cuts your total score in **half**!' },
        ],
      },
    },
    compact: {
      tag: '1/1 · 2P CHEAT SHEET',
      left: [
        { h: 'SETUP & TURN (54 CARDS, DEAL 5)' },
        { b: '**Pts:** **Joker**=0, **A**=1, **2–10**=face, **J Q K**=10.' },
        { b: '**1. Discard:** 1 card, **2+ same rank**, or **3+ same-suit run** (Joker wild).' },
        { b: '**2. Draw 1:** Deck OR **first/last** card of opp\'s last discard.' },
      ],
      right: [
        { h: 'YANIV (≤ 7) & ASSAF (+30)' },
        { b: 'Start of turn with hand **≤ 7**: call **"Yaniv!"** Strictly lowest → **0 pts**, opp takes hand.' },
        { b: '**Assaf:** Opp is **≤** you → you take **hand + 30**, opp gets 0!' },
        { b: 'Hitting exact **50/100** halves your score. First over **100/200** loses.' },
      ],
    },
  },

  {
    id: 'durak',
    title: '2-Player Durak',
    subtitle: '2P Attack/Defend · 36 Cards',
    players: '2P',
    author: 'Eastern European Classic',
    accent: '#475569',
    full: {
      front: {
        tag: '1/2 · SETUP & ATTACK',
        left: [
          { h: 'SETUP (36 CARDS: 6–A)' },
          { b: 'Use **6–10, J, Q, K, A** (drop 2–5 & Jokers). Deal **6** cards each.' },
          { b: 'Flip next card sideways under the deck — its suit is **Trump**. Lowest trump attacks 1st.' },
          { b: '**Goal:** Empty your hand first (last player with cards is the **Durak**!).' },
        ],
        right: [
          { h: 'ATTACKING & DEFENDING' },
          { b: '**Attacker** leads 1 card. **Defender** must beat it with a **higher card of the same suit** OR any **Trump** (trumps only beaten by higher trumps).' },
          { b: '**Pile On:** Attacker may add more cards matching **any rank** currently on the table (max 6 attacks, or defender\'s hand size).' },
        ],
      },
      back: {
        tag: '2/2 · RESOLUTION & END',
        left: [
          { h: 'BOUT OUTCOME' },
          { b: '**Defended All:** Discard all table cards. Both draw back to **6** (attacker draws 1st). Roles **swap**!' },
          { b: '**Cannot Defend:** Defender **picks up every card** on the table! Attacker draws back to **6** and **attacks again**.' },
        ],
        right: [
          { h: 'ENDGAME (EMPTY DECK)' },
          { b: 'The face-up Trump card is the **last** card drawn from the deck.' },
          { b: 'Once deck is empty, no more drawing — play continues with full knowledge until one player empties their hand!' },
        ],
      },
    },
    compact: {
      tag: '1/1 · 2P CHEAT SHEET',
      left: [
        { h: 'SETUP (36 CARDS: 6–A, DEAL 6)' },
        { b: 'Flip bottom deck card sideways = **Trump**. Lowest trump attacks 1st.' },
        { b: '**Attack:** Lead 1 card; may add cards matching **any rank on table** (max 6 or def hand).' },
      ],
      right: [
        { h: 'DEFEND & REFILL' },
        { b: '**Defend:** Beat each card with **higher same suit** or **Trump**.' },
        { b: '**Success:** Scrap table, both draw to **6** (attacker 1st), **swap roles**.' },
        { b: '**Fail:** Defender **takes whole table**; attacker refills & goes again. Empty hand 1st wins!' },
      ],
    },
  },

  {
    id: 'regicide-2p',
    title: 'Regicide (2P Co-op)',
    subtitle: '2P Co-op Bosses · 52 Cards',
    players: '2P',
    author: 'Badgers from Mars',
    accent: '#be123c',
    full: {
      front: {
        tag: '1/2 · 2P CO-OP SETUP',
        left: [
          { h: 'SETUP (52 CARDS, NO JOKERS)' },
          { b: '**Castle (12):** 4 **K** (bottom), 4 **Q** (mid), 4 **J** (top), each tier shuffled. Flip top **J**.' },
          { b: '**Stats:** **J** 20/10 · **Q** 30/15 · **K** 40/20.' },
          { b: '**Tavern:** Shuffle A–10; deal **7** cards each (max hand **7**).' },
          { b: '**Table Talk:** No naming exact cards/values in hand!' },
        ],
        right: [
          { h: 'TURN (ALTERNATE)' },
          { b: '**1. Play** 1 card, same-rank **≤10**, **A(1)**+card, or **Yield** (not both in a row).' },
          { b: '**2. Suit Power** (enemy is **immune** to own suit).' },
          { b: '**3. Damage:** Exact kill → enemy on **top** of Tavern.' },
          { b: '**4. Suffer:** Active player discards **≥** Atk.' },
        ],
      },
      back: {
        tag: '2/2 · SUIT POWERS',
        left: [
          { h: 'SUIT POWERS (X = PLAYED SUM)' },
          { b: '{S} **Shield:** −**X** enemy Atk permanently.' },
          { b: '{C} **Double:** Deal **2×** total damage.' },
          { b: '{H} **Heal:** Shuffle discard; put **X** random cards on **bottom** of Tavern.' },
          { b: '{D} **Draw:** Deal **X** cards **alternating** between both players (starting with active; skip if at 7).' },
        ],
        right: [
          { h: 'CAPTURED ROYALS & END' },
          { b: 'Captured Royals in hand: **J**=10, **Q**=15, **K**=20.' },
          { b: 'Resolve {H} **before** {D} if played together!' },
          { b: '**Win:** Defeat all **12** Royals together.' },
          { b: '**Lose:** Either player cannot pay enemy Atk.' },
        ],
      },
    },
    compact: {
      tag: '1/1 · 2P CO-OP SHEET',
      left: [
        { h: '2P CO-OP (52 CARDS, HAND 7)' },
        { b: '**J** 20/10 · **Q** 30/15 · **K** 40/20. No naming exact cards!' },
        { b: 'Play 1 card, same-rank **≤10**, **A(1)**+card, or **Yield** (not both in a row). Enemy immune to own suit. Exact kill → Tavern top.' },
        { b: 'If alive, active player discards **≥** Atk.' },
      ],
      right: [
        { h: 'SUIT POWERS (X = PLAYED SUM)' },
        { b: '{S} −X Atk · {C} **2×** dmg · {H} X random discards → Tavern bottom.' },
        { b: '{D} Draw X **alternating** between both players (max 7 each; {H} before {D}).' },
        { b: 'Captured **J**10 **Q**15 **K**20. **Win:** Beat all 12 Royals.' },
      ],
    },
  },
];
