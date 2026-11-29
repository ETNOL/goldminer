# Paystreak

Paystreak is a 2D side-view gold mining game that runs in a browser. You lease a tract of placer ground for one season at a time. You find the gold, dig the ground, haul it to the wash plant and sell the gold at freeze-up. The sale must cover the lease. What is left buys better equipment for next year.

The ground is physical. Dug earth breaks into loose pieces that pile up, slump and pour, from the shovel to the hopper to the sluice.

## How to run it

Open `index.html` in a browser. The game has no build step and needs no server.

The game saves in the browser at the start of every season. There is one save. A new claim replaces it.

## A season

A season is six and a half minutes of play, shown as 120 days from break-up to freeze-up. You repeat this loop as many times as the clock allows:

1. Prospect. Sample the ground to learn where the gold lies and how deep.
2. Dig. Break the ground out with a shovel, a pick, an excavator or a dozer.
3. Haul. Carry the dirt to the cut by hand or by truck, or push it there with a dozer.
4. Wash. Pan the dirt by hand, or dump it into the hopper and let the sluice catch the gold.
5. Clean up. Turn the concentrate into clean gold before freeze-up, and keep the tailings from burying the sluice.

At freeze-up the game sells your gold, then pays the bank and the lease. If your cash is below zero after that, the run is over. You spend the winter in the supply catalog. The next season starts on the same ground, with every hole still where you dug it.

## The goal

The goal is to retire.

- The lease starts at $300 and rises 30% each season.
- The bank lends from the first day: up to $5,000 in season 1, and $2,000 more each season after. It adds 3% interest every 30 days.
- The deed costs $30,000 and ends the lease for good. The bank must be paid off first.
- You can retire in any winter when your outfit is worth $75,000 or more. Every dollar past $75,000 is your score.

The worth of the outfit is your cash, plus the deed at full price, plus equipment and tracts at half price, less your debt. Equipment is not money thrown away, but it must earn back the other half.

## The ground

Each new claim has a random seed. The seed fixes the ground, the gold, the kind of claim and the gold price of every season.

The gold lies in compact lenses with barren ground between them. A player who digs blind wastes the season. The richest gold lies deepest, on bedrock, under hardpan that a shovel cannot break.

There are three kinds of claim: bench ground, deep channel and pocket ground. Each puts its gold in a different place.

The claim has three tracts. You start on the Discovery Tract, 32 m of easy ground. You lease the two outer tracts later, and each needs a different machine:

- Frozen Bench has wide, rich gravel under a blanket of frozen muck. A dozer and ripper strip it.
- Reef Ground has ribs of gold-bearing quartz that stand on end. A rock breaker shatters them.

## Equipment

You start with a shovel, two buckets, a pan and no cash. The supply catalog sells the rest, one tier at a time.

| Job | You start with | The catalog adds |
|---|---|---|
| Prospecting | Test Pan | Metal Detector, Core Drill, Seismic Survey |
| Digging | Shovel | Pick & Spade, three sizes of excavator, bigger buckets, more breakout force, a rock breaker |
| Hauling | Buckets, 2 yards | Wheelbarrow (4 yards), Dump Truck (30 yards), Rock Truck (70 yards) |
| Dozing | Nothing | Three sizes of dozer, two rippers |
| Washing | Gold Pan | Sluice Box, Wash Plant, Jaw Crusher, Shaker Table |

A pan recovers 45% of the gold. A sluice recovers 85%.

The other upgrades add reach, capacity, force, pace or knowledge. Each one earns only if you put it to work.

The sluice drops washed gravel under its tail. If the heap buries the tail, the plant slows to a trickle. Drive a dozer down the ramp into the cut and push the heap into the creek.

## Controls

The game uses the keyboard and the mouse. The arrow keys work in place of W, A, S and D.

| Input | On foot | In a machine |
|---|---|---|
| A / D | Walk | Drive |
| W / Space | Jump. Hold W into a steep bank to climb it. | W tips the truck bed |
| S | Take the ladder down at the edge of the cut | |
| Mouse | Aim | Excavator: the bucket follows it. Dozer: the blade follows its height. |
| Left mouse | Dig | Excavator: dump, or hammer with the breaker. Dozer: drop the ripper. Truck: tip the bed. |
| Right mouse | Pour out what you carry | |
| F | Scoop up loose dirt | |
| Q | Prospect the ground under you | Excavator: swap the bucket and the rock breaker |
| E | Pan at the tub. Get into a machine. | Get out |
| R | | Recover the machine to the road |
| H | With empty hands: hop between the cut and the diggings | |
| B | Supply catalog | Supply catalog |
| Esc | Help, and the button that ends the season early | Same |
| Mouse wheel | Zoom | Zoom |

The first season teaches the loop one step at a time on the coach line at the bottom of the screen.

## Files

| Path | What it holds |
|---|---|
| `index.html` | The page and its styles |
| `game.js` | The whole game |
| `vendor/rapier.js` | The Rapier 2D physics engine. Its licence, Apache 2.0, is in `vendor/RAPIER-LICENSE`. |
| `spec/` | The design of the game in plain language. Start at `spec/README.md`. |

## Self-check

Open `index.html?selftest`. The game runs its checks and puts the result in the page title and the console: `SELFTEST PASS`, or `SELFTEST FAIL` with the reasons.

To change how fine the loose dirt is, add `?grain=` and a number from 1 to 4 to the address. A higher number gives smaller pieces. The default is 2.
