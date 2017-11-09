import * as React from 'react'
import * as Chance from 'chance'
import { IPannerDispatch, IPannerProps } from '../PanContainer'
import { ILandState, IGoldState, IMarketState } from 'reducers'
const chance = new Chance()

export const Pan = ({ onPan, land, fineOre, sluiceMultiplier }: IPannerDispatch & IPannerProps) => {

  return (
    <div>
      <button onClick={ onPanClick }>Pan</button>
    </div>
  )

  function onPanClick () {
    const landUsed = fineOre ? 0 : 1 
    const fineOreUsed = fineOre ? 1 : 0  
    const landYield = fineOre ? land.yield * sluiceMultiplier : land.yield
    const amt = chance.natural({ min: 0, max: landYield * 2 })
    onPan(amt, landUsed, fineOreUsed)
  }
}

