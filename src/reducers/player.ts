export interface IPlayerState {
    flakes: number 
    specks: number 
    nuggets: number 
    rawMaterial: number

}

const initialState: IPlayerState = {
    flakes: 0,
    specks: 0,
    nuggets: 0,
    rawMaterial: 0
 }

function player(state = initialState, action) {
  // For now, don't handle any actions
  // and just return the state given to us.
  return state
}

export { player }