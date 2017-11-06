import * as numeral from 'numeral'
import * as React from 'react'
import {
	IGoldState,
	ILandState,
	IMarketState,
	IPlayerState
} from 'reducers'
import { IDispatch, IProps } from './InfobarContainer'
import { asCurrency } from '../../core/Format'

import './Infobar.scss'



export const Infobar = (props : IProps & IDispatch) => {
	const { player, land, market  } = props

	return (
		<div className="info-bar">
			<div className="block">
				<div>Cash: { asCurrency(player.cash) }</div>
			</div> 

			<div className="block">
				<button onClick={onSell}>Sell Gold</button>
			</div> 

			<div className="block">
				<div>Market Price: { formatCurrency(market.ask) } / oz.</div> 
			</div>

			<div className="block">
				<div>Est. Land Yield: {formatCurrency(land.yield, 1)}/yd</div>
			</div>
		</div>
	)

	function onSell () {
		const cash = props.market.ask * ( props.gold.unprocessed / 10000)
		props.onSell(cash, props.gold.unprocessed) 
	}
}

function formatCurrency(num: number, divisor: number = 100) {
	return numeral((num / divisor).toString()).format('$0,0.00') 
}

function formatOunces(num: number) {
	return numeral((num / 10000).toString()).format('0.0000')
}
