import * as React from 'react'
import { connect } from 'react-redux'
import { onPan } from 'Actions'
import { Pan } from './Pan/Pan'
import { IStoreState, IMarketState, IGoldState, ILandState } from 'reducers'
import { PanningBlock as panningBlock } from './PanningBlock'

export interface IPannerDispatch {
  onPan(amt: number, landConsumed: number): void
}

export interface IPannerProps {
  land: ILandState
  market: IMarketState 
  gold: IGoldState
}

const mapStateToProps = (state: IStoreState) : IPannerProps => ({
  land: state.land,
  market: state.market,
  gold: state.gold
 })

const mapDispatchToProps = (dispatch) : IPannerDispatch => ({
  onPan: (amt, landConsumed) => dispatch(onPan(amt, landConsumed))
})

export const Panners = {
  Pan: connect(mapStateToProps, mapDispatchToProps)(Pan),
}

export const PanningBlock = connect(mapStateToProps, mapDispatchToProps)(panningBlock)
