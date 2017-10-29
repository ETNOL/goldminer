import { Types } from './Types'

export const CrashMarket = (cycles?: number) : IAction => ({
	type: Types.CrashMarket,
	cycles
})

export const SpikeMarket = (cycles?: number) : IAction => ({
	type: Types.SpikeMarket,
	cycles
}) 

interface IAction {
	type: Types
	[key: string]: any
}