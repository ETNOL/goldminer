# Paystreak: game specification

This folder describes the game as it is built today: every mechanic, concept and progression, in plain language. It says what the game does, not how the code does it. The original brief was the first README.md at the root of the project, and it is kept in the git history (commit 2ec345a). These specs record what that brief has become.

The specs describe the 2D game. The isometric build in `iso/` follows them, except for the differences listed under "The isometric build" in the README.md at the root of the project.

## Files

| File | Covers |
|---|---|
| 01-game-overview.md | The premise, the core loop, how a run starts and ends |
| 02-world-and-ground.md | The map, ground types, where the gold lies, how ground and loose dirt behave |
| 03-prospecting.md | Finding the gold: sampling, the detector, the core drill, the survey |
| 04-miner-on-foot.md | Moving, digging, carrying and panning by hand |
| 05-machines.md | Excavator, rock breaker, trucks, dozer, ripper, and the rules they share |
| 06-wash-plant.md | The cut, the hopper, feed rolls, jaw crusher, sluice, concentrate, tailings |
| 07-economy-and-seasons.md | The season clock, gold price, lease, bank, settlement, deed, retirement, score |
| 08-supply-catalog.md | Every upgrade, tier, price and prerequisite |
| 09-progression.md | The intended arc of a run and what each purchase unlocks |
| 10-interface-and-feedback.md | Controls, HUD, coaching, screens, saving, camera, sound, look |
| 11-design-rules.md | The standing rules new features must obey |
| 12-iso-the-year.md | The year of the isometric build: the clock, winter, pay days, debt, saving |

## Units and terms

| Term | Meaning |
|---|---|
| Metre | The world unit. The whole map is 140 m wide and 16 m tall. |
| Cell | The smallest piece of ground, a quarter of a metre square. |
| Yard | The load unit the HUD and the catalog talk in. Sixteen pieces of loose dirt make a yard. Cut by a machine, a yard is four cells of ground. Cut by hand, the pieces are half the size, so a hand yard is two cells. |
| Claim | The ground the player may dig. It grows as tracts are leased. |
| Tract | One of the three stretches of the claim. |
| The cut | The pit at the left of the map where dirt is dumped and washed. It has two floors: the plant floor under the road, and the tailings yard beyond it. |
| Haul road | The hard-packed strip between the cut and the claim, where machines park. |
| Pay, pay dirt | Ground worth washing. |
| Colour | Visible gold: specks drawn in the ground. |
| Poke | Clean gold in hand, ready to sell. |
| Concentrate | Gold the sluice has caught that still needs cleaning up before it sells at full price. |
| Tailings | Washed-out gravel. It heaps up in the tailings yard under the sluice tail and has to be cleared before it buries the tail. |
| Tailings yard | The lower floor of the cut, between the plant and the creek. |
| Freeze-up | The end of the season. |
| Gold value | All gold amounts are tracked in dollars at the base price of $2,000 an ounce, and shown as ounces. The season's price then scales the sale. |

## Status of the numbers

Every figure in these files is the current value in the game. Most were chosen during development and have not been confirmed by playtest. Treat them as the starting point for tuning, not as settled design.

## Open tuning questions

- The retirement minimum ($75,000), sluice recovery (85%), feed rates and hopper limit are first guesses.
- A Sluice Box takes 48 seconds to wash one Dump Truck load, which may throttle the first truck too tightly.
- Buying the whole catalog ($106,700) and the deed ($30,000) is already worth $83,350 at retirement with no cash at all, which is past the minimum.
- A truck holds its load when the hopper is full, but an excavator or dozer can still overfill it and spill dirt back onto the haul road.
- Dirt poured by hand straight onto the sluice skips the feed rolls.
- Tailings numbers are first guesses: one part in six of what is washed stays as gravel, the wash water cuts away about 10 yards of washing a minute, the yard takes about 150 yards of washing under a Sluice Box and about 340 under a Wash Plant, and the season was lengthened by 30 seconds to pay for the clearing.
- A dozer clears a full yard in about half a minute, there and back. An excavator is a clumsy second choice: from the foot of the ramp it cannot reach past the heap.
- Pay dirt that spills past the hopper into the tailings yard packs down with its gold and goes into the creek with the tailings unless it is dug back out.
- Tailings are barren. The 15% of the gold the sluice does not catch is simply gone, so there is no reason to wash tailings again.
- The ramp runs along the far wall of the cut, so a machine on it is drawn in front of the hopper and the sluice it is passing behind.
