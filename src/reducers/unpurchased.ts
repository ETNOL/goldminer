import { Types, IPurchasableAction } from 'Actions'
import { IPurchasable, Purchasables } from '../core/purchasables'


function unpurchased (state: Array<IPurchasable> = Purchasables, action: IPurchasableAction ) {
  switch (action.type) {
    case Types.onPurchase: 
      const newState = [ ...state ] 
      newState.splice(state.indexOf(action.purchased), 1)
      return newState
    default: 
      return state
  }
}

export { unpurchased }
