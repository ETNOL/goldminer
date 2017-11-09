import * as React from 'react'
import { GoldMarket } from './models/GoldMarket' 
import { MainLoop } from './core/Mainloop'
import { createStore } from 'redux'
import { InfobarContainer } from './components/Infobar/InfobarContainer'
import { BuyMenu } from './components/BuyMenu/BuyMenuContainer'
import LandBlock from './components/Land/LandBlock'
import { PanningBlock } from './components/Panning/PanContainer'
import { SluicingBlock } from './components/Sluicing/SluicingContainer'
import { Provider, connect } from 'react-redux'
import * as numeral from 'numeral' 
import reducers from './reducers'
import MainloopProvider from './providers/MainloopProvider'
import './global.scss'

let store = createStore(
  reducers,
  window['__REDUX_DEVTOOLS_EXTENSION__'] && window['__REDUX_DEVTOOLS_EXTENSION__']()
)

interface IState {
}

class App extends React.Component<{}, IState> {
  goldMarket: GoldMarket
  mainLoop: MainLoop
  constructor() {
    super()

    this.onStart = this.onStart.bind(this)
    this.onStop = this.onStop.bind(this)
    this.update = this.update.bind(this)
    this.onCrash = this.onCrash.bind(this)
    this.onSpike = this.onSpike.bind(this)
  }

  update() { }

  render() {
    return (
      <Provider store={store}>
        <div>
          <MainloopProvider/>
          <InfobarContainer />
          <div className="production">
            <LandBlock />
            <SluicingBlock />
            <PanningBlock />
          </div>
          <BuyMenu />
        </div>
      </Provider>
    )
  }

  onCrash() {
   this.setState({ crash: 10 }) 
  }

  onSpike() {
   this.setState({ spike: 10 }) 
  }


  onStart() {
    this.mainLoop.start() 
  }

  onStop() {
    this.mainLoop.stop()
  }

}

export default App
