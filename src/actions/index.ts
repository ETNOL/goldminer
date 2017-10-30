export interface IAction {
	type: Types
	[key: string]: any
}

export enum Types {
    Update = 'Update',
    CrashMarket = 'Crash Market',
    SpikeMarket = 'Spike Market',
    onPan = 'onPan'
}

export { onPan, IGoldAction } from './PanActions'
