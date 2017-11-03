import * as React from 'react'
import { Propspect } from  './Prospect/Prospect'
import { ILandState } from 'reducers'
import { asCurrency, asOunces, asYards } from '../../core/Format'
import Block from '../Block/Block'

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
    height: `${land.yards / 100}%`,
    width: '100%'
  }
}

export class LandBlock extends Block<IProps, IState> {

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
        <div>Est. Land: {asYards(land.yards)} yds</div>
        <div>Est. Land Yield: {asCurrency(land.yield, 1)}/yd</div>
        <div className="background" style={ backgroundStyles(land) } />
        <div className="background sky-background" />
      </div>
    )
  }

  renderMenuContents() {
    return ( <div>Menu Contents</div> )
  }
}
