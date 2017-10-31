import * as React from 'react'
import { connect } from 'react-redux'
import { onPan } from 'Actions'
import { ILandState, IStoreState } from 'reducers'
import { LandBlock as landBlock } from './LandBlock'

interface IProps {
  land: ILandState
}

interface IState {}

const mapStateToProps = (state: IStoreState) => ({
  land: state.land,
 })

const mapDispatchToProps = (dispatch) => ({
})

export const LandBlock = connect(mapStateToProps, mapDispatchToProps)(landBlock)
