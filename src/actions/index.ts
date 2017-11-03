import { IStoreState } from '../reducers'
export interface IAction {
    type: Types
    [key: string]: any
}

export enum Types {
    Update = 'Update',
    CrashMarket = 'Crash Market',
    SpikeMarket = 'Spike Market',
    onPan = 'onPan',
    onProspect = 'onProspect',
    onNewLand = 'onNewLand',
    onSell = 'onSell'
}

export { CrashMarket, SpikeMarket } from './MarketActions'

export { onPan, IGoldAction } from './PanActions'
