import * as React from 'react'
import { connect } from 'react-redux'
import { onPan } from 'Actions'
import { Pan } from './Pan/Pan'
import { IStoreState, IMarketState, IGoldState } from 'reducers'
import { PanningBlock as panningBlock } from './PanningBlock'

const mapStateToProps = (state: IStoreState) => ({
  land: state.land,
  market: state.market,
  gold: state.gold
 })

const mapDispatchToProps = (dispatch) => ({
  onPan: (amt, landConsumed) => dispatch(onPan(amt, landConsumed))
})

export const Panners = {
  Pan: connect(mapStateToProps, mapDispatchToProps)(Pan),
}

export const PanningBlock = connect(mapStateToProps, mapDispatchToProps)(panningBlock)
