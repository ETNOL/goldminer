import { combineReducers } from 'redux'
import { market, IMarketState } from './market'
import { gold, IGoldState } from './gold'
import { player, IPlayerState } from './player'
import { land, ILandState } from './land'
import { prospect, IProspectState } from './prospect'
import { purchased  } from './purchased'
import { unpurchased } from './unpurchased'
import { IPurchasable } from '../core/purchasables'

export interface IStoreState {
    market: IMarketState
    gold: IGoldState
    player: IPlayerState 
    land: ILandState
    prospect: IProspectState
    purchased: Array<IPurchasable> 
    unpurchased: Array<IPurchasable>
} 


const rootReducer = combineReducers({
    market,
    gold,
    player,
    land,
    prospect,
    purchased,
    unpurchased
})

export default rootReducer 


export { IGoldState, IPlayerState, IMarketState, ILandState, IProspectState }
