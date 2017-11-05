import * as React from 'react'
import { Panners } from  './PanContainer'
import { IGoldState, IMarketState, ILandState } from 'reducers'
import { asCurrency, asOunces } from '../../core/Format'
import Block from '../Block/Block'

interface IProps {
  gold: IGoldState
  market: IMarketState
  land: ILandState
  onPan(): void
}

interface IState {
  menuOpen: boolean
}

const backgroundStyles = (gold: IGoldState) => {
  return {
    background: 'rgba(90, 50, 30, 0.4)',
    height: `${(gold.unprocessed + gold.processed) / 1000}%`,
    width: '100%'
  }
}

export class PanningBlock extends Block<IProps, IState> {

  constructor() {
    super()
    this.state = { menuOpen: false }
  }

  render() {
    const { gold, market } = this.props
    return (
      <div className="production-block">
        { this.renderMenu() }
        <div className="background" style={ backgroundStyles(gold) } />
				<div>Unprocessed Gold: { asOunces(gold.unprocessed) } oz.</div>
				<div>Processed Gold: { asCurrency(gold.processed) } oz.</div>
				<div>Value: { asCurrency(gold.unprocessed / 10000 * market.bid ) }</div>
        <Panners.Pan />
      </div>
    )
  }

  renderMenuContents() {
    return (<div />)
  }
}
