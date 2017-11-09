import * as React from 'react'
import { connect } from 'react-redux'
import { onPan } from 'Actions'
import {
  IStoreState,
  IMarketState,
  IGoldState,
  ILandState,
  IFineOreState,
  ISluiceMultiplierState
} from 'reducers'

export interface IPannerDispatch {
  onPan(amt: number, landConsumed: number, fineOreConsumed: number): void
}

export interface IPannerProps {
  land: ILandState
  market: IMarketState 
  gold: IGoldState
  fineOre: IFineOreState
  sluiceMultiplier: ISluiceMultiplierState 
}

const mapStateToProps = (state: IStoreState) : IPannerProps => ({
  land: state.land,
  market: state.market,
  gold: state.gold,
  fineOre: state.fineOre,
  sluiceMultiplier: state.sluiceMultiplier
 })

const mapDispatchToProps = (dispatch) : IPannerDispatch => ({
  onPan: (amt, landConsumed, fineOreConsumed) => dispatch(onPan(amt, landConsumed, fineOreConsumed))
})

import { Pan } from './Pan/Pan'
export const Panners = {
  Pan: connect(mapStateToProps, mapDispatchToProps)(Pan),
}

import { PanningBlock as panningBlock } from './PanningBlock'
export const PanningBlock = connect(mapStateToProps, mapDispatchToProps)(panningBlock)
