import * as numeral from 'numeral'
import * as React from 'react'

interface IProps {
	onCrash(): void 
	onSpike(): void 
	ask: number
	bid: number
}

export const Market = ({ask, bid, onCrash, onSpike }: IProps) => {
	return (
		<div>
			<div>Ask: { formatCurrency(ask) }</div> 
			<div>Bid: { formatCurrency(bid) }</div>
			<button onClick={ onCrash }>Crash</button>
			<button onClick={ onSpike }>Spike</button>
		</div>
	)
}

function formatCurrency(num: number) {
	return numeral((num / 100).toString()).format('$0,0.00') 
}
