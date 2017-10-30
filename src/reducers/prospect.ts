import { Types, IAction } from 'Actions'
export interface IProspectState {
  prospectingAvailable: boolean
  isProspecting: boolean
  hasNewProspect: boolean
  newProspectYield: number
  newProspectYards: number
}

const initialState: IProspectState = {
  prospectingAvailable: false,
  isProspecting: false,
  hasNewProspect: false,
  newProspectYards: null,
  newProspectYield: null
}

function prospect(state = initialState, action: IAction ) {
  switch (action.type) {
    default: 
      return state
  }
}

export { prospect }
