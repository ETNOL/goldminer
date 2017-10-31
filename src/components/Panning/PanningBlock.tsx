import * as React from 'react'
import { Panners } from  './PanContainer'
import { IGoldState, IMarketState } from 'reducers'
import { asCurrency, asOunces } from '../../core/Format'

interface IProps {
  gold: IGoldState
  market: IMarketState
}

const backgroundStyles = (gold: IGoldState) => {
  return {
    background: 'rgba(90, 50, 30, 0.4)',
    height: `${(gold.unprocessed + gold.processed) / 1000}%`,
    width: '100%'
  }
}

export class PanningBlock extends React.Component<IProps, {}> {
  render() {
    const { gold, market } = this.props

    return (
      <div className="production-block">
        <div className="background" style={ backgroundStyles(gold) } />
				<div>Unprocessed Gold: { asOunces(gold.unprocessed) } oz.</div>
				<div>Processed Gold: { asCurrency(gold.processed) } oz.</div>
				<div>Value: { asCurrency(gold.unprocessed / 10000 * market.bid ) }</div>
        <Panners.Pan />
      </div>
    )
  }
}
