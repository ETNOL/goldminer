import * as React from 'react'
import * as Chance from 'chance'
import { IPannerDispatch, IPannerProps } from '../PanContainer'
import { ILandState, IGoldState, IMarketState } from 'reducers'
const chance = new Chance()




export const Pan = ({ onPan, land }: IPannerDispatch & IPannerProps) => {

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

