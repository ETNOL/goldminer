# Machines

Machines are bought in the supply catalog and delivered to the haul road the moment they are paid for. There is one of each kind. Buying a bigger tier replaces the machine and keeps whatever load fits.

## Rules all machines share

- **E** gets in and out. **A / D** drive.
- **Suspension.** Wheels and tracks ride on sprung struts, so ledges and holes are soaked up, not snagged on.
- **Stuck against a ledge**, a machine spinning in place hops its wheels over it after a moment.
- **A machine never stays on its roof.** Past a steep tilt it rights itself.
- **Machine weight irons soft ground.** See 02-world-and-ground.md.
- **R recovers** the machine to its parking spot on the road. Out on the claim, the load is left behind where the machine stood, as loose ground with its gold. Recovery is never a way to haul.
- **The ramp into the cut.** Dozers and excavators drive on past the edge of the cut and down the ramp to the tailings yard. Trucks do not: the stop-block holds them at the edge. A machine in the cut does not touch the loose dirt in the hopper or on the sluice, because the ramp runs behind them. A rail at the creek bank stops machines short of the water.
- A machine that leaves the map is put back on the road.
- At the start of each season every machine is back on the road, empty.
- The engine note rises with speed and lugs down under strain.

## Excavator

The excavator digs and loads. It comes in three frames.

| Frame | Base bucket | Base digging force | Reach | Notes |
|---|---|---|---|---|
| Mini Excavator | 6 yd | 60 | about 4.1 m | Slowest tracks and arm |
| Excavator | 12 yd | 110 | about 5.5 m | |
| Mining Shovel | 22 yd | 200 | about 7.2 m | Fastest tracks and arm |

Digging force is in topsoil cells a second. Two more upgrades scale the frame:

| Bucket | Load | Notes |
|---|---|---|
| Trenching Bucket | 1 times | Narrow. Bites hard ground well. |
| General Bucket | 1.5 times | |
| Mass-Excavation Bucket | 2.2 times | Wide lip. Wants strong hydraulics in hard ground. |

| Breakout Force | Force |
|---|---|
| Stock Hydraulics | 1 times |
| Tiger Teeth | 1.6 times |
| High-Pressure Pump | 2.6 times |
| Heavy Rams | 4.2 times |

Bucket loads by frame and bucket, in yards:

| | Trenching | General | Mass-Excavation |
|---|---|---|---|
| Mini Excavator | 6 | 9 | 13 |
| Excavator | 12 | 18 | 26 |
| Mining Shovel | 22 | 33 | 48 |

### How the bucket works

- **The bucket follows the mouse**, within the arm's reach, at the arm's own speed. There are no joint controls.
- **It bites whatever it touches.** There is no dig button. Ground in the bucket's path takes the machine's force.
- **Resistance is real.** Every cell needs a set amount of work to break (see the ground table). The force is spent on the nearest cells first. Work on a cell that does not break is kept, so hard ground gives way in the end.
- **A wide bucket has more in its way**, so the same force advances it more slowly. Capacity and force are separate choices that pull against each other.
- **Pressing harder helps.** The further the cursor is pushed into the ground, the harder the bucket presses.
- **A swing lands a blow.** A bucket swung in from the air hits with a burst of extra force, good for starting a cut.
- **The bucket is solid.** It cannot pass through ground it has not broken. A full bucket breaks nothing and rests on the ground like any solid thing.
- **Buried, it can only back out.** If a bank slumps over the bucket it may move to where it is less buried, or lift up through loose dirt, never deeper.
- **Driving does not drag the bucket through the ground.** When the tracks move, a bucket resting in a hole stays put. Once the arm has no more reach to give, the bucket holds the machine in place.
- **Overmatched**, the bucket shudders, the engine lugs, sparks fly, and the push comes back through the boom and lifts the tracks. A hint suggests more force or a narrower bucket.
- **Solid bedrock** stops any bucket.
- **Hold click to dump.** The load pours from the bucket where it hangs: into a truck bed, the hopper, or a pile.
- **It scoops loose dirt.** A bucket resting in a loose pile out on the claim gathers it, when it is not dumping.
- **It can shift tailings**, by digging the heap and dumping it nearer the creek or over the bank. It is slower at this than a dozer.
- The view pulls back with the size of the frame and leans toward the bucket.

## Rock breaker

A hydraulic hammer carried by the excavator.

- **Q** in the excavator swaps bucket and breaker.
- Rest the tip on hard ground and hold click. It strikes six times a second into the nearest hard cell at the tip.
- Enough blows and the cell shatters where it stands: hardpan and frozen muck to loose fill, fractured bedrock and **reef quartz** to rubble. Cracks run on into the neighbouring cells.
- The breaker digs nothing. Swap back and the bucket scoops the rubble.
- Its blow scales with the excavator's own digging force. The Heavy Hammer more than doubles it.
- It is slow and exact, and the only way through a reef in reasonable time. Only solid bedrock resists it.

## Trucks

| Truck | Load | Speed |
|---|---|---|
| Dump Truck | 30 yd | Standard |
| Rock Truck | 70 yd | About a quarter faster |

- **Loading.** Anything dropped into the bed is taken aboard: an excavator dumping over it, or the miner pouring from buckets.
- **The load rides as a count**, not as loose pieces, so nothing bounces out on the road.
- **Dumping.** Drive to the cut, park against the stop-block, and hold **W** (or click) to tip the bed. The load pours out of the back over the edge.
- **A full hopper holds the truck.** With a sluice built, once the hopper holds about 55 yards the bed keeps the rest of its load until the plant catches up. Nothing spills back over the road.
- A truck load is ten or more times a hand load. That ratio is deliberate.

## Bulldozer

The dozer moves ground without lifting it: it cuts, carries, spreads, and pushes pay straight into the cut.

| Dozer | Blade load | Push | Blade height |
|---|---|---|---|
| Dozer | 10 yd | 40 | 0.9 m |
| Big Dozer | 18 yd | 70 | 1.15 m |
| Mine Dozer | 30 yd | 120 | 1.45 m |

### How the blade works

- **The blade faces the mouse** and **its height follows the mouse**, from well clear of the ground down to about half a blade below it. Close to level snaps to level.
- **Moving forward, everything above the blade's bottom edge is cut** and carried, up to the blade's height.
- **Any hollow ahead that lies below the edge is filled** from the load. One steady pass cuts the highs and fills the lows.
- **Raise the blade** and the load spreads out as it goes.
- **A full blade cuts no more.** It rides over the ground carrying what it has, and the dozer slows by up to 30%.
- **Loose dirt ahead of the blade** joins the load.
- **Hard ground takes push.** Each cell needs the same work as for a bucket. On ground too tough for a full cut the blade skates and holds the dozer; a thinner cut or a ripper is the answer.
- **The blade rides on ground it cannot cut.** Lowered onto the haul road, the yard floor or solid bedrock it scrapes along the top. Only a wall of it taller than the blade can be raised stops the dozer.
- **Pushing a load back over the edge of the cut** drops it into the plant. On ground near the cut the dozer needs no truck at all.
- **Pushing a load off the bank of the tailings yard** drops it into the creek. This is how tailings are cleared: down the ramp, blade to the floor, and push the heap left. A full yard under a Sluice Box is three passes of the smallest blade and about half a minute, there and back.
- It is best on short pushes and for stripping barren cover off wide pay.

## Ripper

A shank on the back of the dozer.

- **Hold click** to drop the shank behind the dozer while driving.
- Hard ground it passes through is loosened where it lies: hardpan and frozen muck to loose fill, fractured bedrock to rubble. It breaks ground for a fraction of the work a bucket needs.
- Ground it cannot break holds the dozer. Reef quartz and solid bedrock cannot be ripped.

| Ripper | Depth | Pull |
|---|---|---|
| Ripper Shank | 0.6 m | 3 times the dozer's push |
| Deep Ripper | 0.95 m | 6 times the dozer's push |

Rip a pass, turn round, and the blade or the bucket takes the loosened ground as easily as gravel.

## Which machine for which ground

| Ground | Answer |
|---|---|
| Soil and gravel over shallow pay | Any excavator, or a dozer on short pushes |
| Hardpan | More breakout force, or rip it first |
| Fractured bedrock | Heavy Rams, or a ripper, or a breaker |
| Frozen Bench | Dozer and ripper: flat hard cover over wide pay |
| Reef Ground | Rock breaker: hard ribs standing on end |
| Tailings in the yard | Dozer: a short push off the bank into the creek |
