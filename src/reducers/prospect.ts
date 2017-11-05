import { Types, IProspectAction } from 'Actions'
export interface IProspectState {
  isProspecting: boolean
  hasNewProspect: boolean
  newProspectYield: number
  newProspectYards: number
}

const initialState: IProspectState = {
  isProspecting: false,
  hasNewProspect: false,
  newProspectYards: null,
  newProspectYield: null
}

function prospect(state = initialState, action: IProspectAction) {
  switch (action.type) {
    default: 
      return state
  }
}

export { prospect }
