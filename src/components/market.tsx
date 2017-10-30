import * as numeral from 'numeral'
import * as React from 'react'
import { IGoldState } from '../reducers/gold'
import { IGoldMarketState } from '../reducers/goldMarket'


interface IProps {
	onCrash(): void 
	onSpike(): void 
	market: IGoldMarketState
	gold: IGoldState
	unlockedProcessing:  boolean
}

export const Market = ({market, gold, onCrash, onSpike }: IProps) => {
	return (
		<div>
			<div>Unprocessed Gold: { formatOunces(gold.unprocessed) } oz.</div> 
			<div>Processed Gold: { formatOunces(gold.processed) } oz.</div>
			<div>Value: { formatCurrency(gold.unprocessed / 10000 * market.bid ) } </div>

			<div>Ask: { formatCurrency(market.ask) } / oz.</div> 
			<div>Bid: { formatCurrency(market.bid) } / oz.</div>
			<button onClick={ onCrash }>Crash</button>
			<button onClick={ onSpike }>Spike</button>
		</div>
	)
}

function formatCurrency(num: number) {
	return numeral((num / 100).toString()).format('$0,0.00') 
}

function formatOunces(num: number) {
	return numeral((num / 10000).toString()).format('0.0000')
}
