import * as numeral from 'numeral'
import * as React from 'react'
import {
	IGoldState,
	ILandState,
	IMarketState,
	IPlayerState
} from 'reducers'

import './market.scss'

interface IProps {
	onCrash(): void 
	onSpike(): void 
	onSell(gold: IGoldState): void
	market: IMarketState
	gold: IGoldState
	player: IPlayerState
	land: ILandState
	unlockedProcessing:  boolean
}

export const Market = ({land, market, gold, onCrash, onSpike, onSell, player }: IProps) => {
	return (
		<div className="top-bar">
			<div className="block">
				<div>Cash: { player.cash }</div>
			</div> 

			<div className="block">
				<div>Market Price: { formatCurrency(market.ask) } / oz.</div> 
			</div>

			<div className="block">
				<div>Est. Land Yield: {formatCurrency(land.yield, 1)}/yd</div>
			</div>
		</div>
	)

	function onSellClick() {
		onSell(gold)
	} 
}

function formatCurrency(num: number, divisor: number = 100) {
	return numeral((num / divisor).toString()).format('$0,0.00') 
}

function formatOunces(num: number) {
	return numeral((num / 10000).toString()).format('0.0000')
}
