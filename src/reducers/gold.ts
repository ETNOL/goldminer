import { Types, IAction, IGoldAction, IPlayerAction } from 'Actions'
export interface IGoldState {
	unprocessed: number,
	processed: number 
}

const initialState: IGoldState = {
  unprocessed: 0,
  processed: 0
}

function gold(state = initialState, action: IGoldAction & IPlayerAction ) {
  switch (action.type) {
    case Types.onPan: 
      return { ...state, unprocessed: state.unprocessed + action.amount }
    case Types.onSell:
      return { 
        ...state, 
        unprocessed: state.unprocessed - action.unprocessed,
        processed: state.processed - action.processed
      }
    default: 
      return state
  }
}

export { gold }
