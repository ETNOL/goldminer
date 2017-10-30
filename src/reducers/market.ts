import { GoldMarket } from '../models/GoldMarket'
import { Types } from 'Actions'

const goldMarket = new GoldMarket(100000, 100015)

export interface IMarketState {
    ask: number
    bid: number
}

const initialState: IMarketState = { ask: goldMarket.ask, bid: goldMarket.bid }

function market(state = initialState, action: { type: Types }) {
    switch (action.type) {
        case Types.Update:
            goldMarket.tick()
            const ask = goldMarket.ask
            const bid = goldMarket.bid
            return { ask, bid }
        case Types.CrashMarket:
            goldMarket.crashMarket()
            return state
        case Types.SpikeMarket:
            goldMarket.spikeMarket()
            return state
        default:
        return state
    }
}

export { market }
