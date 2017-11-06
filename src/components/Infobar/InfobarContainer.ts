import * as React from 'react'
import { connect } from 'react-redux'
import { IStoreState, IGoldState, IMarketState, ILandState, IPlayerState } from 'reducers'
import { CrashMarket, SpikeMarket, onSell } from 'Actions'
import { Infobar } from './Infobar'

export interface IDispatch {
  onCrash(): void 
  onSpike(): void 
  onSell(cash: number, unprocessed: number): void
}

export interface IProps {
	market: IMarketState
	gold: IGoldState
	player: IPlayerState
	land: ILandState
}

const mapStateToProps = (state: IStoreState) : IProps => ({
   market: state.market,
   gold: state.gold,
   player: state.player,
   land: state.land
})

const mapDispatchToProps = (dispatch) : IDispatch => ({
    onCrash () { dispatch(CrashMarket()) },
    onSpike () { dispatch(SpikeMarket()) },
    onSell (cash, unprocessed) { dispatch(onSell(cash, unprocessed)) }
})

export const InfobarContainer = connect(mapStateToProps, mapDispatchToProps)(Infobar)
