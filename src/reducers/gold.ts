import { Types, IAction, IGoldAction } from 'Actions'
export interface IGoldState {
	unprocessed: number,
	processed: number 
}

const initialState: IGoldState = {
  unprocessed: 0,
  processed: 0
}

function gold(state = initialState, action: IGoldAction ) {
  switch (action.type) {
    case Types.onPan: 
      return { ...state, unprocessed: state.unprocessed + action.amount }
    default: 
      return state
  }
}

export { gold }
