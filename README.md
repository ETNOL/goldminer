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

`iso/` holds the same game rebuilt in 3D. The view is isometric. The claim is a valley 120 m long and 64 m wide, with a creek that runs down the middle of it over three falls. You can dig all of it, the bed of the creek included. Loose dirt is lumps that fall, slide and pour. A lump that comes to rest becomes ground again. The prices and the goal are the same as in the 2D game. The start is different, and so is the year: it runs on without a stop.

A new claim starts with an outfit. The bank has lent you $5,000, and a mini excavator, a dump truck and a sluice box stand on the claim, with $800 left in cash. The excavator and the truck stand beside the first gold. A list on the left gives the first six steps, and an arrow points at the next place to go: climb into the excavator, load the truck, put a driver on the excavator, tip the load in the hopper, put a driver on the truck, and earn what the first pay day takes. A driver watches while you do the first round, so one press of H hands the work over. A trip counts once the load has gone in the hopper. If you tip it out on the way, the driver starts to watch again. Tips and county jobs wait until the drivers have taken over. One message stands on the screen at a time and the others wait their turn. A tip that is no longer true drops out. Sandbox starts with the same outfit and $800, and no debt.

The first pay lasts for some minutes. While your crew works on it, the game leads you to other specks to sample. It prefers a wide patch, because wide patches hide the most. From year two it also knows frozen ground, the grey and cracked kind: steady pay lies under nearly all of it, and a few specks on it are the top of a deep, rich pocket. A small excavator is slow there: through a cover of 0.8 m a hired one moves 8 yards a minute, 21 with Tiger Teeth, and 41 after one charge from a Powder Magazine. The catalog names a lot with such ground when you can pay for the lot and the powder. With powder on the claim, the guide has you set one charge (K) at the sample first. The figure at a flag is what a hole there pays with the gear on the claim, wages and cover counted: "$2,300", or "$4,000 deep down" for gold that asks for a longer arm or a pump. On frozen ground it says what the hole pays with powder. Every first tract holds at least three good holes that the first excavator can reach. It weighs what each sample can still pay against the move, the wages and half the price of the lot. When a yard pays less than $5, or when nobody digs, the game shows the way on through year two: walk to the next specks, sample them, climb into the excavator and press H. A driver takes the excavator there and digs, and the truck comes along by itself. If the best specks lie on a lot that is for sale, it says so and gives the price. It names a lot only when you could still pay the next pay day without its gold.

The year in `iso/` does not stop:

- The creek runs for 15 minutes, and the winter takes 5. Freeze-up and breakup are a message on the screen. No page stands between two years, and the catalog, the rent and the land are open all year.
- Every two and a half minutes is a pay day. The buyer takes the gold in the poke. Then the lease, the bank, the rent and the drivers are paid. A new claim has its first pay day after five minutes. The gold panel counts down to the next one, says what it takes, and shows a check mark when you have enough. A pint jar in the panel fills with the gold you win between two pay days, and beside it stands the earth you moved for it. The jar holds 3 ounces. When it is full it empties, the panel counts "+1 full jar", and the next one begins. Pay day empties the jar and the count.
- The lease costs $60 a pay day in the first year and $10 more each year. The bank takes 2% interest and 2% of the loan. The deed ends the lease.
- In winter the hopper and the sluice are frozen, and so is a dredge. No water seeps into a hole, so it is the best time to dig deep. The creek and every pond are solid ice down to the bed. Machines drive over it, and what lies under it is out of reach until a bucket breaks the ice out. Ice is as tough as cracked bedrock: a shovel does not touch it, a big excavator, a rock breaker or powder is faster. Broken ice melts away and never becomes dirt. So pump a flooded cut dry before freeze-up. The hired trucks go over to a winter pile beside the hopper and heap the pay dirt there. Roads, dams, ditches and county jobs go on.
- At breakup the trucks go back to the hopper. Climb into the excavator and press H: a driver loads the winter pile into the hopper. Where the arm does not reach both, the truck hauls it. The game says how many yards lie there and what they are worth. A poor pile can wait: while a sample promises far more, H goes to the sample first.
- If you are short on a pay day, the bank lends you the rest, as far as its credit goes. Past that limit the rest stays owed, and the game names the machine that goes next. If the next pay day is short too, a rented machine goes back, or your dearest machine is sold at half price. The last excavator, the last truck and the sluice always stay.
- No page tells you that the game is over. You can dig yourself out of debt. If you would rather start again, the help page has a button to give up the claim.
- The help page can also skip to freeze-up, or sleep until spring. Nobody works meanwhile, and the pay days on the way are held.
- The game saves on every pay day and when you close it. A claim opens again where you left it, with its machines, their loads, the winter pile and the drivers, each in the same machine and at the same place on its trip. If the game cannot read a save, it puts the save aside in the browser, says so and starts a new claim. If the graphics card lets go of the page, as it can after a long sleep, the game saves and asks you to load the page again. It needs WebGL 2.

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
| H | With empty hands: hop between the sluice and the diggings | Truck, loader, scraper, dozer: hire a driver. Press it, make the trip once, and press it again. Excavator with a sample to dig: a driver takes it there and digs. Excavator elsewhere, or a dragline: press it, dig and dump one bucket, and press it again |
| K | Set a powder charge where you point, once you own a magazine | |
| T | Move the sluice | |
| P | Set down a new pump, or move the nearest | |
| V | Set down a conveyor belt that is not yet set, or else move the belt whose bin is nearest | |
| Z / X | Turn the view | Turn the view |
| C | Cutaway on or off | Cutaway on or off |

R, B, Esc and the mouse wheel work as in the 2D game. On a trackpad, slide two fingers or pinch to zoom. There is no jump. A tree or a machine that hides you is drawn see-through.

T, P and V let you set the sluice, the pump or a belt down again. It follows the cursor. The mouse wheel turns it, a left click sets it down, and a right click or Esc leaves it where it was. E beside a machine leaves it too, and climbs in. The game shows in red why a place will not do.

Water and gravel run down the sluice over its riffles while the plant washes, and flakes of gold gather behind the riffles as the poke fills. The ground has a drawn pattern for each kind: grass, topsoil, gravel, clay, bedrock, frozen muck and quartz. The sun stands low in the west. In the fall it sinks lower, its light turns golden and the shadows grow long. The ground, the machines and the loose dirt cast shadows, pits and the feet of banks are darker, and the models have an ink outline. Shallow water is clear, so the bed shows through it, and deep water is dark blue. The ground at the waterline is wet. Forest stands on the claim and on the hills round it, and it turns in the fall. A machine drives through a tree and knocks it down. A tree falls too when you dig out its roots. A tree in front of your work is drawn see-through.

The water is drawn with streaks that run the way the water runs, white water where it drops and foam at the shore. All sound is made in the page: the engines of the three nearest working machines, dirt that slides in front of a blade, and running water. Each is louder the nearer it is, and a pond is silent. The chime of the sluice fades with the distance too.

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

- Dragline ($8,800, 28 yards). A bucket on cables under a long boom, for deep barren ground over good pay. Hold left click and the bucket drops up to 14 m out, then the cable pulls it in along the ground, a slice at a time. It comes in level with the floor of the pit and cuts into the face, so the pit goes down to the bedrock. Swing it aside and hold right click to let the dirt go. In the air the bucket swings on its cable, so dirt let go in a swing flies on. It loads trucks, digs under water without loss, and drags boulders along.
- Scraper ($5,600, 24 yards) and Big Scraper ($13,500, 52 yards). A scraper digs, hauls and spreads. Hold left click and drive: the edge under the bowl shaves about 15 cm off the ground, standing ground too. Hold right click to lay the load behind the edge in a strip about 15 cm thick, and the rear wheels pack it. Use it to strip barren ground off the pay and to build roads, ramps, pads and dams. It cannot tip into a hopper or a truck. Hardpan and frost must be ripped first. A cut can only go about 1 m deep for each 15 m of its length.
- Trucks, loaders and scrapers ride on springs. A load presses them down, and they roll out of a turn. A full truck needs 0.7 m to stop, an empty one 0.4 m. An excavator tips toward a full bucket, and its tracks lift when it strains at hard ground.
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
- A wash plant has its own pump. It takes water from as far as 8 m away, so a pond or a flooded pit can run it. So you can bring the plant to the pit. Set it down with T where the arm of an excavator reaches the hopper, and the bucket empties straight into it. No truck has to come. The same hole is empty in about half the time, for about a third of the wages. The guide shows a place for it when one fits. What is in the hopper goes along, and a loaded truck brings its load to the new place by itself. Its stacker drops the tailings from high up.
- The pump can also lift creek water to a basin that you dig on the bench. A sluice box set at the basin runs there, with its tail out over the bank.
- Running water moves no dirt. A heap in the creek stays where it was tipped, with its gold, and a dam of dirt stands even when water goes over it. A creek rolls the tailings on from the tail of a sluice, up to 4.5 m, so a gravel bar grows in the water and the tail stays clear longer. On dry ground the tailings heap where they fall. A pit dug in the creek takes all of the water until it is full. Each spring the creek runs high and takes the barren gravel that lies in its bed near the sluice tail. Pay dirt and gravel on dry ground stay.
- The ground holds water up to a level a little below the bed of the creek. A hole deeper than that fills through its floor, and the walls stay dry above the water. A shovel does not dig under more than 0.3 m of water, and an excavator brings up half a bucket. At breakup the water comes up to its level in every hole. Let the water out with a ditch to lower ground, or buy the Trash Pump for $1,200. The pump empties the hole through a hose 10 m long. Buy as many pumps as you like, $1,200 each, and set them all at one hole to empty it faster. A pump or a belt sells back for half its price.
- Loose dirt that is soaked lies at about half the slope of dry dirt, so a heap tipped into a pond spreads out. Gravel and rubble stand as steep as before.
- Water turns soil and loose dirt to mud, and the ground stays dark and soft for about a minute after the water has gone. Mud slows the miner and tracked machines, and slows trucks most. Wheels and tracks leave ruts in it. Deep water slows everything. Gravel, hardpan and rock stay firm under water, so machines can ford the creek on its bed, and in winter they cross on the ice. A layer of gravel or rubble makes a firm way over soil.
- Machines pack the ground they drive over. After about seven passes the way is a road, and a truck is a quarter faster on it. Digging or dumping on a road breaks it up. Roads last through the winter. Loose gravel packs in about three passes and stays hard when it is wet. Rubble is firm but never packs.
- Loose ground is dirt, gravel or rubble, and it lies in up to three layers. Each layer keeps its own gold. Dirt spilled on a gravel road comes off again, and the gravel is still there. Tailings are clean gravel, and so is what you dig out of a gravel bed, with its gold. A truck that tips while it drives lays its load in a strip. The edge of a fresh heap gives way under a machine. Dirt that machines have packed holds, and so does undug ground. Dry dirt and dry roads raise dust. Wet ground raises none.

### Co-op

Up to four miners can work one claim together. One browser is the host and runs the game. The others are guests and join it.

1. On the host's computer, run `node iso/serve.js`. It needs Node and no packages. It prints the addresses to open. To use a port other than 8080, give its number: `node iso/serve.js 9000`.
2. The host opens the address that ends in `?host`, then starts or continues a game in the usual way.
3. Each guest opens an address that ends in `?join`. A guest must be able to reach the host's computer, for example on the same network.

The server gives the files of the game to any computer that can reach its port. Stop it with Ctrl+C when you are done.

A host can also start a co-op game from inside a game alone. Press Esc and choose **Invite miners**. Give the room a name or leave it blank, and open it. Esc then shows the join link, with a button that copies it.

#### On Cloudflare

The same game runs on Cloudflare Workers, so miners can join across the internet. `worker.js` does the job of `iso/serve.js`, with one Durable Object to each room, and the files of the game are served as static assets.

1. Install Node 22 or later. Wrangler needs it.
2. Log in once: `npx wrangler login`. In CI, set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in place of the login.
3. Deploy: `npx wrangler deploy`. To try it on your own computer first: `npx wrangler dev`.

The host opens `/iso/?host` at the address Wrangler prints, or `/iso/?host&room=name` to choose the room. Each room is its own game.

The corner of the screen shows the build that is running. In co-op it also shows the ping to the host and back, and how far behind the host a guest draws the claim to keep it smooth. Each guest sets that delay for itself from how evenly the host's records arrive.

- The cash, the gold, the equipment and the year belong to all the miners together. Any miner can buy from the catalog and deal with the bank.
- Boulders lie on the open ground, and over half of them sit on a small pocket of gold. An excavator lifts one in an empty bucket (left click) and sets it down or on a truck bed (right click). A dozer shoves nearly all of them, and a truck stops against a big one. A machine that only catches one, or another machine, with a corner scrapes past it. A Rock Breaker or a powder charge splits one to rubble. On foot, dig the ground out from beside it and it rolls into the hole. Boulders hold back water. A row of them across a ditch slows it, and leaks through the gaps until you pack dirt between.
- One storm comes up the valley each year, two in a wet year and none in a dry one. The game warns you half a minute before. The creek and the ponds rise, and a low cut beside the water floods. No dirt is lost. When the creek goes down it leaves up to five thin bars of gravel with gold in them at its edge. While it is dark, the machines and the miners light their lamps.
- In an excavator or a dragline, **G** holds the floor. The bucket then cuts no deeper than the ground it was over when you pressed the key. At a county job that has a level, it takes that level. The mouse wheel moves the floor 5 cm a notch. The bucket digs only where you point: on a long swing it stays up, and does not fill with topsoil on the way.
- Water has momentum. It slops back and forth in a pit, a burst dam sends a wave down the valley, and a machine that drives through deep water throws a bow wave.
- Machines are solid to the one you drive. If you end up inside another one, you can always drive out. A machine with a hired driver goes through machines without one.
- A machine takes one driver.
- Hired drivers queue. One waits behind another that is loading, tipping or driving the same way. Two that meet head-on on one lane pass through each other, so show them a loop if you run a fleet.
- Only the host can skip to freeze-up or to spring, give up the claim and retire. Only the host has the save.
- While guests are on the claim, the clock runs on when the host opens the catalog or the help page.
- Guests get the same guide as the host, with the trips of the hired drivers. A guest can sample, buy, rent, set charges and move a crew.
- A guest who leaves sets down what they carry. If the host leaves, the game ends for the guests.
- A guest's own miner answers a moment late, because the host moves it, and later still across the internet.

### Other differences from the 2D game

- There is no cut, no tub and no tailings yard. The sluice stands on the ground where you set it.
- The county has work for you: level a pad, lay a gravel road, dig a cellar, raise a flood bank or fill a stock pond. One job at a time stands on your own ground, with a sign and its marks. A red minus is to be cut, a blue plus to be filled and a yellow square to be packed. A green dot is right. The county pays at once when 90% is right, and its men trim the rest. Every job is optional. Press G in a dozer or a scraper beside a pad and its edge takes the level of the pad. G in an excavator does the same at a cellar or a pond, and lets go of the level when the job is paid or the machine goes elsewhere. The county takes the floor of a cellar or a pond when it is right within 20 cm. Dig a stock pond down to its marks, and the county lets the water in.
- The county keeps the ground it paid for and puts it to use. An assay office goes up on the first pad, a store on the second, and a schoolhouse on the third. A house goes up over a cellar. A road gets white marker posts, a flood bank gets a stone edge toward the creek, and rain does not soften the road. Cattle drink at a pond. Within two minutes grass grows back over all of it except the road. Nobody digs that ground again, but dirt spilled on it comes off. So dig out the pay under a job before you finish it. Walk to the porch of the assay office and press E to sell the gold in the poke at the year's price. The cash is yours at once, before the pay day. Once the schoolhouse stands, the driver of a digger reads your samples. When a cut is done, the driver goes on to the best sample within 32 metres that is worth the move, and the trucks come along on a new way that joins the old one. The driver passes by a small pocket that looks rich only right under the flag. So sample the ground first, and the crew works through it.
- Blasting breaks hard ground without a machine. Buy the Powder Magazine ($1,100) and press K on foot. The charge has a three-second fuse. It breaks frozen muck, hardpan, reef quartz and fractured bedrock to loose ground, four metres across and a metre and a half deep, and throws some of it out as real dirt. Heavy Charges ($3,000) break near six metres across. The next charge is ready 15 seconds after the last. No dirt and no gold is lost, and a miner who stands too near is thrown but not hurt.
- From the third year on, no two years running are alike. In winter the catalog says what the next one brings, so you can plan for it. A dry year lowers the ground water by 80 cm, so a cut stays dry on the way to the bedrock, but the creek is so low that a Sluice Box needs a low dam at its falls. A wet year brings two storms that leave three times as much gold along the creek, and holes fill twice as fast. In a gold rush gold sells for a quarter more, and every driver after the second costs four times as much. In a railroad year a railroad buys gravel.
- A trip that one truck driver knows serves every truck of that model. Stand the next truck beside the way and press H twice. When nobody loads at a cut any more, its trucks drive one empty round and then go over to a cut where a hired digger works. Scrapers can share a trip in the same way.
- You can hire a driver for a truck, a loader, a scraper, a dozer, an excavator or a dragline. Climb in, press H and make the trip once: the driver watches. Press H again. The driver goes back the same way and repeats the trip until you climb in and drive. The driver of a truck, a loader or a scraper has seen the job once the load is tipped. When a driver stops, the reason also stands at the bottom of the screen while you are beside the machine. If you climb in and touch nothing, the driver goes on when you get out. An excavator digs where you point, and fills any truck that stands within reach of its arm. H sends an excavator to the sample the guide points at, anywhere on your ground and across the creek too, and a driver digs there. Drivers take the dry way when it is short, and wade or climb a steep bank when it is far longer. If you dig a bucket somewhere else first, H hires the driver for that place. A truck waits at the start of its trip until it is full, or until nothing more has come for six seconds. A loader follows its heap as the heap shrinks. A dozer stops when its lane is done. A scraper stops when its cut is as deep as the trip lets it go. A driver costs $40 a minute, and you pay on pay day. Drivers keep their trips when you close the game. A truck driver leaves out the detours you made on the trip, and stands at the hopper until the bed is empty, also when you tipped while the truck still rolled. Near freeze-up the driver leaves with what is in the bed, in time for the plant to wash it.
- The Crew panel lists each hired driver, what the driver does now, and how much of the time the driver works. For a digger it also shows how many feet of the cut are left, so you can sample the next place before it runs out. Yellow means that the driver waits. The line under the list says what holds the crew up: too few trucks, too little digging, a full plant, rock in the feed rolls, or dirt that pays half of what it did. When a driver stops, the panel shows the machine in red for a minute, with the way to it.
- An excavator driver stays where the machine stands. At a sample that is still worth a hole, press H and the driver digs. Anywhere else press H, dig one bucket and dump it on a truck, in the hopper or on a heap, and press H again. When you move the digger, its hired trucks need no new lesson: dig one bucket at the new place and press H, and they find their own way there. The new way joins the trip they know, or else the drivers look for a way of their own to the hopper. If there is no way for them, the game says so, and you show one truck the trip. A digger that no truck comes to calls the hired trucks that nobody loads. If none finds a way there, the digger's driver stops after half a minute and says so. A truck that nobody loads waits for no wage. The driver takes the ground down level around each place you dug, and keeps to a floor you hold with G. The driver waits for a truck or for room in the hopper. The driver stops when the dirt misses the truck, when the arm reaches no more dirt there, when the cut is under water, or when the heap runs back into the cut. Dirt that pays less than $3 a yard does not go on the truck: the driver throws it aside, clear of the cut. When the cut has paid and only barren dirt is left, the driver stops. Rock takes the feed rolls of a Wash Plant seven times as long as dirt. While the plant is behind and has no Jaw Crusher, the driver also throws aside rock that pays too little for that time. The driver does not try ground that the bucket cannot cut, such as reef quartz.
- How deep a driver digs depends on the arm: 2.6 m below the tracks with the Mini Excavator, about 3 m with the Excavator and 4 m with the Mining Shovel. The bedrock lies some 3.4 to 3.8 m down, and it holds most of the gold on a claim. Ground water stands above it. If you own a Trash Pump that is not in use, the driver sets it down at a cut that floods.
- Much of the bedrock pay shows no specks. With a Core Drill, a Trash Pump and an Excavator or a Mining Shovel, the guide in year two still leads you to specks first, because a core at specks is worth more on average. When no specks are left to try, it leads you to ground that nobody has drilled. The pay lies in patches some 7 m wide, so a hole every 6 m finds them.
- A flag names the pay that is still in the ground, and how deep it lies now. Of flags within 5 m of each other only the best shows its label. From far out that distance grows. Flags, cores, buckets and the gold panel all count in dollars a yard, as the sluice pays it. The dollars that a hole promises count the whole pit a machine digs there. A rich core in a small pocket promises little: that is work for a shovel. When all of it is dug, the flag goes. Labels of poor samples show only when you come close. Keep a deep pit well away from the creek. If it breaks through the bank, the creek runs into the pit and the sluice goes dry.
- A driver throws barren ground only as far as the arm reaches. If more of it lies over the pay than fits there, it slides back in. Then the truck hauls barren ground off too, while the hopper has room for it. With no truck the driver stops. A dozer, a scraper or a dragline strips it faster.
- When you show a driver where to dig, the place counts where the bucket bites. Do not park the truck on the sample. An arrow shows a place for the truck that is within reach of the arm and clear of the pay.
- In a machine that carries dirt, a label at the bucket or the bed shows what the load pays, for example "$19/yd" or "barren". A bucket pours only once it hangs where you point, so you can hold right click while the arm still swings.
- The crew panel says what holds your crew up, and the catalog says it again: the plant, the trucks or the digger. While a digger strips barren ground, the panel says how many feet down the pay starts, if a core stands beside the cut. It names the plant first. While the plant washes nearly all it can, one more truck or a bigger bucket adds wages and little gold.
- A dragline driver works the same way, from the place where you dropped the bucket. It digs on through ground water down to bedrock, unless you hold a floor with G first. Shown a truck, the driver casts barren dirt on a heap and puts only pay in the truck. Shown a heap, the driver strips the barren ground and stops with a full bucket on reaching the pay.
- From the second year you can rent any machine in the catalog, for about 4% of its price each pay day. When the county puts up its store on a pad you levelled, the rent falls by a sixth. Send the machine back in the catalog when you are done with it. It does not count in your outfit.
- The catalog says what your samples would pay in the next six and a half minutes of work with the gear you have, and which gear would pay for itself there. It counts the pace of the digger, the pace of the plant and the time to move between holes.
- A second crew is the cheapest step up. With one crew at work the guide speaks of the digger that stands idle: climb in and press H. A truck that stands idle comes along with a driver of its own and finds the way to the hopper.
- When there is nothing left to dig, the guide names what still pays: a county job, a core drill, a rented machine or a lot. A miner with a drill is sent to blank ground.
- In a railroad year a railroad stakes a gravel yard on your ground and buys clean gravel or broken rock, $8 a yard as you bring it. Dirt in the load pays nothing, so push the topsoil aside first. Tailings are clean gravel, and so is most of the ground under your topsoil that is too poor to wash. Trucks, blades, scrapers and belts can all fill the yard, and hired drivers leave the topsoil out of the truck. Fill the order and the railroad pays more on top, and the yard stays: it buys 150 yards in every later year.
- A mammoth lies in your first tract, in five pieces, three to six feet down. A sample within 7 m of a piece brings up bone chips and draws a ring on the ground, as far out as the piece lies. Take two more samples close by, and dig where the rings cross. The last three rings of a piece stay on the ground, and a line beside the flag says how many feet of ground still lie on it. An excavator lifts a piece like a boulder, a truck carries it, and a dozer pushes it. A hired digger lays it aside. Bring it to your tent: the museum pays $400 for each piece and $1,500 more for the whole animal, and the skeleton stays on your claim. Nothing breaks a piece, and there is no time limit. The catalog tells you about it from year two.
- A driver believes your core samples. Where a core within 3 m of the cut shows more pay below, a run of barren buckets does not stop the digging.
- Machines have weight. They take half a second to reach full speed, longer with a load, and a shorter time to stop.
- A machine stops when its tracks reach a sheer edge. It does not drive over. It also stops at the hopper, with its tail or its blade over it. The sluice, a pump, a belt and the mammoth stop a machine that you drive. A hired driver passes them.
- A fresh face of soil, gravel or hardpan stands steep. Dig out its foot or drive on its edge and a slab breaks off. It lands as loose dirt, which is quicker to scoop than undug ground. A machine that stands below rises with the dirt and can drive out.
- A blade holds no load. It moves the ground itself: it cuts what stands above the tracks and pushes it ahead as a pile. The pile runs off past both ends of the blade as you go, so a long push loses more than a short one. A push down the same track loses less, because the banks beside it hold the dirt in. A bigger pile slows the dozer. The pile goes into the hopper when the blade reaches it, and falls over a sheer edge. Raise the blade and drive over the pile to spread it. Back away to leave it. Backing up with the blade down smooths the ground.
- A dozer or a scraper can hold a grade. Press G for a level at the height of the tracks. Press it again for a ramp down that starts where you are, and again for a ramp up. The ramps fall or climb 18 cm in a metre. Lines on the screen show the grade: red where the ground stands above it, blue where it lies under. The blade cuts the red and fills the blue from its pile. The mouse still digs and lifts, so you can fetch more dirt. The mouse wheel moves the grade up and down, 5 cm a notch.
- Without a grade, the mouse wheel sets the height a dozer's blade rides at. Below level it takes a slice that thick off the ground, from 5 cm to 30 cm, by the lie of the ground. Above level it spreads loose dirt in a bed that deep, up to 20 cm. The blade of the mini excavator does the same while you hold F.
- Heavy machines level the ground they cross, a little. A bump gives dirt to the lower ground round it. The dozer levels the most. Smooth slopes and the rims of pits stay as they are.
- The hopper holds dirt as a count, not as pieces. Tailings come out as ground under the sluice tail. When the heap reaches the tail, the plant washes only as fast as the water cuts the heap away.
- The sluice puts its gold straight in the poke. There is no concentrate to pan out and no Shaker Table.
- Every sample leaves a flag and a core stick. A second sample at the same spot replaces the first. The stick shows the ground from the top down, one band to each half metre: grey is barren, yellow is good pay and white is rich. A Test Pan reads 2.5 m and a Metal Detector 4.5 m, and a "?" marks what lies deeper. A Core Drill reads to the bedrock, where the best pay often lies. The stick shows when you stand near the flag or point at it. A flag marked "quartz" has most of its gold in a reef, which no bucket digs. The guide leaves that gold out when it picks the next place for your crew.
- A core that reaches the bedrock also shows what stands between your crew and the pay: the ground water, and how deep your digger reaches. Below the stick stands what the hole pays with the gear you have, and what it pays with the gear it takes. From year three the catalog adds up all your samples and names the machine or pump that would open the most ground for its price. The map of the ground marks your best hole with a star. If no sample has reached the bedrock yet, the catalog says so.
- The gold panel shows what your dirt pays, in dollars a yard, over the last 15 yards through the plant. An arrow shows whether that is above or below the year so far. When it falls under a third of the year's mean the figure turns red: go deeper or find another streak. The line for tailings shows how much room is left under the tail of the sluice.
- The Seismic Survey marks every deposit with the depth of its pay in feet. A larger mark is richer pay. Point at the ground, and every mark near the mouse shows.
- The help screen (Esc) has a slider for the sound. Birds sing until the leaves turn, wind blows in the snow, and the sound stops while the page is hidden.
- The creek has laid gravel along its banks: a strip on the outside of a bend, a wide bar on the inside. Shadows of clouds drift over the valley. Now and then birds cross it, in the fall geese in a wedge, and their shadows run over the ground. Three deer graze on ground that nobody holds, and they run off when you or a machine comes close. Old logs and stumps lie in the open woods, and tracks break them up. A tent and a fire stand near the start, on ground that shows no gold. They are only to look at. A machine that comes close strikes the tent, and it stands a little farther off again, so it is never in the way. The creek froths below each of its falls and where the sluice lets its water go. Snow lies on the boughs, the logs and the stones. A truck on a dry road leaves a trail of dust. Rain leaves puddles on level ground, and they dry up a minute after the storm. They are only to look at: rain does not make mud. On a slow computer the game lowers its drawing resolution by itself, and the text stays sharp. You see who drives through the glass of a cab: a hired driver wears a white hard hat and an orange vest.
- Grass, bushes, flowers and stones cover the ground nobody has touched. Tracks press them flat, and digging takes them away. Grass does not grow over gold specks. Dirt in a bucket, a truck bed or the hopper shows gold too, and a richer load shows more of it. Dirt poured in a truck bed stands in a mound where it fell, and the road shakes it level.
- A year starts with drifts of old snow on the ground, and they melt in the first 45 seconds. No snow lies where gold shows, so you can see the specks. In the fall the grass turns. Ponds ice over before the creek does, and the creek closes at freeze-up. Snow falls in the last 75 seconds before it, and the snow lies all winter. It settles on a parked machine too, and it slides off when somebody climbs in.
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
