import * as numeral from 'numeral'
function asCurrency(num: number, divisor: number = 100) {
	return numeral((num / divisor).toString()).format('$0,0.00') 
}

function asOunces(num: number) {
	return numeral((num / 10000).toString()).format('0.0000')
}

function asYards(num: number) {
  return numeral((num / 100).toString()).format('0.00')
}

export {
  asCurrency,
  asOunces,
  asYards
}