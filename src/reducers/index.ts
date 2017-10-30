import { combineReducers } from 'redux'
import { market, IMarketState } from './market'
import { gold, IGoldState } from './gold'
import { player, IPlayerState } from './player'
import { land, ILandState } from './land'
import { prospect, IProspectState } from './prospect'

export interface IStoreState {
    market: IMarketState
    gold: IGoldState
    player: IPlayerState 
    land: ILandState
    prospect: IProspectState
} 


const rootReducer = combineReducers({
    market,
    gold,
    player,
    land,
    prospect
})

export default rootReducer 


export { IGoldState, IPlayerState, IMarketState, ILandState, IProspectState }
