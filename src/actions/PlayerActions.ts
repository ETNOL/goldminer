import { IAction, Types } from 'Actions'

export interface IPlayerAction extends IAction {
  cash?: number
  unprocessed: number
  processed?: number
}

export const onSell  = (cash: number, unprocessed: number, processed: number = 0) :
  IPlayerAction => ({
  type: Types.onSell,
  cash,
  unprocessed,
  processed,
})