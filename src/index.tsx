import * as React from 'react'
import * as ReactDOM from 'react-dom'
import { AppContainer } from 'react-hot-loader'

import App from './app'

declare const module: any

const render = (Component) => {
  ReactDOM.render(
    <AppContainer>
      <Component />
    </AppContainer>,
    document.getElementById('goldminer')
  )
}

render(App)

// Hot Module Replacement API
if (module.hot) {
  module.hot.accept('./app.tsx', () => {
    render(App)
  })
}
