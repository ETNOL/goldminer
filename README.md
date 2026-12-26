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
- **Sandbox** (on the title screen) starts you with $5,000. It has no lease, and the bank charges no interest and asks for no payment at freeze-up. A sandbox retirement does not set a best score.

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
| Mouse wheel | Zoom | Zoom. In a dozer it sets the height of the blade, and in any machine that holds a level with G it moves that level, 5 cm a notch. Hold Shift to zoom there |

The first season teaches the loop one step at a time on the coach line at the bottom of the screen.

## The isometric build

`iso/` holds the same game rebuilt in 3D. The view is isometric. The claim is a valley 120 m long and 64 m wide, with a creek that runs down the middle of it over three falls. You can dig all of it, the bed of the creek included. Loose dirt is lumps that fall, slide and pour. A lump that comes to rest becomes ground again. The seasons, the bank, the prices and the goal are the same as in the 2D game. The start is different.

A new claim starts with an outfit. The bank has lent you $5,000, and a mini excavator, a dump truck and a sluice box stand on the claim, with $800 left in cash. The excavator and the truck stand beside the first gold. A list on the left gives the six steps of the first season, and an arrow points at the next place to go: climb into the excavator, load the truck, put a driver on the excavator, tip the load in the hopper, put a driver on the truck, and earn what is due at freeze-up. A driver watches while you do the first round, so one press of H hands the work over. A trip counts once the load has gone in the hopper. If you tip it out on the way, the driver starts to watch again. Tips and county jobs wait until the drivers have taken over. Sandbox starts with the same outfit and $800, and no debt.

The first pay lasts about one season. While your crew works on it, the game leads you to other specks to sample. It weighs what each sample can still pay against the move, the wages and the price of the lot. When a yard pays less than the drivers cost, or when nobody digs, the game shows the way on through season 2: walk to the next specks, sample them, bring the excavator and the truck there, and show the drivers the new round. If the best specks lie on a lot that is for sale, it says so and gives the price. It names a lot only when you could still pay what is due at freeze-up without its gold.

If you are short at freeze-up, the bank lends you the rest, as far as its credit goes. In `iso/` the claim is lost only past that limit.

A shallow streak gives itself away. Frost and rain bring a little of its gold to the surface, and it creeps downhill, so the best ground lies a step or two uphill of the specks. A tight cluster beside a boulder is only a small pocket. Deep streaks show nothing. The detector and the core drill find those.

Open `iso/index.html`. It keeps its own save and its own best score, apart from the 2D game.

The card in the lower right corner of the screen lists the keys that work at the moment, one to a row. A key that is switched on turns gold.

The controls differ in these ways:

| Input | On foot | In a machine |
|---|---|---|
| W A S D | Walk, relative to the view | W and S drive, A and D turn. A truck steers only while it rolls. |
| Mouse | Aim | Excavator: the bucket goes to it |
| Left mouse | Dig | Excavator: dig, or hammer with the breaker. Dozer: drop the blade to cut. Truck: tip the bed. Loader: lower the bucket. Monitor: throw the jet. Dredge: run the buckets. |
| Right mouse | Pour out what you carry | Excavator: dump. Dozer: raise the blade and spread the pile. Truck: tip the bed. Loader: lift the bucket and tip it. |
| Q | Prospect the ground under you | Excavator: swap the bucket and the rock breaker. Dozer: ripper down or up. |
| E | Pan what you carry, at any water. Get into a machine. | Get out |
| F | Scoop up loose dirt | Mini excavator: hold to lower the blade |
| G | | Excavator or dragline: hold the floor, so the bucket cuts no deeper. Dozer or scraper: hold the edge to a grade. Level, then a ramp down, a ramp up, and off. |
| H | With empty hands: hop between the sluice and the diggings | Truck, loader, scraper, dozer: hire a driver. Press it, make the trip once, and press it again. Excavator or dragline: press it, dig and dump one bucket, and press it again. |
| K | Set a powder charge where you point, once you own a magazine | |
| T | Move the sluice | |
| P | Set down a new pump, or move the nearest | |
| V | Set down a conveyor belt that is not yet set, or else move the belt whose bin is nearest | |
| Z / X | Turn the view | Turn the view |
| C | Cutaway on or off | Cutaway on or off |

R, B, Esc and the mouse wheel work as in the 2D game. There is no jump.

T, P and V let you set the sluice, the pump or a belt down again. It follows the cursor. The mouse wheel turns it, a left click sets it down and a right click leaves it where it was. The game shows in red why a place will not do.

Water and gravel run down the sluice over its riffles while the plant washes, and flakes of gold gather behind the riffles as the poke fills. The ground has a drawn pattern for each kind: grass, topsoil, gravel, clay, bedrock, frozen muck and quartz. The sun stands low in the west. In the fall it sinks lower, its light turns golden and the shadows grow long. The ground, the machines and the loose dirt cast shadows, pits and the feet of banks are darker, and the models have an ink outline. Shallow water is clear, so the bed shows through it, and deep water is dark blue. The ground at the waterline is wet. Forest stands on the claim and on the hills round it, and it turns in the fall. A machine drives through a tree and knocks it down. A tree falls too when you dig out its roots. A tree in front of your work is drawn see-through.

The water is drawn with streaks that run the way the water runs, white water where it drops and foam at the shore. All sound is made in the page: the engines of the three nearest working machines, dirt that slides in front of a blade, and running water. Each is louder the nearer it is, and a pond is silent.

The machines, the wash plants and the miner are drawn from the glTF models in `iso/models/`. Each model is there twice: as a `.glb` to edit, and as a `.js` that holds the same bytes, which the game loads. So the models show when you open the page as a file too. To rebuild both, run `blender -b --python iso/models/build.py`.

The cutaway makes the ground between the camera and the miner, or the bucket, transparent. It lets you see into a pit.

### The catalog and the machines

The catalog sells everything from the first day, in any order. It does not make you buy the small machine before the large one. It has six pages: the ground, prospecting, machines, breaking ground, the wash plant and the town. Your cash, a button to borrow $1,000 and the way back to work stay at the top of every page.

- Machines: buy any model at any time, and as many of it as you want. A new machine does not replace an old one. The claim holds eight machines.
- The catalog buys a machine back at half its price. The load of that machine stays on the ground.
- A bigger model costs more than its size alone would ask. To work up to it through the smaller models, and sell each one back, costs about half of each smaller model more than to save up and buy it first.
- Gear: the prospecting tools, the bucket, the breakout force, the rock breaker, the ripper and the sluice each have steps. Buy any step above the one you own. If you pass over steps, the price counts them.
- Ground is sold by the parcel, not by steps. See the next section.
- A bucket, a breakout force or a rock breaker fits every excavator on the claim. A ripper fits every dozer.
- There is no Pick & Spade and no Wheelbarrow. By hand you have a shovel and two buckets.
- The first machine is the Mini Excavator. It has a boom and a bucket, and a small blade ahead of its tracks. Hold F to lower the blade. Going forward, it cuts what stands above the tracks and pushes about 3 yards ahead of itself. Release F and the blade lifts over the pile. Push the pile up to the hopper and it goes in.
- The worth of the outfit counts half of all that you paid into the catalog.

### Loaders, belts, the monitor, the dredge and the trommel

Five more ways to move and wash dirt. All are on sale from the first day.

- Dragline ($8,800, 28 yards). A bucket on cables under a long boom, for deep barren ground over good pay. Hold left click and the bucket drops up to 14 m out, then the cable pulls it in along the ground, a slice at a time. Swing it aside and hold right click to let the dirt go. In the air the bucket swings on its cable, so dirt let go in a swing flies on. It loads trucks, digs under water without loss, and drags boulders along.
- Scraper ($5,600, 24 yards) and Big Scraper ($13,500, 52 yards). A scraper digs, hauls and spreads. Hold left click and drive: the edge under the bowl shaves about 15 cm off the ground, standing ground too. Hold right click to lay the load behind the edge in a strip about 15 cm thick, and the rear wheels pack it. Use it to strip barren ground off the pay and to build roads, ramps, pads and dams. It cannot tip into a hopper or a truck. Hardpan and frost must be ripped first. A cut can only go about 1 m deep for each 15 m of its length.
- Trucks, loaders and scrapers ride on springs. A load presses them down, and they roll out of a turn. A full truck needs 1.3 m to stop, an empty one 0.7 m. An excavator tips toward a full bucket, and its tracks lift when it strains at hard ground.
- Wheel Loader ($4,200, 14 yards) and Quarry Loader ($9,800, 28 yards). A loader bucket takes only loose dirt: heaps, tailings, rubble and ground that a ripper or a breaker has been through. It does not cut standing ground. Hold left click to lower the bucket and drive into the heap. Hold right click to lift it and tip it out, over a truck bed, the bin of a belt or the hopper. A loader is fast on its wheels and steers like a truck.
- Conveyor Belt ($1,500 each, as many as you like). A belt is 12 m long and has a bin at its tail. It carries 2 yards a second from the bin to its head. Dirt goes into the bin from a shovel, a blade, a bucket or a truck. Under the head, the belt feeds the hopper or the bin of the next belt. Over open ground it makes a heap. Press V to move a belt, the same way as the sluice. A belt does not climb steeper than 1 in 3 and does not go off your ground.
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
- Stakes stand on the lines of your ground, and red dashes on the ground join them. Short pegs with a blue top mark the corners of the parcels for sale. Ground that is not yours is drawn grey, and less grey where it is for sale. The catalog has a map with contour lines, the creek and the trees. What you dig shows on it.
- Half of what you pay for ground counts in the worth of the outfit, the same as equipment.
- A save from before the parcels does not load. The valley is laid out differently now.

### Water

The creek comes in at the east end and runs off at the west end. Water runs downhill, fills hollows and stands level in them. You can dig a ditch to lead it away, or dam it.

- A sluice box runs on the fall of the creek. Its head must stand at the water, and the ground under its tail must lie 0.7 m below that water. The falls give that drop. The game sets the box up at the first falls when you buy it. You can also dig the ground out under the tail.
- A wash plant has its own pump. It takes water from as far as 8 m away, so a pond or a flooded pit can run it. Its stacker drops the tailings from high up.
- The pump can also lift creek water to a basin that you dig on the bench. A sluice box set at the basin runs there, with its tail out over the bank.
- Running water carries off loose dirt, and the gold in it. The game shows the dollars that wash away. A creek also rolls tailings on from the tail of a sluice, up to 4.5 m, so a gravel bar grows in the water and the tail stays clear longer. On dry ground the tailings heap where they fall. Gravel holds in running water much longer than dirt. A dam of dirt holds until water goes over it. A dam of rubble stands. A pit dug in the creek takes all of the water until it is full. Each spring the creek runs high and takes the gravel that lies in its bed near the sluice tail. Gravel on dry ground stays.
- The ground holds water up to a level a little below the bed of the creek. A hole deeper than that fills through its floor, and the walls stay dry above the water. A shovel does not dig under more than 0.3 m of water, and an excavator brings up half a bucket. Over the winter the water comes up to its level in every hole. Let the water out with a ditch to lower ground, or buy the Trash Pump for $1,200. The pump empties the hole through a hose 10 m long. Buy as many pumps as you like, $1,200 each, and set them all at one hole to empty it faster. A pump or a belt sells back for half its price.
- Loose dirt that is soaked lies at about half the slope of dry dirt, so a heap tipped into a pond spreads out. Gravel and rubble stand as steep as before.
- Water turns soil and loose dirt to mud, and the ground stays dark and soft for about a minute after the water has gone. Mud slows the miner and tracked machines, and slows trucks most. Wheels and tracks leave ruts in it. Deep water slows everything. Gravel, hardpan and rock stay firm under water, so machines can ford the creek on its bed. A layer of gravel or rubble makes a firm way over soil.
- Machines pack the ground they drive over. After about seven passes the way is a road, and a truck is a quarter faster on it. Digging or dumping on a road breaks it up. Roads last through the winter. Loose gravel packs in about three passes and stays hard when it is wet. Rubble is firm but never packs.
- Loose ground is dirt, gravel or rubble, and it lies in up to three layers. Each layer keeps its own gold. Dirt spilled on a gravel road comes off again, and the gravel is still there. Tailings are clean gravel, and so is what you dig out of a gravel bed, with its gold. A truck that tips while it drives lays its load in a strip. The edge of a fresh heap gives way under a machine. Dirt that machines have packed holds, and so does undug ground. Dry dirt and dry roads raise dust. Wet ground raises none.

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
- Boulders lie on the open ground, and over half of them sit on a small pocket of gold. An excavator lifts one in an empty bucket (left click) and sets it down or on a truck bed (right click). A dozer shoves nearly all of them, and a truck stops against a big one. A machine that only catches one, or another machine, with a corner scrapes past it. A Rock Breaker or a powder charge splits one to rubble. On foot, dig the ground out from beside it and it rolls into the hole. Boulders hold back water. A row of them across a ditch slows it, and leaks through the gaps until you pack dirt between.
- One storm comes up the valley each season. The game warns you half a minute before. The creek and the ponds rise, a dam can go over the top, and loose dirt beside the water washes away. When the creek goes down it leaves up to five thin bars of gravel with gold in them at its edge. While it is dark, the machines and the miners light their lamps.
- In an excavator or a dragline, **G** holds the floor. The bucket then cuts no deeper than the ground it was over when you pressed the key. Near a county pad or cellar it takes the level of that job. The mouse wheel moves the floor 5 cm a notch. The bucket digs only where you point: on a long swing it stays up, and does not fill with topsoil on the way.
- Water has momentum. It slops back and forth in a pit, a burst dam sends a wave down the valley, and a machine that drives through deep water throws a bow wave.
- Machines are solid to the one you drive. If you end up inside another one, you can always drive out. A machine with a hired driver goes through machines without one.
- A machine takes one driver.
- Hired drivers queue. One waits behind another that is loading, tipping or driving the same way. Two that meet head-on on one lane pass through each other, so show them a loop if you run a fleet.
- Only the host starts a season, ends one early and retires. Only the host has the save.
- While guests are on the claim, the clock runs on when the host opens the catalog or the help page.
- A guest who leaves sets down what they carry. If the host leaves, the game ends for the guests.
- A guest's own miner answers a moment late, because the host moves it, and later still across the internet.

### Other differences from the 2D game

- There is no cut, no tub and no tailings yard. The sluice stands on the ground where you set it.
- The county has work for you: level a pad, lay a gravel road, dig a cellar, raise a flood bank or fill a stock pond. One job at a time stands on your own ground, with a sign and its marks. Red dots are to be cut, blue dots to be filled, yellow dots to be packed, and green dots are right. The county pays at once when 96% is right. Every job is optional. Press G in a dozer or a scraper beside a pad and its edge takes the level of the pad. A stock pond wants 25 cm of water all over. Dig down to the marks and ground water fills it, or dig less and lead the creek in with a ditch or a pump.
- The county keeps the ground it paid for and puts it to use. An assay office goes up on the first pad, then a store, then a schoolhouse. A house goes up over a cellar. A road gets white marker posts, a flood bank gets a stone edge toward the creek, and rain does not soften the road. Cattle drink at a pond. Within two minutes grass grows back over all of it except the road. Nobody digs that ground again, but dirt spilled on it comes off. So dig out the pay under a job before you finish it. Walk to the porch of the assay office and press E to sell the gold in the poke at the season's price. The cash is yours at once, and what you owe is still due at freeze-up.
- Blasting breaks hard ground without a machine. Buy the Powder Magazine ($1,100) and press K on foot. The charge has a three-second fuse. It breaks frozen muck, hardpan, reef quartz and fractured bedrock to loose ground, four metres across and a metre and a half deep, and throws some of it out as real dirt. Heavy Charges ($3,000) break near six metres across. The next charge is ready 15 seconds after the last. No dirt and no gold is lost, and a miner who stands too near is thrown but not hurt.
- You can hire a driver for a truck, a loader, a scraper, a dozer, an excavator or a dragline. Climb in, press H and make the trip once: the driver watches. Press H again. The driver goes back the same way and repeats the trip until you climb in and drive. If you climb in and touch nothing, the driver goes on when you get out. An excavator digs where you point, and fills any truck that stands within reach of its arm. A truck waits at the start of its trip until it is full, or until nothing more has come for six seconds. A loader follows its heap as the heap shrinks. A dozer stops when its lane is done. A scraper stops when its cut is as deep as the trip lets it go. A driver costs $40 a minute, and you pay at freeze-up. Drivers keep their trips when you close the game. A truck driver leaves out the detours you made on the trip, and stands at the hopper until the bed is empty, also when you tipped while the truck still rolled. Near freeze-up the driver leaves with what is in the bed, in time for the plant to wash it.
- The Crew panel lists each hired driver, what the driver does now, and how much of the time the driver works. Yellow means that the driver waits. The line under the list says what holds the crew up: too few trucks, too little digging, a full plant, rock in the feed rolls, or dirt that pays half of what it did. When a driver stops, the panel shows the machine in red for a minute, with the way to it.
- An excavator driver stays where the machine stands. Press H, dig one bucket and dump it on a truck, in the hopper or on a heap. Press H again. The driver takes the ground down level around each place you dug, and keeps to a floor you hold with G. The driver waits for a truck or for room in the hopper. The driver stops when the dirt misses the truck, when the arm reaches no more dirt there, when the cut is under water, or when the heap runs back into the cut. Dirt that pays less than $3 a yard does not go on the truck: the driver throws it aside, clear of the cut. When the cut has paid and only barren dirt is left, the driver stops. Rock takes the feed rolls of a Wash Plant seven times as long as dirt. While the plant is behind and has no Jaw Crusher, the driver also throws aside rock that pays too little for that time. The driver does not try ground that the bucket cannot cut, such as reef quartz.
- How deep a driver digs depends on the arm: 2.6 m below the tracks with the Mini Excavator, about 3 m with the Excavator and 4 m with the Mining Shovel. The bedrock lies some 3.4 to 3.8 m down, and it holds most of the gold on a claim. Ground water stands above it. If you own a Trash Pump that is not in use, the driver sets it down at a cut that floods.
- Much of the bedrock pay shows no specks. With a Core Drill, a Trash Pump and an Excavator or a Mining Shovel, the guide of the second season still leads you to specks first, because a core at specks is worth more on average. When no specks are left to try, it leads you to ground that nobody has drilled. The pay lies in patches some 7 m wide, so a hole every 6 m finds them.
- A flag names the pay that is still in the ground, and how deep it lies now. When all of it is dug, the flag goes. Labels of poor samples show only when you come close. Keep a deep pit well away from the creek. If it breaks through the bank, the creek runs into the pit and the sluice goes dry.
- A driver throws barren ground only as far as the arm reaches. If more of it lies over the pay than fits there, it slides back in and the driver stops. Strip it off first with a dozer, a scraper or a dragline.
- When you show a driver where to dig, the place counts where the bucket bites. Do not park the truck on the sample. An arrow shows a place for the truck that is within reach of the arm and clear of the pay.
- In a machine that carries dirt, a label at the bucket or the bed shows what the load pays, for example "$19/yd" or "barren".
- The crew panel says what holds your crew up, and the catalog says it again in winter: the plant, the trucks or the digger. It names the plant first. While the plant washes nearly all it can, one more truck or a bigger bucket adds wages and little gold.
- A dragline driver works the same way, from the place where you dropped the bucket. It digs on through ground water down to bedrock, unless you hold a floor with G first. Hold the floor just above the pay, or the driver casts the gold aside with the barren ground.
- Machines have weight. They take half a second to reach full speed, longer with a load, and a shorter time to stop.
- A machine stops when its tracks reach a sheer edge. It does not drive over. It also stops at the hopper, with its tail or its blade over it.
- A fresh face of soil, gravel or hardpan stands steep. Dig out its foot or drive on its edge and a slab breaks off. It lands as loose dirt, which is quicker to scoop than undug ground. A machine that stands below rises with the dirt and can drive out.
- A blade holds no load. It moves the ground itself: it cuts what stands above the tracks and pushes it ahead as a pile. The pile runs off past both ends of the blade as you go, so a long push loses more than a short one. A push down the same track loses less, because the banks beside it hold the dirt in. A bigger pile slows the dozer. The pile goes into the hopper when the blade reaches it, and falls over a sheer edge. Raise the blade and drive over the pile to spread it. Back away to leave it. Backing up with the blade down smooths the ground.
- A dozer or a scraper can hold a grade. Press G for a level at the height of the tracks. Press it again for a ramp down that starts where you are, and again for a ramp up. The ramps fall or climb 18 cm in a metre. Lines on the screen show the grade: red where the ground stands above it, blue where it lies under. The blade cuts the red and fills the blue from its pile. The mouse still digs and lifts, so you can fetch more dirt. The mouse wheel moves the grade up and down, 5 cm a notch.
- Without a grade, the mouse wheel sets the height a dozer's blade rides at. Below level it takes a slice that thick off the ground, from 5 cm to 30 cm, by the lie of the ground. Above level it spreads loose dirt in a bed that deep, up to 20 cm. The blade of the mini excavator does the same while you hold F.
- Heavy machines level the ground they cross, a little. A bump gives dirt to the lower ground round it. The dozer levels the most. Smooth slopes and the rims of pits stay as they are.
- The hopper holds dirt as a count, not as pieces. Tailings come out as ground under the sluice tail. When the heap reaches the tail, the plant washes only as fast as the water cuts the heap away.
- The sluice puts its gold straight in the poke. There is no concentrate to pan out and no Shaker Table.
- Every sample leaves a flag and a core stick. A second sample at the same spot replaces the first. The stick shows the ground from the top down, one band to each half metre: grey is barren, yellow is good pay and white is rich. A Test Pan reads 2.5 m and a Metal Detector 4.5 m, and a "?" marks what lies deeper. A Core Drill reads to the bedrock, where the best pay often lies. The stick shows when you stand near the flag or point at it. A flag marked "quartz" has most of its gold in a reef, which no bucket digs. The guide leaves that gold out when it picks the next place for your crew.
- The gold panel shows what your dirt pays, in dollars a yard, over the last 15 yards through the plant. An arrow shows whether that is above or below the season so far. When it falls under a third of the season's mean the figure turns red: go deeper or find another streak. The ledger at freeze-up gives the figure for the whole season.
- The Seismic Survey marks the ground with the depth of the pay in feet. A larger mark is richer pay.
- The help screen (Esc) has a slider for the sound. Birds sing until the leaves turn, wind blows in the snow, and the sound stops while the page is hidden.
- The creek has laid gravel along its banks: a strip on the outside of a bend, a wide bar on the inside. Shadows of clouds drift over the valley. Now and then birds cross it, in the fall geese in a wedge, and their shadows run over the ground. Three deer graze on ground that nobody holds, and they run off when you or a machine comes close. Old logs and stumps lie in the open woods, and tracks break them up. A tent and a fire stand near the start, on ground that shows no gold. They are only to look at. A machine that comes close strikes the tent until next season, so it is never in the way. The creek froths below each of its falls and where the sluice lets its water go. Snow lies on the boughs, the logs and the stones. A truck on a dry road leaves a trail of dust. Rain leaves puddles on level ground, and they dry up a minute after the storm. They are only to look at: rain does not make mud. On a slow computer the game lowers its drawing resolution by itself, and the text stays sharp. You see who drives through the glass of a cab: a hired driver wears a white hard hat and an orange vest.
- Grass, bushes, flowers and stones cover the ground nobody has touched. Tracks press them flat, and digging takes them away. Grass does not grow over gold specks. Dirt in a bucket, a truck bed or the hopper shows gold too, and a richer load shows more of it. Dirt poured in a truck bed stands in a mound where it fell, and the road shakes it level.
- A season starts with drifts of old snow on the ground, and they melt in the first 45 seconds. No snow lies where gold shows, so you can see the specks. In the fall the grass turns. Ponds ice over before the creek does, and the creek closes at freeze-up. Snow falls in the last 75 seconds of a season. It settles on a parked machine too, and it slides off when somebody climbs in.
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
