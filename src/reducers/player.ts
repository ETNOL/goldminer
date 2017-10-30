import { Types, IAction } from 'Actions'
export interface IPlayerState {
  cash: number
}

const initialState: IPlayerState = {
  cash: 0
}

function player(state = initialState, action: IAction ) {
  switch (action.type) {
    case Types.onSell: 
      return { ...state, cash: state.cash + action.cash }
    default: 
      return state
  }
}

export { player }
