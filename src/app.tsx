import * as React from 'react'
import { GoldMarket } from './models/GoldMarket' 

interface IState {
  rawMaterial: number,
  flakes: number,    
  specks: number,
  nuggets: number,
  ask: number,
  bid: number
}

export default class App extends React.Component<{}, IState> {
  goldMarket: GoldMarket
  constructor() {
    super()
    this.goldMarket = new GoldMarket(1000, 1010)
    this.state = {
      rawMaterial: 0,
      flakes: 0,    
      specks: 0,
      nuggets: 0,
      ask: this.goldMarket.ask,
      bid: this.goldMarket.bid
    }
    this.onPanClick = this.onPanClick.bind(this)
  }

  render() {
    return (
      <div>
        <div>Raw Material: { this.state.rawMaterial }</div>
        <div>Specks: { this.state.specks }</div>
        <div>Flakes: { this.state.flakes }</div>
        <div>Nuggets: { this.state.nuggets }</div>
        <div>Ask: { this.state.ask }</div>
        <div>Bid: { this.state.bid }</div>
        <button onClick={ this.onPanClick }>Pan</button>
      </div>
    )
  }

  onPanClick() {
    this.goldMarket.tick()
    this.setState({
      specks: this.state.specks + 1,
      ask: this.goldMarket.ask,
      bid: this.goldMarket.bid,
    })
  }
}
