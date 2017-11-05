import * as React from 'react'
import * as Chance from 'chance'
import { IDispatch, IProps } from './container'
const chance = new Chance()


export const component = (props : IDispatch & IProps) => {

  return (
    <div>
      <button>Button</button>
    </div>
  )
}

