import { Types, IAction } from 'Actions'

export interface IGoldAction {
  type: Types
  amount: number
  landConsumed: number
}

export const onPan = (amount: number, landConsumed: number) : IGoldAction => ({
  type: Types.onPan,
  amount,
  landConsumed 
})
