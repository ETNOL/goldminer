import * as React from 'react'
import { connect } from 'react-redux'
import { onPan } from 'Actions'
import { Pan } from './Pan'
import { IStoreState } from 'reducers';

interface IProps {
  onPan(amt): void
}

interface IState {}

const mapStateToProps = (state: IStoreState) => ({
  land: state.land
 })

const mapDispatchToProps = (dispatch) => ({
  onPan: (amt) => dispatch(onPan(amt))
})

const Panners = {
  Pan: connect(mapStateToProps, mapDispatchToProps)(Pan)
}

export default Panners 
