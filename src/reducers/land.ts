import { Types, IAction } from 'Actions'
export interface ILandState {
  yards: number
  yield: number
}

const initialState: ILandState = {
  yards: 0,
  yield: 3
}

function land(state = initialState, action: IAction ) {
  switch (action.type) {
    case Types.onNewLand: 
      return
    default: 
      return state
  }
}

export { land }
