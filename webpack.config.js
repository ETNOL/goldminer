const webpack = require('webpack')
const path = require('path')
const APP_DIR = path.resolve(__dirname, 'src')
const PUB_DIR = path.resolve(__dirname, 'public')
const PUB_PATH = 'http://localhost:8080/'

const baseConfig = {
  entry: [
    'whatwg-fetch',
    // activate HMR for React
    'react-hot-loader/patch',

    // bundle the client for webpack-dev-server
    // and connect to the provided endpoint
    'webpack-dev-server/client?http://localhost:8080',

    // bundle the client for hot reloading
    // only- means to only hot reload for successful updates
    'webpack/hot/only-dev-server',
    APP_DIR + '/index.tsx'
  ],
  output: {
    path: PUB_DIR,
    filename: 'bundle.js',
    publicPath: '/'
  },
  resolve: {
    alias: {
      'Components': path.resolve(__dirname, 'src/components/index.ts'),
      'Mixins': path.resolve(__dirname, 'src/components/mixins/index.ts')
    },
    extensions: ['.js', '.jsx', '.ts', '.tsx'],
  },
  module: {
    rules: [
      // {
      //   enforce: 'pre',
      //   test: /\.tsx?/,
      //   loader: ['tslint-loader']
      // },
      {
        test: /\.tsx?/,
        include: APP_DIR,
        loader: ['babel-loader', 'ts-loader'],
      },
      {
        test: /\.jsx?/,
        include: APP_DIR,
        loader: ['babel-loader', 'eslint-loader']
      },
      {
        test: /\.scss$/,
        loaders: ['style-loader', 'css-loader', 'sass-loader']
      },
      {
        test: /\.json$/,
        include: PUB_DIR,
        loader: ['json-loader']
      },
      {
        test: /\.css$/,
        loaders: ['style-loader', 'css-loader', 'sass-loader']
      }
    ]
  },
}

module.exports = function (env) {
  const envConfig = require(`./webpack.${env}.js`)
  return Object.assign({},
    baseConfig,
    envConfig
  )
}
