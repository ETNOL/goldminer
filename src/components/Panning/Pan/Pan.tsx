import * as React from 'react'
import * as Chance from 'chance'
import { ILandState } from 'reducers'
const chance = new Chance()

interface IProps {
  onPan(amt: number, landConsumed: number): void
  land: ILandState
}


export const Pan = ({ onPan, land }: IProps) => {

  return (
    <div>
      <button onClick={ onPanClick }>Pan</button>
    </div>
  )

  function onPanClick () {
    const landYield = land.yield 
    const amt = chance.natural({ min: 0, max: land.yield * 2 })
    onPan(amt, 1)
  }
}

