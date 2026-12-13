// The admin app lives in ./admin with its own packages; keep it out of the public app's bundle.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const adminDir = path.resolve(__dirname, 'admin').replace(/[/\\]/g, '[/\\\\]');
config.resolver.blockList = [new RegExp(`^${adminDir}[/\\\\].*`)];
module.exports = config;
