A 2D mining game themed on mining for gold. The game's challenge should be this, a tract of land has been leased to you to mine. Your goal is to produce enough gold at the end of the season to cover the lease and produce enough profit to upgrade equipment for a more profitable season the following year. A list of example equipment is listed in README.md. The player should control the equipment and produce gold through excavating it, starting as small as a shovel and expanding to as large as industrial heavy machinery like dump trucks, excavators, and back hoes, etc. They must move the unprocessed earth to the crusher, which should feed a sluice box and yield gold flakes at the end. Season play time will need tuning, but I'm guessing a season might be between 5 to 15 minutes of game time. The mechanics should start small with shovels and panning and allow the player to level up the heavy equipment with their profits. The game should have a mechanic in it that allows the player to search the land for rich deposits of gold to find where their efforts would have greatest yields. The player should control the machinery similar to 2D platform controls. The land being excavated should have physics, using the latest 2D physics engines, to give the player a fun challenge of moving the material around and create interesting effects of the material moving through the excavation process, moving down the hopper of a crusher, tumbling down a sluice box with water running in it, etc. 
### Prospector
- Discovery
- Produces land (# of ft) with a yield ($ / ft)
Required to start excavation

### Excavator
- Excavation
- Produces large ore 
Requires material source

### Crusher
- Crushing
- Produces small ore 
Requires raw ore

### Sluice Box
- Produces fine ore 
- Negatively produces tailings
- Requires processable material

### Pan
- Panning/Shaking step
Generates a small # of specks, flakes, and nuggets
Requires small material


##
# Categories
Discovery - Finds higher yielding sources
Excavating - Produces ore
Crushing - Produces processable material
Sluicing - Produces small material & tailings
Panning / Shaking - Seperates smaller material
Smelting - Produces higher selling bars
