import { Types, IAction } from 'Actions'

export interface IGoldAction {
  type: Types
  amount: number
}

export const onPan = (amount: number) : IGoldAction => ({
  type: Types.onPan,
  amount
})
