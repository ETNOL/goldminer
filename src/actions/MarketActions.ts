import { Types, IAction } from 'Actions'

export const CrashMarket = (cycles?: number) : IAction => ({
	type: Types.CrashMarket,
	cycles
})

export const SpikeMarket = (cycles?: number) : IAction => ({
	type: Types.SpikeMarket,
	cycles
}) 

