import * as numeral from 'numeral'
import * as React from 'react'
import {
	IGoldState,
	ILandState,
	IMarketState,
	IPlayerState
} from 'reducers'

import './Infobar.scss'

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

export const Infobar = ({land, market, gold, onCrash, onSpike, onSell, player }: IProps) => {
	return (
		<div className="info-bar">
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

}

function formatCurrency(num: number, divisor: number = 100) {
	return numeral((num / divisor).toString()).format('$0,0.00') 
}

function formatOunces(num: number) {
	return numeral((num / 10000).toString()).format('0.0000')
}
