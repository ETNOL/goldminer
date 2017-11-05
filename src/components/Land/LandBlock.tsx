import * as React from 'react'
import { } from 'Actions'
import { Propspect } from  './Prospect/Prospect'
import { ILandState, IStoreState } from 'reducers'
import { connect } from 'react-redux'
import { asCurrency, asOunces, asYards } from '../../core/Format'
import Block from '../Block/Block'

interface IDispatch {
}

interface IProps {
  land: ILandState
 }

interface IState {
  menuOpen: boolean 
}

const backgroundStyles = (land: ILandState) => {
  return {
    backgroundImage: 'url(./assets/dirt_grass.png), url(./assets/dirt.png)',
    backgroundRepeat: 'repeat-x,  repeat',
    height: `${land.yards.remaining / land.yards.total * 100 }%`,
    width: '100%'
  }
}

class LandBlock extends Block<IProps & IDispatch, IState> {

  constructor() {
    super()
    this.state = { menuOpen: false }
  }

  render() {
    const { land } = this.props
    const menu = this.renderMenu()

    return (
      <div className="production-block">
        { menu }
        <div>Est. Land: {asYards(land.yards.remaining )} yds</div>
        <div>Est. Land Yield: {asCurrency(land.yield, 1)}/yd</div>
        <div className="background" style={ backgroundStyles(land) } />
        <div className="background sky-background" />
      </div>
    )
  }

  renderMenuContents() {
    return ( 
      <div>
        <button onClick={ this.onNewProspect }>Prospect New Land</button>
      </div> 
    )
  }

  onNewProspect() {
    // this.props.onNewProspect()
  }
}


const mapStateToProps = (state: IStoreState) : IProps => ({
  land: state.land
 })

const mapDispatchToProps = (dispatch) : IDispatch => ({
  // onNewProspect: () => dispatch() 
})

export default connect(mapStateToProps, mapDispatchToProps)(LandBlock)
