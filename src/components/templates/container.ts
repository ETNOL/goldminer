import * as React from 'react'
import { connect } from 'react-redux'
import { onPan } from 'Actions'
import { component } from './component'
import { IStoreState, IMarketState, IGoldState, ILandState } from 'reducers'

export interface IDispatch {
}

export interface IProps {
}

const mapStateToProps = (state: IStoreState) : IDispatch => ({
 })

const mapDispatchToProps = (dispatch) : IProps => ({
})

export const PanningBlock = connect(mapStateToProps, mapDispatchToProps)(component)

