import { IAction, Types } from 'Actions'
import { IPurchasable } from '../core/purchasables'
export interface IPurchasableAction extends IAction {
  purchased?: IPurchasable 
}

export const onPurchase = (purchased: IPurchasable): IPurchasableAction => ({
  type: Types.onPurchase,
  purchased,
}) 