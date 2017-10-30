import * as React from 'react'
import { connect } from 'react-redux'
import { IStoreState } from '../reducers'
import { CrashMarket, SpikeMarket } from '../actions/MarketActions'
import { Market } from './market'


const mapStateToProps = (state: IStoreState) => ({
   market: state.goldMarket,
   gold: state.gold
})

const mapDispatchToProps = (dispatch) => ({
    onCrash () { dispatch(CrashMarket()) },
    onSpike () { dispatch(SpikeMarket()) } 
})

export const MarketContainer = connect(mapStateToProps, mapDispatchToProps)(Market)
