import { Types, IAction } from 'Actions'
export interface ILandState {
  yards: number
  yield: number
}

const initialState: ILandState = {
  yards: 10000,
  yield: 3
}

function land(state = initialState, action: IAction ) {
  switch (action.type) {
    case Types.onPan: 
      return { ...state, yards: state.yards - action.landConsumed }
    default: 
      return state
  }
}

export { land }
