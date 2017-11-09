import { Types, IAction, IGoldAction, IPlayerAction } from 'Actions'

export type IFineOreState = number

function fineOre(state: IFineOreState = 50, action: IGoldAction ) {
  switch (action.type) {
    case Types.onSluice: 
      return state + action.amount
    case Types.onPan: 
      return state - action.fineOreConsumed
    default: 
      return state
  }
}

export { fineOre }
