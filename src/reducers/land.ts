import { Types, IAction } from 'Actions'
export interface ILandState {
  yards: {
    total: number
    remaining: number
  }
  yield: number
}

const initialState: ILandState = {
  yards: {
    total: 10000,
    remaining: 10000
   },
  yield: 3
}

function land(state = initialState, action: IAction ) {
  switch (action.type) {
    case Types.onPan: 
      return { 
        ...state, 
        yards: { 
          ...state.yards, 
          remaining: state.yards.remaining - action.landConsumed 
        } 
      }
    default: 
      return state
  }
}

export { land }
