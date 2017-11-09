import * as React from 'react'
import { IGoldState, IMarketState, ILandState } from 'reducers'
import { asCurrency, asOunces } from '../../core/Format'
import Block from '../Block/Block'
import { IProps, IDispatch, Sluice } from './SluicingContainer'

interface IState {
  menuOpen: boolean 
}

const backgroundStyles = () => {
  return {
    background: 'rgba(90, 50, 30, 0.4)',
    height: `${(1000) / 1000}%`,
    width: '100%'
  }
}

export class SluicingBlock extends Block<IProps & IDispatch, IState> {

  constructor() {
    super()
    this.state = { menuOpen: false }
  }

  render() {
    return (
      <div className="production-block">
        { this.renderMenu() }
        <div className="background" style={ backgroundStyles() } />
				<div>Tailings: { asOunces(100) } lbs.</div>
				<div>Output Yield: { asCurrency(8000) } oz. / yd</div>
				<div>Fine Ore: { asOunces(this.props.fineOre) }</div>
        <Sluice />
      </div>
    )
  }

  renderMenuContents() {
    return (<div />)
  }
}
