// The admin app shares the price and stats rules with the server (../functions/src).
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.watchFolders = [path.resolve(__dirname, '../functions/src')];
module.exports = config;
