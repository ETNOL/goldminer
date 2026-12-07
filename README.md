# Paystreak

Paystreak is a 2D side-view gold mining game that runs in a browser. You lease a tract of placer ground for one season at a time. You find the gold, dig the ground, haul it to the wash plant and sell the gold at freeze-up. The sale must cover the lease. What is left buys better equipment for next year.

The ground is physical. Dug earth breaks into loose pieces that pile up, slump and pour, from the shovel to the hopper to the sluice.

## How to run it

Open `index.html` in a browser. The game has no build step and needs no server.

The game also exists as a 3D isometric build. Open `iso/index.html`. See "The isometric build" below.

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

## The isometric build

`iso/` holds the same game rebuilt in 3D. The view is isometric. The claim is a valley 120 m long and 64 m wide, with a creek that runs down the middle of it over three falls. You can dig all of it, the bed of the creek included. Loose dirt is lumps that fall, slide and pour. A lump that comes to rest becomes ground again. The seasons, the bank, the prices and the goal are the same as in the 2D game.

Open `iso/index.html`. It keeps its own save and its own best score, apart from the 2D game.

The controls differ in these ways:

| Input | On foot | In a machine |
|---|---|---|
| W A S D | Walk, relative to the view | W and S drive, A and D turn. A truck steers only while it rolls. |
| Mouse | Aim | Excavator: the bucket goes to it |
| Left mouse | Dig | Excavator: dig, or hammer with the breaker. Dozer: drop the blade to cut. Truck: tip the bed. Loader: lower the bucket. Monitor: throw the jet. Dredge: run the buckets. |
| Right mouse | Pour out what you carry | Excavator: dump. Dozer: raise the blade and spread the load. Truck: tip the bed. Loader: lift the bucket and tip it. |
| Q | Prospect the ground under you | Excavator: swap the bucket and the rock breaker. Dozer: ripper down or up. |
| E | Pan what you carry, at any water. Get into a machine. | Get out |
| F | Scoop up loose dirt | Mini excavator: hold to lower the blade |
| H | With empty hands: hop between the sluice and the diggings | |
| T | Move the sluice | |
| P | Move the pump | |
| V | Set down a conveyor belt that is not yet set, or else move the belt whose bin is nearest | |
| Z / X | Turn the view | Turn the view |
| C | Cutaway on or off | Cutaway on or off |

R, B, Esc and the mouse wheel work as in the 2D game. There is no jump.

T, P and V let you set the sluice, the pump or a belt down again. It follows the cursor. The mouse wheel turns it, a left click sets it down and a right click leaves it where it was. The game shows in red why a place will not do.

Water and gravel run down the sluice over its riffles while the plant washes, and flakes of gold gather behind the riffles as the poke fills. The ground has a drawn pattern for each kind: grass, topsoil, gravel, clay, bedrock, frozen muck and quartz. The sun stands low in the west. The ground, the machines and the loose dirt cast shadows, pits and the feet of banks are darker, and the models have an ink outline.

The machines and the miner are drawn from the glTF models in `iso/models/`. The browser loads those files only from a web server. Opened as a file, the game draws them from boxes instead. To rebuild the models, run `blender -b --python iso/models/build.py`.

The cutaway makes the ground between the camera and the miner, or the bucket, transparent. It lets you see into a pit.

### The catalog and the machines

The catalog sells everything from the first day, in any order. It does not make you buy the small machine before the large one.

- Machines: buy any model at any time, and as many of it as you want. A new machine does not replace an old one. The claim holds eight machines.
- The catalog buys a machine back at half its price. The load of that machine stays on the ground.
- A bigger model costs more than its size alone would ask. To work up to it through the smaller models, and sell each one back, costs about half of each smaller model more than to save up and buy it first.
- Gear: the prospecting tools, the bucket, the breakout force, the rock breaker, the ripper and the sluice each have steps. Buy any step above the one you own. If you pass over steps, the price counts them.
- Ground is sold by the parcel, not by steps. See the next section.
- A bucket, a breakout force or a rock breaker fits every excavator on the claim. A ripper fits every dozer.
- There is no Pick & Spade and no Wheelbarrow. By hand you have a shovel and two buckets.
- The first machine is the Mini Excavator. It has a boom and a bucket, and a small blade ahead of its tracks. Hold F to lower the blade. Going forward, it cuts what stands above the tracks and carries 3 yards. Release F and the blade lays the load out. Push the load up to the hopper and it goes in.
- The worth of the outfit counts half of all that you paid into the catalog.

### Loaders, belts, the monitor, the dredge and the trommel

Five more ways to move and wash dirt. All are on sale from the first day.

- Wheel Loader ($4,200, 14 yards) and Quarry Loader ($9,800, 28 yards). A loader bucket takes only loose dirt: heaps, tailings, rubble and ground that a ripper or a breaker has been through. It does not cut standing ground. Hold left click to lower the bucket and drive into the heap. Hold right click to lift it and tip it out, over a truck bed, the bin of a belt or the hopper. A loader is fast on its wheels and steers like a truck.
- Conveyor Belt ($1,500 each, four at most). A belt is 12 m long and has a bin at its tail. It carries 2 yards a second from the bin to its head. Dirt goes into the bin from a shovel, a blade, a bucket or a truck. Under the head, the belt feeds the hopper or the bin of the next belt. Over open ground it makes a heap. Press V to move a belt, the same way as the sluice. A belt does not climb steeper than 1 in 3 and does not go off your ground.
- Hydraulic Monitor ($2,600). A nozzle on skids. It draws water from within 8 m of itself. Hold left click and the jet washes down the bank that the cursor is on. The mud runs downhill with the water. Where the run ends in the hopper or the bin of a belt, the mud goes in. Where it ends on open ground, the mud stays there, and in the creek the creek takes it. Dig the ditch first. The jet takes soil, gravel and loose dirt, and hardpan slowly. It does not cut frozen muck or rock.
- Bucket-Line Dredge ($18,000). It floats, and it goes only where 30 cm of water lies under its bow. The creek is shallower than that, so the dredge digs its own pond: hold left click and the buckets dig ahead of the bow, as deep as 4 m under the water. The water follows them down and the hull follows the water. The plant on board washes 3 yards a second. The gold goes to the poke. The tailings go off the stern. The dredge needs no trucks and no sluice, but it mines only where it can float.
- Trommel ($9,000). The third step of the wash plant. The drum takes 3.5 yards a second and screens the rock off. Rock does not slow it. The rock rolls out of the end of the drum unwashed and heaps beside the plant, with the gold that is in it. A Jaw Crusher ahead of the drum washes that rock instead.

### The ground and its parcels

The valley is 120 m long and 64 m wide, with the creek down the middle of it and ground to dig on both banks. You start with the Discovery Tract, which holds the camp, the first falls and the starter pay. The catalog sells the rest by the parcel.

- Nothing is cut up ahead of time. Parcels are surveyed along the lines of your ground, on all four sides. When you buy one, more are surveyed beyond it. An offer that stands does not change.
- Buy in any direction: up the valley, down the creek, across to the south bank or back onto the north bench.
- Parcels differ in size, from a 16 m² fraction to about 670 m².
- The valley has six kinds of ground, in zones that every claim lays differently. Bench ground has shallow, wide pay. Deep channel has its pay on bedrock. Pocket ground has small, rich pockets. Lean ground is cheap and holds little. Frozen bench is frozen muck over wide pay, for a dozer with a ripper. Reef ground has quartz reefs, for a rock breaker. Every claim has two zones of frozen bench and two of reef ground.
- A parcel can lie across two or three kinds of ground. The catalog gives the share of each, and says if the creek runs through the parcel.
- The asking price goes by the size, the kinds of ground and the creek. It does not tell you what the parcel holds. Walk out and prospect it first. You can pan and drill ground you do not hold. You cannot dig it, and the sluice and the pump do not go on it.
- Stakes stand on the lines of your ground. Short pegs mark the corners of the parcels for sale. Ground that is not yours is drawn grey, and less grey where it is for sale. The catalog has a map.
- Half of what you pay for ground counts in the worth of the outfit, the same as equipment.
- A save from before the parcels does not load. The valley is laid out differently now.

### Water

The creek comes in at the east end and runs off at the west end. Water runs downhill, fills hollows and stands level in them. You can dig a ditch to lead it away, or dam it.

- A sluice box runs on the fall of the creek. Its head must stand at the water, and the ground under its tail must lie 0.7 m below that water. The falls give that drop. The game sets the box up at the first falls when you buy it. You can also dig the ground out under the tail.
- A wash plant has its own pump. It takes water from as far as 8 m away, so a pond or a flooded pit can run it. Its stacker drops the tailings from high up.
- The pump can also lift creek water to a basin that you dig on the bench. A sluice box set at the basin runs there, with its tail out over the bank.
- Running water carries off loose dirt, and the gold in it. The game shows the dollars that wash away. A creek clears some of the tailings from under a sluice, but not as fast as a sluice makes them. A dam of dirt holds until water goes over it. A dam of rubble stands.
- The ground holds water up to a level a little below the bed of the creek. A hole deeper than that fills through its floor. A shovel does not dig under more than 0.3 m of water, and an excavator brings up half a bucket. Over the winter the water comes up to its level in every hole. Let the water out with a ditch to lower ground, or buy the Trash Pump for $1,200. The pump empties the hole through a hose 10 m long.
- Water over soil or loose dirt is mud. Mud slows the miner and tracked machines, and slows trucks most. Deep water slows everything. Gravel, hardpan and rock stay firm under water, so machines can ford the creek on its bed.

### Co-op

Up to four miners can work one claim together. One browser is the host and runs the game. The others are guests and join it.

1. On the host's computer, run `node iso/serve.js`. It needs Node and no packages. It prints the addresses to open. To use a port other than 8080, give its number: `node iso/serve.js 9000`.
2. The host opens the address that ends in `?host`, then starts or continues a game in the usual way.
3. Each guest opens an address that ends in `?join`. A guest must be able to reach the host's computer, for example on the same network.

The server gives the files of the game to any computer that can reach its port. Stop it with Ctrl+C when you are done.

A host can also start a co-op game from inside a game alone. Press Esc, give the room a name or leave it blank, and choose **Invite miners**. Esc then shows the join link, with a button that copies it.

#### On Cloudflare

The same game runs on Cloudflare Workers, so miners can join across the internet. `worker.js` does the job of `iso/serve.js`, with one Durable Object to each room, and the files of the game are served as static assets.

1. Install Node 22 or later. Wrangler needs it.
2. Log in once: `npx wrangler login`. In CI, set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in place of the login.
3. Deploy: `npx wrangler deploy`. To try it on your own computer first: `npx wrangler dev`.

The host opens `/iso/?host` at the address Wrangler prints, or `/iso/?host&room=name` to choose the room. Each room is its own game.

The corner of the screen shows the build that is running. In co-op it also shows the ping to the host and back, and how far behind the host a guest draws the claim to keep it smooth. Each guest sets that delay for itself from how evenly the host's records arrive.

- The cash, the gold, the equipment and the season belong to all the miners together. Any miner can buy from the catalog and deal with the bank.
- A machine takes one driver.
- Only the host starts a season, ends one early and retires. Only the host has the save.
- While guests are on the claim, the clock runs on when the host opens the catalog or the help page.
- A guest who leaves sets down what they carry. If the host leaves, the game ends for the guests.
- A guest's own miner answers a moment late, because the host moves it, and later still across the internet.

### Other differences from the 2D game

- There is no cut, no tub and no tailings yard. The sluice stands on the ground where you set it.
- A machine stops when its tracks reach a sheer edge. It does not drive over. It also stops at the hopper, with its tail or its blade over it.
- A level dozer blade cuts what stands above the tracks and carries it. The load goes into the hopper when the blade is over it, falls over a sheer edge, or spreads when you raise the blade. A raised blade lets the load out when the dozer goes forward, stands or backs away. Backing away lays the load out in a layer.
- Heavy machines level the ground they cross, a little. A bump gives dirt to the lower ground round it. The dozer levels the most. Smooth slopes and the rims of pits stay as they are.
- The hopper holds dirt as a count, not as pieces. Tailings come out as ground under the sluice tail. When the heap reaches the tail, the plant washes only as fast as the water cuts the heap away.
- The sluice puts its gold straight in the poke. There is no concentrate to pan out and no Shaker Table.
- The Seismic Survey marks the ground with the depth of the pay in feet. A larger mark is richer pay.
- In the fall the grass turns. Snow falls in the last 75 seconds of a season.
- Dirt that comes to rest packs down into ground at once. It is not lost. F scoops it up again.

## Files

| Path | What it holds |
|---|---|
| `index.html` | The page and its styles |
| `game.js` | The whole game |
| `vendor/rapier.js` | The Rapier 2D physics engine. Its licence, Apache 2.0, is in `vendor/RAPIER-LICENSE`. |
| `spec/` | The design of the game in plain language. Start at `spec/README.md`. |
| `iso/index.html`, `iso/game.js` | The isometric build: its page and the whole game |
| `iso/serve.js` | The co-op server. It serves the game and passes messages between the host and the guests. |
| `worker.js`, `wrangler.toml`, `.assetsignore` | The co-op server on Cloudflare Workers, and what it serves |
| `iso/models/` | Machine models as glTF files, one a machine. `build.py` builds them in Blender. |
| `iso/spike.js` | The first 3D experiment: earth and one excavator. No page loads it now. |
| `vendor/rapier3d.js` | The Rapier 3D physics engine, for the isometric build. Same licence. |

## Self-check

Open `index.html?selftest`. The game runs its checks and puts the result in the page title and the console: `SELFTEST PASS`, or `SELFTEST FAIL` with the reasons.

The isometric build has its own: open `iso/index.html?selftest`. It lists every check on the page.

In the 2D game, to change how fine the loose dirt is, add `?grain=` and a number from 1 to 4 to the address. A higher number gives smaller pieces. The default is 2.
