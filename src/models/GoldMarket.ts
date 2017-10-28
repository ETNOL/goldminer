import { Chance } from 'chance'
const chance = new Chance() 

export class GoldMarket implements ITickable {
  private _ask: number
  private _bid: number
  private walk: number
  private resistance: number

  constructor(startingAsk: number, startingBid: number, readonly floor: number = (startingAsk / 2)) {
    this._ask = startingAsk 
    this._bid = startingBid 
    this.walk = ( startingAsk / 1000 ) 
    this.resistance = 1
  }

  get ask () {
    return this._ask
  }

  get bid () {
    return this._bid
  }

  tick () {
    console.log('tick')
    const change = chance.integer({ min: (this.walk / this.resistance * -1), max: (this.walk * this.resistance)})
    this._ask = this._ask + change > this.floor ? 
      this._ask + change :
      this._ask 
    this._bid = this._ask + chance.integer({ min: 1, max: 5 })
    this.resistance = this.ask / this._ask
    return true
  }

  spikeMarket (rate: number = 1) {
    this.resistance = 10 * rate
  } 

  crashMarket (rate: number = 1) {
    this.resistance = 0.1 / rate
  } 
}

interface ITickable {
  tick(): boolean 
}
