# Paystreak: game specification

This folder describes the game as it is built today: every mechanic, concept and progression, in plain language. It says what the game does, not how the code does it. The original brief is the README.md at the root of the project; these specs record what that brief has become.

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

## Units and terms

| Term | Meaning |
|---|---|
| Metre | The world unit. The whole map is 140 m wide and 16 m tall. |
| Cell | The smallest piece of ground, a quarter of a metre square. |
| Yard | The load unit the HUD and the catalog talk in. Sixteen pieces of loose dirt make a yard. Cut by a machine, a yard is four cells of ground. Cut by hand, the pieces are half the size, so a hand yard is two cells. |
| Claim | The ground the player may dig. It grows as tracts are leased. |
| Tract | One of the three stretches of the claim. |
| The cut | The pit at the left of the map where dirt is dumped and washed. |
| Haul road | The hard-packed strip between the cut and the claim, where machines park. |
| Pay, pay dirt | Ground worth washing. |
| Colour | Visible gold: specks drawn in the ground. |
| Poke | Clean gold in hand, ready to sell. |
| Concentrate | Gold the sluice has caught that still needs cleaning up before it sells at full price. |
| Tailings | Washed-out waste. Every yard washed costs a reclamation fee. |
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
- The tailings fee is a flat charge with no mechanic behind it.
