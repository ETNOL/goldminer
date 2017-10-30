import * as React from 'react'
import * as Chance from 'chance'
const chance = new Chance()

interface IProps {
  onPan(amt: number): void
}


export const Pan = ({ onPan }: IProps) => {

  return (
    <div>
      <button onClick={ onPanClick }>Pan</button>
    </div>
  )

  function onPanClick () {
    const amt = chance.natural({ min: 0, max: 3 })
    onPan(amt)
  }
}

