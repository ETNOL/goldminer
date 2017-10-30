import * as React from 'react'
import { connect } from 'react-redux'
import { IStoreState, IGoldState } from '../reducers'
import { CrashMarket, SpikeMarket } from '../actions/MarketActions'
import { Market } from './market'


const mapStateToProps = (state: IStoreState) => ({
   market: state.goldMarket,
   gold: state.gold,
   player: state.player
})

const mapDispatchToProps = (dispatch) => ({
    onCrash () { dispatch(CrashMarket()) },
    onSpike () { dispatch(SpikeMarket()) },
    onSell (gold: IGoldState) { void(0) }
})

export const MarketContainer = connect(mapStateToProps, mapDispatchToProps)(Market)
