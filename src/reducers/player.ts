import { Types, IAction, IPurchasableAction } from 'Actions'
export interface IPlayerState {
  cash: number
}

const initialState: IPlayerState = {
  cash: 0
}

function player(state = initialState, action: IAction & IPurchasableAction  ) {
  switch (action.type) {
    case Types.onSell: 
      return { ...state, cash: state.cash + action.cash }
    case Types.onPurchase:
      return { ...state, cash: state.cash - action.purchased.cost }
    default: 
      return state
  }
}

export { player }
