import { IStoreState } from '../reducers'
export interface IAction {
    type: Types
    [key: string]: any
}

export enum Types {
    Update = 'Update',
    CrashMarket = 'Crash Market',
    SpikeMarket = 'Spike Market',
    onSluice = 'onSluice',
    onPan = 'onPan',
    onNewProspect = 'onNewProspect',
    onNewLand = 'onNewLand',
    onPurchase = 'onPurchase',
    onSell = 'onSell'
}

export * from './MarketActions'
export * from './PanActions'
export * from './ProspectActions'
export * from './PlayerActions'
export * from './PurchaseActions'
