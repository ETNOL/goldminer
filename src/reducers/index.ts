import { combineReducers } from 'redux'
import { goldMarket, IGoldMarketState } from './goldMarket'
import { gold, IGoldState } from './gold'
import { player, IPlayerState } from './player'

export interface IStoreState {
    goldMarket: IGoldMarketState,
    gold: IGoldState,
    player: IPlayerState 
} 


const rootReducer = combineReducers({
    goldMarket,
    gold,
    player
})

export default rootReducer 


export { IGoldState, IPlayerState, IGoldMarketState }
