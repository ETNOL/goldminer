import { connect } from 'react-redux'
import {
  IStoreState,
  IMarketState,
  IGoldState,
  ILandState,
  IFineOreState,
  ISluiceMultiplierState
} from 'reducers'

export interface IDispatch {
}

export interface IProps {
  fineOre: IFineOreState
}

const mapStateToProps = (state: IStoreState) : IProps => ({
  fineOre: state.fineOre,
 })

const mapDispatchToProps = (dispatch) : IDispatch => ({
})

import { Sluice as sluice } from './Sluice/Sluice'
export const Sluice = connect(mapStateToProps, mapDispatchToProps)(sluice)

import { SluicingBlock as sluicingBlock } from './SluicingBlock'
export const SluicingBlock = connect(mapStateToProps, mapDispatchToProps)(sluicingBlock)

