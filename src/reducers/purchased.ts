import { Types, IPurchasableAction } from 'Actions'
import { IPurchasable, Purchasables } from '../core/purchasables'


function purchased (state: Array<IPurchasable> = [], action: IPurchasableAction ) {
  switch (action.type) {
    case Types.onPurchase: 
      return [ ...state, action.purchased ]
    default: 
      return state
  }
}

export { purchased }
