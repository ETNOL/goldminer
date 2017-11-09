import { Types, IAction } from 'Actions'

export interface IGoldAction {
  type: Types
  amount: number
  landConsumed: number
  fineOreConsumed: number
}

export const onPan = ( amount: number, landConsumed: number, fineOreConsumed: number = 0
) : IGoldAction => ({
  type: Types.onPan,
  amount,
  landConsumed,
  fineOreConsumed 
})
