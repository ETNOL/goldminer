import { combineReducers } from 'redux'
import { goldMarket, IGoldMarketState } from './goldMarket'
import { gold, IGoldState } from './gold'

export interface IStoreState {
    goldMarket: IGoldMarketState,
    gold: IGoldState 
} 


const rootReducer = combineReducers({
    goldMarket,
    gold
})

export default rootReducer 
