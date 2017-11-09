import * as React from 'react'
import * as Chance from 'chance'
import { IProps, IDispatch } from '../SluicingContainer'
const chance = new Chance()

export const Sluice = (props: IProps & IDispatch) => {

  return (
    <div>
      <button>Sluice</button>
    </div>
  )

  function onSluiceClick () {
  }
}

