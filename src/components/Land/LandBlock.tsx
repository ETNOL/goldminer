import * as React from 'react'
import { Propspect } from  './Prospect/Prospect'
import { ILandState } from 'reducers'
import { asCurrency, asOunces, asYards } from '../../core/Format'

interface IProps {
  land: ILandState
}

const backgroundStyles = (land: ILandState) => {
  return {
    position: 'absolute' as 'absolute',
    background: 'rgba(40, 80, 70, 0.4)',
    height: `${land.yards / 100}%`,
    width: '100%'
  }
}


export class LandBlock extends React.Component<IProps, {}> {
  render() {
    const { land } = this.props

    return (
      <div className="production-block">
        <div className="background" style={ backgroundStyles(land) } />
        <div>Est. Land: {asYards(land.yards)} yds</div>
        <div>Est. Land Yield: {asCurrency(land.yield, 1)}/yd</div>
      </div>
    )
  }
}
