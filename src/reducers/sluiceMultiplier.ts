import { Types, IAction, IGoldAction, IPurchasableAction } from 'Actions'
import { purchasableTypes } from '../core/purchasables'

export type ISluiceMultiplierState = number

function sluiceMultiplier(state: ISluiceMultiplierState = 1, action: IPurchasableAction) {
  switch (action.type) {
    case Types.onPurchase: 
      return action.purchased.type === purchasableTypes.Sluicers ?
        state + action.purchased.multiplier  : 
        state
    default: 
      return state
  }
}

export { sluiceMultiplier }
