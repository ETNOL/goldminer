const path = require('path')
const webpack = require('webpack')
const PUB_DIR = path.resolve(__dirname, 'public')


const config = {
  devServer: {
    // enable HMR on the server
    hot: true,

    // match the output path
    contentBase: [PUB_DIR],

    // match the output `publicPath`
    publicPath: '/',
    // present an error overlay in browser on build errors
    overlay: {
      warnings: false,
      errors: true
    },
    historyApiFallback: true,
  },
  plugins: [
    // enable HMR globally
    new webpack.HotModuleReplacementPlugin(),
    // prints more readable module names in the browser console on HMR updates
    new webpack.NamedModulesPlugin(),
    // Env vars for build interpolation
    new webpack.DefinePlugin({
      __ENV__: JSON.stringify(process.env.NODE_ENV),
    }),
    // // Apply tslint to build 
    // new webpack.LoaderOptionsPlugin({
    //   options: {
    //     tslint: {
    //       configFile: 'tslint.json'
    //     }
    //   }
    // }),
  ]
}

module.exports = config
