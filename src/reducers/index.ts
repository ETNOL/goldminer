import { combineReducers } from 'redux'
import { goldMarket, IGoldMarketState } from './goldMarket'
import { player, IPlayerState } from './player'

export interface IStoreState {
    goldMarket: IGoldMarketState,
    player: IPlayerState
} 


const rootReducer = combineReducers({
    goldMarket,
    player
})

export default rootReducer 