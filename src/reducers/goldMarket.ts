import { GoldMarket } from '../models/GoldMarket'
import { Types } from '../actions/Types'

const market = new GoldMarket(100000, 100015)

export interface IGoldMarketState {
    ask: number
    bid: number
}

const initialState: IGoldMarketState = { ask: market.ask, bid: market.bid }

function goldMarket(state = initialState, action: { type: Types }) {
    switch (action.type) {
        case Types.Update:
            market.tick()
            const ask = market.ask
            const bid = market.bid
            return { ask, bid }
        case Types.CrashMarket:
            market.crashMarket(50)
            return state
        case Types.SpikeMarket:
            market.spikeMarket()
            return state
        default:
        return state
    }
}

export { goldMarket }