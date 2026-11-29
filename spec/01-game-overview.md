# Game overview

## Premise

Paystreak is a 2D side-view gold mining game. A tract of placer ground is leased to the player for one season at a time. The player finds the gold, digs the ground, hauls it to the cut, washes it, and sells the gold at freeze-up. The sale must cover the lease. Whatever is left buys better equipment for next year. The run ends when the player retires rich or cannot pay what is owed.

The ground is real material. Dug earth breaks into loose pieces that pile, slump, pour and tumble under physics, from the shovel to the hopper to the sluice.

## The core loop

One season is one pass through this loop, repeated as many times as the clock allows:

1. **Prospect.** Sample the ground to learn where the gold lies and how deep.
2. **Dig.** Break the ground out with a shovel, a pick, an excavator or a dozer.
3. **Haul.** Carry the dirt to the cut by hand, by truck, or by pushing it there with a dozer.
4. **Wash.** Pan it by hand, or dump it into the hopper and let the sluice catch the gold.
5. **Clean up.** Turn concentrate into clean gold before the season ends, and keep the tailings from burying the sluice.

At freeze-up the gold is sold and the bills are paid. Winter is spent in the supply catalog. Then the next season starts on the same ground, with every hole still where it was dug.

## The shape of a run

- A new run stakes a new claim. The claim has a random seed that fixes its ground, its gold, the kind of claim it is, and the gold price of every season.
- The player starts with no cash, a shovel, two buckets and a pan, on the first and smallest tract.
- The bank lends from the first day, so the player may buy machines at once on credit or work up to them by hand.
- Each season the lease rises. Each season the player may reinvest in equipment, lease more ground, pay down the bank, or save.
- The deed removes the lease for good. It is a milestone, not the goal.
- **The goal is retirement.** When the outfit is worth $75,000 or more the player may sell up. Every dollar past $75,000 is the final score. See 07-economy-and-seasons.md.
- **The run is lost** if cash is below zero after a freeze-up settlement. The claim goes back to the landowner.

## Run start

1. **Title screen.** The premise, the retirement goal, the best score so far, and the controls. A saved run offers Continue beside New claim.
2. **The claim offer.** A new claim shows which of the three kinds of ground it is, explains the bank, and names the two tracts that lie past the far stakes.
3. **Season 1 begins.**

## Run end

- **Retired.** A ledger shows cash, the outfit sold at half price, the deed sold, the bank paid off, the $75,000 kept to live on, and the final score. A new best score is recorded. The save is removed.
- **Bust.** The freeze-up ledger shows the shortfall, the seasons lasted and the career gold. The save is removed.
- Either way the only way on is to stake a new claim.

## Pillars

- **The dirt is physical.** Moving material is the challenge and the pleasure.
- **Knowledge pays.** Deposits are compact, with barren ground between. Prospecting decides the season.
- **Machines are a real step up.** Each one moves far more than the step below it and brings its own skill.
- **Upgrades enable, they do not pay.** An upgrade gives capacity or capability that only earns if the player uses it.
- **Challenge, not toil.** See 11-design-rules.md.
