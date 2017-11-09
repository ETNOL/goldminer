import { combineReducers } from 'redux'
import { market, IMarketState } from './market'
import { gold, IGoldState } from './gold'
import { player, IPlayerState } from './player'
import { land, ILandState } from './land'
import { prospect, IProspectState } from './prospect'
import { purchased  } from './purchased'
import { unpurchased } from './unpurchased'
import { IPurchasable } from '../core/purchasables'
import { fineOre, IFineOreState } from './fineOre'
import { sluiceMultiplier, ISluiceMultiplierState } from './sluiceMultiplier'

export interface IStoreState {
    market: IMarketState
    gold: IGoldState
    player: IPlayerState 
    land: ILandState
    prospect: IProspectState
    purchased: Array<IPurchasable> 
    unpurchased: Array<IPurchasable>
    fineOre: number
    sluiceMultiplier: number
} 


const rootReducer = combineReducers({
    market,
    gold,
    player,
    land,
    prospect,
    purchased,
    unpurchased,
    fineOre,
    sluiceMultiplier
})

export default rootReducer 


export {
    IGoldState,
    IPlayerState,
    IMarketState,
    ILandState,
    IProspectState,
    ISluiceMultiplierState,
    IFineOreState
}
