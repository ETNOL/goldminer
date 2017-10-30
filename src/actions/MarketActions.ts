import { Types, IAction } from 'Actions'
import { IGoldState } from '../reducers/gold'

export const CrashMarket = (cycles?: number) : IAction => ({
	type: Types.CrashMarket,
	cycles
})

export const SpikeMarket = ( cycles?: number) : IAction => ({
	type: Types.SpikeMarket,
	cycles
}) 
