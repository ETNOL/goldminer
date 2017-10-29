import { Chance } from 'chance'
const chance = new Chance() 

export class GoldMarket implements ITickable {
  private _ask: number
  private _bid: number
  private _base: number
  private walk: number
  private resistance: number
  private crashCycles: number
  private spikeCycles: number

  constructor(startingAsk: number, startingBid: number, readonly floor: number = (startingAsk / 2)) {
    this._ask = this._base = startingAsk 
    this._bid = startingBid 
    this.walk = ( startingAsk / 100 ) 
    this.resistance = 1 
  }

  get ask () {
    return this._ask
  }

  get bid () {
    return this._bid
  }

  tick () {
    if (chance.bool({ likelihood: 90 })) { return }
    const min = -(this.walk * this.resistance)
    const max =  (this.walk / this.resistance)
    const change = chance.integer({ min, max })
    this._ask = this._ask + change > this.floor ? 
      this._ask + change :
      this._ask 
    this._bid = this._ask + chance.integer({ min: 1, max: 5 })

    if (this.crashCycles-- > 0) {
      this.resistance = 10 
    } else if (this.spikeCycles-- > 0) {
      this.resistance = 0.1
    } else {
      this.resistance = this.ask / this._base
    }

    return true
  }

  spikeMarket (cycles: number = 10) {
    this.spikeCycles = cycles
  } 

  crashMarket (cycles: number = 10) {
    this.crashCycles = cycles 
  } 
}

interface ITickable {
  tick(): boolean 
}
