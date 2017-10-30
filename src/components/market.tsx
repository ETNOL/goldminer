import * as numeral from 'numeral'
import * as React from 'react'
import { IGoldState } from '../reducers/gold'
import { IPlayerState } from '../reducers/player'
import { IGoldMarketState } from '../reducers/goldMarket'

import './market.scss'

interface IProps {
	onCrash(): void 
	onSpike(): void 
	onSell(gold: IGoldState): void
	market: IGoldMarketState
	gold: IGoldState
	player: IPlayerState
	unlockedProcessing:  boolean
}

export const Market = ({market, gold, onCrash, onSpike, onSell, player }: IProps) => {
	return (
		<div className="market-bar">
			<div className="block">
				<div>Unprocessed Gold: { formatOunces(gold.unprocessed) } oz.</div>
				<div>Processed Gold: { formatOunces(gold.processed) } oz.</div>
				<div><button onClick={ onSellClick }>Sell</button> Value: { formatCurrency(gold.unprocessed / 10000 * market.bid ) }</div>
				<div>Cash: { player.cash }</div>
			</div> 

			<div className="block">
				<div>Ask: { formatCurrency(market.ask) } / oz.</div> 
				<div>Bid: { formatCurrency(market.bid) } / oz.</div>
			</div>
		</div>
	)

	function onSellClick() {
		onSell(gold)
	} 
}

function formatCurrency(num: number) {
	return numeral((num / 100).toString()).format('$0,0.00') 
}

function formatOunces(num: number) {
	return numeral((num / 10000).toString()).format('0.0000')
}
